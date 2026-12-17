import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';

import { getCachedValue, setCachedValue } from '@/services/cacheService';
import { db } from '@/services/firebase';
import type {
  DailyExpense,
  DailyStats,
  ExpenseCategory,
  InventoryItem,
  Party,
  PartyLedgerEntry,
  PartyType,
  PaymentMode,
  PurchaseEntry,
  SaleEntry,
  UserProfile,
  WeightUnit,
} from '@/types/models';
import { getTodayISO, roundMoney, slugifyItemId } from '@/utils/formatters';

export const PAGE_SIZE = 25;

export class InsufficientStockError extends Error {
  available: number;
  unit: string;
  constructor(available: number, unit: string) {
    super(`Insufficient stock: only ${available} ${unit} available.`);
    this.name = 'InsufficientStockError';
    this.available = available;
    this.unit = unit;
  }
}

export interface PageResult<T> {
  items: T[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

// ---------- PARTIES ----------

export async function createParty(input: {
  name: string;
  type: PartyType;
  phone: string;
  villageCity: string;
  gstNumber?: string;
  notes?: string;
}): Promise<Party> {
  const partyRef = doc(collection(db, 'parties'));
  const now = Date.now();
  const party: Party = {
    id: partyRef.id,
    name: input.name.trim(),
    type: input.type,
    phone: input.phone.trim(),
    villageCity: input.villageCity.trim(),
    gstNumber: input.gstNumber?.trim() || '',
    notes: input.notes?.trim() || '',
    balance: 0,
    totalPurchases: 0,
    totalSales: 0,
    totalPaid: 0,
    totalReceived: 0,
    createdAt: now,
    updatedAt: now,
  };
  await setDoc(partyRef, party);
  return party;
}

export async function updateParty(
  partyId: string,
  updates: Partial<Pick<Party, 'name' | 'type' | 'phone' | 'villageCity' | 'gstNumber' | 'notes'>>
): Promise<void> {
  await updateDoc(doc(db, 'parties', partyId), {
    ...updates,
    updatedAt: Date.now(),
  });
}

export async function getPartyById(partyId: string): Promise<Party | null> {
  const snap = await getDoc(doc(db, 'parties', partyId));
  return snap.exists() ? (snap.data() as Party) : null;
}

export async function fetchPartiesPage(
  cursor?: QueryDocumentSnapshot<DocumentData> | null
): Promise<PageResult<Party>> {
  const constraints: QueryConstraint[] = [orderBy('name', 'asc'), limit(PAGE_SIZE)];
  if (cursor) constraints.push(startAfter(cursor));
  const snap = await getDocs(query(collection(db, 'parties'), ...constraints));
  const items = snap.docs.map((d) => d.data() as Party);
  if (!cursor) {
    setCachedValue('parties_first_page', items).catch(() => {});
  }
  return {
    items,
    lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
    hasMore: snap.docs.length === PAGE_SIZE,
  };
}

export async function getCachedPartiesPreview(): Promise<Party[]> {
  const cached = await getCachedValue<Party[]>('parties_first_page');
  return cached?.data ?? [];
}

// ---------- INVENTORY ----------

export async function fetchInventoryList(): Promise<InventoryItem[]> {
  const q = query(collection(db, 'inventory'), orderBy('name', 'asc'), limit(100));
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => d.data() as InventoryItem);
  setCachedValue('inventory_list', items).catch(() => {});
  return items;
}

export async function getCachedInventory(): Promise<InventoryItem[]> {
  const cached = await getCachedValue<InventoryItem[]>('inventory_list');
  return cached?.data ?? [];
}

export async function upsertInventoryItem(input: {
  id?: string;
  name: string;
  unit: WeightUnit;
  currentStock: number;
  lastRate: number;
  hsnCode?: string;
}): Promise<InventoryItem> {
  const id = input.id?.trim() || slugifyItemId(input.name, input.unit);
  const item: InventoryItem = {
    id,
    name: input.name.trim(),
    unit: input.unit,
    currentStock: roundMoney(input.currentStock),
    lastRate: roundMoney(input.lastRate),
    hsnCode: input.hsnCode?.trim() || '',
    updatedAt: Date.now(),
  };
  await setDoc(doc(db, 'inventory', id), item, { merge: true });
  return item;
}

// ---------- PURCHASES (ATOMIC TRANSACTION) ----------

export async function createPurchase(
  input: {
    date: string;
    stocking: string;
    inventoryItemId?: string;
    partyId: string;
    partyName: string;
    vehicleNumber: string;
    weightOfLoad: number;
    unit: WeightUnit;
    rate: number;
    otherCharges: number;
    paidAmount: number;
    notes?: string;
  },
  user: UserProfile
): Promise<PurchaseEntry> {
  const year = input.date.slice(0, 4) || String(new Date().getFullYear());
  const itemId = input.inventoryItemId?.trim() || slugifyItemId(input.stocking, input.unit);

  const counterRef = doc(db, 'counters', `PUR_${year}`);
  const partyRef = doc(db, 'parties', input.partyId);
  const invRef = doc(db, 'inventory', itemId);
  const purchaseRef = doc(collection(db, 'purchases'));
  const ledgerRef = doc(collection(db, 'partyLedger'));
  const dailyStatsRef = doc(db, 'dailyStats', input.date);

  return runTransaction(db, async (tx) => {
    // 1. All reads MUST happen before writes
    const [counterSnap, partySnap, invSnap] = await Promise.all([
      tx.get(counterRef),
      tx.get(partyRef),
      tx.get(invRef),
    ]);

    if (!partySnap.exists()) {
      throw new Error('Selected party does not exist.');
    }

    const currentSeq = counterSnap.exists() ? Number(counterSnap.data().seq ?? 0) : 0;
    const nextSeq = currentSeq + 1;
    const billNumber = `PUR-${year}-${String(nextSeq).padStart(4, '0')}`;

    const amount = roundMoney(input.weightOfLoad * input.rate);
    const otherCharges = roundMoney(input.otherCharges || 0);
    const totalAmount = roundMoney(amount + otherCharges);
    const paidAmount = roundMoney(input.paidAmount || 0);
    const balanceAmount = roundMoney(totalAmount - paidAmount);
    const balanceImpact = roundMoney(-balanceAmount); // Negative = Payable to supplier
    const now = Date.now();
    const vehicleNumber = input.vehicleNumber.trim().toUpperCase();

    const purchaseDoc: PurchaseEntry = {
      id: purchaseRef.id,
      billNumber,
      date: input.date,
      stocking: input.stocking.trim(),
      inventoryItemId: itemId,
      partyId: input.partyId,
      partyName: input.partyName.trim(),
      vehicleNumber,
      weightOfLoad: roundMoney(input.weightOfLoad),
      unit: input.unit,
      rate: roundMoney(input.rate),
      amount,
      otherCharges,
      totalAmount,
      paidAmount,
      balanceAmount,
      notes: input.notes?.trim() || '',
      createdBy: user.uid,
      createdByName: user.displayName,
      createdAt: now,
    };

    const ledgerDoc: PartyLedgerEntry = {
      id: ledgerRef.id,
      partyId: input.partyId,
      partyName: input.partyName.trim(),
      date: input.date,
      type: 'PURCHASE',
      referenceId: purchaseRef.id,
      billNumber,
      description: `Purchase: ${input.stocking.trim()} (${input.weightOfLoad} ${input.unit})`,
      vehicleNumber,
      debit: paidAmount,
      credit: totalAmount,
      balanceImpact,
      createdBy: user.uid,
      createdAt: now,
    };

    const prevStock = invSnap.exists() ? Number(invSnap.data().currentStock ?? 0) : 0;
    const newStock = roundMoney(prevStock + input.weightOfLoad);

    // 2. All writes
    tx.set(counterRef, { seq: nextSeq, updatedAt: now }, { merge: true });
    tx.set(purchaseRef, purchaseDoc);
    tx.set(
      invRef,
      {
        id: itemId,
        name: input.stocking.trim(),
        unit: input.unit,
        currentStock: newStock,
        lastRate: roundMoney(input.rate),
        updatedAt: now,
      },
      { merge: true }
    );
    tx.set(ledgerRef, ledgerDoc);
    tx.update(partyRef, {
      balance: increment(balanceImpact),
      totalPurchases: increment(totalAmount),
      totalPaid: increment(paidAmount),
      updatedAt: now,
    });
    tx.set(
      dailyStatsRef,
      {
        date: input.date,
        totalPurchases: increment(totalAmount),
        totalPurchasePaid: increment(paidAmount),
        purchaseCount: increment(1),
        updatedAt: now,
      },
      { merge: true }
    );

    return purchaseDoc;
  });
}

export async function fetchPurchasesPage(
  cursor?: QueryDocumentSnapshot<DocumentData> | null
): Promise<PageResult<PurchaseEntry>> {
  const constraints: QueryConstraint[] = [
    orderBy('date', 'desc'),
    orderBy('createdAt', 'desc'),
    limit(PAGE_SIZE),
  ];
  if (cursor) constraints.push(startAfter(cursor));
  const snap = await getDocs(query(collection(db, 'purchases'), ...constraints));
  return {
    items: snap.docs.map((d) => d.data() as PurchaseEntry),
    lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
    hasMore: snap.docs.length === PAGE_SIZE,
  };
}

export async function deletePurchase(purchase: PurchaseEntry): Promise<void> {
  const purchaseRef = doc(db, 'purchases', purchase.id);
  const partyRef = doc(db, 'parties', purchase.partyId);
  const invRef = doc(db, 'inventory', purchase.inventoryItemId);
  const dailyStatsRef = doc(db, 'dailyStats', purchase.date);

  const ledgerSnap = await getDocs(
    query(collection(db, 'partyLedger'), where('referenceId', '==', purchase.id), limit(5))
  );

  await runTransaction(db, async (tx) => {
    const [pSnap, partySnap, invSnap] = await Promise.all([
      tx.get(purchaseRef),
      tx.get(partyRef),
      tx.get(invRef),
    ]);
    if (!pSnap.exists()) return;

    const reverseBalance = roundMoney(purchase.balanceAmount); // Undo -balanceAmount
    const now = Date.now();

    tx.delete(purchaseRef);
    if (partySnap.exists()) {
      tx.update(partyRef, {
        balance: increment(reverseBalance),
        totalPurchases: increment(-purchase.totalAmount),
        totalPaid: increment(-purchase.paidAmount),
        updatedAt: now,
      });
    }
    if (invSnap.exists()) {
      const currentStock = Number(invSnap.data().currentStock ?? 0);
      tx.update(invRef, {
        currentStock: roundMoney(Math.max(0, currentStock - purchase.weightOfLoad)),
        updatedAt: now,
      });
    }
    tx.set(
      dailyStatsRef,
      {
        date: purchase.date,
        totalPurchases: increment(-purchase.totalAmount),
        totalPurchasePaid: increment(-purchase.paidAmount),
        purchaseCount: increment(-1),
        updatedAt: now,
      },
      { merge: true }
    );
    ledgerSnap.docs.forEach((lDoc) => tx.delete(lDoc.ref));
  });
}

// ---------- SALES (ATOMIC TRANSACTION) ----------

export async function createSale(
  input: {
    date: string;
    particular: string;
    inventoryItemId: string;
    partyId: string;
    partyName: string;
    vehicleNumber: string;
    weightOfLoad: number;
    unit: WeightUnit;
    rate: number;
    hsnCode: string;
    gstPercent: number;
    receivedAmount: number;
    notes?: string;
  },
  user: UserProfile,
  allowNegativeStock = false
): Promise<SaleEntry> {
  const year = input.date.slice(0, 4) || String(new Date().getFullYear());
  const counterRef = doc(db, 'counters', `SAL_${year}`);
  const partyRef = doc(db, 'parties', input.partyId);
  const invRef = doc(db, 'inventory', input.inventoryItemId);
  const saleRef = doc(collection(db, 'sales'));
  const ledgerRef = doc(collection(db, 'partyLedger'));
  const dailyStatsRef = doc(db, 'dailyStats', input.date);

  return runTransaction(db, async (tx) => {
    const [counterSnap, partySnap, invSnap] = await Promise.all([
      tx.get(counterRef),
      tx.get(partyRef),
      tx.get(invRef),
    ]);

    if (!partySnap.exists()) {
      throw new Error('Selected customer/party does not exist.');
    }
    if (!invSnap.exists()) {
      throw new Error('Selected inventory stock item not found.');
    }

    const invData = invSnap.data() as InventoryItem;
    const currentStock = Number(invData.currentStock ?? 0);
    if (!allowNegativeStock && currentStock < input.weightOfLoad) {
      throw new InsufficientStockError(currentStock, invData.unit);
    }

    const currentSeq = counterSnap.exists() ? Number(counterSnap.data().seq ?? 0) : 0;
    const nextSeq = currentSeq + 1;
    const billNumber = `SAL-${year}-${String(nextSeq).padStart(4, '0')}`;

    const amount = roundMoney(input.weightOfLoad * input.rate);
    const gstPercent = roundMoney(input.gstPercent || 0);
    const gstAmount = roundMoney((amount * gstPercent) / 100);
    const totalAmount = roundMoney(amount + gstAmount);
    const receivedAmount = roundMoney(input.receivedAmount || 0);
    const balanceAmount = roundMoney(totalAmount - receivedAmount);
    const balanceImpact = roundMoney(balanceAmount); // Positive = Receivable from customer
    const now = Date.now();
    const vehicleNumber = input.vehicleNumber.trim().toUpperCase();

    const saleDoc: SaleEntry = {
      id: saleRef.id,
      billNumber,
      date: input.date,
      particular: input.particular.trim(),
      inventoryItemId: input.inventoryItemId,
      partyId: input.partyId,
      partyName: input.partyName.trim(),
      vehicleNumber,
      weightOfLoad: roundMoney(input.weightOfLoad),
      unit: input.unit,
      rate: roundMoney(input.rate),
      amount,
      hsnCode: input.hsnCode.trim(),
      gstPercent,
      gstAmount,
      totalAmount,
      receivedAmount,
      balanceAmount,
      notes: input.notes?.trim() || '',
      createdBy: user.uid,
      createdByName: user.displayName,
      createdAt: now,
    };

    const ledgerDoc: PartyLedgerEntry = {
      id: ledgerRef.id,
      partyId: input.partyId,
      partyName: input.partyName.trim(),
      date: input.date,
      type: 'SALE',
      referenceId: saleRef.id,
      billNumber,
      description: `Sale: ${input.particular.trim()} (${input.weightOfLoad} ${input.unit})`,
      vehicleNumber,
      debit: totalAmount,
      credit: receivedAmount,
      balanceImpact,
      createdBy: user.uid,
      createdAt: now,
    };

    tx.set(counterRef, { seq: nextSeq, updatedAt: now }, { merge: true });
    tx.set(saleRef, saleDoc);
    tx.update(invRef, {
      currentStock: roundMoney(currentStock - input.weightOfLoad),
      hsnCode: input.hsnCode.trim(),
      updatedAt: now,
    });
    tx.set(ledgerRef, ledgerDoc);
    tx.update(partyRef, {
      balance: increment(balanceImpact),
      totalSales: increment(totalAmount),
      totalReceived: increment(receivedAmount),
      updatedAt: now,
    });
    tx.set(
      dailyStatsRef,
      {
        date: input.date,
        totalSales: increment(totalAmount),
        totalSalesReceived: increment(receivedAmount),
        salesCount: increment(1),
        updatedAt: now,
      },
      { merge: true }
    );

    return saleDoc;
  });
}

export async function fetchSalesPage(
  cursor?: QueryDocumentSnapshot<DocumentData> | null
): Promise<PageResult<SaleEntry>> {
  const constraints: QueryConstraint[] = [
    orderBy('date', 'desc'),
    orderBy('createdAt', 'desc'),
    limit(PAGE_SIZE),
  ];
  if (cursor) constraints.push(startAfter(cursor));
  const snap = await getDocs(query(collection(db, 'sales'), ...constraints));
  return {
    items: snap.docs.map((d) => d.data() as SaleEntry),
    lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
    hasMore: snap.docs.length === PAGE_SIZE,
  };
}

export async function deleteSale(sale: SaleEntry): Promise<void> {
  const saleRef = doc(db, 'sales', sale.id);
  const partyRef = doc(db, 'parties', sale.partyId);
  const invRef = doc(db, 'inventory', sale.inventoryItemId);
  const dailyStatsRef = doc(db, 'dailyStats', sale.date);

  const ledgerSnap = await getDocs(
    query(collection(db, 'partyLedger'), where('referenceId', '==', sale.id), limit(5))
  );

  await runTransaction(db, async (tx) => {
    const [sSnap, partySnap, invSnap] = await Promise.all([
      tx.get(saleRef),
      tx.get(partyRef),
      tx.get(invRef),
    ]);
    if (!sSnap.exists()) return;

    const reverseBalance = roundMoney(-sale.balanceAmount);
    const now = Date.now();

    tx.delete(saleRef);
    if (partySnap.exists()) {
      tx.update(partyRef, {
        balance: increment(reverseBalance),
        totalSales: increment(-sale.totalAmount),
        totalReceived: increment(-sale.receivedAmount),
        updatedAt: now,
      });
    }
    if (invSnap.exists()) {
      const currentStock = Number(invSnap.data().currentStock ?? 0);
      tx.update(invRef, {
        currentStock: roundMoney(currentStock + sale.weightOfLoad),
        updatedAt: now,
      });
    }
    tx.set(
      dailyStatsRef,
      {
        date: sale.date,
        totalSales: increment(-sale.totalAmount),
        totalSalesReceived: increment(-sale.receivedAmount),
        salesCount: increment(-1),
        updatedAt: now,
      },
      { merge: true }
    );
    ledgerSnap.docs.forEach((lDoc) => tx.delete(lDoc.ref));
  });
}

// ---------- PARTY LEDGER & PAYMENTS (JAMA / UDHAR) ----------

export async function recordPartyPayment(
  input: {
    partyId: string;
    partyName: string;
    date: string;
    direction: 'PAYMENT_RECEIVED' | 'PAYMENT_GIVEN';
    amount: number;
    paymentMode: PaymentMode;
    description: string;
  },
  user: UserProfile
): Promise<PartyLedgerEntry> {
  const partyRef = doc(db, 'parties', input.partyId);
  const ledgerRef = doc(collection(db, 'partyLedger'));

  return runTransaction(db, async (tx) => {
    const partySnap = await tx.get(partyRef);
    if (!partySnap.exists()) {
      throw new Error('Party not found.');
    }

    const amount = roundMoney(input.amount);
    const isReceived = input.direction === 'PAYMENT_RECEIVED';
    // Jama (received from party) decreases receivable; Udhar (given to party) reduces payable / adds receivable
    const balanceImpact = isReceived ? -amount : amount;
    const now = Date.now();

    const entry: PartyLedgerEntry = {
      id: ledgerRef.id,
      partyId: input.partyId,
      partyName: input.partyName,
      date: input.date,
      type: input.direction,
      description: input.description.trim(),
      debit: isReceived ? 0 : amount,
      credit: isReceived ? amount : 0,
      balanceImpact,
      paymentMode: input.paymentMode,
      createdBy: user.uid,
      createdAt: now,
    };

    tx.set(ledgerRef, entry);
    tx.update(partyRef, {
      balance: increment(balanceImpact),
      ...(isReceived
        ? { totalReceived: increment(amount) }
        : { totalPaid: increment(amount) }),
      updatedAt: now,
    });

    return entry;
  });
}

export async function fetchPartyLedgerPage(
  partyId: string,
  cursor?: QueryDocumentSnapshot<DocumentData> | null
): Promise<PageResult<PartyLedgerEntry>> {
  const constraints: QueryConstraint[] = [
    where('partyId', '==', partyId),
    orderBy('date', 'desc'),
    orderBy('createdAt', 'desc'),
    limit(PAGE_SIZE),
  ];
  if (cursor) constraints.push(startAfter(cursor));
  const snap = await getDocs(query(collection(db, 'partyLedger'), ...constraints));
  return {
    items: snap.docs.map((d) => d.data() as PartyLedgerEntry),
    lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
    hasMore: snap.docs.length === PAGE_SIZE,
  };
}

export async function fetchPartyLedgerRange(
  partyId: string,
  startDate: string,
  endDate: string
): Promise<PartyLedgerEntry[]> {
  // Fetch paginated slice (up to 100 entries) filtered by date in range for PDF export
  const q = query(
    collection(db, 'partyLedger'),
    where('partyId', '==', partyId),
    orderBy('date', 'desc'),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => d.data() as PartyLedgerEntry)
    .filter((entry) => entry.date >= startDate && entry.date <= endDate)
    .sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date.localeCompare(b.date)));
}

// ---------- DAILY EXPENSES ----------

export async function createExpense(
  input: {
    date: string;
    category: ExpenseCategory;
    description: string;
    amount: number;
    paymentMode: PaymentMode;
  },
  user: UserProfile
): Promise<DailyExpense> {
  const expenseRef = doc(collection(db, 'dailyExpenses'));
  const dailyStatsRef = doc(db, 'dailyStats', input.date);
  const now = Date.now();
  const amount = roundMoney(input.amount);

  const expense: DailyExpense = {
    id: expenseRef.id,
    date: input.date,
    category: input.category,
    description: input.description.trim(),
    amount,
    paymentMode: input.paymentMode,
    createdBy: user.uid,
    createdByName: user.displayName,
    createdAt: now,
  };

  await runTransaction(db, async (tx) => {
    tx.set(expenseRef, expense);
    tx.set(
      dailyStatsRef,
      {
        date: input.date,
        totalExpenses: increment(amount),
        expenseCount: increment(1),
        updatedAt: now,
      },
      { merge: true }
    );
  });

  return expense;
}

export async function fetchExpensesPage(
  cursor?: QueryDocumentSnapshot<DocumentData> | null
): Promise<PageResult<DailyExpense>> {
  const constraints: QueryConstraint[] = [
    orderBy('date', 'desc'),
    orderBy('createdAt', 'desc'),
    limit(PAGE_SIZE),
  ];
  if (cursor) constraints.push(startAfter(cursor));
  const snap = await getDocs(query(collection(db, 'dailyExpenses'), ...constraints));
  return {
    items: snap.docs.map((d) => d.data() as DailyExpense),
    lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
    hasMore: snap.docs.length === PAGE_SIZE,
  };
}

export async function deleteExpense(expense: DailyExpense): Promise<void> {
  const expenseRef = doc(db, 'dailyExpenses', expense.id);
  const dailyStatsRef = doc(db, 'dailyStats', expense.date);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(expenseRef);
    if (!snap.exists()) return;
    tx.delete(expenseRef);
    tx.set(
      dailyStatsRef,
      {
        date: expense.date,
        totalExpenses: increment(-expense.amount),
        expenseCount: increment(-1),
        updatedAt: Date.now(),
      },
      { merge: true }
    );
  });
}

// ---------- DAILY STATS & P&L (SPARK PLAN AGGREGATION) ----------

export function emptyDailyStats(date: string): DailyStats {
  return {
    date,
    totalSales: 0,
    totalSalesReceived: 0,
    salesCount: 0,
    totalPurchases: 0,
    totalPurchasePaid: 0,
    purchaseCount: 0,
    totalExpenses: 0,
    expenseCount: 0,
    updatedAt: 0,
  };
}

export async function fetchDailyStats(date: string = getTodayISO()): Promise<DailyStats> {
  const snap = await getDoc(doc(db, 'dailyStats', date));
  if (!snap.exists()) {
    return emptyDailyStats(date);
  }
  const data = snap.data() as Partial<DailyStats>;
  const merged: DailyStats = {
    ...emptyDailyStats(date),
    ...data,
    date,
  };
  setCachedValue(`dailyStats_${date}`, merged).catch(() => {});
  return merged;
}

export async function getCachedDailyStats(date: string = getTodayISO()): Promise<DailyStats> {
  const cached = await getCachedValue<DailyStats>(`dailyStats_${date}`);
  return cached?.data ?? emptyDailyStats(date);
}

export async function fetchDailyStatsRange(
  startDate: string,
  endDate: string
): Promise<{ days: DailyStats[]; summary: DailyStats }> {
  const q = query(
    collection(db, 'dailyStats'),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date', 'desc'),
    limit(60)
  );
  const snap = await getDocs(q);
  const days = snap.docs.map((d) => ({
    ...emptyDailyStats(d.id),
    ...(d.data() as Partial<DailyStats>),
    date: d.id,
  }));

  const summary = days.reduce<DailyStats>(
    (acc, day) => ({
      date: `${startDate}..${endDate}`,
      totalSales: roundMoney(acc.totalSales + day.totalSales),
      totalSalesReceived: roundMoney(acc.totalSalesReceived + day.totalSalesReceived),
      salesCount: acc.salesCount + day.salesCount,
      totalPurchases: roundMoney(acc.totalPurchases + day.totalPurchases),
      totalPurchasePaid: roundMoney(acc.totalPurchasePaid + day.totalPurchasePaid),
      purchaseCount: acc.purchaseCount + day.purchaseCount,
      totalExpenses: roundMoney(acc.totalExpenses + day.totalExpenses),
      expenseCount: acc.expenseCount + day.expenseCount,
      updatedAt: Math.max(acc.updatedAt, day.updatedAt),
    }),
    emptyDailyStats(`${startDate}..${endDate}`)
  );

  return { days, summary };
}

// ---------- PERMANENT DELETES (NO RECYCLE BIN) ----------

export async function deletePartyPayment(entry: PartyLedgerEntry): Promise<void> {
  if (entry.type !== 'PAYMENT_RECEIVED' && entry.type !== 'PAYMENT_GIVEN') {
    throw new Error('Delete Purchase or Sell bills directly from the Purchase or Sales tab.');
  }
  const ledgerRef = doc(db, 'partyLedger', entry.id);
  const partyRef = doc(db, 'parties', entry.partyId);

  await runTransaction(db, async (tx) => {
    const [lSnap, partySnap] = await Promise.all([tx.get(ledgerRef), tx.get(partyRef)]);
    if (!lSnap.exists()) return;

    tx.delete(ledgerRef);
    if (partySnap.exists()) {
      const isReceived = entry.type === 'PAYMENT_RECEIVED';
      const amt = isReceived ? entry.credit : entry.debit;
      tx.update(partyRef, {
        balance: increment(roundMoney(-entry.balanceImpact)),
        ...(isReceived
          ? { totalReceived: increment(-amt) }
          : { totalPaid: increment(-amt) }),
        updatedAt: Date.now(),
      });
    }
  });
}

export async function deletePartyPermanently(partyId: string): Promise<void> {
  // Permanently delete all ledger entries for this party in batches (no recycle bin)
  while (true) {
    const snap = await getDocs(
      query(collection(db, 'partyLedger'), where('partyId', '==', partyId), limit(300))
    );
    if (snap.empty) break;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    if (snap.docs.length < 300) break;
  }
  await deleteDoc(doc(db, 'parties', partyId));
}

export async function deleteInventoryItem(itemId: string): Promise<void> {
  await deleteDoc(doc(db, 'inventory', itemId));
}

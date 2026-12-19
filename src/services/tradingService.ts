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
  type CollectionReference,
  type DocumentData,
  type DocumentReference,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';

import { getCachedValue, setCachedValue } from '@/services/cacheService';
import { db } from '@/services/firebase';
import type {
  Company,
  DailyExpense,
  DailyStats,
  DetailedPnlReport,
  ExpenseCategory,
  ExpenseCategorySummary,
  InventoryItem,
  Party,
  PartyBillActivityItem,
  PartyBillRecordRow,
  PartyBillRecordsReport,
  PartyBillRecordsTotals,
  PartyLedgerEntry,
  PartyType,
  PaymentMode,
  PurchaseEntry,
  SaleEntry,
  StockMovementEntry,
  StockMovementRow,
  StockPartyBreakdown,
  StockStatementItem,
  StockStatementReport,
  UnitTotals,
  UserProfile,
  WeightUnit,
} from '@/types/models';
import { getTodayISO, roundMoney, slugifyItemId } from '@/utils/formatters';

export const PAGE_SIZE = 25;
export const DEFAULT_COMPANY_ID = 'gurudatta-default';

export const DEFAULT_COMPANY: Company = {
  id: DEFAULT_COMPANY_ID,
  name: 'Gurudatta Treding Company',
  subtitle: 'Agricultural Commodities & Trading',
  address: '',
  phone: '',
  gstNumber: '',
  isDefault: true,
  createdBy: 'system',
  createdAt: 0,
  updatedAt: 0,
};

function scopedCol(companyId: string, name: string): CollectionReference<DocumentData> {
  if (!companyId || companyId === DEFAULT_COMPANY_ID) {
    return collection(db, name);
  }
  return collection(db, 'companies', companyId, name);
}

function scopedDoc(companyId: string, name: string, id: string): DocumentReference<DocumentData> {
  if (!companyId || companyId === DEFAULT_COMPANY_ID) {
    return doc(db, name, id);
  }
  return doc(db, 'companies', companyId, name, id);
}

function scopedNewDoc(companyId: string, name: string): DocumentReference<DocumentData> {
  return doc(scopedCol(companyId, name));
}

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

// ---------- COMPANIES (MULTI-COMPANY SUPPORT) ----------

export async function fetchCompanies(): Promise<Company[]> {
  const q = query(collection(db, 'companies'), orderBy('createdAt', 'asc'), limit(25));
  const snap = await getDocs(q);
  const list = snap.docs.map((d) => d.data() as Company);
  if (!list.some((c) => c.id === DEFAULT_COMPANY_ID)) {
    const now = Date.now();
    const seeded: Company = {
      ...DEFAULT_COMPANY,
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(doc(db, 'companies', DEFAULT_COMPANY_ID), seeded, { merge: true }).catch(() => {});
    list.unshift(seeded);
  }
  setCachedValue('companies_list', list).catch(() => {});
  return list;
}

export async function getCachedCompanies(): Promise<Company[]> {
  const cached = await getCachedValue<Company[]>('companies_list');
  return cached?.data && cached.data.length > 0 ? cached.data : [DEFAULT_COMPANY];
}

export async function createCompany(
  input: {
    name: string;
    subtitle?: string;
    address?: string;
    phone?: string;
    gstNumber?: string;
  },
  user: UserProfile
): Promise<Company> {
  const ref = doc(collection(db, 'companies'));
  const now = Date.now();
  const company: Company = {
    id: ref.id,
    name: input.name.trim(),
    subtitle: input.subtitle?.trim() || 'Agricultural Commodities & Trading',
    address: input.address?.trim() || '',
    phone: input.phone?.trim() || '',
    gstNumber: input.gstNumber?.trim().toUpperCase() || '',
    isDefault: false,
    createdBy: user.uid,
    createdAt: now,
    updatedAt: now,
  };
  await setDoc(ref, company);
  return company;
}

export async function updateCompany(
  companyId: string,
  updates: Partial<Pick<Company, 'name' | 'subtitle' | 'address' | 'phone' | 'gstNumber'>>
): Promise<void> {
  await setDoc(
    doc(db, 'companies', companyId),
    {
      ...updates,
      updatedAt: Date.now(),
    },
    { merge: true }
  );
}

const COMPANY_SUBCOLLECTIONS = [
  'counters',
  'inventory',
  'parties',
  'partyLedger',
  'purchases',
  'sales',
  'dailyExpenses',
  'dailyStats',
] as const;

export async function deleteCompanyPermanently(companyId: string): Promise<void> {
  if (companyId === DEFAULT_COMPANY_ID) {
    throw new Error('Default primary company cannot be deleted.');
  }
  for (const sub of COMPANY_SUBCOLLECTIONS) {
    while (true) {
      const snap = await getDocs(query(collection(db, 'companies', companyId, sub), limit(300)));
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      if (snap.docs.length < 300) break;
    }
  }
  await deleteDoc(doc(db, 'companies', companyId));
}

// ---------- PARTIES ----------

export async function createParty(
  input: {
    name: string;
    type: PartyType;
    phone: string;
    villageCity: string;
    vehicleNumber?: string;
    gstNumber?: string;
    notes?: string;
  },
  companyId: string = DEFAULT_COMPANY_ID
): Promise<Party> {
  const partyRef = scopedNewDoc(companyId, 'parties');
  const now = Date.now();
  const party: Party = {
    id: partyRef.id,
    name: input.name.trim(),
    type: input.type,
    phone: input.phone.trim(),
    villageCity: input.villageCity.trim(),
    vehicleNumber: input.vehicleNumber?.trim().toUpperCase() || '',
    gstNumber: input.gstNumber?.trim().toUpperCase() || '',
    notes: input.notes?.trim() || '',
    balance: 0,
    totalPurchases: 0,
    totalSales: 0,
    totalPaid: 0,
    totalReceived: 0,
    totalServiceDue: 0,
    createdAt: now,
    updatedAt: now,
  };
  await setDoc(partyRef, party);
  return party;
}

export async function updateParty(
  partyId: string,
  updates: Partial<
    Pick<Party, 'name' | 'type' | 'phone' | 'villageCity' | 'vehicleNumber' | 'gstNumber' | 'notes'>
  >,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<void> {
  const clean: Record<string, unknown> = { updatedAt: Date.now() };
  if (updates.name !== undefined) clean.name = updates.name.trim();
  if (updates.type !== undefined) clean.type = updates.type;
  if (updates.phone !== undefined) clean.phone = updates.phone.trim();
  if (updates.villageCity !== undefined) clean.villageCity = updates.villageCity.trim();
  if (updates.vehicleNumber !== undefined) {
    clean.vehicleNumber = updates.vehicleNumber.trim().toUpperCase();
  }
  if (updates.gstNumber !== undefined) clean.gstNumber = updates.gstNumber.trim().toUpperCase();
  if (updates.notes !== undefined) clean.notes = updates.notes.trim();

  await updateDoc(scopedDoc(companyId, 'parties', partyId), clean);
}

export async function getPartyById(
  partyId: string,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<Party | null> {
  const snap = await getDoc(scopedDoc(companyId, 'parties', partyId));
  return snap.exists() ? (snap.data() as Party) : null;
}

export async function fetchPartiesPage(
  cursor?: QueryDocumentSnapshot<DocumentData> | null,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<PageResult<Party>> {
  const constraints: QueryConstraint[] = [orderBy('name', 'asc'), limit(PAGE_SIZE)];
  if (cursor) constraints.push(startAfter(cursor));
  const snap = await getDocs(query(scopedCol(companyId, 'parties'), ...constraints));
  const items = snap.docs.map((d) => d.data() as Party);
  if (!cursor) {
    setCachedValue(`${companyId}_parties_first_page`, items).catch(() => {});
  }
  return {
    items,
    lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
    hasMore: snap.docs.length === PAGE_SIZE,
  };
}

export async function getCachedPartiesPreview(
  companyId: string = DEFAULT_COMPANY_ID
): Promise<Party[]> {
  const cached = await getCachedValue<Party[]>(`${companyId}_parties_first_page`);
  return cached?.data ?? [];
}

// ---------- INVENTORY ----------

export async function fetchInventoryList(
  companyId: string = DEFAULT_COMPANY_ID
): Promise<InventoryItem[]> {
  const q = query(scopedCol(companyId, 'inventory'), orderBy('name', 'asc'), limit(100));
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => d.data() as InventoryItem);
  setCachedValue(`${companyId}_inventory_list`, items).catch(() => {});
  return items;
}

export async function getCachedInventory(
  companyId: string = DEFAULT_COMPANY_ID
): Promise<InventoryItem[]> {
  const cached = await getCachedValue<InventoryItem[]>(`${companyId}_inventory_list`);
  return cached?.data ?? [];
}

export async function upsertInventoryItem(
  input: {
    id?: string;
    name: string;
    unit: WeightUnit;
    currentStock: number;
    lastRate: number;
    hsnCode?: string;
  },
  companyId: string = DEFAULT_COMPANY_ID
): Promise<InventoryItem> {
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
  await setDoc(scopedDoc(companyId, 'inventory', id), item, { merge: true });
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
  user: UserProfile,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<PurchaseEntry> {
  const year = input.date.slice(0, 4) || String(new Date().getFullYear());
  const itemId = input.inventoryItemId?.trim() || slugifyItemId(input.stocking, input.unit);

  const counterRef = scopedDoc(companyId, 'counters', `PUR_${year}`);
  const partyRef = scopedDoc(companyId, 'parties', input.partyId);
  const invRef = scopedDoc(companyId, 'inventory', itemId);
  const purchaseRef = scopedNewDoc(companyId, 'purchases');
  const ledgerRef = scopedNewDoc(companyId, 'partyLedger');
  const dailyStatsRef = scopedDoc(companyId, 'dailyStats', input.date);

  return runTransaction(db, async (tx) => {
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
    const balanceImpact = roundMoney(-balanceAmount);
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
  cursor?: QueryDocumentSnapshot<DocumentData> | null,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<PageResult<PurchaseEntry>> {
  const constraints: QueryConstraint[] = [
    orderBy('date', 'desc'),
    orderBy('createdAt', 'desc'),
    limit(PAGE_SIZE),
  ];
  if (cursor) constraints.push(startAfter(cursor));
  const snap = await getDocs(query(scopedCol(companyId, 'purchases'), ...constraints));
  return {
    items: snap.docs.map((d) => d.data() as PurchaseEntry),
    lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
    hasMore: snap.docs.length === PAGE_SIZE,
  };
}

export async function getPurchaseById(
  purchaseId: string,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<PurchaseEntry | null> {
  const snap = await getDoc(scopedDoc(companyId, 'purchases', purchaseId));
  return snap.exists() ? (snap.data() as PurchaseEntry) : null;
}

export async function updatePurchase(
  existing: PurchaseEntry,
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
  companyId: string = DEFAULT_COMPANY_ID
): Promise<PurchaseEntry> {
  const purchaseRef = scopedDoc(companyId, 'purchases', existing.id);
  const newItemId = input.inventoryItemId?.trim() || slugifyItemId(input.stocking, input.unit);
  const ledgerSnap = await getDocs(
    query(scopedCol(companyId, 'partyLedger'), where('referenceId', '==', existing.id), limit(5))
  );

  return runTransaction(db, async (tx) => {
    const pSnap = await tx.get(purchaseRef);
    if (!pSnap.exists()) {
      throw new Error('Purchase bill not found.');
    }
    const prev = pSnap.data() as PurchaseEntry;

    const oldPartyRef = scopedDoc(companyId, 'parties', prev.partyId);
    const newPartyRef = scopedDoc(companyId, 'parties', input.partyId);
    const oldInvRef = scopedDoc(companyId, 'inventory', prev.inventoryItemId);
    const newInvRef = scopedDoc(companyId, 'inventory', newItemId);

    const sameParty = prev.partyId === input.partyId;
    const sameInv = prev.inventoryItemId === newItemId;

    const [oldPartySnap, newPartySnap, oldInvSnap, newInvSnap] = await Promise.all([
      tx.get(oldPartyRef),
      sameParty ? Promise.resolve(null) : tx.get(newPartyRef),
      tx.get(oldInvRef),
      sameInv ? Promise.resolve(null) : tx.get(newInvRef),
    ]);

    const activeNewPartySnap = sameParty ? oldPartySnap : newPartySnap;
    if (!activeNewPartySnap || !activeNewPartySnap.exists()) {
      throw new Error('Selected party does not exist.');
    }

    const amount = roundMoney(input.weightOfLoad * input.rate);
    const otherCharges = roundMoney(input.otherCharges || 0);
    const totalAmount = roundMoney(amount + otherCharges);
    const paidAmount = roundMoney(input.paidAmount || 0);
    const balanceAmount = roundMoney(totalAmount - paidAmount);
    const newBalanceImpact = roundMoney(-balanceAmount);
    const oldBalanceImpact = roundMoney(-prev.balanceAmount);
    const vehicleNumber = input.vehicleNumber.trim().toUpperCase();
    const now = Date.now();

    const updatedDoc: PurchaseEntry = {
      ...prev,
      date: input.date,
      stocking: input.stocking.trim(),
      inventoryItemId: newItemId,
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
    };

    if (sameInv) {
      const prevStock = oldInvSnap.exists() ? Number(oldInvSnap.data().currentStock ?? 0) : 0;
      tx.set(
        newInvRef,
        {
          id: newItemId,
          name: input.stocking.trim(),
          unit: input.unit,
          currentStock: roundMoney(prevStock - prev.weightOfLoad + input.weightOfLoad),
          lastRate: roundMoney(input.rate),
          updatedAt: now,
        },
        { merge: true }
      );
    } else {
      if (oldInvSnap.exists()) {
        const oldStock = Number(oldInvSnap.data().currentStock ?? 0);
        tx.update(oldInvRef, {
          currentStock: roundMoney(oldStock - prev.weightOfLoad),
          updatedAt: now,
        });
      }
      const nextBaseStock = newInvSnap && newInvSnap.exists() ? Number(newInvSnap.data().currentStock ?? 0) : 0;
      tx.set(
        newInvRef,
        {
          id: newItemId,
          name: input.stocking.trim(),
          unit: input.unit,
          currentStock: roundMoney(nextBaseStock + input.weightOfLoad),
          lastRate: roundMoney(input.rate),
          updatedAt: now,
        },
        { merge: true }
      );
    }

    if (sameParty) {
      tx.update(newPartyRef, {
        balance: increment(roundMoney(newBalanceImpact - oldBalanceImpact)),
        totalPurchases: increment(roundMoney(totalAmount - prev.totalAmount)),
        totalPaid: increment(roundMoney(paidAmount - prev.paidAmount)),
        updatedAt: now,
      });
    } else {
      if (oldPartySnap.exists()) {
        tx.update(oldPartyRef, {
          balance: increment(roundMoney(-oldBalanceImpact)),
          totalPurchases: increment(-prev.totalAmount),
          totalPaid: increment(-prev.paidAmount),
          updatedAt: now,
        });
      }
      tx.update(newPartyRef, {
        balance: increment(newBalanceImpact),
        totalPurchases: increment(totalAmount),
        totalPaid: increment(paidAmount),
        updatedAt: now,
      });
    }

    if (prev.date === input.date) {
      tx.set(
        scopedDoc(companyId, 'dailyStats', input.date),
        {
          date: input.date,
          totalPurchases: increment(roundMoney(totalAmount - prev.totalAmount)),
          totalPurchasePaid: increment(roundMoney(paidAmount - prev.paidAmount)),
          updatedAt: now,
        },
        { merge: true }
      );
    } else {
      tx.set(
        scopedDoc(companyId, 'dailyStats', prev.date),
        {
          date: prev.date,
          totalPurchases: increment(-prev.totalAmount),
          totalPurchasePaid: increment(-prev.paidAmount),
          purchaseCount: increment(-1),
          updatedAt: now,
        },
        { merge: true }
      );
      tx.set(
        scopedDoc(companyId, 'dailyStats', input.date),
        {
          date: input.date,
          totalPurchases: increment(totalAmount),
          totalPurchasePaid: increment(paidAmount),
          purchaseCount: increment(1),
          updatedAt: now,
        },
        { merge: true }
      );
    }

    tx.set(purchaseRef, updatedDoc);

    const ledgerDesc = `Purchase: ${input.stocking.trim()} (${input.weightOfLoad} ${input.unit})`;
    if (ledgerSnap.empty) {
      const freshLedgerRef = scopedNewDoc(companyId, 'partyLedger');
      const freshLedger: PartyLedgerEntry = {
        id: freshLedgerRef.id,
        partyId: input.partyId,
        partyName: input.partyName.trim(),
        date: input.date,
        type: 'PURCHASE',
        referenceId: existing.id,
        billNumber: prev.billNumber,
        description: ledgerDesc,
        vehicleNumber,
        debit: paidAmount,
        credit: totalAmount,
        balanceImpact: newBalanceImpact,
        createdBy: prev.createdBy,
        createdAt: prev.createdAt,
      };
      tx.set(freshLedgerRef, freshLedger);
    } else {
      ledgerSnap.docs.forEach((lDoc) => {
        tx.update(lDoc.ref, {
          partyId: input.partyId,
          partyName: input.partyName.trim(),
          date: input.date,
          description: ledgerDesc,
          vehicleNumber,
          debit: paidAmount,
          credit: totalAmount,
          balanceImpact: newBalanceImpact,
        });
      });
    }

    return updatedDoc;
  });
}

export async function deletePurchase(
  purchase: PurchaseEntry,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<void> {
  const purchaseRef = scopedDoc(companyId, 'purchases', purchase.id);
  const partyRef = scopedDoc(companyId, 'parties', purchase.partyId);
  const invRef = scopedDoc(companyId, 'inventory', purchase.inventoryItemId);
  const dailyStatsRef = scopedDoc(companyId, 'dailyStats', purchase.date);

  const ledgerSnap = await getDocs(
    query(scopedCol(companyId, 'partyLedger'), where('referenceId', '==', purchase.id), limit(5))
  );

  await runTransaction(db, async (tx) => {
    const [pSnap, partySnap, invSnap] = await Promise.all([
      tx.get(purchaseRef),
      tx.get(partyRef),
      tx.get(invRef),
    ]);
    if (!pSnap.exists()) return;

    const reverseBalance = roundMoney(purchase.balanceAmount);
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
  allowNegativeStock = false,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<SaleEntry> {
  const year = input.date.slice(0, 4) || String(new Date().getFullYear());
  const counterRef = scopedDoc(companyId, 'counters', `SAL_${year}`);
  const partyRef = scopedDoc(companyId, 'parties', input.partyId);
  const invRef = scopedDoc(companyId, 'inventory', input.inventoryItemId);
  const saleRef = scopedNewDoc(companyId, 'sales');
  const ledgerRef = scopedNewDoc(companyId, 'partyLedger');
  const dailyStatsRef = scopedDoc(companyId, 'dailyStats', input.date);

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
    const balanceImpact = roundMoney(balanceAmount);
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
  cursor?: QueryDocumentSnapshot<DocumentData> | null,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<PageResult<SaleEntry>> {
  const constraints: QueryConstraint[] = [
    orderBy('date', 'desc'),
    orderBy('createdAt', 'desc'),
    limit(PAGE_SIZE),
  ];
  if (cursor) constraints.push(startAfter(cursor));
  const snap = await getDocs(query(scopedCol(companyId, 'sales'), ...constraints));
  return {
    items: snap.docs.map((d) => d.data() as SaleEntry),
    lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
    hasMore: snap.docs.length === PAGE_SIZE,
  };
}

export async function getSaleById(
  saleId: string,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<SaleEntry | null> {
  const snap = await getDoc(scopedDoc(companyId, 'sales', saleId));
  return snap.exists() ? (snap.data() as SaleEntry) : null;
}

export async function updateSale(
  existing: SaleEntry,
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
  allowNegativeStock = false,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<SaleEntry> {
  const saleRef = scopedDoc(companyId, 'sales', existing.id);
  const ledgerSnap = await getDocs(
    query(scopedCol(companyId, 'partyLedger'), where('referenceId', '==', existing.id), limit(5))
  );

  return runTransaction(db, async (tx) => {
    const sSnap = await tx.get(saleRef);
    if (!sSnap.exists()) {
      throw new Error('Sell bill not found.');
    }
    const prev = sSnap.data() as SaleEntry;

    const oldPartyRef = scopedDoc(companyId, 'parties', prev.partyId);
    const newPartyRef = scopedDoc(companyId, 'parties', input.partyId);
    const oldInvRef = scopedDoc(companyId, 'inventory', prev.inventoryItemId);
    const newInvRef = scopedDoc(companyId, 'inventory', input.inventoryItemId);

    const sameParty = prev.partyId === input.partyId;
    const sameInv = prev.inventoryItemId === input.inventoryItemId;

    const [oldPartySnap, newPartySnap, oldInvSnap, newInvSnap] = await Promise.all([
      tx.get(oldPartyRef),
      sameParty ? Promise.resolve(null) : tx.get(newPartyRef),
      tx.get(oldInvRef),
      sameInv ? Promise.resolve(null) : tx.get(newInvRef),
    ]);

    const activeNewPartySnap = sameParty ? oldPartySnap : newPartySnap;
    if (!activeNewPartySnap || !activeNewPartySnap.exists()) {
      throw new Error('Selected customer/party does not exist.');
    }

    const activeNewInvSnap = sameInv ? oldInvSnap : newInvSnap;
    if (!activeNewInvSnap || !activeNewInvSnap.exists()) {
      throw new Error('Selected inventory stock item not found.');
    }

    const newInvData = activeNewInvSnap.data() as InventoryItem;
    const currentNewStock = Number(newInvData.currentStock ?? 0);
    const availableForNewSale = sameInv
      ? roundMoney(currentNewStock + prev.weightOfLoad)
      : currentNewStock;

    if (!allowNegativeStock && availableForNewSale < input.weightOfLoad) {
      throw new InsufficientStockError(availableForNewSale, newInvData.unit);
    }

    const amount = roundMoney(input.weightOfLoad * input.rate);
    const gstPercent = roundMoney(input.gstPercent || 0);
    const gstAmount = roundMoney((amount * gstPercent) / 100);
    const totalAmount = roundMoney(amount + gstAmount);
    const receivedAmount = roundMoney(input.receivedAmount || 0);
    const balanceAmount = roundMoney(totalAmount - receivedAmount);
    const newBalanceImpact = roundMoney(balanceAmount);
    const oldBalanceImpact = roundMoney(prev.balanceAmount);
    const vehicleNumber = input.vehicleNumber.trim().toUpperCase();
    const now = Date.now();

    const updatedDoc: SaleEntry = {
      ...prev,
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
    };

    if (sameInv) {
      tx.update(newInvRef, {
        currentStock: roundMoney(availableForNewSale - input.weightOfLoad),
        hsnCode: input.hsnCode.trim(),
        updatedAt: now,
      });
    } else {
      if (oldInvSnap.exists()) {
        const oldStock = Number(oldInvSnap.data().currentStock ?? 0);
        tx.update(oldInvRef, {
          currentStock: roundMoney(oldStock + prev.weightOfLoad),
          updatedAt: now,
        });
      }
      tx.update(newInvRef, {
        currentStock: roundMoney(currentNewStock - input.weightOfLoad),
        hsnCode: input.hsnCode.trim(),
        updatedAt: now,
      });
    }

    if (sameParty) {
      tx.update(newPartyRef, {
        balance: increment(roundMoney(newBalanceImpact - oldBalanceImpact)),
        totalSales: increment(roundMoney(totalAmount - prev.totalAmount)),
        totalReceived: increment(roundMoney(receivedAmount - prev.receivedAmount)),
        updatedAt: now,
      });
    } else {
      if (oldPartySnap.exists()) {
        tx.update(oldPartyRef, {
          balance: increment(roundMoney(-oldBalanceImpact)),
          totalSales: increment(-prev.totalAmount),
          totalReceived: increment(-prev.receivedAmount),
          updatedAt: now,
        });
      }
      tx.update(newPartyRef, {
        balance: increment(newBalanceImpact),
        totalSales: increment(totalAmount),
        totalReceived: increment(receivedAmount),
        updatedAt: now,
      });
    }

    if (prev.date === input.date) {
      tx.set(
        scopedDoc(companyId, 'dailyStats', input.date),
        {
          date: input.date,
          totalSales: increment(roundMoney(totalAmount - prev.totalAmount)),
          totalSalesReceived: increment(roundMoney(receivedAmount - prev.receivedAmount)),
          updatedAt: now,
        },
        { merge: true }
      );
    } else {
      tx.set(
        scopedDoc(companyId, 'dailyStats', prev.date),
        {
          date: prev.date,
          totalSales: increment(-prev.totalAmount),
          totalSalesReceived: increment(-prev.receivedAmount),
          salesCount: increment(-1),
          updatedAt: now,
        },
        { merge: true }
      );
      tx.set(
        scopedDoc(companyId, 'dailyStats', input.date),
        {
          date: input.date,
          totalSales: increment(totalAmount),
          totalSalesReceived: increment(receivedAmount),
          salesCount: increment(1),
          updatedAt: now,
        },
        { merge: true }
      );
    }

    tx.set(saleRef, updatedDoc);

    const ledgerDesc = `Sale: ${input.particular.trim()} (${input.weightOfLoad} ${input.unit})`;
    if (ledgerSnap.empty) {
      const freshLedgerRef = scopedNewDoc(companyId, 'partyLedger');
      const freshLedger: PartyLedgerEntry = {
        id: freshLedgerRef.id,
        partyId: input.partyId,
        partyName: input.partyName.trim(),
        date: input.date,
        type: 'SALE',
        referenceId: existing.id,
        billNumber: prev.billNumber,
        description: ledgerDesc,
        vehicleNumber,
        debit: totalAmount,
        credit: receivedAmount,
        balanceImpact: newBalanceImpact,
        createdBy: prev.createdBy,
        createdAt: prev.createdAt,
      };
      tx.set(freshLedgerRef, freshLedger);
    } else {
      ledgerSnap.docs.forEach((lDoc) => {
        tx.update(lDoc.ref, {
          partyId: input.partyId,
          partyName: input.partyName.trim(),
          date: input.date,
          description: ledgerDesc,
          vehicleNumber,
          debit: totalAmount,
          credit: receivedAmount,
          balanceImpact: newBalanceImpact,
        });
      });
    }

    return updatedDoc;
  });
}

export async function deleteSale(
  sale: SaleEntry,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<void> {
  const saleRef = scopedDoc(companyId, 'sales', sale.id);
  const partyRef = scopedDoc(companyId, 'parties', sale.partyId);
  const invRef = scopedDoc(companyId, 'inventory', sale.inventoryItemId);
  const dailyStatsRef = scopedDoc(companyId, 'dailyStats', sale.date);

  const ledgerSnap = await getDocs(
    query(scopedCol(companyId, 'partyLedger'), where('referenceId', '==', sale.id), limit(5))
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

// ---------- PARTY LEDGER & PAYMENTS (JAMA / ADVANCE / WORK-FREIGHT BILL) ----------

type PartyManualDirection = 'PAYMENT_RECEIVED' | 'PAYMENT_GIVEN' | 'SERVICE_DUE';

function computeManualEntryMetrics(direction: PartyManualDirection, amount: number) {
  const cleanAmt = roundMoney(amount);
  if (direction === 'PAYMENT_RECEIVED') {
    return { debit: 0, credit: cleanAmt, balanceImpact: -cleanAmt, totalField: 'totalReceived' as const, amt: cleanAmt };
  }
  if (direction === 'SERVICE_DUE') {
    return { debit: 0, credit: cleanAmt, balanceImpact: -cleanAmt, totalField: 'totalServiceDue' as const, amt: cleanAmt };
  }
  return { debit: cleanAmt, credit: 0, balanceImpact: cleanAmt, totalField: 'totalPaid' as const, amt: cleanAmt };
}

export async function recordPartyPayment(
  input: {
    partyId: string;
    partyName: string;
    date: string;
    direction: PartyManualDirection;
    amount: number;
    paymentMode: PaymentMode;
    vehicleNumber?: string;
    description: string;
  },
  user: UserProfile,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<PartyLedgerEntry> {
  const partyRef = scopedDoc(companyId, 'parties', input.partyId);
  const ledgerRef = scopedNewDoc(companyId, 'partyLedger');

  return runTransaction(db, async (tx) => {
    const partySnap = await tx.get(partyRef);
    if (!partySnap.exists()) {
      throw new Error('Party not found.');
    }

    const metrics = computeManualEntryMetrics(input.direction, input.amount);
    const now = Date.now();
    const vehicleNumber = input.vehicleNumber?.trim().toUpperCase() || '';

    const entry: PartyLedgerEntry = {
      id: ledgerRef.id,
      partyId: input.partyId,
      partyName: input.partyName,
      date: input.date,
      type: input.direction,
      description: input.description.trim(),
      ...(vehicleNumber ? { vehicleNumber } : {}),
      debit: metrics.debit,
      credit: metrics.credit,
      balanceImpact: metrics.balanceImpact,
      paymentMode: input.paymentMode,
      createdBy: user.uid,
      createdAt: now,
    };

    tx.set(ledgerRef, entry);
    tx.update(partyRef, {
      balance: increment(metrics.balanceImpact),
      [metrics.totalField]: increment(metrics.amt),
      updatedAt: now,
    });

    return entry;
  });
}

export async function updatePartyPayment(
  existing: PartyLedgerEntry,
  input: {
    date: string;
    direction: PartyManualDirection;
    amount: number;
    paymentMode: PaymentMode;
    vehicleNumber?: string;
    description: string;
  },
  companyId: string = DEFAULT_COMPANY_ID
): Promise<PartyLedgerEntry> {
  if (
    existing.type !== 'PAYMENT_RECEIVED' &&
    existing.type !== 'PAYMENT_GIVEN' &&
    existing.type !== 'SERVICE_DUE'
  ) {
    throw new Error('Edit Purchase or Sell bills directly from the Purchase or Sales tab.');
  }

  const ledgerRef = scopedDoc(companyId, 'partyLedger', existing.id);
  const partyRef = scopedDoc(companyId, 'parties', existing.partyId);

  return runTransaction(db, async (tx) => {
    const [lSnap, partySnap] = await Promise.all([tx.get(ledgerRef), tx.get(partyRef)]);
    if (!lSnap.exists()) {
      throw new Error('Ledger entry not found.');
    }
    const prev = lSnap.data() as PartyLedgerEntry;
    const prevDir = prev.type as PartyManualDirection;
    const prevAmt = prevDir === 'PAYMENT_GIVEN' ? prev.debit : prev.credit;
    const prevMetrics = computeManualEntryMetrics(prevDir, prevAmt);
    const nextMetrics = computeManualEntryMetrics(input.direction, input.amount);
    const now = Date.now();
    const vehicleNumber = input.vehicleNumber?.trim().toUpperCase() || '';

    const updated: PartyLedgerEntry = {
      ...prev,
      date: input.date,
      type: input.direction,
      description: input.description.trim(),
      vehicleNumber,
      debit: nextMetrics.debit,
      credit: nextMetrics.credit,
      balanceImpact: nextMetrics.balanceImpact,
      paymentMode: input.paymentMode,
    };

    tx.set(ledgerRef, updated);

    if (partySnap.exists()) {
      const partyUpdates: Record<string, unknown> = {
        balance: increment(roundMoney(nextMetrics.balanceImpact - prev.balanceImpact)),
        updatedAt: now,
      };
      if (prevMetrics.totalField === nextMetrics.totalField) {
        partyUpdates[nextMetrics.totalField] = increment(roundMoney(nextMetrics.amt - prevMetrics.amt));
      } else {
        partyUpdates[prevMetrics.totalField] = increment(-prevMetrics.amt);
        partyUpdates[nextMetrics.totalField] = increment(nextMetrics.amt);
      }
      tx.update(partyRef, partyUpdates);
    }

    return updated;
  });
}

export async function fetchPartyLedgerPage(
  partyId: string,
  cursor?: QueryDocumentSnapshot<DocumentData> | null,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<PageResult<PartyLedgerEntry>> {
  const constraints: QueryConstraint[] = [
    where('partyId', '==', partyId),
    orderBy('date', 'desc'),
    orderBy('createdAt', 'desc'),
    limit(PAGE_SIZE),
  ];
  if (cursor) constraints.push(startAfter(cursor));
  const snap = await getDocs(query(scopedCol(companyId, 'partyLedger'), ...constraints));
  return {
    items: snap.docs.map((d) => d.data() as PartyLedgerEntry),
    lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
    hasMore: snap.docs.length === PAGE_SIZE,
  };
}

export async function fetchPartyLedgerRange(
  partyId: string,
  startDate: string,
  endDate: string,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<PartyLedgerEntry[]> {
  const q = query(
    scopedCol(companyId, 'partyLedger'),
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
    vehicleNumber?: string;
    partyName?: string;
  },
  user: UserProfile,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<DailyExpense> {
  const expenseRef = scopedNewDoc(companyId, 'dailyExpenses');
  const dailyStatsRef = scopedDoc(companyId, 'dailyStats', input.date);
  const now = Date.now();
  const amount = roundMoney(input.amount);
  const vehicleNumber = input.vehicleNumber?.trim().toUpperCase() || '';
  const partyName = input.partyName?.trim() || '';

  const expense: DailyExpense = {
    id: expenseRef.id,
    date: input.date,
    category: input.category,
    description: input.description.trim(),
    amount,
    paymentMode: input.paymentMode,
    ...(vehicleNumber ? { vehicleNumber } : {}),
    ...(partyName ? { partyName } : {}),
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

export async function updateExpense(
  existing: DailyExpense,
  input: {
    date: string;
    category: ExpenseCategory;
    description: string;
    amount: number;
    paymentMode: PaymentMode;
    vehicleNumber?: string;
    partyName?: string;
  },
  companyId: string = DEFAULT_COMPANY_ID
): Promise<DailyExpense> {
  const expenseRef = scopedDoc(companyId, 'dailyExpenses', existing.id);
  const now = Date.now();
  const nextAmount = roundMoney(input.amount);
  const vehicleNumber = input.vehicleNumber?.trim().toUpperCase() || '';
  const partyName = input.partyName?.trim() || '';

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(expenseRef);
    if (!snap.exists()) {
      throw new Error('Expense entry not found.');
    }
    const prev = snap.data() as DailyExpense;

    const updated: DailyExpense = {
      ...prev,
      date: input.date,
      category: input.category,
      description: input.description.trim(),
      amount: nextAmount,
      paymentMode: input.paymentMode,
      vehicleNumber,
      partyName,
      updatedAt: now,
    };

    tx.set(expenseRef, updated);

    if (prev.date === input.date) {
      tx.set(
        scopedDoc(companyId, 'dailyStats', input.date),
        {
          date: input.date,
          totalExpenses: increment(roundMoney(nextAmount - prev.amount)),
          updatedAt: now,
        },
        { merge: true }
      );
    } else {
      tx.set(
        scopedDoc(companyId, 'dailyStats', prev.date),
        {
          date: prev.date,
          totalExpenses: increment(-prev.amount),
          expenseCount: increment(-1),
          updatedAt: now,
        },
        { merge: true }
      );
      tx.set(
        scopedDoc(companyId, 'dailyStats', input.date),
        {
          date: input.date,
          totalExpenses: increment(nextAmount),
          expenseCount: increment(1),
          updatedAt: now,
        },
        { merge: true }
      );
    }

    return updated;
  });
}

export async function fetchExpensesPage(
  cursor?: QueryDocumentSnapshot<DocumentData> | null,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<PageResult<DailyExpense>> {
  const constraints: QueryConstraint[] = [
    orderBy('date', 'desc'),
    orderBy('createdAt', 'desc'),
    limit(PAGE_SIZE),
  ];
  if (cursor) constraints.push(startAfter(cursor));
  const snap = await getDocs(query(scopedCol(companyId, 'dailyExpenses'), ...constraints));
  return {
    items: snap.docs.map((d) => d.data() as DailyExpense),
    lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
    hasMore: snap.docs.length === PAGE_SIZE,
  };
}

export async function deleteExpense(
  expense: DailyExpense,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<void> {
  const expenseRef = scopedDoc(companyId, 'dailyExpenses', expense.id);
  const dailyStatsRef = scopedDoc(companyId, 'dailyStats', expense.date);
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

// ---------- DAILY STATS, DETAILED P&L & STOCK STATEMENT ----------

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

export async function fetchDailyStats(
  date: string = getTodayISO(),
  companyId: string = DEFAULT_COMPANY_ID
): Promise<DailyStats> {
  const snap = await getDoc(scopedDoc(companyId, 'dailyStats', date));
  if (!snap.exists()) {
    return emptyDailyStats(date);
  }
  const data = snap.data() as Partial<DailyStats>;
  const merged: DailyStats = {
    ...emptyDailyStats(date),
    ...data,
    date,
  };
  setCachedValue(`${companyId}_dailyStats_${date}`, merged).catch(() => {});
  return merged;
}

export async function getCachedDailyStats(
  date: string = getTodayISO(),
  companyId: string = DEFAULT_COMPANY_ID
): Promise<DailyStats> {
  const cached = await getCachedValue<DailyStats>(`${companyId}_dailyStats_${date}`);
  return cached?.data ?? emptyDailyStats(date);
}

export async function fetchDailyStatsRange(
  startDate: string,
  endDate: string,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<{ days: DailyStats[]; summary: DailyStats }> {
  const q = query(
    scopedCol(companyId, 'dailyStats'),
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

export async function fetchDetailedPnlReport(
  startDate: string,
  endDate: string,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<DetailedPnlReport> {
  const isSingleDay = startDate === endDate;

  const purchaseQ = query(
    scopedCol(companyId, 'purchases'),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date', 'desc'),
    limit(250)
  );
  const saleQ = query(
    scopedCol(companyId, 'sales'),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date', 'desc'),
    limit(250)
  );
  const expenseQ = query(
    scopedCol(companyId, 'dailyExpenses'),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date', 'desc'),
    limit(250)
  );

  const [statsResult, purSnap, salSnap, expSnap, inventory] = await Promise.all([
    isSingleDay
      ? fetchDailyStats(startDate, companyId).then((day) => ({
          days: [] as DailyStats[],
          summary: day,
        }))
      : fetchDailyStatsRange(startDate, endDate, companyId),
    getDocs(purchaseQ),
    getDocs(saleQ),
    getDocs(expenseQ),
    fetchInventoryList(companyId),
  ]);

  const sortDesc = <T extends { date: string; createdAt: number }>(rows: T[]) =>
    rows.sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : b.date.localeCompare(a.date)));

  const purchases = sortDesc(purSnap.docs.map((d) => d.data() as PurchaseEntry));
  const sales = sortDesc(salSnap.docs.map((d) => d.data() as SaleEntry));
  const expenses = sortDesc(expSnap.docs.map((d) => d.data() as DailyExpense));

  const purchasedByUnit: UnitTotals = { Quintal: 0, Ton: 0, Kg: 0 };
  const soldByUnit: UnitTotals = { Quintal: 0, Ton: 0, Kg: 0 };

  let totalPurchaseOtherCharges = 0;
  let totalPurchaseBalanceDue = 0;
  let totalSaleGstAmount = 0;
  let totalSaleBalanceDue = 0;

  const stockMap = new Map<string, StockMovementRow>();

  for (const inv of inventory) {
    stockMap.set(inv.id, {
      itemId: inv.id,
      itemName: inv.name,
      unit: inv.unit,
      purchasedQty: 0,
      purchasedAmount: 0,
      purchaseBillsCount: 0,
      soldQty: 0,
      soldAmount: 0,
      salesBillsCount: 0,
      periodNetQty: 0,
      remainingStock: roundMoney(inv.currentStock),
      shortageQty: inv.currentStock < 0 ? roundMoney(Math.abs(inv.currentStock)) : 0,
      isLowOrOutOfStock: inv.currentStock <= 5,
    });
  }

  for (const p of purchases) {
    purchasedByUnit[p.unit] = roundMoney((purchasedByUnit[p.unit] ?? 0) + p.weightOfLoad);
    totalPurchaseOtherCharges = roundMoney(totalPurchaseOtherCharges + (p.otherCharges || 0));
    totalPurchaseBalanceDue = roundMoney(totalPurchaseBalanceDue + (p.balanceAmount || 0));

    const key = p.inventoryItemId || slugifyItemId(p.stocking, p.unit);
    const existing = stockMap.get(key) ?? {
      itemId: key,
      itemName: p.stocking,
      unit: p.unit,
      purchasedQty: 0,
      purchasedAmount: 0,
      purchaseBillsCount: 0,
      soldQty: 0,
      soldAmount: 0,
      salesBillsCount: 0,
      periodNetQty: 0,
      remainingStock: 0,
      shortageQty: 0,
      isLowOrOutOfStock: true,
    };
    existing.purchasedQty = roundMoney(existing.purchasedQty + p.weightOfLoad);
    existing.purchasedAmount = roundMoney(existing.purchasedAmount + p.totalAmount);
    existing.purchaseBillsCount += 1;
    stockMap.set(key, existing);
  }

  for (const s of sales) {
    soldByUnit[s.unit] = roundMoney((soldByUnit[s.unit] ?? 0) + s.weightOfLoad);
    totalSaleGstAmount = roundMoney(totalSaleGstAmount + (s.gstAmount || 0));
    totalSaleBalanceDue = roundMoney(totalSaleBalanceDue + (s.balanceAmount || 0));

    const key = s.inventoryItemId || slugifyItemId(s.particular, s.unit);
    const existing = stockMap.get(key) ?? {
      itemId: key,
      itemName: s.particular,
      unit: s.unit,
      purchasedQty: 0,
      purchasedAmount: 0,
      purchaseBillsCount: 0,
      soldQty: 0,
      soldAmount: 0,
      salesBillsCount: 0,
      periodNetQty: 0,
      remainingStock: 0,
      shortageQty: 0,
      isLowOrOutOfStock: true,
    };
    existing.soldQty = roundMoney(existing.soldQty + s.weightOfLoad);
    existing.soldAmount = roundMoney(existing.soldAmount + s.totalAmount);
    existing.salesBillsCount += 1;
    stockMap.set(key, existing);
  }

  const stockSummary = Array.from(stockMap.values())
    .map((row) => ({
      ...row,
      periodNetQty: roundMoney(row.purchasedQty - row.soldQty),
    }))
    .sort((a, b) => {
      const aActive = a.purchasedQty + a.soldQty > 0 ? 1 : 0;
      const bActive = b.purchasedQty + b.soldQty > 0 ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      return a.itemName.localeCompare(b.itemName);
    });

  const expCatMap = new Map<ExpenseCategory, ExpenseCategorySummary>();
  for (const e of expenses) {
    const prev = expCatMap.get(e.category) ?? {
      category: e.category,
      count: 0,
      totalAmount: 0,
    };
    prev.count += 1;
    prev.totalAmount = roundMoney(prev.totalAmount + e.amount);
    expCatMap.set(e.category, prev);
  }
  const expensesByCategory = Array.from(expCatMap.values()).sort(
    (a, b) => b.totalAmount - a.totalAmount
  );

  return {
    startDate,
    endDate,
    stats: statsResult.summary,
    days: statsResult.days,
    purchases,
    sales,
    expenses,
    purchasedByUnit,
    soldByUnit,
    stockSummary,
    expensesByCategory,
    totalPurchaseOtherCharges,
    totalPurchaseBalanceDue,
    totalSaleGstAmount,
    totalSaleBalanceDue,
  };
}

export async function fetchStockStatementReport(
  startDate: string,
  endDate: string,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<StockStatementReport> {
  const purchaseQ = query(
    scopedCol(companyId, 'purchases'),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date', 'desc'),
    limit(250)
  );
  const saleQ = query(
    scopedCol(companyId, 'sales'),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date', 'desc'),
    limit(250)
  );

  const [purSnap, salSnap, inventory] = await Promise.all([
    getDocs(purchaseQ),
    getDocs(saleQ),
    fetchInventoryList(companyId),
  ]);

  const purchases = purSnap.docs.map((d) => d.data() as PurchaseEntry);
  const sales = salSnap.docs.map((d) => d.data() as SaleEntry);

  const purchasedByUnit: UnitTotals = { Quintal: 0, Ton: 0, Kg: 0 };
  const soldByUnit: UnitTotals = { Quintal: 0, Ton: 0, Kg: 0 };

  interface MutableStockItem extends StockStatementItem {
    supplierMap: Map<string, StockPartyBreakdown>;
    buyerMap: Map<string, StockPartyBreakdown>;
  }

  const itemMap = new Map<string, MutableStockItem>();
  for (const inv of inventory) {
    itemMap.set(inv.id, {
      itemId: inv.id,
      itemName: inv.name,
      unit: inv.unit,
      purchasedQty: 0,
      purchasedAmount: 0,
      soldQty: 0,
      soldAmount: 0,
      periodNetQty: 0,
      remainingStock: roundMoney(inv.currentStock),
      shortageQty: inv.currentStock < 0 ? roundMoney(Math.abs(inv.currentStock)) : 0,
      isLowOrOutOfStock: inv.currentStock <= 5,
      suppliers: [],
      buyers: [],
      supplierMap: new Map(),
      buyerMap: new Map(),
    });
  }

  const movements: StockMovementEntry[] = [];

  for (const p of purchases) {
    purchasedByUnit[p.unit] = roundMoney((purchasedByUnit[p.unit] ?? 0) + p.weightOfLoad);
    const key = p.inventoryItemId || slugifyItemId(p.stocking, p.unit);
    let entry = itemMap.get(key);
    if (!entry) {
      entry = {
        itemId: key,
        itemName: p.stocking,
        unit: p.unit,
        purchasedQty: 0,
        purchasedAmount: 0,
        soldQty: 0,
        soldAmount: 0,
        periodNetQty: 0,
        remainingStock: 0,
        shortageQty: 0,
        isLowOrOutOfStock: true,
        suppliers: [],
        buyers: [],
        supplierMap: new Map(),
        buyerMap: new Map(),
      };
      itemMap.set(key, entry);
    }

    entry.purchasedQty = roundMoney(entry.purchasedQty + p.weightOfLoad);
    entry.purchasedAmount = roundMoney(entry.purchasedAmount + p.totalAmount);

    const sup = entry.supplierMap.get(p.partyId) ?? {
      partyId: p.partyId,
      partyName: p.partyName,
      billsCount: 0,
      totalQty: 0,
      totalAmount: 0,
      vehicles: [],
    };
    sup.billsCount += 1;
    sup.totalQty = roundMoney(sup.totalQty + p.weightOfLoad);
    sup.totalAmount = roundMoney(sup.totalAmount + p.totalAmount);
    if (p.vehicleNumber && !sup.vehicles.includes(p.vehicleNumber)) {
      sup.vehicles.push(p.vehicleNumber);
    }
    entry.supplierMap.set(p.partyId, sup);

    movements.push({
      id: `pur_${p.id}`,
      date: p.date,
      kind: 'INWARD',
      billNumber: p.billNumber,
      partyName: p.partyName,
      itemName: p.stocking,
      vehicleNumber: p.vehicleNumber,
      qty: p.weightOfLoad,
      unit: p.unit,
      rate: p.rate,
      totalAmount: p.totalAmount,
      createdAt: p.createdAt,
    });
  }

  for (const s of sales) {
    soldByUnit[s.unit] = roundMoney((soldByUnit[s.unit] ?? 0) + s.weightOfLoad);
    const key = s.inventoryItemId || slugifyItemId(s.particular, s.unit);
    let entry = itemMap.get(key);
    if (!entry) {
      entry = {
        itemId: key,
        itemName: s.particular,
        unit: s.unit,
        purchasedQty: 0,
        purchasedAmount: 0,
        soldQty: 0,
        soldAmount: 0,
        periodNetQty: 0,
        remainingStock: 0,
        shortageQty: 0,
        isLowOrOutOfStock: true,
        suppliers: [],
        buyers: [],
        supplierMap: new Map(),
        buyerMap: new Map(),
      };
      itemMap.set(key, entry);
    }

    entry.soldQty = roundMoney(entry.soldQty + s.weightOfLoad);
    entry.soldAmount = roundMoney(entry.soldAmount + s.totalAmount);

    const buy = entry.buyerMap.get(s.partyId) ?? {
      partyId: s.partyId,
      partyName: s.partyName,
      billsCount: 0,
      totalQty: 0,
      totalAmount: 0,
      vehicles: [],
    };
    buy.billsCount += 1;
    buy.totalQty = roundMoney(buy.totalQty + s.weightOfLoad);
    buy.totalAmount = roundMoney(buy.totalAmount + s.totalAmount);
    if (s.vehicleNumber && !buy.vehicles.includes(s.vehicleNumber)) {
      buy.vehicles.push(s.vehicleNumber);
    }
    entry.buyerMap.set(s.partyId, buy);

    movements.push({
      id: `sal_${s.id}`,
      date: s.date,
      kind: 'OUTWARD',
      billNumber: s.billNumber,
      partyName: s.partyName,
      itemName: s.particular,
      vehicleNumber: s.vehicleNumber,
      qty: s.weightOfLoad,
      unit: s.unit,
      rate: s.rate,
      totalAmount: s.totalAmount,
      createdAt: s.createdAt,
    });
  }

  const items: StockStatementItem[] = Array.from(itemMap.values())
    .map(({ supplierMap, buyerMap, ...rest }) => ({
      ...rest,
      periodNetQty: roundMoney(rest.purchasedQty - rest.soldQty),
      suppliers: Array.from(supplierMap.values()).sort((a, b) => b.totalQty - a.totalQty),
      buyers: Array.from(buyerMap.values()).sort((a, b) => b.totalQty - a.totalQty),
    }))
    .sort((a, b) => {
      const aActive = a.purchasedQty + a.soldQty > 0 ? 1 : 0;
      const bActive = b.purchasedQty + b.soldQty > 0 ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      return a.itemName.localeCompare(b.itemName);
    });

  movements.sort((a, b) =>
    a.date === b.date ? b.createdAt - a.createdAt : b.date.localeCompare(a.date)
  );

  return {
    startDate,
    endDate,
    purchasedByUnit,
    soldByUnit,
    totalPurchaseCount: purchases.length,
    totalSalesCount: sales.length,
    items,
    movements,
  };
}

export async function fetchPartyBillRecordsReport(
  startDate: string,
  endDate: string,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<PartyBillRecordsReport> {
  const partiesQ = query(scopedCol(companyId, 'parties'), orderBy('name', 'asc'), limit(150));
  const purchaseQ = query(
    scopedCol(companyId, 'purchases'),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date', 'desc'),
    limit(250)
  );
  const saleQ = query(
    scopedCol(companyId, 'sales'),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date', 'desc'),
    limit(250)
  );
  const ledgerQ = query(
    scopedCol(companyId, 'partyLedger'),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date', 'desc'),
    limit(300)
  );

  const [partySnap, purSnap, salSnap, ledgerSnap] = await Promise.all([
    getDocs(partiesQ),
    getDocs(purchaseQ),
    getDocs(saleQ),
    getDocs(ledgerQ),
  ]);

  const parties = partySnap.docs.map((d) => d.data() as Party);
  const purchases = purSnap.docs.map((d) => d.data() as PurchaseEntry);
  const sales = salSnap.docs.map((d) => d.data() as SaleEntry);
  const ledgerEntries = ledgerSnap.docs.map((d) => d.data() as PartyLedgerEntry);

  interface MutablePartyRecord extends PartyBillRecordRow {
    stockMap: Map<string, { boughtQty: number; soldQty: number; unit: WeightUnit; name: string }>;
  }

  const map = new Map<string, MutablePartyRecord>();

  const ensureParty = (
    partyId: string,
    fallbackName: string,
    fallbackType: PartyType = 'Both'
  ): MutablePartyRecord => {
    const existing = map.get(partyId);
    if (existing) return existing;
    const created: MutablePartyRecord = {
      partyId,
      partyName: fallbackName,
      partyType: fallbackType,
      phone: '',
      villageCity: '',
      vehicleNumber: '',
      lastDate: '',
      currentBalance: 0,
      yetToReceive: 0,
      yetToSettlePayable: 0,
      periodSalesAmount: 0,
      periodSalesReceived: 0,
      periodSalesCount: 0,
      periodPurchaseAmount: 0,
      periodPurchasePaid: 0,
      periodPurchaseCount: 0,
      periodAdvanceGiven: 0,
      periodJamaReceived: 0,
      periodServiceDue: 0,
      stockSummaryLines: [],
      activities: [],
      hasPeriodActivity: false,
      stockMap: new Map(),
    };
    map.set(partyId, created);
    return created;
  };

  for (const p of parties) {
    const row = ensureParty(p.id, p.name, p.type);
    row.partyName = p.name;
    row.partyType = p.type;
    row.phone = p.phone;
    row.villageCity = p.villageCity;
    row.vehicleNumber = p.vehicleNumber || '';
    row.currentBalance = roundMoney(p.balance || 0);
    row.yetToReceive = p.balance > 0 ? roundMoney(p.balance) : 0;
    row.yetToSettlePayable = p.balance < 0 ? roundMoney(Math.abs(p.balance)) : 0;
  }

  const trackDate = (row: MutablePartyRecord, dt: string) => {
    if (!row.lastDate || dt > row.lastDate) row.lastDate = dt;
  };

  for (const s of sales) {
    const row = ensureParty(s.partyId, s.partyName, 'Customer');
    row.hasPeriodActivity = true;
    trackDate(row, s.date);
    row.periodSalesAmount = roundMoney(row.periodSalesAmount + s.totalAmount);
    row.periodSalesReceived = roundMoney(row.periodSalesReceived + s.receivedAmount);
    row.periodSalesCount += 1;

    const skKey = `${s.particular.trim().toLowerCase()}_${s.unit}`;
    const sk = row.stockMap.get(skKey) ?? {
      boughtQty: 0,
      soldQty: 0,
      unit: s.unit,
      name: s.particular.trim(),
    };
    sk.soldQty = roundMoney(sk.soldQty + s.weightOfLoad);
    row.stockMap.set(skKey, sk);

    const item: PartyBillActivityItem = {
      id: `sal_${s.id}`,
      date: s.date,
      kind: 'SALE',
      billNumber: s.billNumber,
      title: `Sold ${s.particular} (${s.vehicleNumber})`,
      stockInfo: `${s.weightOfLoad} ${s.unit} @ ₹${s.rate}`,
      amount: s.totalAmount,
      paidOrReceived: s.receivedAmount,
    };
    row.activities.push(item);
  }

  for (const p of purchases) {
    const row = ensureParty(p.partyId, p.partyName, 'Supplier');
    row.hasPeriodActivity = true;
    trackDate(row, p.date);
    row.periodPurchaseAmount = roundMoney(row.periodPurchaseAmount + p.totalAmount);
    row.periodPurchasePaid = roundMoney(row.periodPurchasePaid + p.paidAmount);
    row.periodPurchaseCount += 1;

    const skKey = `${p.stocking.trim().toLowerCase()}_${p.unit}`;
    const sk = row.stockMap.get(skKey) ?? {
      boughtQty: 0,
      soldQty: 0,
      unit: p.unit,
      name: p.stocking.trim(),
    };
    sk.boughtQty = roundMoney(sk.boughtQty + p.weightOfLoad);
    row.stockMap.set(skKey, sk);

    const item: PartyBillActivityItem = {
      id: `pur_${p.id}`,
      date: p.date,
      kind: 'PURCHASE',
      billNumber: p.billNumber,
      title: `Purchased ${p.stocking} (${p.vehicleNumber})`,
      stockInfo: `${p.weightOfLoad} ${p.unit} @ ₹${p.rate}`,
      amount: p.totalAmount,
      paidOrReceived: p.paidAmount,
    };
    row.activities.push(item);
  }

  for (const l of ledgerEntries) {
    if (
      l.type !== 'PAYMENT_GIVEN' &&
      l.type !== 'PAYMENT_RECEIVED' &&
      l.type !== 'SERVICE_DUE'
    ) {
      continue;
    }
    const row = ensureParty(l.partyId, l.partyName);
    row.hasPeriodActivity = true;
    trackDate(row, l.date);
    if (l.type === 'PAYMENT_GIVEN') {
      row.periodAdvanceGiven = roundMoney(row.periodAdvanceGiven + l.debit);
      row.activities.push({
        id: `led_${l.id}`,
        date: l.date,
        kind: 'ADVANCE_GIVEN',
        title: l.description || 'Advance / Salary / Payment Given',
        stockInfo: l.vehicleNumber ? `Vehicle: ${l.vehicleNumber}` : undefined,
        amount: l.debit,
        paidOrReceived: l.debit,
        paymentMode: l.paymentMode,
      });
    } else if (l.type === 'SERVICE_DUE') {
      row.periodServiceDue = roundMoney(row.periodServiceDue + l.credit);
      row.activities.push({
        id: `led_${l.id}`,
        date: l.date,
        kind: 'SERVICE_DUE',
        title: l.description || 'Labour / Driver / Freight Bill Due',
        stockInfo: l.vehicleNumber ? `Vehicle: ${l.vehicleNumber}` : undefined,
        amount: l.credit,
        paidOrReceived: 0,
        paymentMode: l.paymentMode,
      });
    } else {
      row.periodJamaReceived = roundMoney(row.periodJamaReceived + l.credit);
      row.activities.push({
        id: `led_${l.id}`,
        date: l.date,
        kind: 'JAMA_RECEIVED',
        title: l.description || 'Payment Received (Jama)',
        stockInfo: l.vehicleNumber ? `Vehicle: ${l.vehicleNumber}` : undefined,
        amount: l.credit,
        paidOrReceived: l.credit,
        paymentMode: l.paymentMode,
      });
    }
  }

  const rows: PartyBillRecordRow[] = Array.from(map.values())
    .map(({ stockMap, ...rest }) => {
      const stockSummaryLines = Array.from(stockMap.values()).map((s) => {
        const parts: string[] = [];
        if (s.soldQty > 0) parts.push(`Sold ${s.soldQty} ${s.unit}`);
        if (s.boughtQty > 0) parts.push(`Bought ${s.boughtQty} ${s.unit}`);
        return `${s.name}: ${parts.join(' • ')}`;
      });
      const activities = [...rest.activities].sort((a, b) =>
        b.date.localeCompare(a.date)
      );
      return {
        ...rest,
        stockSummaryLines,
        activities,
      };
    })
    .sort((a, b) => {
      if (a.hasPeriodActivity !== b.hasPeriodActivity) {
        return a.hasPeriodActivity ? -1 : 1;
      }
      const absA = Math.abs(a.currentBalance);
      const absB = Math.abs(b.currentBalance);
      if (absA !== absB) return absB - absA;
      return a.partyName.localeCompare(b.partyName);
    });

  const totals = rows.reduce<PartyBillRecordsTotals>(
    (acc, r) => {
      acc.uniquePartiesCount += 1;
      if (r.hasPeriodActivity) acc.activePartiesCount += 1;
      if (r.currentBalance > 0) acc.receivablePartiesCount += 1;
      else if (r.currentBalance < 0) acc.payablePartiesCount += 1;
      else acc.settledPartiesCount += 1;

      acc.totalYetToReceive = roundMoney(acc.totalYetToReceive + r.yetToReceive);
      acc.totalYetToSettlePayable = roundMoney(acc.totalYetToSettlePayable + r.yetToSettlePayable);
      acc.periodTotalSales = roundMoney(acc.periodTotalSales + r.periodSalesAmount);
      acc.periodTotalSalesReceived = roundMoney(acc.periodTotalSalesReceived + r.periodSalesReceived);
      acc.periodTotalPurchases = roundMoney(acc.periodTotalPurchases + r.periodPurchaseAmount);
      acc.periodTotalPurchasePaid = roundMoney(acc.periodTotalPurchasePaid + r.periodPurchasePaid);
      acc.periodTotalAdvanceGiven = roundMoney(acc.periodTotalAdvanceGiven + r.periodAdvanceGiven);
      acc.periodTotalJamaReceived = roundMoney(acc.periodTotalJamaReceived + r.periodJamaReceived);
      acc.periodTotalServiceDue = roundMoney(acc.periodTotalServiceDue + r.periodServiceDue);
      return acc;
    },
    {
      uniquePartiesCount: 0,
      activePartiesCount: 0,
      receivablePartiesCount: 0,
      payablePartiesCount: 0,
      settledPartiesCount: 0,
      totalYetToReceive: 0,
      totalYetToSettlePayable: 0,
      netHisaabBalance: 0,
      periodTotalSales: 0,
      periodTotalSalesReceived: 0,
      periodTotalPurchases: 0,
      periodTotalPurchasePaid: 0,
      periodTotalAdvanceGiven: 0,
      periodTotalJamaReceived: 0,
      periodTotalServiceDue: 0,
    }
  );
  totals.netHisaabBalance = roundMoney(totals.totalYetToReceive - totals.totalYetToSettlePayable);

  return {
    startDate,
    endDate,
    rows,
    totals,
  };
}

// ---------- PERMANENT DELETES (NO RECYCLE BIN) ----------

export async function deletePartyPayment(
  entry: PartyLedgerEntry,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<void> {
  if (
    entry.type !== 'PAYMENT_RECEIVED' &&
    entry.type !== 'PAYMENT_GIVEN' &&
    entry.type !== 'SERVICE_DUE'
  ) {
    throw new Error('Delete Purchase or Sell bills directly from the Purchase or Sales tab.');
  }
  const ledgerRef = scopedDoc(companyId, 'partyLedger', entry.id);
  const partyRef = scopedDoc(companyId, 'parties', entry.partyId);

  await runTransaction(db, async (tx) => {
    const [lSnap, partySnap] = await Promise.all([tx.get(ledgerRef), tx.get(partyRef)]);
    if (!lSnap.exists()) return;

    tx.delete(ledgerRef);
    if (partySnap.exists()) {
      const prevDir = entry.type as PartyManualDirection;
      const amt = prevDir === 'PAYMENT_GIVEN' ? entry.debit : entry.credit;
      const metrics = computeManualEntryMetrics(prevDir, amt);
      tx.update(partyRef, {
        balance: increment(roundMoney(-entry.balanceImpact)),
        [metrics.totalField]: increment(-metrics.amt),
        updatedAt: Date.now(),
      });
    }
  });
}

export async function deletePartyPermanently(
  partyId: string,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<void> {
  while (true) {
    const snap = await getDocs(
      query(scopedCol(companyId, 'partyLedger'), where('partyId', '==', partyId), limit(300))
    );
    if (snap.empty) break;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    if (snap.docs.length < 300) break;
  }
  await deleteDoc(scopedDoc(companyId, 'parties', partyId));
}

export async function deleteInventoryItem(
  itemId: string,
  companyId: string = DEFAULT_COMPANY_ID
): Promise<void> {
  await deleteDoc(scopedDoc(companyId, 'inventory', itemId));
}

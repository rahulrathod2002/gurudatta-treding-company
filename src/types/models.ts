export type UserRole = 'admin' | 'accountant' | 'operator';

export type WeightUnit = 'Quintal' | 'Ton' | 'Kg';

export type PartyType = 'Supplier' | 'Customer' | 'Both' | 'Labour' | 'Driver/Vehicle';

export type ExpenseCategory =
  | 'Fuel'
  | 'Labor/Hamali'
  | 'Transport'
  | 'Maintenance'
  | 'Office'
  | 'Misc';

export type PaymentMode = 'Cash' | 'UPI' | 'Bank';

export type LedgerEntryType =
  | 'PURCHASE'
  | 'SALE'
  | 'PAYMENT_GIVEN'
  | 'PAYMENT_RECEIVED'
  | 'SERVICE_DUE';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Company {
  id: string;
  name: string;
  subtitle?: string;
  address?: string;
  phone?: string;
  gstNumber?: string;
  isDefault?: boolean;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface InventoryItem {
  id: string;
  name: string;
  unit: WeightUnit;
  currentStock: number;
  lastRate: number;
  hsnCode?: string;
  updatedAt: number;
}

export interface Party {
  id: string;
  name: string;
  type: PartyType;
  phone: string;
  villageCity: string;
  vehicleNumber?: string;
  gstNumber?: string;
  notes?: string;
  /** Positive = Receivable / Advance Recoverable, Negative = Payable / Yet to Pay */
  balance: number;
  totalPurchases: number;
  totalSales: number;
  totalPaid: number;
  totalReceived: number;
  totalServiceDue?: number;
  createdAt: number;
  updatedAt: number;
}

export interface PurchaseEntry {
  id: string;
  billNumber: string;
  date: string; // YYYY-MM-DD
  stocking: string;
  inventoryItemId: string;
  partyId: string;
  partyName: string;
  vehicleNumber: string;
  weightOfLoad: number;
  unit: WeightUnit;
  rate: number;
  amount: number;
  otherCharges: number;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  notes: string;
  createdBy: string;
  createdByName: string;
  createdAt: number;
}

export interface SaleEntry {
  id: string;
  billNumber: string;
  date: string; // YYYY-MM-DD
  particular: string;
  inventoryItemId: string;
  partyId: string;
  partyName: string;
  vehicleNumber: string;
  weightOfLoad: number;
  unit: WeightUnit;
  rate: number;
  amount: number;
  hsnCode: string;
  gstPercent: number;
  gstAmount: number;
  totalAmount: number;
  receivedAmount: number;
  balanceAmount: number;
  notes: string;
  createdBy: string;
  createdByName: string;
  createdAt: number;
}

export interface PartyLedgerEntry {
  id: string;
  partyId: string;
  partyName: string;
  date: string; // YYYY-MM-DD
  type: LedgerEntryType;
  referenceId?: string;
  billNumber?: string;
  description: string;
  vehicleNumber?: string;
  debit: number;
  credit: number;
  /** Signed impact on party.balance (+ increases receivable, - increases payable) */
  balanceImpact: number;
  paymentMode?: PaymentMode;
  createdBy: string;
  createdAt: number;
}

export interface DailyExpense {
  id: string;
  date: string; // YYYY-MM-DD
  category: ExpenseCategory;
  description: string;
  amount: number;
  paymentMode: PaymentMode;
  vehicleNumber?: string;
  partyName?: string;
  createdBy: string;
  createdByName: string;
  createdAt: number;
  updatedAt?: number;
}

export interface DailyStats {
  date: string; // YYYY-MM-DD
  totalSales: number;
  totalSalesReceived: number;
  salesCount: number;
  totalPurchases: number;
  totalPurchasePaid: number;
  purchaseCount: number;
  totalExpenses: number;
  expenseCount: number;
  updatedAt: number;
}

export type UnitTotals = Record<WeightUnit, number>;

export interface StockMovementRow {
  itemId: string;
  itemName: string;
  unit: WeightUnit;
  purchasedQty: number;
  purchasedAmount: number;
  purchaseBillsCount: number;
  soldQty: number;
  soldAmount: number;
  salesBillsCount: number;
  /** Positive = more purchased than sold in period; Negative = more sold than purchased */
  periodNetQty: number;
  /** Current live remaining stock from inventory */
  remainingStock: number;
  /** Negative inventory or low/zero remaining shortage indicator */
  shortageQty: number;
  isLowOrOutOfStock: boolean;
}

export interface ExpenseCategorySummary {
  category: ExpenseCategory;
  count: number;
  totalAmount: number;
}

export interface DetailedPnlReport {
  startDate: string;
  endDate: string;
  stats: DailyStats;
  days: DailyStats[];
  purchases: PurchaseEntry[];
  sales: SaleEntry[];
  expenses: DailyExpense[];
  purchasedByUnit: UnitTotals;
  soldByUnit: UnitTotals;
  stockSummary: StockMovementRow[];
  expensesByCategory: ExpenseCategorySummary[];
  totalPurchaseOtherCharges: number;
  totalPurchaseBalanceDue: number;
  totalSaleGstAmount: number;
  totalSaleBalanceDue: number;
}

export interface StockPartyBreakdown {
  partyId: string;
  partyName: string;
  billsCount: number;
  totalQty: number;
  totalAmount: number;
  vehicles: string[];
}

export interface StockStatementItem {
  itemId: string;
  itemName: string;
  unit: WeightUnit;
  purchasedQty: number;
  purchasedAmount: number;
  soldQty: number;
  soldAmount: number;
  periodNetQty: number;
  remainingStock: number;
  shortageQty: number;
  isLowOrOutOfStock: boolean;
  suppliers: StockPartyBreakdown[];
  buyers: StockPartyBreakdown[];
}

export interface StockMovementEntry {
  id: string;
  date: string;
  kind: 'INWARD' | 'OUTWARD';
  billNumber: string;
  partyName: string;
  itemName: string;
  vehicleNumber: string;
  qty: number;
  unit: WeightUnit;
  rate: number;
  totalAmount: number;
  createdAt: number;
}

export interface StockStatementReport {
  startDate: string;
  endDate: string;
  purchasedByUnit: UnitTotals;
  soldByUnit: UnitTotals;
  totalPurchaseCount: number;
  totalSalesCount: number;
  items: StockStatementItem[];
  movements: StockMovementEntry[];
}

export interface PartyBillActivityItem {
  id: string;
  date: string;
  kind: 'SALE' | 'PURCHASE' | 'ADVANCE_GIVEN' | 'JAMA_RECEIVED' | 'SERVICE_DUE';
  billNumber?: string;
  title: string;
  stockInfo?: string;
  amount: number;
  paidOrReceived: number;
  paymentMode?: PaymentMode;
}

export interface PartyBillRecordRow {
  partyId: string;
  partyName: string;
  partyType: PartyType;
  phone: string;
  villageCity: string;
  vehicleNumber?: string;
  lastDate: string;
  /** Live overall balance from parties/{partyId}: >0 Yet to Receive/Recover, <0 Payable/Yet to Pay */
  currentBalance: number;
  yetToReceive: number;
  yetToSettlePayable: number;
  /** Period totals within selected filter */
  periodSalesAmount: number;
  periodSalesReceived: number;
  periodSalesCount: number;
  periodPurchaseAmount: number;
  periodPurchasePaid: number;
  periodPurchaseCount: number;
  periodAdvanceGiven: number;
  periodJamaReceived: number;
  periodServiceDue: number;
  stockSummaryLines: string[];
  activities: PartyBillActivityItem[];
  hasPeriodActivity: boolean;
}

export interface PartyBillRecordsTotals {
  uniquePartiesCount: number;
  activePartiesCount: number;
  receivablePartiesCount: number;
  payablePartiesCount: number;
  settledPartiesCount: number;
  totalYetToReceive: number;
  totalYetToSettlePayable: number;
  netHisaabBalance: number;
  periodTotalSales: number;
  periodTotalSalesReceived: number;
  periodTotalPurchases: number;
  periodTotalPurchasePaid: number;
  periodTotalAdvanceGiven: number;
  periodTotalJamaReceived: number;
  periodTotalServiceDue: number;
}

export interface PartyBillRecordsReport {
  startDate: string;
  endDate: string;
  rows: PartyBillRecordRow[];
  totals: PartyBillRecordsTotals;
}

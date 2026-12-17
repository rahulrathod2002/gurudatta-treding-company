export type UserRole = 'admin' | 'accountant' | 'operator';

export type WeightUnit = 'Quintal' | 'Ton' | 'Kg';

export type PartyType = 'Supplier' | 'Customer' | 'Both';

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
  | 'PAYMENT_RECEIVED';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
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
  gstNumber?: string;
  notes?: string;
  /** Positive = Receivable (customer owes company), Negative = Payable (company owes supplier) */
  balance: number;
  totalPurchases: number;
  totalSales: number;
  totalPaid: number;
  totalReceived: number;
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
  createdBy: string;
  createdByName: string;
  createdAt: number;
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

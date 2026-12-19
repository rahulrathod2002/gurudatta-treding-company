import { z } from 'zod';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const vehicleRegex = /^[A-Z0-9-]{4,15}$/;
const hsnRegex = /^\d{4,8}$/;

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const partySchema = z.object({
  name: z.string().trim().min(2, 'Party name is required').max(100),
  type: z.enum(['Supplier', 'Customer', 'Both', 'Labour', 'Driver/Vehicle']),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{7,15}$/, 'Enter a valid 10-digit phone number'),
  villageCity: z.string().trim().min(2, 'Village / City is required').max(80),
  vehicleNumber: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase().replace(/\s+/g, ''))
    .optional()
    .or(z.literal('')),
  gstNumber: z.string().trim().max(20).optional().or(z.literal('')),
  notes: z.string().trim().max(300).optional().or(z.literal('')),
});

export const purchaseSchema = z.object({
  date: z.string().regex(dateRegex, 'Use YYYY-MM-DD format'),
  stocking: z.string().trim().min(2, 'Commodity / Stocking item is required').max(100),
  inventoryItemId: z.string().trim().optional(),
  partyId: z.string().trim().min(1, 'Select a party'),
  partyName: z.string().trim().min(1, 'Party name is required'),
  vehicleNumber: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase().replace(/\s+/g, ''))
    .refine((v) => vehicleRegex.test(v), 'Enter valid vehicle number (e.g. MH12AB1234)'),
  weightOfLoad: z.coerce.number().positive('Weight must be greater than 0'),
  unit: z.enum(['Quintal', 'Ton', 'Kg']),
  rate: z.coerce.number().positive('Rate must be greater than 0'),
  otherCharges: z.coerce.number().min(0, 'Other charges cannot be negative').default(0),
  paidAmount: z.coerce.number().min(0, 'Paid amount cannot be negative').default(0),
  notes: z.string().trim().max(300).optional().default(''),
});

export const saleSchema = z.object({
  date: z.string().regex(dateRegex, 'Use YYYY-MM-DD format'),
  particular: z.string().trim().min(2, 'Particular / Item description is required').max(120),
  inventoryItemId: z.string().trim().min(1, 'Select an inventory item'),
  partyId: z.string().trim().min(1, 'Select a customer / party'),
  partyName: z.string().trim().min(1, 'Party name is required'),
  vehicleNumber: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase().replace(/\s+/g, ''))
    .refine((v) => vehicleRegex.test(v), 'Enter valid vehicle number (e.g. MH12AB1234)'),
  weightOfLoad: z.coerce.number().positive('Weight must be greater than 0'),
  unit: z.enum(['Quintal', 'Ton', 'Kg']),
  rate: z.coerce.number().positive('Rate must be greater than 0'),
  hsnCode: z
    .string()
    .trim()
    .refine((v) => hsnRegex.test(v), 'Enter a valid 4 to 8 digit HSN code'),
  gstPercent: z.coerce.number().min(0, 'GST % cannot be negative').max(28, 'GST % max 28').default(0),
  receivedAmount: z.coerce.number().min(0, 'Received amount cannot be negative').default(0),
  notes: z.string().trim().max(300).optional().default(''),
});

export const partyPaymentSchema = z.object({
  partyId: z.string().trim().min(1, 'Party is required'),
  partyName: z.string().trim().min(1, 'Party name is required'),
  date: z.string().regex(dateRegex, 'Use YYYY-MM-DD format'),
  direction: z.enum(['PAYMENT_RECEIVED', 'PAYMENT_GIVEN', 'SERVICE_DUE']),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  paymentMode: z.enum(['Cash', 'UPI', 'Bank']),
  vehicleNumber: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase().replace(/\s+/g, ''))
    .optional()
    .or(z.literal('')),
  description: z.string().trim().min(2, 'Enter payment remark').max(200),
});

export const expenseSchema = z.object({
  date: z.string().regex(dateRegex, 'Use YYYY-MM-DD format'),
  category: z.enum([
    'Fuel',
    'Labor/Hamali',
    'Transport',
    'Maintenance',
    'Office',
    'Misc',
  ]),
  description: z.string().trim().min(2, 'Description is required').max(200),
  amount: z.coerce.number().positive('Expense amount must be greater than 0'),
  paymentMode: z.enum(['Cash', 'UPI', 'Bank']),
  vehicleNumber: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase().replace(/\s+/g, ''))
    .optional()
    .or(z.literal('')),
  partyName: z.string().trim().max(100).optional().or(z.literal('')),
});

export const companySchema = z.object({
  name: z.string().trim().min(2, 'Company name is required').max(100),
  subtitle: z.string().trim().max(120).optional().or(z.literal('')),
  address: z.string().trim().max(200).optional().or(z.literal('')),
  phone: z.string().trim().max(20).optional().or(z.literal('')),
  gstNumber: z.string().trim().max(20).optional().or(z.literal('')),
});

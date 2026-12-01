export type TransactionType = 'expense' | 'income';

export const EXPENSE_CATEGORIES = [
  'Food',
  'Transportation',
  'Education',
  'Entertainment',
  'Shopping',
  'Subscriptions',
  'Health',
  'Bills',
  'Travel',
  'Other',
] as const;

export const INCOME_CATEGORIES = [
  'Allowance',
  'Salary',
  'Freelance',
  'Gifts',
  'Other',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type IncomeCategory = (typeof INCOME_CATEGORIES)[number];
export type FinanceCategory = ExpenseCategory | IncomeCategory;

export const PAYMENT_METHODS = [
  'UPI',
  'Cash',
  'Card',
  'Bank Transfer',
  'Other',
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface FinanceTransaction {
  id: string;
  amount: number;
  type: TransactionType;
  category: FinanceCategory;
  dateIso: string; // YYYY-MM-DD
  description?: string;
  paymentMethod?: PaymentMethod;
  merchant?: string;
  tags?: string[];
  isRecurring?: boolean;
  createdAtIso: string;
}

export interface FinanceBudgetConfig {
  /** Overall monthly expense cap (0 means unset) */
  monthlyBudget: number;
  /** Optional per-category monthly expense caps */
  categoryBudgets: Partial<Record<ExpenseCategory, number>>;
  /** Warning threshold percentage (e.g., 80 -> caution at 80%, exceeded at 100%) */
  warningThresholdPct: number;
  /** Display currency symbol (default ₹) */
  currencySymbol: string;
  updatedAtIso: string;
}

export interface FinanceAiInsight {
  headline: string;
  observations: string[];
  practicalTip: string;
  disclaimer: string;
  generatedAtIso: string;
}

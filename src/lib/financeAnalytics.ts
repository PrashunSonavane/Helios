import { getTodayIso } from '../data/gateSyllabus';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  type ExpenseCategory,
  type FinanceBudgetConfig,
  type FinanceCategory,
  type FinanceTransaction,
  type IncomeCategory,
  type PaymentMethod,
  type TransactionType,
} from '../types/finance';

// ---------- FORMATTING & PERIOD HELPERS ----------

export function formatCurrency(amount: number, symbol = '₹'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const locale = symbol === '₹' ? 'en-IN' : undefined;
  const formatted = abs.toLocaleString(locale, {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return safe < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export function getCurrentMonthKey(now = new Date()): string {
  return getTodayIso(now).slice(0, 7); // YYYY-MM
}

export function getMonthKey(dateIso: string): string {
  return /^\d{4}-\d{2}/.test(dateIso) ? dateIso.slice(0, 7) : getCurrentMonthKey();
}

export function getPreviousMonthKey(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return getCurrentMonthKey();
  const prevDate = new Date(y, m - 2, 1);
  return `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, {
    month: 'short',
    year: 'numeric',
  });
}

export function getAvailableMonthKeys(
  transactions: FinanceTransaction[],
  now = new Date()
): string[] {
  const set = new Set<string>([getCurrentMonthKey(now)]);
  for (const tx of transactions) {
    if (/^\d{4}-\d{2}/.test(tx.dateIso)) {
      set.add(tx.dateIso.slice(0, 7));
    }
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export function getDefaultFinanceBudgets(): FinanceBudgetConfig {
  return {
    monthlyBudget: 0,
    categoryBudgets: {},
    warningThresholdPct: 80,
    currencySymbol: '₹',
    updatedAtIso: new Date().toISOString(),
  };
}

export function normalizeFinanceBudgets(raw: unknown): FinanceBudgetConfig {
  const defaults = getDefaultFinanceBudgets();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Partial<FinanceBudgetConfig>;
  const monthlyBudget =
    typeof obj.monthlyBudget === 'number' &&
    Number.isFinite(obj.monthlyBudget) &&
    obj.monthlyBudget >= 0
      ? Math.round(obj.monthlyBudget * 100) / 100
      : 0;
  const warningThresholdPct =
    typeof obj.warningThresholdPct === 'number' &&
    Number.isFinite(obj.warningThresholdPct) &&
    obj.warningThresholdPct >= 50 &&
    obj.warningThresholdPct <= 100
      ? Math.round(obj.warningThresholdPct)
      : 80;
  const currencySymbol =
    typeof obj.currencySymbol === 'string' &&
    ['₹', '$', '€', '£'].includes(obj.currencySymbol)
      ? obj.currencySymbol
      : '₹';

  const categoryBudgets: Partial<Record<ExpenseCategory, number>> = {};
  if (obj.categoryBudgets && typeof obj.categoryBudgets === 'object') {
    for (const cat of EXPENSE_CATEGORIES) {
      const val = Number((obj.categoryBudgets as Record<string, unknown>)[cat]);
      if (Number.isFinite(val) && val > 0) {
        categoryBudgets[cat] = Math.round(val * 100) / 100;
      }
    }
  }

  return {
    monthlyBudget,
    categoryBudgets,
    warningThresholdPct,
    currencySymbol,
    updatedAtIso:
      typeof obj.updatedAtIso === 'string' && obj.updatedAtIso
        ? obj.updatedAtIso
        : defaults.updatedAtIso,
  };
}

// ---------- CATEGORY COLOR PALETTE ----------

export const EXPENSE_CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  Food: '#38BDF8', // sky-400
  Transportation: '#22D3EE', // cyan-400
  Education: '#818CF8', // indigo-400
  Entertainment: '#A78BFA', // violet-400
  Shopping: '#F59E0B', // amber-500
  Subscriptions: '#FB7185', // rose-400
  Health: '#34D399', // emerald-400
  Bills: '#F97316', // orange-500
  Travel: '#2DD4BF', // teal-400
  Other: '#94A3B8', // slate-400
};

// ---------- DETERMINISTIC ANALYTICS ----------

export type BudgetHealthState = 'unset' | 'ok' | 'caution' | 'exceeded';

export interface BudgetProgressItem {
  label: string;
  limit: number;
  spent: number;
  remaining: number;
  pctUsed: number;
  state: BudgetHealthState;
}

export interface CategorySpendSlice {
  category: ExpenseCategory;
  amount: number;
  count: number;
  percentage: number;
  color: string;
}

export interface DailySpendBar {
  day: number;
  dateIso: string;
  expenseAmount: number;
  incomeAmount: number;
}

export interface MonthOverMonthComparison {
  priorMonthKey: string;
  priorMonthLabel: string;
  priorExpenses: number;
  priorIncome: number;
  expenseDelta: number;
  expenseDeltaPct: number | null;
}

export interface FinanceAnalyticsSummary {
  monthKey: string;
  monthLabel: string;
  transactionCount: number;
  totalIncome: number;
  totalExpenses: number;
  netBalance: number;
  overallBudget: BudgetProgressItem;
  categoryBudgets: BudgetProgressItem[];
  triggeredWarnings: BudgetProgressItem[];
  categoryBreakdown: CategorySpendSlice[];
  dailyBars: DailySpendBar[];
  largestExpenses: FinanceTransaction[];
  recurringExpenses: FinanceTransaction[];
  recurringTotal: number;
  monthOverMonth: MonthOverMonthComparison | null;
}

function evaluateBudgetState(
  spent: number,
  limit: number,
  warningThresholdPct: number
): BudgetProgressItem {
  if (!Number.isFinite(limit) || limit <= 0) {
    return {
      label: 'Monthly Budget',
      limit: 0,
      spent,
      remaining: 0,
      pctUsed: 0,
      state: 'unset',
    };
  }
  const pctUsed = Math.round((spent / limit) * 100);
  const state: BudgetHealthState =
    spent > limit ? 'exceeded' : pctUsed >= warningThresholdPct ? 'caution' : 'ok';
  return {
    label: 'Monthly Budget',
    limit,
    spent: Math.round(spent * 100) / 100,
    remaining: Math.round((limit - spent) * 100) / 100,
    pctUsed,
    state,
  };
}

export function computeFinanceAnalytics(
  transactions: FinanceTransaction[],
  budgets: FinanceBudgetConfig,
  selectedMonthKey: string
): FinanceAnalyticsSummary {
  const monthTx = transactions.filter((t) => getMonthKey(t.dateIso) === selectedMonthKey);

  let totalIncome = 0;
  let totalExpenses = 0;
  const spendByCategory = new Map<ExpenseCategory, { amount: number; count: number }>();

  for (const tx of monthTx) {
    const amt = Number.isFinite(tx.amount) && tx.amount > 0 ? tx.amount : 0;
    if (tx.type === 'income') {
      totalIncome += amt;
    } else {
      totalExpenses += amt;
      const cat: ExpenseCategory = (EXPENSE_CATEGORIES as readonly string[]).includes(tx.category)
        ? (tx.category as ExpenseCategory)
        : 'Other';
      const cur = spendByCategory.get(cat) || { amount: 0, count: 0 };
      spendByCategory.set(cat, { amount: cur.amount + amt, count: cur.count + 1 });
    }
  }

  totalIncome = Math.round(totalIncome * 100) / 100;
  totalExpenses = Math.round(totalExpenses * 100) / 100;
  const netBalance = Math.round((totalIncome - totalExpenses) * 100) / 100;

  // Overall + Category budgets
  const overallBudget = evaluateBudgetState(
    totalExpenses,
    budgets.monthlyBudget,
    budgets.warningThresholdPct
  );

  const categoryBudgets: BudgetProgressItem[] = [];
  for (const cat of EXPENSE_CATEGORIES) {
    const cap = budgets.categoryBudgets[cat];
    if (typeof cap === 'number' && cap > 0) {
      const spent = spendByCategory.get(cat)?.amount || 0;
      const evaluated = evaluateBudgetState(spent, cap, budgets.warningThresholdPct);
      categoryBudgets.push({ ...evaluated, label: cat });
    }
  }
  categoryBudgets.sort((a, b) => b.pctUsed - a.pctUsed);

  const triggeredWarnings: BudgetProgressItem[] = [];
  if (overallBudget.state === 'caution' || overallBudget.state === 'exceeded') {
    triggeredWarnings.push(overallBudget);
  }
  for (const cb of categoryBudgets) {
    if (cb.state === 'caution' || cb.state === 'exceeded') {
      triggeredWarnings.push(cb);
    }
  }

  // Category breakdown slices
  const categoryBreakdown: CategorySpendSlice[] = Array.from(spendByCategory.entries())
    .sort((a, b) => b[1].amount - a[1].amount)
    .map(([category, stats]) => ({
      category,
      amount: Math.round(stats.amount * 100) / 100,
      count: stats.count,
      percentage: totalExpenses > 0 ? Math.round((stats.amount / totalExpenses) * 100) : 0,
      color: EXPENSE_CATEGORY_COLORS[category] || '#94A3B8',
    }));

  // Daily bars across the selected calendar month
  const [yStr, mStr] = selectedMonthKey.split('-');
  const yearNum = Number(yStr) || new Date().getFullYear();
  const monthNum = Number(mStr) || new Date().getMonth() + 1;
  const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
  const dayExpenseMap = new Map<number, number>();
  const dayIncomeMap = new Map<number, number>();

  for (const tx of monthTx) {
    const day = Number(tx.dateIso.slice(8, 10));
    if (!Number.isFinite(day) || day < 1 || day > daysInMonth) continue;
    if (tx.type === 'expense') {
      dayExpenseMap.set(day, (dayExpenseMap.get(day) || 0) + tx.amount);
    } else {
      dayIncomeMap.set(day, (dayIncomeMap.get(day) || 0) + tx.amount);
    }
  }

  const dailyBars: DailySpendBar[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const dateIso = `${selectedMonthKey}-${String(day).padStart(2, '0')}`;
    dailyBars.push({
      day,
      dateIso,
      expenseAmount: Math.round((dayExpenseMap.get(day) || 0) * 100) / 100,
      incomeAmount: Math.round((dayIncomeMap.get(day) || 0) * 100) / 100,
    });
  }

  // Largest & recurring expenses (strictly from real month records)
  const monthExpenses = monthTx.filter((t) => t.type === 'expense');
  const largestExpenses = [...monthExpenses]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);
  const recurringExpenses = monthExpenses
    .filter((t) => t.isRecurring)
    .sort((a, b) => b.amount - a.amount);
  const recurringTotal =
    Math.round(recurringExpenses.reduce((sum, t) => sum + t.amount, 0) * 100) / 100;

  // Month-over-month comparison ONLY when actual prior-month records exist
  const priorMonthKey = getPreviousMonthKey(selectedMonthKey);
  const priorTx = transactions.filter((t) => getMonthKey(t.dateIso) === priorMonthKey);
  let monthOverMonth: MonthOverMonthComparison | null = null;
  if (priorTx.length > 0) {
    const priorExpenses =
      Math.round(
        priorTx.filter((t) => t.type === 'expense').reduce((sum, t) => sum + t.amount, 0) * 100
      ) / 100;
    const priorIncome =
      Math.round(
        priorTx.filter((t) => t.type === 'income').reduce((sum, t) => sum + t.amount, 0) * 100
      ) / 100;
    const expenseDelta = Math.round((totalExpenses - priorExpenses) * 100) / 100;
    const expenseDeltaPct =
      priorExpenses > 0 ? Math.round((expenseDelta / priorExpenses) * 100) : null;
    monthOverMonth = {
      priorMonthKey,
      priorMonthLabel: formatMonthLabel(priorMonthKey),
      priorExpenses,
      priorIncome,
      expenseDelta,
      expenseDeltaPct,
    };
  }

  return {
    monthKey: selectedMonthKey,
    monthLabel: formatMonthLabel(selectedMonthKey),
    transactionCount: monthTx.length,
    totalIncome,
    totalExpenses,
    netBalance,
    overallBudget,
    categoryBudgets,
    triggeredWarnings,
    categoryBreakdown,
    dailyBars,
    largestExpenses,
    recurringExpenses,
    recurringTotal,
    monthOverMonth,
  };
}

// ---------- CATEGORY INFERENCE HELPER ----------

export function inferFinanceCategory(
  text: string,
  type: TransactionType
): FinanceCategory {
  const lower = text.toLowerCase();
  if (type === 'income') {
    if (/\b(allowance|pocket money|parents|stipend)\b/.test(lower)) return 'Allowance';
    if (/\b(salary|payroll|paycheck|wage)\b/.test(lower)) return 'Salary';
    if (/\b(freelance|client|gig|project|bounty|prize|hackathon)\b/.test(lower)) return 'Freelance';
    if (/\b(gift|birthday|bonus|reward|cashback)\b/.test(lower)) return 'Gifts';
    return 'Other';
  }

  if (/\b(lunch|dinner|breakfast|coffee|tea|chai|food|snack|zomato|swiggy|cafe|canteen|meal|pizza|burger|grocery|groceries|milk|fruit)\b/.test(lower)) {
    return 'Food';
  }
  if (/\b(metro|bus|train|uber|ola|rapido|auto|rickshaw|cab|taxi|petrol|fuel|diesel|commute|parking|toll|ticket)\b/.test(lower)) {
    return 'Transportation';
  }
  if (/\b(book|books|course|tuition|exam|gate|fee|fees|stationery|notebook|xerox|print|udemy|coursera|college|lab)\b/.test(lower)) {
    return 'Education';
  }
  if (/\b(movie|cinema|game|gaming|concert|party|outing|bowling|netflix|spotify|youtube|prime)\b/.test(lower)) {
    if (/\b(netflix|spotify|youtube|prime|subscription|icloud|chatgpt|plan|membership)\b/.test(lower)) {
      return 'Subscriptions';
    }
    return 'Entertainment';
  }
  if (/\b(subscription|saas|membership|renewal|spotify|netflix|icloud|hosting|domain)\b/.test(lower)) {
    return 'Subscriptions';
  }
  if (/\b(shirt|shoes|clothes|amazon|flipkart|myntra|gadget|headphone|mouse|keyboard|shopping|mall|bag)\b/.test(lower)) {
    return 'Shopping';
  }
  if (/\b(medicine|pharmacy|doctor|clinic|dentist|gym|protein|health|hospital|lab test)\b/.test(lower)) {
    return 'Health';
  }
  if (/\b(rent|electricity|wifi|internet|broadband|recharge|mobile|water|gas|bill|utilities)\b/.test(lower)) {
    return 'Bills';
  }
  if (/\b(flight|hotel|trip|hostel|vacation|airbnb|train booking)\b/.test(lower)) {
    return 'Travel';
  }
  return 'Other';
}

export function normalizeCategoryForType(
  raw: string | undefined,
  type: TransactionType
): FinanceCategory {
  const clean = (raw || '').trim().toLowerCase();
  const allowed: readonly string[] = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const exact = allowed.find((c) => c.toLowerCase() === clean);
  if (exact) return exact as FinanceCategory;
  if (clean) return inferFinanceCategory(clean, type);
  return 'Other';
}

export function normalizePaymentMethod(raw: string | undefined): PaymentMethod | undefined {
  const clean = (raw || '').trim().toLowerCase();
  if (!clean) return undefined;
  const exact = PAYMENT_METHODS.find((m) => m.toLowerCase() === clean);
  if (exact) return exact;
  if (/upi|gpay|phonepe|paytm|bhim/.test(clean)) return 'UPI';
  if (/cash|notes|coins/.test(clean)) return 'Cash';
  if (/card|credit|debit|visa|mastercard|rupay/.test(clean)) return 'Card';
  if (/bank|neft|imps|rtgs|transfer|wire/.test(clean)) return 'Bank Transfer';
  return 'Other';
}

// ---------- CSV EXPORT & IMPORT ENGINE ----------

function escapeCsvCell(value: string | number | boolean | undefined): string {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportTransactionsToCsv(transactions: FinanceTransaction[]): string {
  const headers = [
    'Date',
    'Type',
    'Category',
    'Amount',
    'Description',
    'PaymentMethod',
    'Merchant',
    'Recurring',
    'Tags',
  ];
  const rows = [...transactions]
    .sort((a, b) => b.dateIso.localeCompare(a.dateIso))
    .map((tx) =>
      [
        tx.dateIso,
        tx.type,
        tx.category,
        tx.amount,
        tx.description || '',
        tx.paymentMethod || '',
        tx.merchant || '',
        tx.isRecurring ? 'Yes' : 'No',
        (tx.tags || []).join(';'),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  return [headers.join(','), ...rows].join('\n');
}

/** RFC-4180 compliant CSV parser handling quoted commas and escaped quotes */
export function parseCsvRows(rawCsv: string): { headers: string[]; rows: string[][] } {
  const text = rawCsv.replace(/^\uFEFF/, '').trim();
  if (!text) return { headers: [], rows: [] };

  const parsed: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) parsed.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) parsed.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) parsed.push(row);

  if (parsed.length === 0) return { headers: [], rows: [] };
  const [headers, ...rows] = parsed;
  return { headers, rows: rows.slice(0, 300) };
}

export interface CsvColumnMapping {
  dateCol: number;
  amountCol: number;
  typeCol: number; // -1 if inferred from sign or defaulted to expense
  categoryCol: number; // -1 if inferred from description
  descriptionCol: number; // -1 if none
  paymentCol: number; // -1 if none
  merchantCol: number; // -1 if none
}

export function autoDetectCsvMapping(headers: string[]): CsvColumnMapping {
  const lower = headers.map((h) => h.toLowerCase().trim());
  const findIdx = (re: RegExp) => lower.findIndex((h) => re.test(h));

  return {
    dateCol: findIdx(/^(date|tx\s*date|transaction\s*date|day|time)/),
    amountCol: findIdx(/^(amount|amt|value|price|cost|total|inr|rs|usd)/),
    typeCol: findIdx(/^(type|kind|direction|dr\/cr|debit\/credit)/),
    categoryCol: findIdx(/^(category|cat|group|label)/),
    descriptionCol: findIdx(/^(description|desc|note|notes|memo|narration|title|item)/),
    paymentCol: findIdx(/^(payment|payment\s*method|method|mode|account)/),
    merchantCol: findIdx(/^(merchant|vendor|payee|store|shop)/),
  };
}

function parseFlexibleDateIso(raw: string): string | null {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](20\d{2})$/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = Number(dmy[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 2000 && parsed.getFullYear() <= 2100) {
    return getTodayIso(parsed);
  }
  return null;
}

export interface CsvImportPreviewRow {
  rowIndex: number;
  valid: boolean;
  error?: string;
  duplicateWarning?: boolean;
  transaction?: FinanceTransaction;
}

export function buildCsvImportPreview(
  rows: string[][],
  mapping: CsvColumnMapping,
  existingTransactions: FinanceTransaction[]
): CsvImportPreviewRow[] {
  const existingSigs = new Set(
    existingTransactions.map(
      (t) => `${t.dateIso}|${t.type}|${Math.round(t.amount * 100)}|${(t.description || '').toLowerCase().trim()}`
    )
  );

  return rows.map((row, idx) => {
    const rawAmtStr = mapping.amountCol >= 0 ? row[mapping.amountCol] || '' : '';
    const cleanedAmtStr = rawAmtStr.replace(/[₹$€£,\s]/g, '');
    const numericAmt = Number(cleanedAmtStr);

    if (!cleanedAmtStr || !Number.isFinite(numericAmt) || numericAmt === 0) {
      return { rowIndex: idx + 2, valid: false, error: 'Missing or invalid amount' };
    }

    const rawDate = mapping.dateCol >= 0 ? row[mapping.dateCol] || '' : '';
    const dateIso = rawDate ? parseFlexibleDateIso(rawDate) : getTodayIso();
    if (!dateIso) {
      return { rowIndex: idx + 2, valid: false, error: `Unrecognized date "${rawDate}"` };
    }

    const rawType = mapping.typeCol >= 0 ? (row[mapping.typeCol] || '').toLowerCase() : '';
    let type: TransactionType = 'expense';
    if (/income|credit|cr\b|\+/.test(rawType)) {
      type = 'income';
    } else if (/expense|debit|dr\b|-/.test(rawType)) {
      type = 'expense';
    } else if (numericAmt < 0) {
      type = 'expense';
    }

    const absAmount = Math.round(Math.abs(numericAmt) * 100) / 100;
    if (absAmount <= 0 || absAmount > 100_000_000) {
      return { rowIndex: idx + 2, valid: false, error: 'Amount out of valid range' };
    }

    const description =
      mapping.descriptionCol >= 0 ? (row[mapping.descriptionCol] || '').trim().slice(0, 180) : '';
    const rawCat = mapping.categoryCol >= 0 ? row[mapping.categoryCol] || '' : '';
    const category = rawCat
      ? normalizeCategoryForType(rawCat, type)
      : inferFinanceCategory(description, type);
    const paymentMethod =
      mapping.paymentCol >= 0 ? normalizePaymentMethod(row[mapping.paymentCol]) : undefined;
    const merchant =
      mapping.merchantCol >= 0 ? (row[mapping.merchantCol] || '').trim().slice(0, 80) : '';

    const sig = `${dateIso}|${type}|${Math.round(absAmount * 100)}|${description.toLowerCase()}`;
    const duplicateWarning = existingSigs.has(sig);

    const tx: FinanceTransaction = {
      id: `tx_csv_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      amount: absAmount,
      type,
      category,
      dateIso,
      description: description || undefined,
      paymentMethod,
      merchant: merchant || undefined,
      createdAtIso: new Date().toISOString(),
    };

    return {
      rowIndex: idx + 2,
      valid: true,
      duplicateWarning,
      transaction: tx,
    };
  });
}

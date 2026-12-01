import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Repeat,
  Save,
  X,
} from 'lucide-react';
import { getTodayIso } from '../data/gateSyllabus';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  type FinanceCategory,
  type FinanceTransaction,
  type PaymentMethod,
  type TransactionType,
} from '../types/finance';

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  initialTransaction?: FinanceTransaction | null;
  currencySymbol: string;
  onSaveTransaction: (tx: FinanceTransaction) => void;
}

export function TransactionModal({
  open,
  onClose,
  initialTransaction,
  currencySymbol,
  onSaveTransaction,
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>('expense');
  const [amountInput, setAmountInput] = useState('');
  const [category, setCategory] = useState<FinanceCategory>('Food');
  const [dateIso, setDateIso] = useState(() => getTodayIso());

  // Optional fields (collapsed by default for <5s routine logging, expanded automatically when editing)
  const [showOptional, setShowOptional] = useState(false);
  const [description, setDescription] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
  const [merchant, setMerchant] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialTransaction) {
      setType(initialTransaction.type);
      setAmountInput(String(initialTransaction.amount));
      setCategory(initialTransaction.category);
      setDateIso(initialTransaction.dateIso);
      setDescription(initialTransaction.description || '');
      setPaymentMethod(initialTransaction.paymentMethod || '');
      setMerchant(initialTransaction.merchant || '');
      setTagsInput((initialTransaction.tags || []).join(', '));
      setIsRecurring(Boolean(initialTransaction.isRecurring));
      setShowOptional(
        Boolean(
          initialTransaction.paymentMethod ||
            initialTransaction.merchant ||
            (initialTransaction.tags && initialTransaction.tags.length > 0) ||
            initialTransaction.isRecurring
        )
      );
      return;
    }

    setType('expense');
    setAmountInput('');
    setCategory('Food');
    setDateIso(getTodayIso());
    setDescription('');
    setPaymentMethod('');
    setMerchant('');
    setTagsInput('');
    setIsRecurring(false);
    setShowOptional(false);
  }, [open, initialTransaction]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const handleTypeSwitch = (nextType: TransactionType) => {
    setType(nextType);
    const allowed: readonly string[] =
      nextType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!allowed.includes(category)) {
      setCategory(nextType === 'income' ? 'Allowance' : 'Food');
    }
  };

  const parsedAmount = Number(amountInput);
  const isAmountValid = Number.isFinite(parsedAmount) && parsedAmount > 0 && parsedAmount <= 100_000_000;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAmountValid) return;

    const tags = tagsInput
      .split(',')
      .map((t) => t.trim().slice(0, 32))
      .filter(Boolean)
      .slice(0, 8);

    const tx: FinanceTransaction = {
      id: initialTransaction?.id || `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      amount: Math.round(parsedAmount * 100) / 100,
      type,
      category,
      dateIso: dateIso || getTodayIso(),
      description: description.trim().slice(0, 240) || undefined,
      paymentMethod: paymentMethod || undefined,
      merchant: merchant.trim().slice(0, 100) || undefined,
      tags: tags.length > 0 ? tags : undefined,
      isRecurring,
      createdAtIso: initialTransaction?.createdAtIso || new Date().toISOString(),
    };

    onSaveTransaction(tx);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={initialTransaction ? 'Edit Transaction' : 'Log Transaction'}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 dark:border-sky-400/25 bg-white dark:bg-[#10192B] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="px-5 py-4 border-b border-slate-200/80 dark:border-sky-400/15 bg-slate-50/80 dark:bg-[#0B111E] flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {initialTransaction ? 'Edit Transaction' : 'Quick Log Transaction'}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Amount, type, category, and date are all you need.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close transaction modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Expense / Income Toggle */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleTypeSwitch('expense')}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                    type === 'expense'
                      ? 'border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B111E] text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <ArrowUpRight className="w-4 h-4" />
                  <span>Expense</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeSwitch('income')}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                    type === 'income'
                      ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B111E] text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <ArrowDownLeft className="w-4 h-4" />
                  <span>Income</span>
                </button>
              </div>

              {/* Amount + Date */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <label className="sm:col-span-7 block">
                  <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                    Amount ({currencySymbol}) *
                  </span>
                  <div className="mt-1 relative flex items-center">
                    <span className="absolute left-3 font-mono text-base font-semibold text-slate-400">
                      {currencySymbol}
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max="100000000"
                      required
                      autoFocus
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      placeholder="0.00"
                      className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-sky-400/25 bg-slate-50 dark:bg-[#0B111E] font-mono text-lg font-bold text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-sky-400"
                    />
                  </div>
                </label>

                <label className="sm:col-span-5 block">
                  <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                    Date *
                  </span>
                  <input
                    type="date"
                    required
                    value={dateIso}
                    onChange={(e) => setDateIso(e.target.value)}
                    className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                  />
                </label>
              </div>

              {/* Category Quick Grid */}
              <div>
                <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Category *
                </span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {categories.map((cat) => {
                    const active = category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          active
                            ? 'border-sky-500 dark:border-sky-400 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111E] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Note (always 1 line, optional) */}
              <label className="block">
                <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Description / Note (optional)
                </span>
                <input
                  type="text"
                  maxLength={240}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    type === 'expense' ? 'e.g. Canteen lunch, metro pass' : 'e.g. Monthly allowance'
                  }
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                />
              </label>

              {/* Collapsible Optional Details */}
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B111E]">
                <button
                  type="button"
                  onClick={() => setShowOptional((v) => !v)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  <span>More details (payment method, merchant, tags, recurring)</span>
                  {showOptional ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>

                {showOptional && (
                  <div className="px-3.5 pb-3.5 pt-1 space-y-3 border-t border-slate-200/70 dark:border-slate-800">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="text-[10px] font-mono uppercase text-slate-400">
                          Payment Method
                        </span>
                        <select
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod | '')}
                          className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs text-slate-800 dark:text-slate-200"
                        >
                          <option value="">Not specified</option>
                          {PAYMENT_METHODS.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block">
                        <span className="text-[10px] font-mono uppercase text-slate-400">
                          Merchant / Payee
                        </span>
                        <input
                          type="text"
                          maxLength={100}
                          value={merchant}
                          onChange={(e) => setMerchant(e.target.value)}
                          placeholder="e.g. Swiggy, Campus Store"
                          className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs text-slate-900 dark:text-white"
                        />
                      </label>
                    </div>

                    <label className="block">
                      <span className="text-[10px] font-mono uppercase text-slate-400">
                        Tags (comma-separated)
                      </span>
                      <input
                        type="text"
                        maxLength={160}
                        value={tagsInput}
                        onChange={(e) => setTagsInput(e.target.value)}
                        placeholder="e.g. hostel, weekend, shared"
                        className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs text-slate-900 dark:text-white"
                      />
                    </label>

                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isRecurring}
                        onChange={(e) => setIsRecurring(e.target.checked)}
                        className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                      />
                      <Repeat className="w-3.5 h-3.5 text-sky-500" />
                      <span>Mark as recurring monthly transaction</span>
                    </label>
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-200/80 dark:border-sky-400/15 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!isAmountValid}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 disabled:opacity-45 transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{initialTransaction ? 'Update Entry' : 'Save Entry'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

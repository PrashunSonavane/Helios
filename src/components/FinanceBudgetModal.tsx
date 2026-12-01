import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Save, SlidersHorizontal, X } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type FinanceBudgetConfig,
} from '../types/finance';

interface FinanceBudgetModalProps {
  open: boolean;
  onClose: () => void;
  config: FinanceBudgetConfig;
  onSaveConfig: (next: FinanceBudgetConfig) => void;
}

const CURRENCY_OPTIONS = [
  { symbol: '₹', label: '₹ INR' },
  { symbol: '$', label: '$ USD' },
  { symbol: '€', label: '€ EUR' },
  { symbol: '£', label: '£ GBP' },
] as const;

export function FinanceBudgetModal({
  open,
  onClose,
  config,
  onSaveConfig,
}: FinanceBudgetModalProps) {
  const [monthlyBudget, setMonthlyBudget] = useState('');
  const [warningThresholdPct, setWarningThresholdPct] = useState(80);
  const [currencySymbol, setCurrencySymbol] = useState('₹');
  const [categoryInputs, setCategoryInputs] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setMonthlyBudget(config.monthlyBudget > 0 ? String(config.monthlyBudget) : '');
    setWarningThresholdPct(config.warningThresholdPct || 80);
    setCurrencySymbol(config.currencySymbol || '₹');
    const nextCats: Record<string, string> = {};
    for (const cat of EXPENSE_CATEGORIES) {
      const val = config.categoryBudgets[cat];
      nextCats[cat] = typeof val === 'number' && val > 0 ? String(val) : '';
    }
    setCategoryInputs(nextCats);
  }, [open, config]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const overall = Number(monthlyBudget);
    const categoryBudgets: Partial<Record<ExpenseCategory, number>> = {};
    for (const cat of EXPENSE_CATEGORIES) {
      const val = Number(categoryInputs[cat]);
      if (Number.isFinite(val) && val > 0) {
        categoryBudgets[cat] = Math.round(val * 100) / 100;
      }
    }

    onSaveConfig({
      monthlyBudget: Number.isFinite(overall) && overall > 0 ? Math.round(overall * 100) / 100 : 0,
      categoryBudgets,
      warningThresholdPct: Math.min(100, Math.max(50, Math.round(warningThresholdPct || 80))),
      currencySymbol,
      updatedAtIso: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Configure Monthly Budgets"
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
            className="relative z-10 w-full max-w-xl rounded-2xl border border-slate-200 dark:border-sky-400/25 bg-white dark:bg-[#10192B] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div className="px-5 py-4 border-b border-slate-200/80 dark:border-sky-400/15 bg-slate-50/80 dark:bg-[#0B111E] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-sky-500" />
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Budgets &amp; Threshold Warnings
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    All progress bars and caution thresholds are computed deterministically.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close budgets modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Overall Monthly Budget + Warning Threshold + Currency */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                    Monthly Cap ({currencySymbol})
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="10"
                    value={monthlyBudget}
                    onChange={(e) => setMonthlyBudget(e.target.value)}
                    placeholder="e.g. 8000"
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                    Caution Alert (%)
                  </span>
                  <input
                    type="number"
                    min={50}
                    max={100}
                    value={warningThresholdPct}
                    onChange={(e) => setWarningThresholdPct(Number(e.target.value) || 80)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                    Currency
                  </span>
                  <select
                    value={currencySymbol}
                    onChange={(e) => setCurrencySymbol(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white"
                  >
                    {CURRENCY_OPTIONS.map((c) => (
                      <option key={c.symbol} value={c.symbol}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Optional Per-Category Caps */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Optional Category Caps
                  </span>
                  <span className="text-[11px] text-slate-400">Leave blank to disable</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <label
                      key={cat}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111E]"
                    >
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                        {cat}
                      </span>
                      <input
                        type="number"
                        min={0}
                        step="10"
                        value={categoryInputs[cat] || ''}
                        onChange={(e) =>
                          setCategoryInputs((prev) => ({ ...prev, [cat]: e.target.value }))
                        }
                        placeholder="No cap"
                        aria-label={`${cat} monthly cap`}
                        className="w-24 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-right text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200/80 dark:border-sky-400/15 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Budgets</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

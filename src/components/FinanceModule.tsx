import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Edit3,
  Info,
  ListFilter,
  Loader2,
  Lock,
  PauseCircle,
  PieChart,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { fetchFinanceInsights, sanitizeAiErrorMessage } from '../lib/aiClient';
import {
  computeFinanceAnalytics,
  exportTransactionsToCsv,
  formatCurrency,
  formatMonthLabel,
  getAvailableMonthKeys,
  getCurrentMonthKey,
  getMonthKey,
} from '../lib/financeAnalytics';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  type FinanceAiInsight,
  type FinanceBudgetConfig,
  type FinanceTransaction,
} from '../types/finance';
import type { ModuleControlState } from '../types/helios';
import { FinanceBudgetModal } from './FinanceBudgetModal';
import { FinanceCharts } from './FinanceCharts';
import { FinanceCsvModal } from './FinanceCsvModal';
import { TransactionModal } from './TransactionModal';

interface FinanceModuleProps {
  transactions: FinanceTransaction[];
  budgetConfig: FinanceBudgetConfig;
  moduleControl: ModuleControlState;
  onSaveTransaction: (tx: FinanceTransaction) => void;
  onDeleteTransaction: (id: string) => void;
  onImportTransactions: (items: FinanceTransaction[]) => void;
  onSaveBudgetConfig: (next: FinanceBudgetConfig) => void;
  onOpenControls: () => void;
  onEnableFinanceAi: () => void;
}

type FinanceTab = 'overview' | 'ledger' | 'budgets';

export function FinanceModule({
  transactions,
  budgetConfig,
  moduleControl,
  onSaveTransaction,
  onDeleteTransaction,
  onImportTransactions,
  onSaveBudgetConfig,
  onOpenControls,
  onEnableFinanceAi,
}: FinanceModuleProps) {
  const availableMonths = useMemo(() => getAvailableMonthKeys(transactions), [transactions]);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthKey());
  const [activeTab, setActiveTab] = useState<FinanceTab>('overview');

  // Ledger filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [paymentFilter, setPaymentFilter] = useState<string>('all');

  // Modals
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<FinanceTransaction | null>(null);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);

  // Opt-In AI Insights
  const [aiInsight, setAiInsight] = useState<FinanceAiInsight | null>(null);
  const [isLoadingInsight, setIsLoadingInsight] = useState(false);
  const [insightError, setInsightError] = useState<string | null>(null);

  const sym = budgetConfig.currencySymbol || '₹';

  const analytics = useMemo(
    () => computeFinanceAnalytics(transactions, budgetConfig, selectedMonth),
    [transactions, budgetConfig, selectedMonth]
  );

  const monthTransactions = useMemo(
    () =>
      transactions
        .filter((t) => getMonthKey(t.dateIso) === selectedMonth)
        .sort(
          (a, b) =>
            b.dateIso.localeCompare(a.dateIso) || b.createdAtIso.localeCompare(a.createdAtIso)
        ),
    [transactions, selectedMonth]
  );

  const filteredLedger = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monthTransactions.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
      if (paymentFilter !== 'all' && (tx.paymentMethod || '') !== paymentFilter) return false;
      if (q) {
        const hay = `${tx.category} ${tx.description || ''} ${tx.merchant || ''} ${
          tx.paymentMethod || ''
        } ${(tx.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [monthTransactions, typeFilter, categoryFilter, paymentFilter, searchQuery]);

  const allCategoryFilterOptions = useMemo(() => {
    return Array.from(new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES]));
  }, []);

  const handleExportCsv = () => {
    const targetList = monthTransactions.length > 0 ? monthTransactions : transactions;
    if (targetList.length === 0) return;
    const csvContent = exportTransactionsToCsv(targetList);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `helios-finance-${selectedMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleGenerateInsight = async () => {
    if (!moduleControl.allowAiAccess || analytics.transactionCount === 0) return;
    setIsLoadingInsight(true);
    setInsightError(null);
    try {
      const result = await fetchFinanceInsights({
        monthLabel: analytics.monthLabel,
        currencySymbol: sym,
        summary: {
          transactionCount: analytics.transactionCount,
          totalIncome: analytics.totalIncome,
          totalExpenses: analytics.totalExpenses,
          netBalance: analytics.netBalance,
          monthlyBudget: budgetConfig.monthlyBudget,
          budgetPctUsed:
            analytics.overallBudget.limit > 0 ? analytics.overallBudget.pctUsed : null,
          recurringTotal: analytics.recurringTotal,
          priorMonthExpenses: analytics.monthOverMonth?.priorExpenses ?? null,
        },
        topCategories: analytics.categoryBreakdown.slice(0, 6).map((c) => ({
          category: c.category,
          amount: c.amount,
          percentage: c.percentage,
        })),
        budgetWarnings: analytics.triggeredWarnings.slice(0, 5).map((w) => ({
          label: w.label,
          spent: w.spent,
          limit: w.limit,
          pctUsed: w.pctUsed,
        })),
      });
      setAiInsight(result);
    } catch (err) {
      setInsightError(sanitizeAiErrorMessage(err instanceof Error ? err.message : String(err)));
    } finally {
      setIsLoadingInsight(false);
    }
  };

  const openNewTransaction = () => {
    setEditingTx(null);
    setTxModalOpen(true);
  };

  const openEditTransaction = (tx: FinanceTransaction) => {
    setEditingTx(tx);
    setTxModalOpen(true);
  };

  const isPaused = moduleControl.status === 'paused';

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              Personal Finance
            </h2>
            <select
              value={selectedMonth}
              onChange={(e) => {
                setSelectedMonth(e.target.value);
                setAiInsight(null);
              }}
              aria-label="Select month"
              className="text-xs font-mono px-2.5 py-1 rounded-lg border border-slate-200 dark:border-sky-400/25 bg-white dark:bg-[#10192B] text-slate-800 dark:text-sky-300 focus:outline-none focus:border-sky-400"
            >
              {availableMonths.map((mk) => (
                <option key={mk} value={mk}>
                  {formatMonthLabel(mk)}
                </option>
              ))}
            </select>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Fast expense &amp; income logging, deterministic budget tracking, and CSV portability.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setBudgetModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#10192B] text-slate-700 dark:text-slate-200 hover:border-sky-400 transition-colors"
          >
            <Sliders className="w-3.5 h-3.5 text-sky-500" />
            <span>Budgets</span>
          </button>
          <button
            type="button"
            onClick={() => setCsvModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#10192B] text-slate-700 dark:text-slate-200 hover:border-sky-400 transition-colors"
          >
            <Upload className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>Import CSV</span>
          </button>
          <button
            type="button"
            disabled={transactions.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#10192B] text-slate-700 dark:text-slate-200 hover:border-sky-400 disabled:opacity-45 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>Export</span>
          </button>
          <button
            type="button"
            onClick={openNewTransaction}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 transition-colors shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Log Transaction</span>
          </button>
        </div>
      </div>

      {/* Calm Paused Banner */}
      {isPaused && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#10192B] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <PauseCircle className="w-4 h-4 text-amber-500 shrink-0" />
            <span>
              Personal Finance is currently paused in Helios Controls—omitted from Daily Briefings.
              Your ledger and budgets remain fully usable here.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenControls}
            className="text-sky-600 dark:text-sky-400 font-medium hover:underline"
          >
            Adjust Controls
          </button>
        </div>
      )}

      {/* Deterministic Budget Threshold Warning Strip */}
      {analytics.triggeredWarnings.length > 0 && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {analytics.triggeredWarnings
                .slice(0, 3)
                .map((w) =>
                  w.state === 'exceeded'
                    ? `${w.label} exceeded (${w.pctUsed}% · ${formatCurrency(w.spent, sym)} / ${formatCurrency(w.limit, sym)})`
                    : `${w.label} at ${w.pctUsed}% (${formatCurrency(w.remaining, sym)} left)`
                )
                .join(' · ')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setBudgetModalOpen(true)}
            className="font-medium text-amber-900 dark:text-amber-200 hover:underline shrink-0"
          >
            Edit Caps
          </button>
        </div>
      )}

      {/* 4-Column HUD Telemetry Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider">Income</span>
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums truncate">
            {formatCurrency(analytics.totalIncome, sym)}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {analytics.monthLabel} inflows
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider">Expenses</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-rose-500" />
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums truncate">
            {formatCurrency(analytics.totalExpenses, sym)}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {analytics.monthOverMonth ? (
              <span>
                {analytics.monthOverMonth.expenseDelta >= 0 ? '+' : ''}
                {formatCurrency(analytics.monthOverMonth.expenseDelta, sym)} vs{' '}
                {analytics.monthOverMonth.priorMonthLabel}
                {analytics.monthOverMonth.expenseDeltaPct !== null
                  ? ` (${analytics.monthOverMonth.expenseDeltaPct > 0 ? '+' : ''}${analytics.monthOverMonth.expenseDeltaPct}%)`
                  : ''}
              </span>
            ) : (
              `${analytics.transactionCount} transaction${analytics.transactionCount === 1 ? '' : 's'}`
            )}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider">Net Balance</span>
            <Wallet className="w-3.5 h-3.5 text-sky-500" />
          </div>
          <div
            className={`font-mono text-xl sm:text-2xl font-bold tabular-nums truncate ${
              analytics.netBalance < 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {formatCurrency(analytics.netBalance, sym)}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Income minus expenses
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider">Monthly Budget</span>
            <span className="text-[10px] font-mono text-slate-400">
              {analytics.overallBudget.limit > 0 ? `${analytics.overallBudget.pctUsed}%` : 'Unset'}
            </span>
          </div>
          {analytics.overallBudget.limit > 0 ? (
            <>
              <div
                className={`font-mono text-xl sm:text-2xl font-bold tabular-nums truncate ${
                  analytics.overallBudget.state === 'exceeded'
                    ? 'text-rose-600 dark:text-rose-400'
                    : analytics.overallBudget.state === 'caution'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-sky-600 dark:text-sky-400'
                }`}
              >
                {formatCurrency(analytics.overallBudget.remaining, sym)}
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  style={{ width: `${Math.min(100, analytics.overallBudget.pctUsed)}%` }}
                  className={`h-full rounded-full transition-all ${
                    analytics.overallBudget.state === 'exceeded'
                      ? 'bg-rose-500'
                      : analytics.overallBudget.state === 'caution'
                      ? 'bg-amber-500'
                      : 'bg-sky-500 dark:bg-sky-400'
                  }`}
                />
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setBudgetModalOpen(true)}
              className="mt-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline text-left"
            >
              + Set monthly cap &amp; alerts
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div
        className="flex items-center gap-1.5 border-b border-slate-200/80 dark:border-sky-400/15 overflow-x-auto pb-px"
        role="tablist"
      >
        {(
          [
            { id: 'overview', label: 'Overview & Charts', icon: PieChart },
            { id: 'ledger', label: `Transactions (${monthTransactions.length})`, icon: ListFilter },
            { id: 'budgets', label: 'Budgets & Recurring', icon: Repeat },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap transition-colors ${
                active
                  ? 'border-sky-500 dark:border-sky-400 text-sky-700 dark:text-sky-300'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & CHARTS */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          <FinanceCharts analytics={analytics} currencySymbol={sym} />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Quick Category Budget Status */}
            <div className="lg:col-span-6 rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Budget Progress
                </h3>
                <button
                  type="button"
                  onClick={() => setBudgetModalOpen(true)}
                  className="text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline"
                >
                  Configure
                </button>
              </div>

              {analytics.overallBudget.limit === 0 && analytics.categoryBudgets.length === 0 ? (
                <div className="py-7 text-center space-y-1.5">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    No monthly or category caps configured yet
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    Set a monthly limit or category caps to receive deterministic {budgetConfig.warningThresholdPct}% caution warnings.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {[
                    ...(analytics.overallBudget.limit > 0 ? [analytics.overallBudget] : []),
                    ...analytics.categoryBudgets.slice(0, 5),
                  ].map((item) => (
                    <div key={item.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {item.label}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatCurrency(item.spent, sym)} / {formatCurrency(item.limit, sym)} (
                          {item.pctUsed}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          style={{ width: `${Math.min(100, item.pctUsed)}%` }}
                          className={`h-full rounded-full transition-all ${
                            item.state === 'exceeded'
                              ? 'bg-rose-500'
                              : item.state === 'caution'
                              ? 'bg-amber-500'
                              : 'bg-sky-500 dark:bg-sky-400'
                          }`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Strictly Privacy-Gated Opt-In AI Spending Summary */}
            <div className="lg:col-span-6 rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    AI Spending Summary
                  </h3>
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                    moduleControl.allowAiAccess
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {moduleControl.allowAiAccess ? (
                    <>
                      <ShieldCheck className="w-3 h-3" /> Opted In
                    </>
                  ) : (
                    <>
                      <Lock className="w-3 h-3" /> Private by Default
                    </>
                  )}
                </span>
              </div>

              {!moduleControl.allowAiAccess ? (
                <div className="flex-1 flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111E] p-4">
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      Finance AI sharing is OFF by default
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      Helios keeps all financial data strictly local to your deterministic ledger
                      and charts. Only summarized monthly totals are ever shared with Gemini if you
                      explicitly opt in.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onEnableFinanceAi}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Enable Finance AI</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenControls}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>AI &amp; Priorities</span>
                    </button>
                  </div>
                </div>
              ) : analytics.transactionCount === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-6 px-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Log a transaction in {analytics.monthLabel} first
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 max-w-[260px]">
                    Helios only summarizes real recorded totals—never fabricated numbers.
                  </p>
                </div>
              ) : (
                <div className="flex-1 flex flex-col justify-between space-y-3">
                  {insightError && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                      {insightError}
                    </div>
                  )}

                  {aiInsight ? (
                    <div className="space-y-2.5">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {aiInsight.headline}
                      </p>
                      <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                        {aiInsight.observations.map((obs, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                            <span>{obs}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="rounded-lg border border-sky-400/20 bg-sky-500/5 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
                        <span className="font-semibold text-sky-700 dark:text-sky-300">
                          Practical note:{' '}
                        </span>
                        {aiInsight.practicalTip}
                      </div>
                      <p className="flex items-start gap-1.5 text-[10px] text-slate-400 dark:text-slate-500">
                        <Info className="w-3 h-3 shrink-0 mt-0.5" />
                        <span>{aiInsight.disclaimer}</span>
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Generate an informational summary grounded strictly in your summarized{' '}
                      <span className="font-mono text-slate-700 dark:text-slate-200">
                        {analytics.monthLabel}
                      </span>{' '}
                      totals (raw merchant descriptions are not sent).
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isLoadingInsight}
                      onClick={() => void handleGenerateInsight()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 disabled:opacity-50 transition-colors"
                    >
                      {isLoadingInsight ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isLoadingInsight
                          ? 'Summarizing...'
                          : aiInsight
                          ? 'Refresh Summary'
                          : 'Summarize Spending'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={onOpenControls}
                      className="text-[11px] text-slate-500 dark:text-slate-400 hover:text-sky-500"
                    >
                      Privacy settings
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: TRANSACTIONS LEDGER (SEARCH + FILTERS + EDIT/DELETE) */}
      {activeTab === 'ledger' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-5 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes, merchant, tags..."
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | 'expense' | 'income')}
              aria-label="Filter by type"
              className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="all">All Types</option>
              <option value="expense">Expenses</option>
              <option value="income">Income</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="all">All Categories</option>
              {allCategoryFilterOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              aria-label="Filter by payment method"
              className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="all">All Methods</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {filteredLedger.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10192B] p-10 text-center space-y-2.5">
              <Wallet className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {monthTransactions.length === 0
                  ? `No transactions logged in ${analytics.monthLabel}`
                  : 'No transactions match these filters'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Log an expense in under 5 seconds, press Cmd/Ctrl+K to capture &ldquo;Spent ₹120 on
                lunch&rdquo;, or import a CSV statement.
              </p>
              <div className="pt-1 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={openNewTransaction}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log Transaction</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
              {filteredLedger.map((tx) => (
                <div
                  key={tx.id}
                  className="px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#0B111E]/60 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded ${
                          tx.type === 'income'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {tx.category}
                      </span>
                      <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {tx.description || tx.merchant || tx.category}
                      </span>
                      {tx.isRecurring && (
                        <span
                          className="inline-flex items-center gap-0.5 text-[10px] font-mono text-sky-600 dark:text-sky-400"
                          title="Recurring transaction"
                        >
                          <Repeat className="w-3 h-3" />
                          <span>Monthly</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 flex-wrap">
                      <span>{tx.dateIso}</span>
                      {tx.paymentMethod && <span>· {tx.paymentMethod}</span>}
                      {tx.merchant && tx.description && <span>· {tx.merchant}</span>}
                      {tx.tags && tx.tags.length > 0 && (
                        <span>· {tx.tags.map((t) => `#${t}`).join(' ')}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        tx.type === 'income'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatCurrency(tx.amount, sym)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditTransaction(tx)}
                      aria-label={`Edit transaction ${tx.description || tx.category}`}
                      className="p-1.5 rounded-md text-slate-400 hover:text-sky-500"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTransaction(tx.id)}
                      aria-label={`Delete transaction ${tx.description || tx.category}`}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: BUDGETS & RECURRING */}
      {activeTab === 'budgets' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Category Budgets */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Monthly &amp; Category Caps
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Caution alerts trigger at {budgetConfig.warningThresholdPct}%, exceeded at 100%.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBudgetModalOpen(true)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950"
              >
                Edit Budgets
              </button>
            </div>

            {analytics.overallBudget.limit === 0 && analytics.categoryBudgets.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No budget limits set yet. Click &ldquo;Edit Budgets&rdquo; to set a monthly budget
                or per-category limits.
              </div>
            ) : (
              <div className="space-y-3.5">
                {[
                  ...(analytics.overallBudget.limit > 0 ? [analytics.overallBudget] : []),
                  ...analytics.categoryBudgets,
                ].map((item) => (
                  <div
                    key={item.label}
                    className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111E] space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {item.label}
                      </span>
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          item.state === 'exceeded'
                            ? 'text-rose-600 dark:text-rose-400'
                            : item.state === 'caution'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {item.state === 'exceeded'
                          ? `Over by ${formatCurrency(Math.abs(item.remaining), sym)}`
                          : `${formatCurrency(item.remaining, sym)} left`}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        style={{ width: `${Math.min(100, item.pctUsed)}%` }}
                        className={`h-full rounded-full ${
                          item.state === 'exceeded'
                            ? 'bg-rose-500'
                            : item.state === 'caution'
                            ? 'bg-amber-500'
                            : 'bg-sky-500 dark:bg-sky-400'
                        }`}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      <span>Spent: {formatCurrency(item.spent, sym)}</span>
                      <span>
                        Limit: {formatCurrency(item.limit, sym)} ({item.pctUsed}%)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recurring Expenses */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-5 space-y-3 self-start">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Repeat className="w-4 h-4 text-sky-500" />
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Recurring Expenses
                </h3>
              </div>
              <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                {formatCurrency(analytics.recurringTotal, sym)}
              </span>
            </div>

            {analytics.recurringExpenses.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                No recurring expenses marked in {analytics.monthLabel}. Toggle &ldquo;Mark as
                recurring&rdquo; on subscriptions, rent, or wifi bills to track fixed costs here.
              </p>
            ) : (
              <div className="space-y-2">
                {analytics.recurringExpenses.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-2 p-3 rounded-lg border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111E] text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-white truncate">
                        {tx.description || tx.merchant || tx.category}
                      </p>
                      <p className="text-[10px] font-mono text-slate-400">
                        {tx.category} · {tx.dateIso}
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                      {formatCurrency(tx.amount, sym)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      <TransactionModal
        open={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        initialTransaction={editingTx}
        currencySymbol={sym}
        onSaveTransaction={onSaveTransaction}
      />

      <FinanceBudgetModal
        open={budgetModalOpen}
        onClose={() => setBudgetModalOpen(false)}
        config={budgetConfig}
        onSaveConfig={onSaveBudgetConfig}
      />

      <FinanceCsvModal
        open={csvModalOpen}
        onClose={() => setCsvModalOpen(false)}
        existingTransactions={transactions}
        currencySymbol={sym}
        onImportTransactions={onImportTransactions}
      />
    </div>
  );
}

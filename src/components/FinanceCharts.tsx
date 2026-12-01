import { useMemo } from 'react';
import { BarChart3, PieChart, Repeat, TrendingDown } from 'lucide-react';
import {
  formatCurrency,
  type FinanceAnalyticsSummary,
} from '../lib/financeAnalytics';

interface FinanceChartsProps {
  analytics: FinanceAnalyticsSummary;
  currencySymbol: string;
}

export function FinanceCharts({ analytics, currencySymbol }: FinanceChartsProps) {
  const maxDailyExpense = useMemo(() => {
    return Math.max(100, ...analytics.dailyBars.map((b) => b.expenseAmount));
  }, [analytics.dailyBars]);

  // SVG Donut geometry for category distribution
  const donutRadius = 46;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutSegments = useMemo(() => {
    const total = analytics.categoryBreakdown.reduce((sum, s) => sum + s.amount, 0);
    if (total <= 0) return [];
    let offset = 0;
    return analytics.categoryBreakdown.map((slice) => {
      const length = (slice.amount / total) * donutCircumference;
      const seg = {
        ...slice,
        dashArray: `${Math.max(0, length - 1.5)} ${donutCircumference}`,
        dashOffset: -offset,
      };
      offset += length;
      return seg;
    });
  }, [analytics.categoryBreakdown, donutCircumference]);

  const hasExpenses = analytics.totalExpenses > 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* 1. Daily Spending Trend Bar Chart (Selected Month) */}
      <div className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Daily Spending ({analytics.monthLabel})
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {formatCurrency(analytics.totalExpenses, currencySymbol)}
          </span>
        </div>

        {!hasExpenses ? (
          <div className="flex-1 min-h-[168px] flex flex-col items-center justify-center text-center px-3">
            <BarChart3 className="w-6 h-6 text-slate-300 dark:text-slate-600 mb-2" />
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              No expenses logged in {analytics.monthLabel}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
              Daily spending bars populate automatically as you record transactions.
            </p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col justify-end pt-2">
            <div className="flex items-end gap-[3px] h-[142px] px-0.5">
              {analytics.dailyBars.map((bar) => {
                const heightPct =
                  bar.expenseAmount > 0
                    ? Math.max(8, Math.round((bar.expenseAmount / maxDailyExpense) * 100))
                    : 3;
                return (
                  <div
                    key={bar.dateIso}
                    className="flex-1 h-full flex items-end justify-center group"
                    title={`${bar.dateIso}: ${formatCurrency(bar.expenseAmount, currencySymbol)} spent${
                      bar.incomeAmount > 0
                        ? ` · ${formatCurrency(bar.incomeAmount, currencySymbol)} income`
                        : ''
                    }`}
                  >
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t-[3px] transition-all ${
                        bar.expenseAmount === 0
                          ? 'bg-slate-100 dark:bg-slate-800/70'
                          : 'bg-sky-500/70 dark:bg-sky-400/70 group-hover:bg-sky-500 dark:group-hover:bg-sky-300'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 dark:text-slate-500 mt-1.5 px-0.5">
              <span>Day 1</span>
              <span>Day {Math.ceil(analytics.dailyBars.length / 2)}</span>
              <span>Day {analytics.dailyBars.length}</span>
            </div>
          </div>
        )}
      </div>

      {/* 2. Category Distribution Donut + Breakdown */}
      <div className="lg:col-span-4 rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <PieChart className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Category Split
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            {analytics.categoryBreakdown.length}{' '}
            {analytics.categoryBreakdown.length === 1 ? 'category' : 'categories'}
          </span>
        </div>

        {donutSegments.length === 0 ? (
          <div className="flex-1 min-h-[168px] flex flex-col items-center justify-center text-center px-3">
            <PieChart className="w-6 h-6 text-slate-300 dark:text-slate-600 mb-2" />
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              No category breakdown yet
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
              Food, transport, education, and subscriptions will chart here.
            </p>
          </div>
        ) : (
          <div className="flex-1 flex items-center gap-4">
            <div className="relative w-[112px] h-[112px] shrink-0">
              <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                <circle
                  cx="60"
                  cy="60"
                  r={donutRadius}
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-100 dark:text-slate-800/80"
                  strokeWidth="12"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.category}
                    cx="60"
                    cy="60"
                    r={donutRadius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="12"
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.dashOffset}
                    strokeLinecap="butt"
                  >
                    <title>{`${seg.category}: ${formatCurrency(seg.amount, currencySymbol)} (${seg.percentage}%)`}</title>
                  </circle>
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-1">
                <span className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums truncate max-w-[78px]">
                  {formatCurrency(analytics.totalExpenses, currencySymbol)}
                </span>
                <span className="text-[9px] font-mono uppercase tracking-wider text-slate-400">
                  spent
                </span>
              </div>
            </div>

            <div className="flex-1 min-w-0 space-y-1.5 max-h-[144px] overflow-y-auto pr-1">
              {analytics.categoryBreakdown.slice(0, 6).map((slice) => (
                <div
                  key={slice.category}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: slice.color }}
                    />
                    <span className="text-slate-700 dark:text-slate-200 truncate">
                      {slice.category}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    {slice.percentage}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 3. Largest & Recurring Expenses */}
      <div className="lg:col-span-3 rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <TrendingDown className="w-4 h-4 text-amber-500 dark:text-amber-400" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Largest Expenses
            </h3>
          </div>
          {analytics.recurringTotal > 0 && (
            <span
              className="inline-flex items-center gap-1 text-[10px] font-mono text-sky-600 dark:text-sky-400"
              title="Recurring monthly expenses in this period"
            >
              <Repeat className="w-3 h-3" />
              {formatCurrency(analytics.recurringTotal, currencySymbol)}
            </span>
          )}
        </div>

        {analytics.largestExpenses.length === 0 ? (
          <div className="flex-1 min-h-[168px] flex flex-col items-center justify-center text-center px-2">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              No expense entries yet
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
              Your top outflows for {analytics.monthLabel} will surface here.
            </p>
          </div>
        ) : (
          <div className="space-y-2 flex-1">
            {analytics.largestExpenses.slice(0, 4).map((tx) => (
              <div
                key={tx.id}
                className="flex items-center justify-between gap-2 text-xs py-1.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800/80"
              >
                <div className="min-w-0">
                  <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    {tx.description || tx.merchant || tx.category}
                  </p>
                  <p className="text-[10px] font-mono text-slate-400">
                    {tx.category} · {tx.dateIso.slice(5)}
                  </p>
                </div>
                <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                  {formatCurrency(tx.amount, currencySymbol)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

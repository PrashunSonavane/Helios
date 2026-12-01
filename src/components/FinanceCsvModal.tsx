import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Check, FileSpreadsheet, Upload, X } from 'lucide-react';
import {
  autoDetectCsvMapping,
  buildCsvImportPreview,
  formatCurrency,
  parseCsvRows,
  type CsvColumnMapping,
} from '../lib/financeAnalytics';
import type { FinanceTransaction } from '../types/finance';

interface FinanceCsvModalProps {
  open: boolean;
  onClose: () => void;
  existingTransactions: FinanceTransaction[];
  currencySymbol: string;
  onImportTransactions: (items: FinanceTransaction[]) => void;
}

const SAMPLE_CSV = `Date,Type,Category,Amount,Description,PaymentMethod
2026-11-28,expense,Food,140,Campus canteen lunch,UPI
2026-11-29,expense,Transportation,60,Metro card top-up,UPI
2026-11-30,income,Allowance,3000,Monthly allowance,Bank Transfer`;

export function FinanceCsvModal({
  open,
  onClose,
  existingTransactions,
  currencySymbol,
  onImportTransactions,
}: FinanceCsvModalProps) {
  const [rawCsv, setRawCsv] = useState('');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [mappingOverride, setMappingOverride] = useState<CsvColumnMapping | null>(null);

  const parsed = useMemo(() => parseCsvRows(rawCsv), [rawCsv]);

  const effectiveMapping = useMemo<CsvColumnMapping>(() => {
    if (mappingOverride) return mappingOverride;
    return autoDetectCsvMapping(parsed.headers);
  }, [mappingOverride, parsed.headers]);

  const previewRows = useMemo(() => {
    if (parsed.rows.length === 0) return [];
    return buildCsvImportPreview(parsed.rows, effectiveMapping, existingTransactions);
  }, [parsed.rows, effectiveMapping, existingTransactions]);

  const importableTransactions = useMemo(() => {
    return previewRows
      .filter((r) => r.valid && r.transaction && (!skipDuplicates || !r.duplicateWarning))
      .map((r) => r.transaction!);
  }, [previewRows, skipDuplicates]);

  const invalidCount = useMemo(() => previewRows.filter((r) => !r.valid).length, [previewRows]);
  const duplicateCount = useMemo(
    () => previewRows.filter((r) => r.valid && r.duplicateWarning).length,
    [previewRows]
  );

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setMappingOverride(null);
      setRawCsv(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const updateColumn = (field: keyof CsvColumnMapping, value: number) => {
    setMappingOverride({ ...effectiveMapping, [field]: value });
  };

  const handleConfirmImport = () => {
    if (importableTransactions.length === 0) return;
    onImportTransactions(importableTransactions);
    setRawCsv('');
    setMappingOverride(null);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Import Finance CSV"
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
            className="relative z-10 w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-sky-400/25 bg-white dark:bg-[#10192B] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div className="px-5 py-4 border-b border-slate-200/80 dark:border-sky-400/15 bg-slate-50/80 dark:bg-[#0B111E] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-sky-500" />
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Import Transactions from CSV
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Map columns, inspect validation warnings, and confirm before saving.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close CSV import modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Upload / Paste Area */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300 cursor-pointer hover:bg-sky-500/15">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Choose .csv file</span>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={handleFileUpload}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMappingOverride(null);
                      setRawCsv(SAMPLE_CSV);
                    }}
                    className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    Load sample CSV format
                  </button>
                </div>

                <textarea
                  rows={4}
                  value={rawCsv}
                  onChange={(e) => {
                    setMappingOverride(null);
                    setRawCsv(e.target.value);
                  }}
                  placeholder="Or paste CSV rows here (with a header line like Date,Type,Category,Amount,Description,PaymentMethod)..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                />
              </div>

              {/* Column Mapper */}
              {parsed.headers.length > 0 && (
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111E] p-3.5 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Column Mapping
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                    {(
                      [
                        { key: 'dateCol', label: 'Date' },
                        { key: 'amountCol', label: 'Amount *' },
                        { key: 'typeCol', label: 'Type (exp/inc)' },
                        { key: 'categoryCol', label: 'Category' },
                        { key: 'descriptionCol', label: 'Description' },
                        { key: 'paymentCol', label: 'Payment Method' },
                      ] as const
                    ).map((col) => (
                      <label key={col.key} className="block">
                        <span className="text-[10px] font-mono uppercase text-slate-400">
                          {col.label}
                        </span>
                        <select
                          value={effectiveMapping[col.key]}
                          onChange={(e) => updateColumn(col.key, Number(e.target.value))}
                          className="mt-0.5 w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs text-slate-800 dark:text-slate-200"
                        >
                          <option value={-1}>Auto / None</option>
                          {parsed.headers.map((h, idx) => (
                            <option key={`${h}-${idx}`} value={idx}>
                              {h || `Column ${idx + 1}`}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Preview Table */}
              {previewRows.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3 font-mono text-[11px]">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {importableTransactions.length} ready
                      </span>
                      {invalidCount > 0 && (
                        <span className="text-rose-600 dark:text-rose-400">
                          {invalidCount} invalid
                        </span>
                      )}
                      {duplicateCount > 0 && (
                        <span className="text-amber-600 dark:text-amber-400">
                          {duplicateCount} duplicate{duplicateCount === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>

                    {duplicateCount > 0 && (
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={skipDuplicates}
                          onChange={(e) => setSkipDuplicates(e.target.checked)}
                          className="rounded border-slate-300 text-sky-600"
                        />
                        <span>Skip matching duplicates</span>
                      </label>
                    )}
                  </div>

                  <div className="max-h-[220px] overflow-y-auto rounded-xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                    {previewRows.slice(0, 50).map((row) => (
                      <div
                        key={row.rowIndex}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-white dark:bg-[#0B111E]"
                      >
                        {row.valid && row.transaction ? (
                          <>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11px] text-slate-400">
                                  {row.transaction.dateIso}
                                </span>
                                <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                                  {row.transaction.description || row.transaction.category}
                                </span>
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                  {row.transaction.category}
                                </span>
                              </div>
                              {row.duplicateWarning && (
                                <p className="text-[10px] text-amber-600 dark:text-amber-400 flex items-center gap-1 mt-0.5">
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>
                                    Matches existing entry{skipDuplicates ? ' (will be skipped)' : ''}
                                  </span>
                                </p>
                              )}
                            </div>
                            <span
                              className={`font-mono font-semibold tabular-nums shrink-0 ${
                                row.transaction.type === 'income'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {row.transaction.type === 'income' ? '+' : '-'}
                              {formatCurrency(row.transaction.amount, currencySymbol)}
                            </span>
                          </>
                        ) : (
                          <span className="text-rose-600 dark:text-rose-400 text-[11px] font-mono">
                            Row {row.rowIndex}: {row.error}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200/80 dark:border-sky-400/15 bg-slate-50/70 dark:bg-[#0B111E] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importableTransactions.length === 0}
                onClick={handleConfirmImport}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 disabled:opacity-45"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Import {importableTransactions.length} Rows</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

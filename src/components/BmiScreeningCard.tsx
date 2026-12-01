import { useMemo, useState } from 'react';
import { Info, Plus, Scale, Trash2 } from 'lucide-react';
import { getTodayIso } from '../data/gateSyllabus';
import {
  calculateBmi,
  cmToFeetInches,
  feetInchesToCm,
  fromKg,
  getLatestMeasurement,
  toKg,
} from '../lib/fitnessAnalytics';
import type { BodyMeasurementEntry } from '../types/fitness';

interface BmiScreeningCardProps {
  measurements: BodyMeasurementEntry[];
  onSaveMeasurement: (entry: BodyMeasurementEntry) => void;
  onDeleteMeasurement: (id: string) => void;
}

type UnitSystem = 'metric' | 'imperial';

export function BmiScreeningCard({
  measurements,
  onSaveMeasurement,
  onDeleteMeasurement,
}: BmiScreeningCardProps) {
  const latest = useMemo(() => getLatestMeasurement(measurements), [measurements]);

  const [unitSystem, setUnitSystem] = useState<UnitSystem>('metric');
  const [dateIso, setDateIso] = useState<string>(() => getTodayIso());

  // Metric inputs (default)
  const [weightKgInput, setWeightKgInput] = useState<string>(() =>
    latest ? String(latest.weightKg) : ''
  );
  const [heightCmInput, setHeightCmInput] = useState<string>(() =>
    latest ? String(latest.heightCm) : ''
  );
  const [waistCmInput, setWaistCmInput] = useState<string>(() =>
    latest?.waistCm ? String(latest.waistCm) : ''
  );

  // Imperial inputs (synced on unit switch)
  const [weightLbInput, setWeightLbInput] = useState<string>(() =>
    latest ? String(fromKg(latest.weightKg, 'lb')) : ''
  );
  const [heightFtInput, setHeightFtInput] = useState<string>(() =>
    latest ? String(cmToFeetInches(latest.heightCm).feet) : ''
  );
  const [heightInInput, setHeightInInput] = useState<string>(() =>
    latest ? String(cmToFeetInches(latest.heightCm).inches) : ''
  );
  const [waistInInput, setWaistInInput] = useState<string>(() =>
    latest?.waistCm ? String(Math.round((latest.waistCm / 2.54) * 10) / 10) : ''
  );
  const [notes, setNotes] = useState('');

  const switchUnitSystem = (next: UnitSystem) => {
    if (next === unitSystem) return;
    if (next === 'imperial') {
      const kg = Number(weightKgInput);
      const cm = Number(heightCmInput);
      const wCm = Number(waistCmInput);
      if (Number.isFinite(kg) && kg > 0) setWeightLbInput(String(fromKg(kg, 'lb')));
      if (Number.isFinite(cm) && cm > 0) {
        const fi = cmToFeetInches(cm);
        setHeightFtInput(String(fi.feet));
        setHeightInInput(String(fi.inches));
      }
      if (Number.isFinite(wCm) && wCm > 0) {
        setWaistInInput(String(Math.round((wCm / 2.54) * 10) / 10));
      }
    } else {
      const lb = Number(weightLbInput);
      const ft = Number(heightFtInput);
      const inch = Number(heightInInput);
      const wIn = Number(waistInInput);
      if (Number.isFinite(lb) && lb > 0) {
        setWeightKgInput(String(Math.round(toKg(lb, 'lb') * 10) / 10));
      }
      if ((Number.isFinite(ft) && ft > 0) || (Number.isFinite(inch) && inch > 0)) {
        setHeightCmInput(String(feetInchesToCm(ft || 0, inch || 0)));
      }
      if (Number.isFinite(wIn) && wIn > 0) {
        setWaistCmInput(String(Math.round(wIn * 2.54 * 10) / 10));
      }
    }
    setUnitSystem(next);
  };

  const canonicalValues = useMemo(() => {
    if (unitSystem === 'metric') {
      const wKg = Number(weightKgInput);
      const hCm = Number(heightCmInput);
      const waistCm = waistCmInput.trim() ? Number(waistCmInput) : undefined;
      return {
        weightKg: Number.isFinite(wKg) ? Math.round(wKg * 10) / 10 : 0,
        heightCm: Number.isFinite(hCm) ? Math.round(hCm * 10) / 10 : 0,
        waistCm:
          typeof waistCm === 'number' && Number.isFinite(waistCm) && waistCm > 0
            ? Math.round(waistCm * 10) / 10
            : undefined,
      };
    }

    const wLb = Number(weightLbInput);
    const ft = Number(heightFtInput);
    const inch = Number(heightInInput);
    const wIn = waistInInput.trim() ? Number(waistInInput) : undefined;
    return {
      weightKg: Number.isFinite(wLb) && wLb > 0 ? Math.round(toKg(wLb, 'lb') * 10) / 10 : 0,
      heightCm:
        (Number.isFinite(ft) && ft > 0) || (Number.isFinite(inch) && inch > 0)
          ? feetInchesToCm(ft || 0, inch || 0)
          : 0,
      waistCm:
        typeof wIn === 'number' && Number.isFinite(wIn) && wIn > 0
          ? Math.round(wIn * 2.54 * 10) / 10
          : undefined,
    };
  }, [
    unitSystem,
    weightKgInput,
    heightCmInput,
    waistCmInput,
    weightLbInput,
    heightFtInput,
    heightInInput,
    waistInInput,
  ]);

  const bmiResult = useMemo(
    () => calculateBmi(canonicalValues.weightKg, canonicalValues.heightCm),
    [canonicalValues.weightKg, canonicalValues.heightCm]
  );

  // Position on calm 15..38 BMI visual reference bar
  const markerPct = useMemo(() => {
    if (!bmiResult) return 0;
    const clamped = Math.max(15, Math.min(38, bmiResult.bmi));
    return Math.round(((clamped - 15) / (38 - 15)) * 100);
  }, [bmiResult]);

  const sortedHistory = useMemo(
    () =>
      [...measurements].sort(
        (a, b) => b.dateIso.localeCompare(a.dateIso) || b.createdAtIso.localeCompare(a.createdAtIso)
      ),
    [measurements]
  );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bmiResult) return;
    const entry: BodyMeasurementEntry = {
      id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      dateIso: dateIso || getTodayIso(),
      weightKg: canonicalValues.weightKg,
      heightCm: canonicalValues.heightCm,
      waistCm: canonicalValues.waistCm,
      notes: notes.trim() || undefined,
      createdAtIso: new Date().toISOString(),
    };
    onSaveMeasurement(entry);
    setNotes('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Calculator & Log Entry */}
      <div className="lg:col-span-7 rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              BMI &amp; Body Measurements
            </h3>
          </div>

          <div
            className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] p-0.5 text-[11px] font-mono"
            role="group"
            aria-label="Measurement units"
          >
            <button
              type="button"
              onClick={() => switchUnitSystem('metric')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                unitSystem === 'metric'
                  ? 'bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950 font-semibold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Metric (kg / cm)
            </button>
            <button
              type="button"
              onClick={() => switchUnitSystem('imperial')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                unitSystem === 'imperial'
                  ? 'bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950 font-semibold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Imperial (lb / ft)
            </button>
          </div>
        </div>

        {/* Inputs */}
        <form onSubmit={handleSave} className="space-y-3.5">
          {unitSystem === 'metric' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Weight (kg)
                </span>
                <input
                  type="number"
                  step="0.1"
                  min={15}
                  max={400}
                  value={weightKgInput}
                  onChange={(e) => setWeightKgInput(e.target.value)}
                  placeholder="e.g. 68.5"
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Height (cm)
                </span>
                <input
                  type="number"
                  step="0.5"
                  min={80}
                  max={260}
                  value={heightCmInput}
                  onChange={(e) => setHeightCmInput(e.target.value)}
                  placeholder="e.g. 175"
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Waist (cm · opt)
                </span>
                <input
                  type="number"
                  step="0.5"
                  min={30}
                  max={250}
                  value={waistCmInput}
                  onChange={(e) => setWaistCmInput(e.target.value)}
                  placeholder="Optional"
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                />
              </label>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <label className="block">
                <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Weight (lb)
                </span>
                <input
                  type="number"
                  step="0.2"
                  min={35}
                  max={880}
                  value={weightLbInput}
                  onChange={(e) => setWeightLbInput(e.target.value)}
                  placeholder="e.g. 152"
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Height (ft)
                </span>
                <input
                  type="number"
                  step="1"
                  min={2}
                  max={8}
                  value={heightFtInput}
                  onChange={(e) => setHeightFtInput(e.target.value)}
                  placeholder="5"
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Height (in)
                </span>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={11.9}
                  value={heightInInput}
                  onChange={(e) => setHeightInInput(e.target.value)}
                  placeholder="9"
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Waist (in · opt)
                </span>
                <input
                  type="number"
                  step="0.5"
                  min={15}
                  max={90}
                  value={waistInInput}
                  onChange={(e) => setWaistInInput(e.target.value)}
                  placeholder="Opt"
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                />
              </label>
            </div>
          )}

          {/* Live Deterministic BMI Output */}
          <div className="rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-slate-50/70 dark:bg-[#0B111E] p-4 space-y-3">
            {bmiResult ? (
              <>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Calculated BMI
                    </span>
                    <div className="flex items-baseline gap-2.5 mt-0.5">
                      <span className="font-mono text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {bmiResult.bmi.toFixed(1)}
                      </span>
                      <span className={`text-sm font-semibold ${bmiResult.toneClass}`}>
                        {bmiResult.category}
                      </span>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {canonicalValues.weightKg} kg · {canonicalValues.heightCm} cm
                  </span>
                </div>

                {/* Calm 4-zone screening scale */}
                <div className="space-y-1.5">
                  <div className="relative h-2 rounded-full overflow-hidden flex bg-slate-200 dark:bg-slate-800">
                    <div className="w-[15%] bg-sky-400/75" title="< 18.5" />
                    <div className="w-[28%] bg-emerald-400/75" title="18.5 - 24.9" />
                    <div className="w-[22%] bg-amber-400/75" title="25.0 - 29.9" />
                    <div className="flex-1 bg-rose-400/75" title="30.0+" />
                  </div>
                  <div className="relative h-3">
                    <div
                      style={{ left: `${markerPct}%` }}
                      className="absolute -top-3.5 -translate-x-1/2 w-2.5 h-3.5 rounded-xs bg-slate-900 dark:bg-white border border-white dark:border-slate-950 shadow-xs"
                    />
                    <div className="flex justify-between text-[10px] font-mono text-slate-400 dark:text-slate-500">
                      <span>18.5</span>
                      <span>25.0</span>
                      <span>30.0</span>
                      <span>38+</span>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Enter your height and weight above to calculate your BMI screening value.
              </p>
            )}

            <div className="flex items-start gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              <Info className="w-3.5 h-3.5 text-sky-500 shrink-0 mt-0.5" />
              <p>
                BMI is a basic population screening measure based on height and weight—it does not
                distinguish muscle from body fat and is not a medical or fitness diagnosis.
              </p>
            </div>
          </div>

          {/* Optional save to history */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
            <label className="block">
              <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                Log Date
              </span>
              <input
                type="date"
                value={dateIso}
                onChange={(e) => setDateIso(e.target.value)}
                className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-xs font-mono text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-400"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                Note (optional)
              </span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={140}
                placeholder="Morning check-in"
                className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-400"
              />
            </label>

            <button
              type="submit"
              disabled={!bmiResult}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 disabled:opacity-45 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save to History</span>
            </button>
          </div>
        </form>
      </div>

      {/* Right: Measurement History */}
      <div className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-5 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Measurement Log
          </h3>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            {sortedHistory.length} {sortedHistory.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        {sortedHistory.length === 0 ? (
          <div className="flex-1 min-h-[200px] flex flex-col items-center justify-center text-center px-3">
            <Scale className="w-6 h-6 text-slate-300 dark:text-slate-600 mb-2" />
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              No saved measurements yet
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 max-w-[240px]">
              Save optional periodic check-ins to track weight or waist trends over time.
            </p>
          </div>
        ) : (
          <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
            {sortedHistory.map((entry) => {
              const entryBmi = calculateBmi(entry.weightKg, entry.heightCm);
              const displayWeight =
                unitSystem === 'metric'
                  ? `${entry.weightKg} kg`
                  : `${fromKg(entry.weightKg, 'lb')} lb`;
              const displayWaist = entry.waistCm
                ? unitSystem === 'metric'
                  ? `${entry.waistCm} cm waist`
                  : `${Math.round((entry.waistCm / 2.54) * 10) / 10} in waist`
                : null;
              return (
                <div
                  key={entry.id}
                  className="flex items-start justify-between gap-2.5 p-3 rounded-lg border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111E]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono font-semibold text-slate-900 dark:text-white">
                        {displayWeight}
                      </span>
                      {entryBmi && (
                        <span className={`text-[11px] font-mono ${entryBmi.toneClass}`}>
                          BMI {entryBmi.bmi.toFixed(1)}
                        </span>
                      )}
                      {displayWaist && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          · {displayWaist}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono">{entry.dateIso}</span>
                      {entry.notes && <span className="truncate">· {entry.notes}</span>}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteMeasurement(entry.id)}
                    aria-label={`Delete measurement from ${entry.dateIso}`}
                    className="p-1 text-slate-400 hover:text-rose-500 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

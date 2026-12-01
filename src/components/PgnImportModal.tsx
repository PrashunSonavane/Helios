import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Check, FileUp, Sparkles, Upload, X } from 'lucide-react';
import { parsePgnImport } from '../lib/chessApi';
import type { ChessGameRecord, ChessPlayerColor, ChessTimeClass } from '../types/chess';

interface PgnImportModalProps {
  open: boolean;
  defaultUsername?: string;
  onClose: () => void;
  onImportGames: (games: ChessGameRecord[]) => void;
}

const SAMPLE_ITALIAN_PGN = `[Event "Rapid Practice Game"]
[Site "Helios Sample OTB"]
[Date "2026.11.28"]
[White "You"]
[Black "Club Opponent"]
[Result "1-0"]
[WhiteElo "1180"]
[BlackElo "1205"]
[ECO "C50"]
[Opening "Italian Game: Giuoco Piano"]
[TimeControl "600"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ 8. Nbxd2 d5 9. exd5 Nxd5 10. Qb3 Na5 11. Qa4+ c6 12. Bxd5 Qxd5 13. O-O O-O 14. Rfe1 b6 15. Re5 Qd6 16. Ne4 Qc7 17. Rc1 Bb7 18. d5 Rad8 19. d6 Rxd6 20. Nxd6 Qxd6 21. Rd1 Qf6 22. Qd4 c5 23. Qd6 Qxd6 24. Rxd6 Nc4 25. Re7 Nxd6 26. Rd7 Bxf3 27. Rxd6 Ba8 28. Rd7 Re8 29. f3 a5 30. Rd6 b5 31. Ra6 Bd5 32. Rxa5 Bc4 33. b3 Bd3 34. a4 Rb8 35. Kf2 Kf8 36. Ke3 Bf1 37. g3 c4 38. Rxb5 Rxb5 39. axb5 cxb3 40. Kd2 Bxb5 41. Kc3 1-0`;

export function PgnImportModal({
  open,
  defaultUsername,
  onClose,
  onImportGames,
}: PgnImportModalProps) {
  const [rawPgn, setRawPgn] = useState('');
  const [myUsername, setMyUsername] = useState(defaultUsername || '');
  const [defaultColor, setDefaultColor] = useState<ChessPlayerColor>('white');
  const [fallbackTimeClass, setFallbackTimeClass] = useState<ChessTimeClass>('rapid');
  const [error, setError] = useState<string | null>(null);
  const [previewGames, setPreviewGames] = useState<ChessGameRecord[] | null>(null);
  const [skippedCount, setSkippedCount] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500_000) {
      setError('PGN file is larger than 500 KB. Please upload a smaller batch (up to 25 games).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setRawPgn(content);
      setPreviewGames(null);
      setError(null);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleValidatePreview = () => {
    setError(null);
    try {
      const res = parsePgnImport(rawPgn, {
        myUsername: myUsername.trim() || undefined,
        defaultUserColor: defaultColor,
        fallbackTimeClass,
      });
      setPreviewGames(res.games);
      setSkippedCount(res.skippedCount);
    } catch (err) {
      setPreviewGames(null);
      setError(err instanceof Error ? err.message : 'Unable to parse PGN text.');
    }
  };

  const handleConfirmImport = () => {
    if (!previewGames || previewGames.length === 0) return;
    onImportGames(previewGames);
    setRawPgn('');
    setPreviewGames(null);
    setError(null);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Import PGN Games"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-2xl rounded-2xl border border-slate-200/90 dark:border-sky-400/25 bg-white dark:bg-[#10192B] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-200/80 dark:border-sky-400/15 bg-slate-50/70 dark:bg-[#0B111E] flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Import PGN Games
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Paste single or multi-game PGNs from Lichess, OTB tournaments, or upload a local .pgn file.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close PGN import modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Upload + Sample Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pgn,.txt"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-slate-700 dark:text-slate-200 hover:border-sky-400 transition-colors"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    <span>Upload .pgn File</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRawPgn(SAMPLE_ITALIAN_PGN);
                      setMyUsername('You');
                      setDefaultColor('white');
                      setPreviewGames(null);
                      setError(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sky-600 dark:text-sky-400 hover:border-sky-400 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Load Sample Game</span>
                  </button>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  Validated via chess.js · up to 25 games
                </span>
              </div>

              {/* Options Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Your Name in PGN (optional)
                  </label>
                  <input
                    type="text"
                    value={myUsername}
                    onChange={(e) => {
                      setMyUsername(e.target.value);
                      setPreviewGames(null);
                    }}
                    placeholder="Auto-detect color"
                    maxLength={60}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Fallback Perspective
                  </label>
                  <select
                    value={defaultColor}
                    onChange={(e) => {
                      setDefaultColor(e.target.value as ChessPlayerColor);
                      setPreviewGames(null);
                    }}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-xs text-slate-900 dark:text-white"
                  >
                    <option value="white">I played White</option>
                    <option value="black">I played Black</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Default Format
                  </label>
                  <select
                    value={fallbackTimeClass}
                    onChange={(e) => {
                      setFallbackTimeClass(e.target.value as ChessTimeClass);
                      setPreviewGames(null);
                    }}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-xs text-slate-900 dark:text-white"
                  >
                    <option value="rapid">Rapid</option>
                    <option value="blitz">Blitz</option>
                    <option value="bullet">Bullet</option>
                    <option value="classical">Classical / OTB</option>
                    <option value="daily">Daily</option>
                  </select>
                </div>
              </div>

              {/* PGN Textarea */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  PGN Text
                </label>
                <textarea
                  rows={8}
                  value={rawPgn}
                  onChange={(e) => {
                    setRawPgn(e.target.value);
                    setPreviewGames(null);
                    setError(null);
                  }}
                  placeholder='[Event "Rated Rapid game"]&#10;[White "PlayerA"]&#10;[Black "PlayerB"]&#10;1. e4 e5 2. Nf3 Nc6 ...'
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-[#0B111E] font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>

              {error && (
                <div className="flex items-start gap-2 p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Validated Preview List */}
              {previewGames && previewGames.length > 0 && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                      Ready to import {previewGames.length} verified game
                      {previewGames.length === 1 ? '' : 's'}
                    </span>
                    {skippedCount > 0 && (
                      <span className="text-amber-600 dark:text-amber-400">
                        {skippedCount} invalid block{skippedCount === 1 ? '' : 's'} skipped
                      </span>
                    )}
                  </div>
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-800 max-h-36 overflow-y-auto">
                    {previewGames.map((g) => (
                      <div
                        key={g.id}
                        className="py-1.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {g.whitePlayer} vs {g.blackPlayer}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {g.eco ? `${g.eco} · ` : ''}
                            {g.openingName} · {g.moveCount} moves · {g.dateIso}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] uppercase text-slate-600 dark:text-slate-300 shrink-0">
                          {g.userColor} · {g.result}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200/80 dark:border-sky-400/15 bg-slate-50/70 dark:bg-[#0B111E] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              >
                Cancel
              </button>
              {!previewGames ? (
                <button
                  type="button"
                  disabled={!rawPgn.trim()}
                  onClick={handleValidatePreview}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white disabled:opacity-40 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Validate &amp; Preview</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    Import {previewGames.length} Game{previewGames.length === 1 ? '' : 's'}
                  </span>
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

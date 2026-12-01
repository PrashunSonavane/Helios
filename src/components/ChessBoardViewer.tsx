import { useEffect, useMemo } from 'react';
import { Chess, type PieceSymbol } from 'chess.js';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  FlipVertical2,
} from 'lucide-react';
import { formatEvalDisplay } from '../lib/chessEngine';
import type { ChessMoveClassification } from '../types/chess';

interface ChessBoardViewerProps {
  fen: string;
  orientation: 'white' | 'black';
  onToggleOrientation: () => void;
  lastMove?: { from: string; to: string; san: string };
  currentClassification?: ChessMoveClassification;
  evalCp: number;
  mateIn?: number;
  hasEngineEval: boolean;
  currentPly: number;
  totalPlies: number;
  onGoToPly: (ply: number) => void;
  whiteLabel: string;
  blackLabel: string;
  whiteRating?: number;
  blackRating?: number;
  keyboardActive?: boolean;
}

/**
 * Crisp inline SVG Staunton piece icons so pieces look identical and razor-sharp
 * across every platform (never relying on inconsistent OS chess Unicode fonts).
 */
function ChessPieceSvg({ type, color }: { type: PieceSymbol; color: 'w' | 'b' }) {
  const fill = color === 'w' ? '#F8FAFC' : '#1E293B';
  const stroke = color === 'w' ? '#0F172A' : '#E2E8F0';
  const detailStroke = color === 'w' ? '#334155' : '#CBD5E1';

  return (
    <svg
      viewBox="0 0 45 45"
      className="w-[84%] h-[84%] select-none drop-shadow-[0_1px_1.5px_rgba(15,23,42,0.35)]"
      aria-hidden="true"
    >
      {type === 'p' && (
        <path
          d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      )}
      {type === 'r' && (
        <g fill={fill} stroke={stroke} strokeWidth="1.75" strokeLinejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
          <path d="M34 14l-3 3H14l-3-3" />
          <path d="M31 17v12.5H14V17" />
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
          <path d="M11 14h23" fill="none" stroke={detailStroke} strokeWidth="1.2" />
        </g>
      )}
      {type === 'n' && (
        <g fill={fill} stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
          <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
          <circle cx="15" cy="15.5" r="1.2" fill={detailStroke} stroke="none" />
        </g>
      )}
      {type === 'b' && (
        <g fill={fill} stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
          <circle cx="22.5" cy="8" r="2.3" />
          <path d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5" fill="none" stroke={detailStroke} strokeWidth="1.4" />
        </g>
      )}
      {type === 'q' && (
        <g fill={fill} stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="6" cy="12" r="2.2" />
          <circle cx="14" cy="9" r="2.2" />
          <circle cx="22.5" cy="8" r="2.2" />
          <circle cx="31" cy="9" r="2.2" />
          <circle cx="39" cy="12" r="2.2" />
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
          <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke={detailStroke} strokeWidth="1.3" />
        </g>
      )}
      {type === 'k' && (
        <g fill={fill} stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22.5 11.63V6M20 8h5" fill="none" />
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
          <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0" fill="none" stroke={detailStroke} strokeWidth="1.3" />
        </g>
      )}
    </svg>
  );
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export function ChessBoardViewer({
  fen,
  orientation,
  onToggleOrientation,
  lastMove,
  currentClassification,
  evalCp,
  mateIn,
  hasEngineEval,
  currentPly,
  totalPlies,
  onGoToPly,
  whiteLabel,
  blackLabel,
  whiteRating,
  blackRating,
  keyboardActive = true,
}: ChessBoardViewerProps) {
  const boardMatrix = useMemo(() => {
    try {
      const c = new Chess(fen);
      return c.board();
    } catch {
      return new Chess().board();
    }
  }, [fen]);

  // Keyboard arrow navigation (Left / Right / Home / End / F to flip)
  useEffect(() => {
    if (!keyboardActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onGoToPly(Math.max(0, currentPly - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        onGoToPly(Math.min(totalPlies, currentPly + 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        onGoToPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        onGoToPly(totalPlies);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        onToggleOrientation();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [keyboardActive, currentPly, totalPlies, onGoToPly, onToggleOrientation]);

  const topPlayer =
    orientation === 'white'
      ? { name: blackLabel, rating: blackRating, colorLabel: 'Black' }
      : { name: whiteLabel, rating: whiteRating, colorLabel: 'White' };
  const bottomPlayer =
    orientation === 'white'
      ? { name: whiteLabel, rating: whiteRating, colorLabel: 'White' }
      : { name: blackLabel, rating: blackRating, colorLabel: 'Black' };

  // Compute White advantage bar share (5% to 95%)
  const clampedCp = Math.max(-800, Math.min(800, evalCp));
  const whitePct =
    mateIn !== undefined
      ? mateIn > 0
        ? 97
        : 3
      : Math.round(50 + (clampedCp / 800) * 45);
  const evalLabel = hasEngineEval ? formatEvalDisplay(evalCp, mateIn) : '0.0';

  const displayRows = orientation === 'white' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const displayCols = orientation === 'white' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

  const badgeOverlayStyle: Record<string, { text: string; bg: string }> = {
    blunder: { text: '??', bg: 'bg-rose-600 text-white' },
    mistake: { text: '?', bg: 'bg-amber-500 text-slate-950' },
    inaccuracy: { text: '?!', bg: 'bg-sky-500 text-slate-950' },
    best: { text: '★', bg: 'bg-emerald-500 text-slate-950' },
  };
  const moveBadge = currentClassification ? badgeOverlayStyle[currentClassification] : undefined;

  return (
    <div className="space-y-2.5">
      {/* Top Player Bar */}
      <div className="flex items-center justify-between text-xs px-1">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-3 h-3 rounded-xs border shrink-0 ${
              topPlayer.colorLabel === 'White'
                ? 'bg-slate-100 border-slate-400'
                : 'bg-slate-800 border-slate-500'
            }`}
          />
          <span className="font-semibold text-slate-900 dark:text-white truncate">
            {topPlayer.name}
          </span>
          {topPlayer.rating && (
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              ({topPlayer.rating})
            </span>
          )}
        </div>
        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          Ply {currentPly}/{totalPlies}
        </span>
      </div>

      {/* Eval Bar + 8x8 Board */}
      <div className="flex items-stretch gap-2.5">
        {/* Objective Centipawn Eval Bar */}
        <div
          className="w-7 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-800 flex flex-col justify-between relative shrink-0"
          title={
            hasEngineEval
              ? `Objective Engine Eval: ${evalLabel} (White perspective)`
              : 'Run Helios Tactical Engine to compute objective centipawn evaluation'
          }
        >
          <div
            className="w-full bg-slate-800 transition-all duration-300"
            style={{
              height: `${orientation === 'white' ? 100 - whitePct : whitePct}%`,
            }}
          />
          <div
            className="w-full bg-slate-100 transition-all duration-300 flex-1"
          />
          <span
            className={`absolute left-0 right-0 text-center font-mono text-[9px] font-bold tabular-nums px-0.5 ${
              (orientation === 'white' && evalCp >= 0) || (orientation === 'black' && evalCp < 0)
                ? 'bottom-1 text-slate-900'
                : 'top-1 text-slate-100'
            }`}
          >
            {hasEngineEval ? evalLabel : '—'}
          </span>
        </div>

        {/* Interactive 8x8 Board */}
        <div className="flex-1 max-w-[480px] aspect-square rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700/90 shadow-sm grid grid-cols-8 grid-rows-8">
          {displayRows.map((r, visualRowIdx) =>
            displayCols.map((c, visualColIdx) => {
              const sqName = `${FILES[c]}${RANKS[r]}`;
              const isLight = (r + c) % 2 === 0;
              const piece = boardMatrix[r][c];
              const isLastFrom = lastMove?.from === sqName;
              const isLastTo = lastMove?.to === sqName;

              let bgClass = isLight
                ? 'bg-[#E8EDF3] dark:bg-[#CBD5E1]'
                : 'bg-[#6A84A2] dark:bg-[#47607E]';
              if (isLastFrom || isLastTo) {
                bgClass = isLight
                  ? 'bg-[#CBE6FB] dark:bg-[#93C5FD]'
                  : 'bg-[#4895D4] dark:bg-[#3B82F6]';
              }

              return (
                <div
                  key={sqName}
                  className={`relative flex items-center justify-center ${bgClass}`}
                >
                  {/* Rank coordinate on left edge */}
                  {visualColIdx === 0 && (
                    <span
                      className={`absolute top-0.5 left-1 text-[9px] font-mono font-semibold leading-none select-none ${
                        isLight ? 'text-slate-600' : 'text-slate-100/90'
                      }`}
                    >
                      {RANKS[r]}
                    </span>
                  )}
                  {/* File coordinate on bottom edge */}
                  {visualRowIdx === 7 && (
                    <span
                      className={`absolute bottom-0.5 right-1 text-[9px] font-mono font-semibold leading-none select-none ${
                        isLight ? 'text-slate-600' : 'text-slate-100/90'
                      }`}
                    >
                      {FILES[c]}
                    </span>
                  )}

                  {piece && <ChessPieceSvg type={piece.type} color={piece.color} />}

                  {isLastTo && moveBadge && (
                    <span
                      className={`absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full text-[9px] font-mono font-bold flex items-center justify-center shadow ${moveBadge.bg}`}
                    >
                      {moveBadge.text}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Bottom Player Bar */}
      <div className="flex items-center justify-between text-xs px-1">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-3 h-3 rounded-xs border shrink-0 ${
              bottomPlayer.colorLabel === 'White'
                ? 'bg-slate-100 border-slate-400'
                : 'bg-slate-800 border-slate-500'
            }`}
          />
          <span className="font-semibold text-slate-900 dark:text-white truncate">
            {bottomPlayer.name}
          </span>
          {bottomPlayer.rating && (
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              ({bottomPlayer.rating})
            </span>
          )}
        </div>
        {lastMove && (
          <span className="text-[11px] font-mono text-sky-600 dark:text-sky-400">
            Last: {lastMove.san}
          </span>
        )}
      </div>

      {/* Transport Controls */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onGoToPly(0)}
            disabled={currentPly === 0}
            aria-label="First move"
            title="Start position (Home)"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-slate-700 dark:text-slate-200 hover:border-sky-400 disabled:opacity-35 transition-colors"
          >
            <ChevronFirst className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onGoToPly(Math.max(0, currentPly - 1))}
            disabled={currentPly === 0}
            aria-label="Previous move"
            title="Previous move (Left arrow)"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-slate-700 dark:text-slate-200 hover:border-sky-400 disabled:opacity-35 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onGoToPly(Math.min(totalPlies, currentPly + 1))}
            disabled={currentPly >= totalPlies}
            aria-label="Next move"
            title="Next move (Right arrow)"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-slate-700 dark:text-slate-200 hover:border-sky-400 disabled:opacity-35 transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onGoToPly(totalPlies)}
            disabled={currentPly >= totalPlies}
            aria-label="Last move"
            title="Final position (End)"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-slate-700 dark:text-slate-200 hover:border-sky-400 disabled:opacity-35 transition-colors"
          >
            <ChevronLast className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden sm:inline text-[11px] font-mono text-slate-400">
            ← / → keys · F flip
          </span>
          <button
            type="button"
            onClick={onToggleOrientation}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-slate-700 dark:text-slate-200 hover:border-sky-400 transition-colors whitespace-nowrap shrink-0"
          >
            <FlipVertical2 className="w-3.5 h-3.5" />
            <span>Flip Board</span>
          </button>
        </div>
      </div>
    </div>
  );
}

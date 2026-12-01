import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Cpu,
  ExternalLink,
  FileUp,
  Info,
  Loader2,
  PauseCircle,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { syncChessComAccount } from '../lib/chessApi';
import {
  CHESS_TIME_CLASS_LABELS,
  computeChessAnalytics,
  type ChessDateRangeFilter,
  type ChessFormatFilter,
} from '../lib/chessAnalysis';
import {
  ENGINE_LABEL,
  analyzeChessGameAsync,
  buildGameTimeline,
  formatEvalDisplay,
} from '../lib/chessEngine';
import { readCachedCoachAdvice, writeCachedCoachAdvice } from '../lib/chessStore';
import { fetchChessCoach } from '../lib/aiClient';
import { ChessBoardViewer } from './ChessBoardViewer';
import { PgnImportModal } from './PgnImportModal';
import type {
  ChessCoachAdvice,
  ChessGameRecord,
  ChessMoveEval,
  ChessProfileConfig,
} from '../types/chess';

interface ChessModuleProps {
  profile: ChessProfileConfig | null;
  games: ChessGameRecord[];
  isModulePaused: boolean;
  isAiAllowed: boolean;
  onSaveProfile: (profile: ChessProfileConfig) => void;
  onMergeGames: (incomingGames: ChessGameRecord[]) => void;
  onUpdateGame: (game: ChessGameRecord) => void;
  onDeleteGame: (gameId: string) => void;
  onOpenSettings: () => void;
}

type ChessSubTab = 'overview' | 'replay';

export function ChessModule({
  profile,
  games,
  isModulePaused,
  isAiAllowed,
  onSaveProfile,
  onMergeGames,
  onUpdateGame,
  onDeleteGame,
  onOpenSettings,
}: ChessModuleProps) {
  const [activeTab, setActiveTab] = useState<ChessSubTab>('overview');
  const [usernameInput, setUsernameInput] = useState(profile?.username || '');
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncStatusNote, setSyncStatusNote] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  // Filters
  const [formatFilter, setFormatFilter] = useState<ChessFormatFilter>('all');
  const [dateRange, setDateRange] = useState<ChessDateRangeFilter>('all');

  // Replay & Engine Lab state
  const pgnGames = useMemo(
    () => games.filter((g) => g.pgn && g.pgn.trim().length > 0),
    [games]
  );
  const [selectedGameId, setSelectedGameId] = useState<string | null>(pgnGames[0]?.id || null);
  const [currentPly, setCurrentPly] = useState(0);
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [moveEvalsByGame, setMoveEvalsByGame] = useState<Record<string, ChessMoveEval[]>>({});

  // Grounded AI Coach state
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [coachAdvice, setCoachAdvice] = useState<ChessCoachAdvice | null>(null);

  useEffect(() => {
    if (profile?.username && !usernameInput) {
      setUsernameInput(profile.username);
    }
  }, [profile?.username, usernameInput]);

  // Keep selectedGameId valid
  useEffect(() => {
    if (pgnGames.length === 0) {
      setSelectedGameId(null);
      return;
    }
    if (!selectedGameId || !pgnGames.some((g) => g.id === selectedGameId)) {
      setSelectedGameId(pgnGames[0].id);
    }
  }, [pgnGames, selectedGameId]);

  const selectedGame = useMemo(
    () => pgnGames.find((g) => g.id === selectedGameId) || null,
    [pgnGames, selectedGameId]
  );

  // Reset board position & load cached coach advice when changing game
  useEffect(() => {
    if (!selectedGame) {
      setCoachAdvice(null);
      return;
    }
    setCurrentPly(0);
    setOrientation(selectedGame.userColor);
    setCoachError(null);
    setCoachAdvice(readCachedCoachAdvice(selectedGame.id));
  }, [selectedGame?.id]);

  const analytics = useMemo(
    () =>
      computeChessAnalytics(games, profile, {
        formatFilter,
        dateRange,
      }),
    [games, profile, formatFilter, dateRange]
  );

  const timeline = useMemo(() => {
    if (!selectedGame?.pgn) return null;
    try {
      return buildGameTimeline(selectedGame.pgn);
    } catch {
      return null;
    }
  }, [selectedGame?.pgn]);

  const activeMoveEvals = selectedGame ? moveEvalsByGame[selectedGame.id] || [] : [];
  const currentFrame = timeline?.frames[currentPly] || timeline?.frames[0];
  const currentMoveEval = currentPly > 0 ? activeMoveEvals[currentPly - 1] : undefined;

  const handleSyncChessCom = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = usernameInput.trim();
    if (!clean) {
      setSyncError('Enter a public Chess.com username first.');
      return;
    }
    setIsSyncing(true);
    setSyncError(null);
    setSyncStatusNote(null);
    try {
      const res = await syncChessComAccount(clean);
      onSaveProfile(res.profile);
      onMergeGames(res.games);
      setSyncStatusNote(
        `Synced ${res.games.length} recent game${res.games.length === 1 ? '' : 's'} from ${
          res.archiveCountFetched
        } monthly archive${res.archiveCountFetched === 1 ? '' : 's'} for ${res.profile.username}.`
      );
      if (res.games.length > 0 && !selectedGameId) {
        setSelectedGameId(res.games[0].id);
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to sync Chess.com profile.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleOpenGameInReplay = (gameId: string) => {
    setSelectedGameId(gameId);
    setActiveTab('replay');
  };

  const handleRunEngine = async () => {
    if (!selectedGame?.pgn || isAnalyzing) return;
    setIsAnalyzing(true);
    setAnalyzeProgress({ done: 0, total: Math.max(1, selectedGame.moveCount * 2) });
    try {
      const { moveEvals, summary } = await analyzeChessGameAsync(
        selectedGame.pgn,
        selectedGame.userColor,
        (done, total) => setAnalyzeProgress({ done, total })
      );
      setMoveEvalsByGame((prev) => ({ ...prev, [selectedGame.id]: moveEvals }));
      onUpdateGame({
        ...selectedGame,
        analysisSummary: summary,
        updatedAtIso: new Date().toISOString(),
      });
    } finally {
      setIsAnalyzing(false);
      setAnalyzeProgress(null);
    }
  };

  const handleAskCoach = async () => {
    if (!selectedGame || coachLoading) return;
    const summary = selectedGame.analysisSummary;
    if (!summary) {
      setCoachError('Run the Helios Tactical Engine on this game first so AI coaching stays strictly grounded in objective evaluations.');
      return;
    }
    setCoachLoading(true);
    setCoachError(null);
    try {
      const advice = await fetchChessCoach({
        game: {
          whitePlayer: selectedGame.whitePlayer,
          blackPlayer: selectedGame.blackPlayer,
          userColor: selectedGame.userColor,
          result: selectedGame.result,
          timeClass: selectedGame.timeClass,
          openingName: selectedGame.openingName,
          eco: selectedGame.eco,
          moveCount: selectedGame.moveCount,
          engineLabel: summary.engineLabel,
          userAccuracy: summary.userAccuracy,
          blunders: summary.blunders,
          mistakes: summary.mistakes,
          inaccuracies: summary.inaccuracies,
        },
        criticalMoments: summary.criticalMoments,
        openingStats: analytics.openings.slice(0, 6).map((o) => ({
          eco: o.eco,
          openingName: o.openingName,
          games: o.games,
          winRate: o.winRate,
          whiteWinRate: o.whiteWinRate,
          blackWinRate: o.blackWinRate,
        })),
        recentSummary: {
          totalGames: analytics.totalGames,
          winRate: analytics.winRate,
          rapidRating: analytics.rapidRating,
        },
      });
      setCoachAdvice(advice);
      writeCachedCoachAdvice(selectedGame.id, advice);
    } catch (err) {
      setCoachError(err instanceof Error ? err.message : 'Unable to reach Helios Chess Coach right now.');
    } finally {
      setCoachLoading(false);
    }
  };

  // Build Rating Trend SVG path
  const ratingChart = useMemo(() => {
    const pts = analytics.ratingTrend;
    if (pts.length < 2) return null;
    const width = 560;
    const height = 135;
    const padX = 28;
    const padY = 18;
    const ratings = pts.map((p) => p.rating);
    const minR = Math.min(...ratings);
    const maxR = Math.max(...ratings);
    const span = Math.max(20, maxR - minR);

    const coords = pts.map((p, idx) => {
      const x = padX + (idx / (pts.length - 1)) * (width - padX * 2);
      const y = height - padY - ((p.rating - minR) / span) * (height - padY * 2);
      return { ...p, x, y };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${
      height - padY
    } L ${coords[0].x.toFixed(1)} ${height - padY} Z`;

    return { width, height, padY, minR, maxR, coords, linePath, areaPath };
  }, [analytics.ratingTrend]);

  // Pair moves into full-move rows for crisp chess notation reading
  const pairedMoves = useMemo(() => {
    if (!timeline) return [];
    const pairs: Array<{
      moveNumber: number;
      white?: { ply: number; san: string; eval?: ChessMoveEval };
      black?: { ply: number; san: string; eval?: ChessMoveEval };
    }> = [];
    for (let i = 0; i < timeline.moves.length; i += 2) {
      pairs.push({
        moveNumber: Math.floor(i / 2) + 1,
        white: {
          ply: i + 1,
          san: timeline.moves[i].san,
          eval: activeMoveEvals[i],
        },
        black: timeline.moves[i + 1]
          ? {
              ply: i + 2,
              san: timeline.moves[i + 1].san,
              eval: activeMoveEvals[i + 1],
            }
          : undefined,
      });
    }
    return pairs;
  }, [timeline, activeMoveEvals]);

  const classificationColor = (cls?: string) => {
    if (cls === 'blunder') return 'text-rose-600 dark:text-rose-400 font-semibold';
    if (cls === 'mistake') return 'text-amber-600 dark:text-amber-400 font-semibold';
    if (cls === 'inaccuracy') return 'text-sky-600 dark:text-sky-400';
    return 'text-slate-700 dark:text-slate-200';
  };

  return (
    <div className="space-y-6">
      {/* Calm Paused Banner */}
      {isModulePaused && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#10192B] text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-2">
            <PauseCircle className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              Chess Intelligence is currently paused in AI &amp; Priorities. Your games remain safe
              and excluded from briefings without penalty.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="text-sky-600 dark:text-sky-400 font-medium hover:underline whitespace-nowrap shrink-0"
          >
            Manage in Settings
          </button>
        </div>
      )}

      {/* Top Header & Chess.com Read-Only Sync Bar */}
      <div className="rounded-2xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white tracking-tight">
              Chess Intelligence
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
              Sync public Chess.com profiles (read-only Published-Data API, no OAuth) or import
              Lichess / OTB PGNs for deterministic opening stats, tactical engine review, and
              grounded coaching.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-sky-400/25 bg-slate-50 dark:bg-[#0B111E] text-slate-800 dark:text-slate-100 hover:border-sky-400 transition-colors whitespace-nowrap shrink-0"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Import PGN</span>
            </button>
          </div>
        </div>

        {/* Public Chess.com Sync Form */}
        <form
          onSubmit={handleSyncChessCom}
          className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800"
        >
          <div className="flex-1 min-w-[220px] flex items-center gap-2">
            <input
              type="text"
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
              placeholder="Public Chess.com username (e.g. Hikaru, GothamChess, or yours)"
              maxLength={60}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B111E] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
            />
            <button
              type="submit"
              disabled={isSyncing || !usernameInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              {isSyncing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
            </button>
          </div>

          {profile && (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {profile.title ? `${profile.title} ` : ''}
                {profile.username}
              </span>
              {profile.lastSyncedAtIso && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[11px]">
                    Synced {new Date(profile.lastSyncedAtIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </>
              )}
              {profile.profileUrl && (
                <a
                  href={profile.profileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline"
                >
                  <span>Profile</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}
        </form>

        {syncError && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{syncError}</span>
          </div>
        )}
        {syncStatusNote && !syncError && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{syncStatusNote}</span>
          </div>
        )}
      </div>

      {/* 4-Format Ratings Telemetry Strip (Real data only) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {analytics.formatBreakdown.map((fmt) => (
          <div
            key={fmt.timeClass}
            className="rounded-xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4 space-y-1.5"
          >
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium">{fmt.label}</span>
              {fmt.bestRating && (
                <span className="font-mono text-[11px] tabular-nums">Best {fmt.bestRating}</span>
              )}
            </div>
            <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {fmt.latestRating !== null ? fmt.latestRating : '—'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {fmt.games > 0 ? (
                <span>
                  <span className="text-emerald-600 dark:text-emerald-400">{fmt.wins}W</span>
                  {' · '}
                  <span className="text-rose-600 dark:text-rose-400">{fmt.losses}L</span>
                  {' · '}
                  <span>{fmt.draws}D</span>
                </span>
              ) : (
                <span>No games synced</span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Primary Segmented Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-[#0B111E]">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'overview'
                ? 'bg-white dark:bg-[#10192B] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Overview &amp; Openings
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('replay')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'replay'
                ? 'bg-white dark:bg-[#10192B] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Replay &amp; Engine Lab ({pgnGames.length})
          </button>
        </div>

        {activeTab === 'overview' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value as ChessFormatFilter)}
              aria-label="Filter by chess format"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-700 dark:text-slate-200"
            >
              <option value="all">All Formats</option>
              <option value="rapid">Rapid</option>
              <option value="blitz">Blitz</option>
              <option value="bullet">Bullet</option>
              <option value="daily">Daily</option>
            </select>
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as ChessDateRangeFilter)}
              aria-label="Filter by date range"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-700 dark:text-slate-200"
            >
              <option value="all">All Dates</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="90d">Last 90 Days</option>
            </select>
          </div>
        )}
      </div>

      {/* TAB 1: OVERVIEW & OPENING INTELLIGENCE */}
      {activeTab === 'overview' && (
        <>
          {games.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-10 text-center space-y-3">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                No chess games synced or imported yet
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Enter your public Chess.com username above to pull your latest monthly archive, or
                import a PGN file (including a ready-to-test sample game) to inspect openings and
                run the tactical engine.
              </p>
              <div className="pt-1 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-500 text-white transition-colors"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>Import PGN / Try Sample Game</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Performance Split + Rating Trend */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Deterministic Summary & White vs Black */}
                <div className="lg:col-span-5 rounded-2xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Match Telemetry
                    </h2>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {analytics.totalGames} games · {analytics.gamesLast7d} in 7d
                    </span>
                  </div>

                  {/* Win / Loss / Draw Horizontal Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        Wins {analytics.wins} ({analytics.winRate}%)
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        Draws {analytics.draws}
                      </span>
                      <span className="text-rose-600 dark:text-rose-400">
                        Losses {analytics.losses}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 flex">
                      {analytics.totalGames > 0 && (
                        <>
                          <div
                            className="bg-emerald-500 h-full"
                            style={{ width: `${(analytics.wins / analytics.totalGames) * 100}%` }}
                          />
                          <div
                            className="bg-slate-400 dark:bg-slate-500 h-full"
                            style={{ width: `${(analytics.draws / analytics.totalGames) * 100}%` }}
                          />
                          <div
                            className="bg-rose-500 h-full"
                            style={{ width: `${(analytics.losses / analytics.totalGames) * 100}%` }}
                          />
                        </>
                      )}
                    </div>
                  </div>

                  {/* White vs Black Split */}
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <div className="space-y-1">
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        As White
                      </span>
                      <div className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                        {analytics.whiteStats.games > 0 ? `${analytics.whiteStats.winRate}%` : '—'}
                      </div>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {analytics.whiteStats.wins}W · {analytics.whiteStats.losses}L ·{' '}
                        {analytics.whiteStats.draws}D
                      </p>
                    </div>
                    <div className="space-y-1">
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        As Black
                      </span>
                      <div className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                        {analytics.blackStats.games > 0 ? `${analytics.blackStats.winRate}%` : '—'}
                      </div>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {analytics.blackStats.wins}W · {analytics.blackStats.losses}L ·{' '}
                        {analytics.blackStats.draws}D
                      </p>
                    </div>
                  </div>
                </div>

                {/* Rating Trend Line Chart */}
                <div className="lg:col-span-7 rounded-2xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-5 flex flex-col justify-between space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-sky-500" />
                      <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Rating Trajectory
                      </h2>
                    </div>
                    {ratingChart && (
                      <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Range {ratingChart.minR}–{ratingChart.maxR}
                      </span>
                    )}
                  </div>

                  {ratingChart ? (
                    <div className="w-full overflow-x-auto">
                      <svg
                        viewBox={`0 0 ${ratingChart.width} ${ratingChart.height}`}
                        className="w-full h-36"
                        role="img"
                        aria-label="Chess rating progression chart"
                      >
                        <defs>
                          <linearGradient id="chessRatingFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.28" />
                            <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0.02" />
                          </linearGradient>
                        </defs>
                        <path d={ratingChart.areaPath} fill="url(#chessRatingFill)" />
                        <path
                          d={ratingChart.linePath}
                          fill="none"
                          stroke="#0EA5E9"
                          strokeWidth="2.2"
                          strokeLinejoin="round"
                        />
                        {ratingChart.coords.map((pt, idx) => (
                          <g key={`${pt.dateIso}_${idx}`}>
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r="3.2"
                              className="fill-sky-500 stroke-white dark:stroke-[#10192B]"
                              strokeWidth="1.5"
                            >
                              <title>
                                {pt.label}: {pt.rating}
                              </title>
                            </circle>
                          </g>
                        ))}
                      </svg>
                    </div>
                  ) : (
                    <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      Sync at least 2 rated Chess.com games or PGNs with Elo headers to plot your
                      rating trajectory.
                    </div>
                  )}
                </div>
              </div>

              {/* Opening Intelligence Table */}
              <div className="rounded-2xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Opening Intelligence
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Parsed from ECO codes and PGN headers. Frequent openings under 45% win rate
                      are flagged for review.
                    </p>
                  </div>
                  {analytics.focusOpenings.length > 0 && (
                    <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                      {analytics.focusOpenings.length} opening
                      {analytics.focusOpenings.length === 1 ? '' : 's'} flagged for study
                    </span>
                  )}
                </div>

                {analytics.openings.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Opening stats populate automatically from Chess.com archives and imported PGNs.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0B111E]/60">
                          <th className="py-2.5 px-4 font-semibold">ECO</th>
                          <th className="py-2.5 px-4 font-semibold">Opening</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Games</th>
                          <th className="py-2.5 px-4 font-semibold text-right">W / L / D</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Win Rate</th>
                          <th className="py-2.5 px-4 font-semibold text-right">White · Black</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                        {analytics.openings.slice(0, 12).map((op) => (
                          <tr
                            key={op.key}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                          >
                            <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">
                              {op.eco}
                            </td>
                            <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 max-w-[260px] truncate">
                              {op.openingName}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {op.games}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              {op.wins}/{op.losses}/{op.draws}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                              {op.winRate}%
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {op.whiteWinRate !== null ? `${op.whiteWinRate}%` : '—'} ·{' '}
                              {op.blackWinRate !== null ? `${op.blackWinRate}%` : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              {op.needsAttention ? (
                                <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                  Review Focus
                                </span>
                              ) : op.winRate >= 60 ? (
                                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                  Strong
                                </span>
                              ) : (
                                <span className="text-slate-400">Balanced</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Recent Games Ledger */}
              <div className="rounded-2xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
                  <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Recent Games &amp; Activity Logs
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Showing {Math.min(games.length, 25)} of {games.length} entries
                  </span>
                </div>
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                  {games.slice(0, 25).map((g) => {
                    const hasPgn = Boolean(g.pgn && g.pgn.trim());
                    return (
                      <div
                        key={g.id}
                        className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/25 transition-colors"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 text-xs">
                            <span
                              className={`font-semibold uppercase font-mono text-[11px] ${
                                g.result === 'win'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : g.result === 'loss'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {g.source === 'quick_log' ? `${g.gameCount}× LOG` : g.result}
                            </span>
                            <span className="font-semibold text-slate-900 dark:text-white truncate">
                              {g.source === 'quick_log'
                                ? g.openingName
                                : `${g.whitePlayer}${g.whiteRating ? ` (${g.whiteRating})` : ''} vs ${g.blackPlayer}${g.blackRating ? ` (${g.blackRating})` : ''}`}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>{CHESS_TIME_CLASS_LABELS[g.timeClass]}</span>
                            <span aria-hidden="true">·</span>
                            <span>{g.dateIso}</span>
                            {g.source !== 'quick_log' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate max-w-[260px]">
                                  {g.eco ? `${g.eco} ` : ''}
                                  {g.openingName}
                                </span>
                              </>
                            )}
                            {g.analysisSummary && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-sky-600 dark:text-sky-400">
                                  {g.analysisSummary.userAccuracy}% acc ({g.analysisSummary.blunders}??{' '}
                                  {g.analysisSummary.mistakes}?)
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {hasPgn && (
                            <button
                              type="button"
                              onClick={() => handleOpenGameInReplay(g.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/25 bg-white dark:bg-[#0B111E] text-sky-700 dark:text-sky-300 hover:border-sky-400 transition-colors"
                            >
                              <Play className="w-3 h-3" />
                              <span>Analyze</span>
                            </button>
                          )}
                          {g.url && (
                            <a
                              href={g.url}
                              target="_blank"
                              rel="noreferrer"
                              aria-label="Open external game link"
                              className="p-1.5 text-slate-400 hover:text-sky-500"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteGame(g.id)}
                            aria-label="Delete game entry"
                            className="p-1.5 text-slate-400 hover:text-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 2: INTERACTIVE REPLAY, OBJECTIVE ENGINE & GROUNDED AI COACH */}
      {activeTab === 'replay' && (
        <>
          {!selectedGame || !timeline ? (
            <div className="rounded-2xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-10 text-center space-y-3">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Select or import a PGN game to open the Analysis Board
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Sync a Chess.com username above or click Import PGN (including our ready-to-play
                sample Italian Game) to replay moves and run objective tactical evaluations.
              </p>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-500 text-white"
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>Import PGN</span>
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Game Selector Bar */}
              <div className="rounded-xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 min-w-[240px]">
                  <select
                    value={selectedGame.id}
                    onChange={(e) => setSelectedGameId(e.target.value)}
                    aria-label="Select game to replay"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B111E] text-xs font-medium text-slate-900 dark:text-white"
                  >
                    {pgnGames.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.dateIso} · {g.whitePlayer} vs {g.blackPlayer} ({g.result.toUpperCase()} ·{' '}
                        {g.openingName})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRunEngine()}
                    disabled={isAnalyzing}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    {isAnalyzing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Cpu className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isAnalyzing && analyzeProgress
                        ? `Evaluating ${analyzeProgress.done}/${analyzeProgress.total}...`
                        : selectedGame.analysisSummary
                        ? 'Re-Run Tactical Engine'
                        : 'Run Tactical Engine'}
                    </span>
                  </button>
                </div>
              </div>

              {/* 2-Column Interactive Board + Engine & Move List */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* Left: Interactive Chessboard + Eval Bar */}
                <div className="xl:col-span-6 rounded-2xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4 sm:p-5">
                  <ChessBoardViewer
                    fen={currentFrame?.fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'}
                    orientation={orientation}
                    onToggleOrientation={() =>
                      setOrientation((o) => (o === 'white' ? 'black' : 'white'))
                    }
                    lastMove={currentFrame?.lastMove}
                    currentClassification={currentMoveEval?.classification}
                    evalCp={currentMoveEval?.evalAfterCp ?? 0}
                    mateIn={currentMoveEval?.mateIn}
                    hasEngineEval={activeMoveEvals.length > 0}
                    currentPly={currentPly}
                    totalPlies={timeline.moves.length}
                    onGoToPly={setCurrentPly}
                    whiteLabel={selectedGame.whitePlayer}
                    blackLabel={selectedGame.blackPlayer}
                    whiteRating={selectedGame.whiteRating}
                    blackRating={selectedGame.blackRating}
                    keyboardActive={activeTab === 'replay' && !importOpen}
                  />
                </div>

                {/* Right: Objective Engine Findings + Clickable Move List */}
                <div className="xl:col-span-6 space-y-4">
                  {/* Objective Engine Findings Card */}
                  <div className="rounded-2xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4 sm:p-5 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <Cpu className="w-4 h-4 text-sky-500" />
                          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                            Objective Engine Findings
                          </h2>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {selectedGame.analysisSummary?.engineLabel || ENGINE_LABEL} · 100%
                          deterministic local search (never AI-guessed).
                        </p>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {selectedGame.eco ? `${selectedGame.eco} · ` : ''}
                        {selectedGame.openingName}
                      </span>
                    </div>

                    {selectedGame.analysisSummary ? (
                      <>
                        <div className="grid grid-cols-4 gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800 text-center">
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Your Accuracy
                            </div>
                            <div className="font-mono text-lg font-bold tabular-nums text-sky-600 dark:text-sky-400">
                              {selectedGame.analysisSummary.userAccuracy}%
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Blunders
                            </div>
                            <div className="font-mono text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">
                              {selectedGame.analysisSummary.blunders}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Mistakes
                            </div>
                            <div className="font-mono text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">
                              {selectedGame.analysisSummary.mistakes}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Inaccuracies
                            </div>
                            <div className="font-mono text-lg font-bold tabular-nums text-slate-700 dark:text-slate-200">
                              {selectedGame.analysisSummary.inaccuracies}
                            </div>
                          </div>
                        </div>

                        {/* Current Move Eval Strip */}
                        {currentMoveEval && (
                          <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0B111E] border border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span>
                              Move {currentMoveEval.moveNumber}
                              {currentMoveEval.color === 'w' ? '.' : '...'}{' '}
                              <strong className={classificationColor(currentMoveEval.classification)}>
                                {currentMoveEval.san}
                              </strong>{' '}
                              <span className="text-slate-500 dark:text-slate-400">
                                ({currentMoveEval.classification} · -{currentMoveEval.cpLoss} cp)
                              </span>
                            </span>
                            {currentMoveEval.bestMoveSan &&
                              currentMoveEval.bestMoveSan !== currentMoveEval.san && (
                                <span className="font-mono text-emerald-600 dark:text-emerald-400">
                                  Engine best: {currentMoveEval.bestMoveSan}
                                </span>
                              )}
                          </div>
                        )}

                        {/* Critical Turning Points Jump List */}
                        {selectedGame.analysisSummary.criticalMoments.length > 0 && (
                          <div className="space-y-1.5">
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              Key Turning Points (click to jump)
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                              {selectedGame.analysisSummary.criticalMoments.map((m) => (
                                <button
                                  key={`${m.ply}_${m.playedSan}`}
                                  type="button"
                                  onClick={() => setCurrentPly(m.ply)}
                                  className={`px-2.5 py-2 rounded-lg border text-left text-xs transition-colors ${
                                    currentPly === m.ply
                                      ? 'border-sky-500 bg-sky-500/10'
                                      : 'border-slate-200 dark:border-slate-800 hover:border-sky-400/50 bg-slate-50/60 dark:bg-[#0B111E]'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                                      {m.moveNumber}
                                      {m.color === 'w' ? '.' : '...'} {m.playedSan}
                                    </span>
                                    <span
                                      className={`font-mono text-[10px] uppercase ${classificationColor(
                                        m.classification
                                      )}`}
                                    >
                                      {m.classification} (-{m.cpLoss}cp)
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                                    Best: {m.bestMoveSan} · Eval {formatEvalDisplay(m.evalAfterCp)}
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="py-3 text-xs text-slate-500 dark:text-slate-400">
                        Click <strong>Run Tactical Engine</strong> above to evaluate every move,
                        populate the evaluation bar, and flag exact Blunders, Mistakes, and
                        Inaccuracies locally in your browser.
                      </div>
                    )}
                  </div>

                  {/* Clickable Move List */}
                  <div className="rounded-2xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        Move Notation
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {selectedGame.moveCount} moves
                      </span>
                    </div>
                    <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70 font-mono text-xs">
                      {pairedMoves.map((row) => (
                        <div key={row.moveNumber} className="grid grid-cols-12 py-1 items-center">
                          <span className="col-span-2 text-slate-400 tabular-nums">
                            {row.moveNumber}.
                          </span>
                          <button
                            type="button"
                            onClick={() => row.white && setCurrentPly(row.white.ply)}
                            className={`col-span-5 text-left px-2 py-0.5 rounded transition-colors ${
                              row.white && currentPly === row.white.ply
                                ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300 font-bold'
                                : `hover:bg-slate-100 dark:hover:bg-slate-800 ${classificationColor(
                                    row.white?.eval?.classification
                                  )}`
                            }`}
                          >
                            {row.white?.san}
                          </button>
                          {row.black ? (
                            <button
                              type="button"
                              onClick={() => setCurrentPly(row.black!.ply)}
                              className={`col-span-5 text-left px-2 py-0.5 rounded transition-colors ${
                                currentPly === row.black.ply
                                  ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300 font-bold'
                                  : `hover:bg-slate-100 dark:hover:bg-slate-800 ${classificationColor(
                                      row.black.eval?.classification
                                    )}`
                              }`}
                            >
                              {row.black.san}
                            </button>
                          ) : (
                            <span className="col-span-5" />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Grounded AI Chess Coach Panel (Clearly separated from Engine Findings) */}
              <div className="rounded-2xl border border-slate-200/90 dark:border-sky-400/20 bg-white dark:bg-[#10192B] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Brain className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
                      <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Grounded Chess AI Coach
                      </h2>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Translates your deterministic Engine Findings and opening history into plain
                      chess concepts. AI never invents centipawn scores or lines.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleAskCoach()}
                    disabled={coachLoading || !selectedGame.analysisSummary || !isAiAllowed}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
                  >
                    {coachLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {coachLoading
                        ? 'Reviewing Engine Data...'
                        : coachAdvice
                        ? 'Refresh AI Coaching'
                        : 'Explain With AI Coach'}
                    </span>
                  </button>
                </div>

                {!isAiAllowed && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111E] text-xs text-slate-600 dark:text-slate-400">
                    <div className="flex items-center gap-2">
                      <Info className="w-4 h-4 shrink-0" />
                      <span>AI access is currently turned off for Chess Intelligence.</span>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="text-sky-600 dark:text-sky-400 font-medium hover:underline"
                    >
                      Enable in Settings
                    </button>
                  </div>
                )}

                {coachError && (
                  <div className="flex items-start gap-2 px-3 py-2 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{coachError}</span>
                  </div>
                )}

                {coachAdvice ? (
                  <div className="space-y-4 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <div className="space-y-1">
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {coachAdvice.headline}
                      </h3>
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {coachAdvice.gameVerdict}
                      </p>
                    </div>

                    {coachAdvice.moveExplanations.length > 0 && (
                      <div className="space-y-2">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          Engine Findings vs. AI Coaching Explanation
                        </span>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {coachAdvice.moveExplanations.map((ex, idx) => (
                            <div
                              key={`${ex.moveLabel}_${idx}`}
                              className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B111E] space-y-2 text-xs"
                            >
                              <div className="font-mono font-semibold text-slate-900 dark:text-white">
                                {ex.moveLabel}
                              </div>
                              <div className="text-[11px] font-mono text-sky-700 dark:text-sky-300">
                                Engine Finding: {ex.engineFinding}
                              </div>
                              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                                AI Coaching: {ex.coachingExplanation}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                      <div className="space-y-1.5">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          Recurring Patterns
                        </span>
                        <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                          {coachAdvice.recurringPatterns.map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="space-y-2 text-xs">
                        <div>
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            Next Study Focus:{' '}
                          </span>
                          <span className="text-slate-600 dark:text-slate-300">
                            {coachAdvice.studyFocus}
                          </span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            15-Min Drill:{' '}
                          </span>
                          <span className="text-slate-600 dark:text-slate-300">
                            {coachAdvice.drillSuggestion}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedGame.analysisSummary
                      ? 'Engine data is ready. Click "Explain With AI Coach" to receive a conceptual breakdown grounded strictly in these turning points.'
                      : 'Run the Tactical Engine first so the AI Coach has objective centipawn findings to explain.'}
                  </p>
                )}
              </div>
            </div>
          )}
        </>
      )}

      <PgnImportModal
        open={importOpen}
        defaultUsername={profile?.username}
        onClose={() => setImportOpen(false)}
        onImportGames={(imported) => {
          onMergeGames(imported);
          if (imported.length > 0) {
            setSelectedGameId(imported[0].id);
            setActiveTab('replay');
          }
        }}
      />
    </div>
  );
}

import { addDaysIso, getTodayIso } from '../data/gateSyllabus';
import type {
  ChessAnalyticsSummary,
  ChessGameRecord,
  ChessOpeningStat,
  ChessProfileConfig,
  ChessRatingPoint,
  ChessTimeClass,
} from '../types/chess';

export const CHESS_TIME_CLASS_LABELS: Record<ChessTimeClass, string> = {
  rapid: 'Rapid',
  blitz: 'Blitz',
  bullet: 'Bullet',
  daily: 'Daily',
  classical: 'Classical',
  other: 'Other',
};

/**
 * Curated ECO (Encyclopaedia of Chess Openings) prefix lookup so PGNs that only
 * provide an ECO code (e.g. "B20" or "C50") still display clean, accurate opening names.
 */
const ECO_OPENING_MAP: Record<string, string> = {
  A00: 'Irregular Opening',
  A01: 'Nimzo-Larsen Attack',
  A02: "Bird's Opening",
  A04: 'Reti Opening',
  A06: 'Reti Opening',
  A10: 'English Opening',
  A20: 'English Opening (Reversed Sicilian)',
  A40: "Queen's Pawn Opening",
  A45: 'Trompowsky / London System',
  A46: "Queen's Pawn Game",
  A48: "King's Indian / London System",
  A50: 'Indian Defense',
  A80: 'Dutch Defense',
  B00: "King's Pawn Opening",
  B01: 'Scandinavian Defense',
  B02: "Alekhine's Defense",
  B06: 'Modern Defense',
  B07: 'Pirc Defense',
  B10: 'Caro-Kann Defense',
  B12: 'Caro-Kann Defense (Advance)',
  B13: 'Caro-Kann Defense (Exchange)',
  B20: 'Sicilian Defense',
  B21: 'Sicilian Defense (Smith-Morra / McDonnell)',
  B22: 'Sicilian Defense (Alapin)',
  B23: 'Sicilian Defense (Closed)',
  B30: 'Sicilian Defense (Rossolimo / Old Sicilian)',
  B32: 'Sicilian Defense (Open)',
  B40: 'Sicilian Defense',
  B50: 'Sicilian Defense',
  B70: 'Sicilian Defense (Dragon)',
  B80: 'Sicilian Defense (Scheveningen)',
  B90: 'Sicilian Defense (Najdorf)',
  C00: 'French Defense',
  C01: 'French Defense (Exchange)',
  C02: 'French Defense (Advance)',
  C10: 'French Defense (Classical)',
  C20: "King's Pawn Game",
  C23: "Bishop's Opening",
  C25: 'Vienna Game',
  C30: "King's Gambit",
  C40: "King's Knight Opening",
  C41: 'Philidor Defense',
  C42: "Petrov's Defense",
  C44: 'Scotch / Ponziani Game',
  C45: 'Scotch Game',
  C46: 'Three Knights Game',
  C47: 'Four Knights Game',
  C50: 'Italian Game',
  C51: 'Evans Gambit',
  C53: 'Italian Game (Giuoco Piano)',
  C55: 'Italian Game (Two Knights Defense)',
  C60: 'Ruy Lopez',
  C65: 'Ruy Lopez (Berlin Defense)',
  C70: 'Ruy Lopez (Morphy Defense)',
  D00: "Queen's Pawn Game",
  D02: "Queen's Pawn Game (London System)",
  D06: "Queen's Gambit",
  D07: "Queen's Gambit Declined (Chigorin)",
  D10: 'Slav Defense',
  D20: "Queen's Gambit Accepted",
  D30: "Queen's Gambit Declined",
  D35: "Queen's Gambit Declined (Exchange)",
  D70: 'Grunfeld Defense',
  E00: 'Catalan / Indian Game',
  E20: 'Nimzo-Indian Defense',
  E60: "King's Indian Defense",
};

export function resolveOpeningName(eco?: string, rawHeader?: string, ecoUrl?: string): string {
  const cleanedHeader = (rawHeader || '').trim();
  if (cleanedHeader && cleanedHeader !== '?' && cleanedHeader.toLowerCase() !== 'unknown') {
    return cleanedHeader.slice(0, 100);
  }
  if (ecoUrl) {
    const slug = ecoUrl.split('/openings/')[1] || ecoUrl.split('/').pop() || '';
    if (slug) {
      const readable = decodeURIComponent(slug)
        .replace(/[-_]+/g, ' ')
        .replace(/\b\d+\..*$/, '')
        .trim();
      if (readable.length >= 3) {
        return readable.slice(0, 100);
      }
    }
  }
  const cleanEco = (eco || '').trim().toUpperCase();
  if (cleanEco && ECO_OPENING_MAP[cleanEco]) {
    return ECO_OPENING_MAP[cleanEco];
  }
  if (cleanEco.length === 3) {
    const prefix = `${cleanEco[0]}${cleanEco[1]}0`;
    if (ECO_OPENING_MAP[prefix]) {
      return ECO_OPENING_MAP[prefix];
    }
    const group = cleanEco[0];
    if (group === 'A') return 'Flank / Queen Pawn Opening';
    if (group === 'B') return 'Semi-Open Game';
    if (group === 'C') return 'Open Game / French Defense';
    if (group === 'D') return 'Closed Game';
    if (group === 'E') return 'Indian Defense';
  }
  return 'Unclassified Opening';
}

export type ChessDateRangeFilter = 'all' | '7d' | '30d' | '90d';
export type ChessFormatFilter = 'all' | 'rapid' | 'blitz' | 'bullet' | 'daily';

export function filterChessGames(
  games: ChessGameRecord[],
  formatFilter: ChessFormatFilter,
  dateRange: ChessDateRangeFilter,
  now = new Date()
): ChessGameRecord[] {
  const cutoffIso =
    dateRange === '7d'
      ? addDaysIso(now, -6)
      : dateRange === '30d'
      ? addDaysIso(now, -29)
      : dateRange === '90d'
      ? addDaysIso(now, -89)
      : null;

  return games.filter((g) => {
    if (formatFilter !== 'all' && g.timeClass !== formatFilter) return false;
    if (cutoffIso && g.dateIso < cutoffIso) return false;
    return true;
  });
}

function getUserRatingFromGame(game: ChessGameRecord): number | null {
  const rating = game.userColor === 'white' ? game.whiteRating : game.blackRating;
  return typeof rating === 'number' && Number.isFinite(rating) && rating > 0 ? Math.round(rating) : null;
}

/**
 * Computes 100% deterministic chess statistics directly from synced / imported / logged games
 * and Chess.com profile snapshots. Never fabricates ratings or missing history.
 */
export function computeChessAnalytics(
  allGames: ChessGameRecord[],
  profile: ChessProfileConfig | null,
  options?: {
    formatFilter?: ChessFormatFilter;
    dateRange?: ChessDateRangeFilter;
    now?: Date;
  }
): ChessAnalyticsSummary {
  const now = options?.now || new Date();
  const formatFilter = options?.formatFilter || 'all';
  const dateRange = options?.dateRange || 'all';
  const filtered = filterChessGames(allGames, formatFilter, dateRange, now);

  const weekStartIso = addDaysIso(now, -6);
  const todayIso = getTodayIso(now);

  let totalGames = 0;
  let pgnGamesCount = 0;
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let analyzedGamesCount = 0;

  const white = { games: 0, wins: 0, losses: 0, draws: 0 };
  const black = { games: 0, wins: 0, losses: 0, draws: 0 };

  const openingBuckets = new Map<
    string,
    {
      eco: string;
      openingName: string;
      games: number;
      wins: number;
      losses: number;
      draws: number;
      whiteGames: number;
      whiteWins: number;
      blackGames: number;
      blackWins: number;
    }
  >();

  for (const g of filtered) {
    const count = Math.max(1, Math.round(Number(g.gameCount) || 1));
    totalGames += count;
    if (g.pgn && g.pgn.trim().length > 0) pgnGamesCount += 1;
    if (g.analysisSummary) analyzedGamesCount += 1;

    if (g.result === 'win') wins += count;
    else if (g.result === 'loss') losses += count;
    else draws += count;

    if (g.source !== 'quick_log') {
      const side = g.userColor === 'white' ? white : black;
      side.games += count;
      if (g.result === 'win') side.wins += count;
      else if (g.result === 'loss') side.losses += count;
      else side.draws += count;

      const ecoKey = (g.eco || '—').toUpperCase();
      const opName = g.openingName || resolveOpeningName(g.eco);
      const bucketKey = `${ecoKey}::${opName}`;
      const existing = openingBuckets.get(bucketKey) || {
        eco: ecoKey,
        openingName: opName,
        games: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        whiteGames: 0,
        whiteWins: 0,
        blackGames: 0,
        blackWins: 0,
      };
      existing.games += count;
      if (g.result === 'win') existing.wins += count;
      else if (g.result === 'loss') existing.losses += count;
      else existing.draws += count;

      if (g.userColor === 'white') {
        existing.whiteGames += count;
        if (g.result === 'win') existing.whiteWins += count;
      } else {
        existing.blackGames += count;
        if (g.result === 'win') existing.blackWins += count;
      }
      openingBuckets.set(bucketKey, existing);
    }
  }

  // Rolling 7d game count across ALL games (used for Goals & Weekly Review)
  const gamesLast7d = allGames
    .filter((g) => g.dateIso >= weekStartIso && g.dateIso <= todayIso)
    .reduce((sum, g) => sum + Math.max(1, Math.round(Number(g.gameCount) || 1)), 0);

  // Format breakdown across all games (combined with Chess.com profile ratings if available)
  const coreFormats: Array<'rapid' | 'blitz' | 'bullet' | 'daily'> = [
    'rapid',
    'blitz',
    'bullet',
    'daily',
  ];
  const formatBreakdown = coreFormats.map((tc) => {
    const tcGames = allGames.filter((g) => g.timeClass === tc);
    const sorted = [...tcGames].sort((a, b) => b.playedAtIso.localeCompare(a.playedAtIso));
    const latestFromGames = sorted.map(getUserRatingFromGame).find((r): r is number => r !== null) ?? null;
    const profileSnap = profile?.ratings?.[tc];
    const gameWins = tcGames.reduce((s, g) => s + (g.result === 'win' ? g.gameCount || 1 : 0), 0);
    const gameLosses = tcGames.reduce((s, g) => s + (g.result === 'loss' ? g.gameCount || 1 : 0), 0);
    const gameDraws = tcGames.reduce((s, g) => s + (g.result === 'draw' ? g.gameCount || 1 : 0), 0);

    return {
      timeClass: tc as ChessTimeClass,
      label: CHESS_TIME_CLASS_LABELS[tc],
      games: profileSnap ? profileSnap.wins + profileSnap.losses + profileSnap.draws : tcGames.reduce((s, g) => s + (g.gameCount || 1), 0),
      wins: profileSnap ? profileSnap.wins : gameWins,
      losses: profileSnap ? profileSnap.losses : gameLosses,
      draws: profileSnap ? profileSnap.draws : gameDraws,
      latestRating: profileSnap?.current ?? latestFromGames,
      bestRating: profileSnap?.best ?? null,
    };
  });

  const rapidRating =
    profile?.ratings?.rapid?.current ??
    formatBreakdown.find((f) => f.timeClass === 'rapid')?.latestRating ??
    null;

  // Opening Intelligence sorted by frequency
  const openings: ChessOpeningStat[] = Array.from(openingBuckets.entries())
    .map(([key, b]) => {
      const winRate = b.games > 0 ? Math.round((b.wins / b.games) * 100) : 0;
      const whiteWinRate = b.whiteGames > 0 ? Math.round((b.whiteWins / b.whiteGames) * 100) : null;
      const blackWinRate = b.blackGames > 0 ? Math.round((b.blackWins / b.blackGames) * 100) : null;
      // Highlight openings played at least twice with <45% win rate
      const needsAttention = b.games >= 2 && winRate < 45;
      return {
        key,
        eco: b.eco,
        openingName: b.openingName,
        games: b.games,
        wins: b.wins,
        losses: b.losses,
        draws: b.draws,
        winRate,
        whiteGames: b.whiteGames,
        whiteWinRate,
        blackGames: b.blackGames,
        blackWinRate,
        needsAttention,
      };
    })
    .sort((a, b) => b.games - a.games || a.winRate - b.winRate);

  const focusOpenings = openings.filter((o) => o.needsAttention).slice(0, 4);

  // Chronological rating trend from real rated/unrated games that carry a user rating
  const ratingTrend: ChessRatingPoint[] = [...filtered]
    .filter((g) => getUserRatingFromGame(g) !== null)
    .sort((a, b) => a.playedAtIso.localeCompare(b.playedAtIso))
    .slice(-24)
    .map((g) => ({
      dateIso: g.dateIso,
      rating: getUserRatingFromGame(g)!,
      timeClass: g.timeClass,
      label: `${g.dateIso.slice(5)} · ${CHESS_TIME_CLASS_LABELS[g.timeClass]}`,
    }));

  const winRate = totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0;

  return {
    totalGames,
    pgnGamesCount,
    wins,
    losses,
    draws,
    winRate,
    whiteStats: {
      ...white,
      winRate: white.games > 0 ? Math.round((white.wins / white.games) * 100) : 0,
    },
    blackStats: {
      ...black,
      winRate: black.games > 0 ? Math.round((black.wins / black.games) * 100) : 0,
    },
    formatBreakdown,
    openings,
    focusOpenings,
    ratingTrend,
    gamesLast7d,
    rapidRating,
    analyzedGamesCount,
  };
}

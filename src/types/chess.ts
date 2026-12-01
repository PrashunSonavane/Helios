export type ChessTimeClass = 'rapid' | 'blitz' | 'bullet' | 'daily' | 'classical' | 'other';

export type ChessGameSource = 'chess_com' | 'pgn_import' | 'quick_log';

export type ChessGameResult = 'win' | 'loss' | 'draw';

export type ChessPlayerColor = 'white' | 'black';

export interface ChessRatingSnapshot {
  current: number;
  best?: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface ChessProfileConfig {
  username: string;
  avatarUrl?: string;
  title?: string;
  countryCode?: string;
  profileUrl?: string;
  lastSyncedAtIso?: string;
  ratings: {
    rapid?: ChessRatingSnapshot;
    blitz?: ChessRatingSnapshot;
    bullet?: ChessRatingSnapshot;
    daily?: ChessRatingSnapshot;
  };
  updatedAtIso: string;
}

export type ChessMoveClassification =
  | 'book'
  | 'best'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export interface ChessMoveEval {
  ply: number; // 1-based half-move index
  moveNumber: number; // 1-based full-move index
  color: 'w' | 'b';
  san: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  evalBeforeCp: number; // from White's perspective
  evalAfterCp: number; // from White's perspective
  mateIn?: number; // positive = White mates, negative = Black mates
  cpLoss: number; // centipawn loss for the moving side (>= 0)
  bestMoveSan?: string;
  classification: ChessMoveClassification;
}

export interface ChessCriticalMoment {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  playedSan: string;
  bestMoveSan: string;
  evalBeforeCp: number;
  evalAfterCp: number;
  cpLoss: number;
  classification: 'inaccuracy' | 'mistake' | 'blunder';
  fenBefore: string;
}

export interface ChessAnalysisSummary {
  analyzedAtIso: string;
  engineLabel: string;
  depth: number;
  whiteAccuracy: number;
  blackAccuracy: number;
  userAccuracy: number;
  blunders: number;
  mistakes: number;
  inaccuracies: number;
  criticalMoments: ChessCriticalMoment[];
}

export interface ChessGameRecord {
  id: string;
  source: ChessGameSource;
  url?: string;
  playedAtIso: string;
  dateIso: string; // YYYY-MM-DD
  timeClass: ChessTimeClass;
  timeControl?: string;
  rated: boolean;
  userColor: ChessPlayerColor;
  whitePlayer: string;
  blackPlayer: string;
  whiteRating?: number;
  blackRating?: number;
  result: ChessGameResult;
  termination?: string;
  eco?: string;
  openingName: string;
  pgn: string;
  moveCount: number;
  /** Number of games represented (1 for full synced/PGN games, >=1 for Quick Capture activity logs). */
  gameCount: number;
  notes?: string;
  analysisSummary?: ChessAnalysisSummary;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface ChessOpeningStat {
  key: string;
  eco: string;
  openingName: string;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  whiteGames: number;
  whiteWinRate: number | null;
  blackGames: number;
  blackWinRate: number | null;
  needsAttention: boolean;
}

export interface ChessRatingPoint {
  dateIso: string;
  rating: number;
  timeClass: ChessTimeClass;
  label: string;
}

export interface ChessAnalyticsSummary {
  totalGames: number;
  pgnGamesCount: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  whiteStats: { games: number; wins: number; losses: number; draws: number; winRate: number };
  blackStats: { games: number; wins: number; losses: number; draws: number; winRate: number };
  formatBreakdown: Array<{
    timeClass: ChessTimeClass;
    label: string;
    games: number;
    wins: number;
    losses: number;
    draws: number;
    latestRating: number | null;
    bestRating: number | null;
  }>;
  openings: ChessOpeningStat[];
  focusOpenings: ChessOpeningStat[];
  ratingTrend: ChessRatingPoint[];
  gamesLast7d: number;
  rapidRating: number | null;
  analyzedGamesCount: number;
}

export interface ChessCoachAdvice {
  headline: string;
  gameVerdict: string;
  moveExplanations: Array<{
    moveLabel: string;
    engineFinding: string;
    coachingExplanation: string;
  }>;
  recurringPatterns: string[];
  studyFocus: string;
  drillSuggestion: string;
  generatedAtIso: string;
}

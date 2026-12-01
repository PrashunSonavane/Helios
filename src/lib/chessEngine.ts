import { Chess, type Move, type PieceSymbol } from 'chess.js';
import type {
  ChessAnalysisSummary,
  ChessCriticalMoment,
  ChessMoveClassification,
  ChessMoveEval,
  ChessPlayerColor,
} from '../types/chess';

export const ENGINE_LABEL = 'Helios Tactical Engine (Deterministic Alpha-Beta · Depth 2 + Quiescence)';

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Classical Piece-Square Tables (White perspective, rank 8 at index 0 -> rank 1 at index 7)
const PST: Record<PieceSymbol, number[]> = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 22, 22, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  k: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ],
};

const MATE_SCORE = 100000;

/**
 * Static board evaluation in centipawns from White's perspective.
 * Includes material, piece-square positioning, bishop pair, and checkmate/draw detection.
 */
export function evaluatePositionWhiteCp(chess: Chess): number {
  if (chess.isCheckmate()) {
    // Side to move is checkmated
    return chess.turn() === 'w' ? -MATE_SCORE : MATE_SCORE;
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition()) {
    return 0;
  }

  const board = chess.board();
  let score = 0;
  let whiteBishops = 0;
  let blackBishops = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      const base = PIECE_VALUES[sq.type];
      const idx = sq.color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
      const pstBonus = PST[sq.type][idx] || 0;
      if (sq.color === 'w') {
        score += base + pstBonus;
        if (sq.type === 'b') whiteBishops += 1;
      } else {
        score -= base + pstBonus;
        if (sq.type === 'b') blackBishops += 1;
      }
    }
  }

  if (whiteBishops >= 2) score += 28;
  if (blackBishops >= 2) score -= 28;

  return score;
}

function scoreMoveOrdering(m: Move): number {
  let s = 0;
  if (m.captured) {
    s += 10 * PIECE_VALUES[m.captured] - PIECE_VALUES[m.piece];
  }
  if (m.promotion) {
    s += PIECE_VALUES[m.promotion];
  }
  if (m.san.includes('+')) s += 45;
  if (m.san.includes('#')) s += 50000;
  return s;
}

/**
 * Lightweight quiescence search over tactical captures to avoid horizon-effect blunders
 * (e.g. thinking a queen capturing a defended pawn wins a pawn!).
 */
function quiesce(chess: Chess, alpha: number, beta: number, qDepth: number): number {
  const standPatRaw = evaluatePositionWhiteCp(chess);
  const sideSign = chess.turn() === 'w' ? 1 : -1;
  const standPat = standPatRaw * sideSign;

  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;
  if (qDepth <= 0) return alpha;

  const captures = chess
    .moves({ verbose: true })
    .filter((m) => Boolean(m.captured || m.promotion))
    .sort((a, b) => scoreMoveOrdering(b) - scoreMoveOrdering(a))
    .slice(0, 12);

  for (const move of captures) {
    chess.move(move);
    const score = -quiesce(chess, -beta, -alpha, qDepth - 1);
    chess.undo();

    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }

  return alpha;
}

/**
 * Negamax alpha-beta search returning score from the side-to-move's perspective.
 */
function negamax(chess: Chess, depth: number, alpha: number, beta: number): number {
  if (chess.isCheckmate()) {
    return -(MATE_SCORE - (4 - depth) * 100);
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition()) {
    return 0;
  }
  if (depth <= 0) {
    return quiesce(chess, alpha, beta, 2);
  }

  const moves = chess.moves({ verbose: true });
  moves.sort((a, b) => scoreMoveOrdering(b) - scoreMoveOrdering(a));

  let best = -Infinity;
  for (const move of moves) {
    chess.move(move);
    const val = -negamax(chess, depth - 1, -beta, -alpha);
    chess.undo();

    if (val > best) best = val;
    if (val > alpha) alpha = val;
    if (alpha >= beta) break;
  }

  return best;
}

function findBestMove(
  chess: Chess,
  depth = 2
): { bestMoveSan: string; bestEvalWhiteCp: number; mateIn?: number } {
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) {
    return { bestMoveSan: '', bestEvalWhiteCp: evaluatePositionWhiteCp(chess) };
  }

  moves.sort((a, b) => scoreMoveOrdering(b) - scoreMoveOrdering(a));
  const turnSign = chess.turn() === 'w' ? 1 : -1;

  let bestScore = -Infinity;
  let bestMove = moves[0];
  let alpha = -Infinity;
  const beta = Infinity;

  for (const move of moves) {
    chess.move(move);
    const score = -negamax(chess, depth - 1, -beta, -alpha);
    chess.undo();

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
    if (score > alpha) alpha = score;
  }

  const bestEvalWhiteCp = Math.max(-MATE_SCORE, Math.min(MATE_SCORE, Math.round(bestScore * turnSign)));
  const mateIn =
    Math.abs(bestEvalWhiteCp) >= MATE_SCORE - 500
      ? bestEvalWhiteCp > 0
        ? 1
        : -1
      : undefined;

  return {
    bestMoveSan: bestMove.san,
    bestEvalWhiteCp,
    mateIn,
  };
}

function classifyMove(ply: number, cpLoss: number, playedWasBest: boolean): ChessMoveClassification {
  if (ply <= 4 && cpLoss <= 40) return 'book';
  if (playedWasBest || cpLoss <= 25) return 'best';
  if (cpLoss <= 75) return 'good';
  if (cpLoss <= 165) return 'inaccuracy';
  if (cpLoss <= 300) return 'mistake';
  return 'blunder';
}

function computeSideAccuracy(losses: number[]): number {
  if (losses.length === 0) return 100;
  const avgLoss = losses.reduce((s, v) => s + Math.min(v, 500), 0) / losses.length;
  // Standard exponential accuracy curve calibrated to centipawn loss
  const acc = Math.round(103.1668 * Math.exp(-0.004354 * avgLoss) - 3.1669);
  return Math.max(5, Math.min(100, acc));
}

export function formatEvalDisplay(evalCp: number, mateIn?: number): string {
  if (mateIn !== undefined) {
    return mateIn > 0 ? `M${mateIn}` : `-M${Math.abs(mateIn)}`;
  }
  if (Math.abs(evalCp) >= MATE_SCORE - 500) {
    return evalCp > 0 ? '#W' : '#B';
  }
  const pawns = evalCp / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

export interface GameTimelineFrame {
  ply: number; // 0 = starting position
  fen: string;
  lastMove?: { from: string; to: string; san: string };
}

export function buildGameTimeline(pgn: string): {
  frames: GameTimelineFrame[];
  moves: Move[];
} {
  const parser = new Chess();
  parser.loadPgn(pgn);
  const history = parser.history({ verbose: true });

  const replay = new Chess();
  const frames: GameTimelineFrame[] = [{ ply: 0, fen: replay.fen() }];

  history.forEach((m, idx) => {
    replay.move(m);
    frames.push({
      ply: idx + 1,
      fen: replay.fen(),
      lastMove: { from: m.from, to: m.to, san: m.san },
    });
  });

  return { frames, moves: history };
}

/**
 * Runs objective, deterministic move-by-move alpha-beta analysis asynchronously
 * (yielding to the main thread every 3 plies so the board stays smooth and interactive).
 */
export async function analyzeChessGameAsync(
  pgn: string,
  userColor: ChessPlayerColor,
  onProgress?: (currentPly: number, totalPlies: number) => void
): Promise<{
  moveEvals: ChessMoveEval[];
  summary: ChessAnalysisSummary;
}> {
  const parser = new Chess();
  parser.loadPgn(pgn);
  const history = parser.history({ verbose: true });

  const board = new Chess();
  const moveEvals: ChessMoveEval[] = [];
  const whiteLosses: number[] = [];
  const blackLosses: number[] = [];
  const criticalMoments: ChessCriticalMoment[] = [];

  const totalPlies = history.length;
  // Use depth 2 (with quiescence) for fast, responsive browser analysis (< 2.5s typical game)
  const searchDepth = 2;

  for (let i = 0; i < totalPlies; i++) {
    const move = history[i];
    const ply = i + 1;
    const moveNumber = Math.floor(i / 2) + 1;
    const fenBefore = board.fen();

    // 1. Evaluate best available move BEFORE playing the actual move
    const bestInfo = findBestMove(board, searchDepth);

    // 2. Play the actual move and evaluate resulting position
    board.move(move);
    const fenAfter = board.fen();
    const afterSign = board.turn() === 'w' ? 1 : -1;
    const afterScoreSide = negamax(board, searchDepth - 1, -Infinity, Infinity);
    const evalAfterCp = Math.max(
      -MATE_SCORE,
      Math.min(MATE_SCORE, Math.round(afterScoreSide * afterSign))
    );

    const moverIsWhite = move.color === 'w';
    const rawDiff = moverIsWhite
      ? bestInfo.bestEvalWhiteCp - evalAfterCp
      : evalAfterCp - bestInfo.bestEvalWhiteCp;
    const playedWasBest = move.san === bestInfo.bestMoveSan;
    const cpLoss = playedWasBest ? 0 : Math.max(0, Math.min(1200, Math.round(rawDiff)));

    const classification = classifyMove(ply, cpLoss, playedWasBest);

    if (moverIsWhite) whiteLosses.push(cpLoss);
    else blackLosses.push(cpLoss);

    const mateIn =
      Math.abs(evalAfterCp) >= MATE_SCORE - 500
        ? evalAfterCp > 0
          ? 1
          : -1
        : undefined;

    moveEvals.push({
      ply,
      moveNumber,
      color: move.color,
      san: move.san,
      from: move.from,
      to: move.to,
      fenBefore,
      fenAfter,
      evalBeforeCp: bestInfo.bestEvalWhiteCp,
      evalAfterCp,
      mateIn,
      cpLoss,
      bestMoveSan: bestInfo.bestMoveSan,
      classification,
    });

    if (
      (classification === 'blunder' ||
        classification === 'mistake' ||
        classification === 'inaccuracy') &&
      bestInfo.bestMoveSan &&
      bestInfo.bestMoveSan !== move.san
    ) {
      criticalMoments.push({
        ply,
        moveNumber,
        color: move.color,
        playedSan: move.san,
        bestMoveSan: bestInfo.bestMoveSan,
        evalBeforeCp: bestInfo.bestEvalWhiteCp,
        evalAfterCp,
        cpLoss,
        classification,
        fenBefore,
      });
    }

    if (onProgress) onProgress(ply, totalPlies);

    // Yield every 3 plies so animations & clicks stay responsive
    if (i % 3 === 2) {
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    }
  }

  const userSide: 'w' | 'b' = userColor === 'white' ? 'w' : 'b';
  const userEvals = moveEvals.filter((m) => m.color === userSide);
  const userBlunders = userEvals.filter((m) => m.classification === 'blunder').length;
  const userMistakes = userEvals.filter((m) => m.classification === 'mistake').length;
  const userInaccuracies = userEvals.filter((m) => m.classification === 'inaccuracy').length;

  const whiteAccuracy = computeSideAccuracy(whiteLosses);
  const blackAccuracy = computeSideAccuracy(blackLosses);

  // Prioritize the user's biggest centipawn losses (up to 8 critical turning points stored)
  const prioritizedCritical = [...criticalMoments]
    .sort((a, b) => {
      const aUser = a.color === userSide ? 1 : 0;
      const bUser = b.color === userSide ? 1 : 0;
      if (aUser !== bUser) return bUser - aUser;
      return b.cpLoss - a.cpLoss;
    })
    .slice(0, 8)
    .sort((a, b) => a.ply - b.ply);

  const summary: ChessAnalysisSummary = {
    analyzedAtIso: new Date().toISOString(),
    engineLabel: ENGINE_LABEL,
    depth: searchDepth,
    whiteAccuracy,
    blackAccuracy,
    userAccuracy: userColor === 'white' ? whiteAccuracy : blackAccuracy,
    blunders: userBlunders,
    mistakes: userMistakes,
    inaccuracies: userInaccuracies,
    criticalMoments: prioritizedCritical,
  };

  return { moveEvals, summary };
}

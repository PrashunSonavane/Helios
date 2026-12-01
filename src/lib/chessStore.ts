import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebaseAuth';
import { OperationType, handleFirestoreError, sanitizeDocId } from './firestoreStore';
import { mirrorRecordToIdb } from './offlineStore';
import { enqueueFirestoreMutation, registerSyncHandler } from './syncQueue';
import { scopedStorageKey } from './demoMode';
import type {
  ChessAnalysisSummary,
  ChessCoachAdvice,
  ChessGameRecord,
  ChessGameResult,
  ChessGameSource,
  ChessPlayerColor,
  ChessProfileConfig,
  ChessTimeClass,
} from '../types/chess';

const CHESS_PROFILE_LOCAL_KEY = 'helios_chess_profile_v1';
const CHESS_GAMES_LOCAL_KEY = 'helios_chess_games_v1';
const CHESS_COACH_CACHE_KEY = 'helios_chess_coach_cache_v1';

const VALID_SOURCES = new Set<ChessGameSource>(['chess_com', 'pgn_import', 'quick_log']);
const VALID_TIME_CLASSES = new Set<ChessTimeClass>([
  'rapid',
  'blitz',
  'bullet',
  'daily',
  'classical',
  'other',
]);
const VALID_RESULTS = new Set<ChessGameResult>(['win', 'loss', 'draw']);
const VALID_COLORS = new Set<ChessPlayerColor>(['white', 'black']);

export function readLocalChessProfile(): ChessProfileConfig | null {
  try {
    const raw = localStorage.getItem(scopedStorageKey(CHESS_PROFILE_LOCAL_KEY));
    if (!raw) return null;
    return JSON.parse(raw) as ChessProfileConfig;
  } catch {
    return null;
  }
}

export function writeLocalChessProfile(profile: ChessProfileConfig | null): void {
  mirrorRecordToIdb(CHESS_PROFILE_LOCAL_KEY, profile);
  try {
    if (!profile) {
      localStorage.removeItem(scopedStorageKey(CHESS_PROFILE_LOCAL_KEY));
      return;
    }
    localStorage.setItem(scopedStorageKey(CHESS_PROFILE_LOCAL_KEY), JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function readLocalChessGames(): ChessGameRecord[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(CHESS_GAMES_LOCAL_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalChessGames(games: ChessGameRecord[]): void {
  const sorted = [...games]
    .sort((a, b) => b.playedAtIso.localeCompare(a.playedAtIso))
    .slice(0, 120);
  mirrorRecordToIdb(CHESS_GAMES_LOCAL_KEY, sorted);
  try {
    localStorage.setItem(scopedStorageKey(CHESS_GAMES_LOCAL_KEY), JSON.stringify(sorted));
  } catch {
    // Ignore storage quota errors
  }
}

export function readCachedCoachAdvice(gameId: string): ChessCoachAdvice | null {
  try {
    const raw = localStorage.getItem(scopedStorageKey(CHESS_COACH_CACHE_KEY));
    const map = raw ? (JSON.parse(raw) as Record<string, ChessCoachAdvice>) : {};
    return map[gameId] || null;
  } catch {
    return null;
  }
}

export function writeCachedCoachAdvice(gameId: string, advice: ChessCoachAdvice): void {
  try {
    const raw = localStorage.getItem(scopedStorageKey(CHESS_COACH_CACHE_KEY));
    const map = raw ? (JSON.parse(raw) as Record<string, ChessCoachAdvice>) : {};
    map[gameId] = advice;
    const keys = Object.keys(map);
    if (keys.length > 20) {
      delete map[keys[0]];
    }
    localStorage.setItem(scopedStorageKey(CHESS_COACH_CACHE_KEY), JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function sanitizeAnalysisSummary(summary?: ChessAnalysisSummary): ChessAnalysisSummary | undefined {
  if (!summary) return undefined;
  return {
    analyzedAtIso: String(summary.analyzedAtIso || new Date().toISOString()).slice(0, 40),
    engineLabel: String(summary.engineLabel || 'Helios Tactical Engine').slice(0, 120),
    depth: Math.max(1, Math.min(20, Math.round(Number(summary.depth) || 2))),
    whiteAccuracy: Math.max(0, Math.min(100, Math.round(Number(summary.whiteAccuracy) || 0))),
    blackAccuracy: Math.max(0, Math.min(100, Math.round(Number(summary.blackAccuracy) || 0))),
    userAccuracy: Math.max(0, Math.min(100, Math.round(Number(summary.userAccuracy) || 0))),
    blunders: Math.max(0, Math.min(200, Math.round(Number(summary.blunders) || 0))),
    mistakes: Math.max(0, Math.min(200, Math.round(Number(summary.mistakes) || 0))),
    inaccuracies: Math.max(0, Math.min(200, Math.round(Number(summary.inaccuracies) || 0))),
    criticalMoments: Array.isArray(summary.criticalMoments)
      ? summary.criticalMoments.slice(0, 8).map((m) => ({
          ply: Math.max(1, Math.round(Number(m.ply) || 1)),
          moveNumber: Math.max(1, Math.round(Number(m.moveNumber) || 1)),
          color: m.color === 'b' ? 'b' : 'w',
          playedSan: String(m.playedSan || '').slice(0, 16),
          bestMoveSan: String(m.bestMoveSan || '').slice(0, 16),
          evalBeforeCp: Math.round(Number(m.evalBeforeCp) || 0),
          evalAfterCp: Math.round(Number(m.evalAfterCp) || 0),
          cpLoss: Math.max(0, Math.round(Number(m.cpLoss) || 0)),
          classification:
            m.classification === 'blunder' || m.classification === 'mistake'
              ? m.classification
              : 'inaccuracy',
          fenBefore: String(m.fenBefore || '').slice(0, 120),
        }))
      : [],
  };
}

export async function syncChessProfileFromFirestore(
  uid: string
): Promise<ChessProfileConfig | null> {
  const local = readLocalChessProfile();
  if (!auth.currentUser?.emailVerified) return local;
  const docPath = `users/${uid}/profile/chess`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'profile', 'chess'));
    if (!snap.exists()) return local;
    const data = snap.data();
    const profile: ChessProfileConfig = {
      username: String(data.username || '').slice(0, 60),
      avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : undefined,
      title: typeof data.title === 'string' ? data.title : undefined,
      countryCode: typeof data.countryCode === 'string' ? data.countryCode : undefined,
      profileUrl: typeof data.profileUrl === 'string' ? data.profileUrl : undefined,
      lastSyncedAtIso: typeof data.lastSyncedAtIso === 'string' ? data.lastSyncedAtIso : undefined,
      ratings: (data.ratings && typeof data.ratings === 'object' ? data.ratings : {}) as ChessProfileConfig['ratings'],
      updatedAtIso:
        typeof data.updatedAt?.toDate === 'function'
          ? data.updatedAt.toDate().toISOString()
          : new Date().toISOString(),
    };
    writeLocalChessProfile(profile);
    return profile;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, docPath);
    } catch {
      return local;
    }
  }
}

async function rawSaveChessProfile(uid: string, profile: ChessProfileConfig): Promise<void> {
  const cleanRatings: Record<string, unknown> = {};
  for (const key of ['rapid', 'blitz', 'bullet', 'daily'] as const) {
    const snap = profile.ratings?.[key];
    if (snap && Number.isFinite(snap.current)) {
      const entry: Record<string, number> = {
        current: Math.round(snap.current),
        wins: Math.max(0, Math.round(snap.wins || 0)),
        losses: Math.max(0, Math.round(snap.losses || 0)),
        draws: Math.max(0, Math.round(snap.draws || 0)),
      };
      if (typeof snap.best === 'number' && Number.isFinite(snap.best)) {
        entry.best = Math.round(snap.best);
      }
      cleanRatings[key] = entry;
    }
  }

  const payload: Record<string, unknown> = {
    userId: uid,
    username: profile.username.trim().slice(0, 60),
    ratings: cleanRatings,
    updatedAt: serverTimestamp(),
  };
  if (profile.avatarUrl) payload.avatarUrl = profile.avatarUrl.slice(0, 300);
  if (profile.title) payload.title = profile.title.slice(0, 16);
  if (profile.countryCode) payload.countryCode = profile.countryCode.slice(0, 8);
  if (profile.profileUrl) payload.profileUrl = profile.profileUrl.slice(0, 240);
  if (profile.lastSyncedAtIso) payload.lastSyncedAtIso = profile.lastSyncedAtIso.slice(0, 40);

  await setDoc(doc(db, 'users', uid, 'profile', 'chess'), payload);
}

registerSyncHandler('chessProfile', {
  upsert: (uid, payload) => rawSaveChessProfile(uid, payload as ChessProfileConfig),
});

export async function saveChessProfileToFirestore(
  uid: string | null | undefined,
  profile: ChessProfileConfig
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'chessProfile',
    docId: 'chess',
    op: 'upsert',
    payload: profile,
  });
}

export async function syncChessGamesFromFirestore(uid: string): Promise<ChessGameRecord[]> {
  const local = readLocalChessGames();
  if (!auth.currentUser?.emailVerified) return local;
  const colPath = `users/${uid}/chessGames`;
  try {
    const q = query(collection(db, 'users', uid, 'chessGames'), where('userId', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return local;

    const remote: ChessGameRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        source: VALID_SOURCES.has(data.source) ? data.source : 'pgn_import',
        url: typeof data.url === 'string' ? data.url : undefined,
        playedAtIso: String(data.playedAtIso || new Date().toISOString()),
        dateIso: String(data.dateIso || new Date().toISOString().slice(0, 10)),
        timeClass: VALID_TIME_CLASSES.has(data.timeClass) ? data.timeClass : 'other',
        timeControl: typeof data.timeControl === 'string' ? data.timeControl : undefined,
        rated: Boolean(data.rated),
        userColor: VALID_COLORS.has(data.userColor) ? data.userColor : 'white',
        whitePlayer: String(data.whitePlayer || 'White').slice(0, 64),
        blackPlayer: String(data.blackPlayer || 'Black').slice(0, 64),
        whiteRating: typeof data.whiteRating === 'number' ? data.whiteRating : undefined,
        blackRating: typeof data.blackRating === 'number' ? data.blackRating : undefined,
        result: VALID_RESULTS.has(data.result) ? data.result : 'draw',
        termination: typeof data.termination === 'string' ? data.termination : undefined,
        eco: typeof data.eco === 'string' ? data.eco : undefined,
        openingName: String(data.openingName || 'Unclassified Opening').slice(0, 100),
        pgn: typeof data.pgn === 'string' ? data.pgn : '',
        moveCount: Math.max(0, Number(data.moveCount) || 0),
        gameCount: Math.max(1, Number(data.gameCount) || 1),
        notes: typeof data.notes === 'string' ? data.notes : undefined,
        analysisSummary: data.analysisSummary
          ? sanitizeAnalysisSummary(data.analysisSummary as ChessAnalysisSummary)
          : undefined,
        createdAtIso:
          typeof data.createdAt?.toDate === 'function'
            ? data.createdAt.toDate().toISOString()
            : new Date().toISOString(),
        updatedAtIso:
          typeof data.updatedAt?.toDate === 'function'
            ? data.updatedAt.toDate().toISOString()
            : new Date().toISOString(),
      };
    });

    const map = new Map<string, ChessGameRecord>();
    for (const item of [...remote, ...local]) {
      const prev = map.get(item.id);
      if (!prev) {
        map.set(item.id, item);
      } else if (!prev.analysisSummary && item.analysisSummary) {
        map.set(item.id, item);
      }
    }
    const merged = Array.from(map.values())
      .sort((a, b) => b.playedAtIso.localeCompare(a.playedAtIso))
      .slice(0, 120);
    writeLocalChessGames(merged);
    return merged;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      return local;
    }
  }
}

async function rawSaveChessGame(uid: string, game: ChessGameRecord): Promise<void> {
  const safeId = sanitizeDocId(game.id);
  const ref = doc(db, 'users', uid, 'chessGames', safeId);
  const existingSnap = await getDoc(ref);

  const payload: Record<string, unknown> = {
    userId: uid,
    id: safeId,
    source: VALID_SOURCES.has(game.source) ? game.source : 'pgn_import',
    playedAtIso: String(game.playedAtIso || new Date().toISOString()).slice(0, 40),
    dateIso: /^\d{4}-\d{2}-\d{2}$/.test(game.dateIso)
      ? game.dateIso
      : new Date().toISOString().slice(0, 10),
    timeClass: VALID_TIME_CLASSES.has(game.timeClass) ? game.timeClass : 'other',
    rated: Boolean(game.rated),
    userColor: VALID_COLORS.has(game.userColor) ? game.userColor : 'white',
    whitePlayer: (game.whitePlayer || 'White').trim().slice(0, 64) || 'White',
    blackPlayer: (game.blackPlayer || 'Black').trim().slice(0, 64) || 'Black',
    result: VALID_RESULTS.has(game.result) ? game.result : 'draw',
    openingName: (game.openingName || 'Unclassified Opening').trim().slice(0, 100) || 'Unclassified Opening',
    pgn: (game.pgn || '').slice(0, 16000),
    moveCount: Math.max(0, Math.min(500, Math.round(Number(game.moveCount) || 0))),
    gameCount: Math.max(1, Math.min(100, Math.round(Number(game.gameCount) || 1))),
    createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (game.url) payload.url = game.url.slice(0, 300);
  if (game.timeControl) payload.timeControl = game.timeControl.slice(0, 32);
  if (typeof game.whiteRating === 'number' && game.whiteRating > 0) {
    payload.whiteRating = Math.min(4000, Math.round(game.whiteRating));
  }
  if (typeof game.blackRating === 'number' && game.blackRating > 0) {
    payload.blackRating = Math.min(4000, Math.round(game.blackRating));
  }
  if (game.termination) payload.termination = game.termination.slice(0, 80);
  if (game.eco) payload.eco = game.eco.slice(0, 10);
  if (game.notes?.trim()) payload.notes = game.notes.trim().slice(0, 400);
  if (game.analysisSummary) {
    payload.analysisSummary = sanitizeAnalysisSummary(game.analysisSummary);
  }

  await setDoc(ref, payload);
}

async function rawDeleteChessGame(uid: string, gameId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'chessGames', sanitizeDocId(gameId)));
}

registerSyncHandler('chessGames', {
  upsert: (uid, payload) => rawSaveChessGame(uid, payload as ChessGameRecord),
  delete: (uid, docId) => rawDeleteChessGame(uid, docId),
});

export async function saveChessGameToFirestore(
  uid: string | null | undefined,
  game: ChessGameRecord
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'chessGames',
    docId: sanitizeDocId(game.id),
    op: 'upsert',
    payload: game,
  });
}

export async function deleteChessGameInFirestore(
  uid: string | null | undefined,
  gameId: string
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'chessGames',
    docId: sanitizeDocId(gameId),
    op: 'delete',
  });
}

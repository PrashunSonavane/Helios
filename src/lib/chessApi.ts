import { Chess } from 'chess.js';
import { resolveOpeningName } from './chessAnalysis';
import type {
  ChessGameRecord,
  ChessGameResult,
  ChessPlayerColor,
  ChessProfileConfig,
  ChessRatingSnapshot,
  ChessTimeClass,
} from '../types/chess';

const CHESS_COM_BASE = 'https://api.chess.com/pub/player';

function safeSlugId(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 110);
}

function normalizeTimeClass(raw?: string, timeControl?: string): ChessTimeClass {
  const lower = (raw || '').toLowerCase().trim();
  if (lower === 'rapid' || lower === 'blitz' || lower === 'bullet' || lower === 'daily') {
    return lower;
  }
  if (lower === 'classical' || lower === 'standard') return 'classical';
  if (timeControl) {
    const baseSec = parseInt(timeControl.split('+')[0] || '', 10);
    if (Number.isFinite(baseSec)) {
      if (baseSec >= 1800) return 'classical';
      if (baseSec >= 600) return 'rapid';
      if (baseSec >= 180) return 'blitz';
      if (baseSec > 0) return 'bullet';
    }
  }
  return 'other';
}

function mapChessComResult(code?: string): ChessGameResult {
  const c = (code || '').toLowerCase();
  if (c === 'win') return 'win';
  if (
    c === 'agreed' ||
    c === 'stalemate' ||
    c === 'repetition' ||
    c === 'insufficient' ||
    c === '50move' ||
    c === 'timevsinsufficient'
  ) {
    return 'draw';
  }
  return 'loss';
}

function extractRatingSnapshot(raw: unknown): ChessRatingSnapshot | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as {
    last?: { rating?: number };
    best?: { rating?: number };
    record?: { win?: number; loss?: number; draw?: number };
  };
  const current = Number(obj.last?.rating);
  if (!Number.isFinite(current) || current <= 0) return undefined;
  const best = Number(obj.best?.rating);
  return {
    current: Math.round(current),
    best: Number.isFinite(best) && best > 0 ? Math.round(best) : undefined,
    wins: Math.max(0, Number(obj.record?.win) || 0),
    losses: Math.max(0, Number(obj.record?.loss) || 0),
    draws: Math.max(0, Number(obj.record?.draw) || 0),
  };
}

function parsePgnHeaders(pgn: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const regex = /^\[([A-Za-z0-9_]+)\s+"([^"]*)"\]/gm;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(pgn)) !== null) {
    headers[match[1]] = match[2];
  }
  return headers;
}

function countPliesFromPgn(pgn: string): number {
  try {
    const chess = new Chess();
    chess.loadPgn(pgn);
    return chess.history().length;
  } catch {
    return 0;
  }
}

async function fetchChessComJson<T>(url: string, usernameForError: string): Promise<T> {
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (res.status === 404) {
    throw new Error(
      `Chess.com player "${usernameForError}" was not found. Double-check the public username.`
    );
  }
  if (res.status === 429) {
    throw new Error(
      'Chess.com public API rate limit reached momentarily. Your cached games remain available — please wait a minute before syncing again.'
    );
  }
  if (!res.ok) {
    throw new Error(`Chess.com API returned HTTP ${res.status}. Please try syncing again shortly.`);
  }
  return (await res.json()) as T;
}

interface ChessComProfileResponse {
  username?: string;
  avatar?: string;
  title?: string;
  country?: string;
  url?: string;
}

interface ChessComStatsResponse {
  chess_rapid?: unknown;
  chess_blitz?: unknown;
  chess_bullet?: unknown;
  chess_daily?: unknown;
}

interface ChessComRawGame {
  url?: string;
  pgn?: string;
  time_control?: string;
  end_time?: number;
  rated?: boolean;
  time_class?: string;
  rules?: string;
  eco?: string;
  white?: { username?: string; rating?: number; result?: string };
  black?: { username?: string; rating?: number; result?: string };
}

/**
 * Read-only Chess.com Published-Data API sync (no OAuth, respects rate limits by fetching
 * profile + stats + at most the latest 2 monthly game archives).
 */
export async function syncChessComAccount(rawUsername: string): Promise<{
  profile: ChessProfileConfig;
  games: ChessGameRecord[];
  archiveCountFetched: number;
}> {
  const username = rawUsername.trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,40}$/i.test(username)) {
    throw new Error('Enter a valid public Chess.com username (letters, numbers, _ or -).');
  }

  const encoded = encodeURIComponent(username);
  const [profileRaw, statsRaw, archivesRaw] = await Promise.all([
    fetchChessComJson<ChessComProfileResponse>(`${CHESS_COM_BASE}/${encoded}`, username),
    fetchChessComJson<ChessComStatsResponse>(`${CHESS_COM_BASE}/${encoded}/stats`, username),
    fetchChessComJson<{ archives?: string[] }>(
      `${CHESS_COM_BASE}/${encoded}/games/archives`,
      username
    ),
  ]);

  const countryCode =
    typeof profileRaw.country === 'string'
      ? profileRaw.country.split('/').pop()?.toUpperCase()
      : undefined;

  const nowIso = new Date().toISOString();
  const profile: ChessProfileConfig = {
    username: (profileRaw.username || username).slice(0, 60),
    avatarUrl:
      typeof profileRaw.avatar === 'string' && profileRaw.avatar.startsWith('https://')
        ? profileRaw.avatar.slice(0, 300)
        : undefined,
    title: typeof profileRaw.title === 'string' ? profileRaw.title.slice(0, 16) : undefined,
    countryCode: countryCode ? countryCode.slice(0, 8) : undefined,
    profileUrl:
      typeof profileRaw.url === 'string' && profileRaw.url.startsWith('https://')
        ? profileRaw.url.slice(0, 240)
        : `https://www.chess.com/member/${encoded}`,
    lastSyncedAtIso: nowIso,
    ratings: {
      rapid: extractRatingSnapshot(statsRaw.chess_rapid),
      blitz: extractRatingSnapshot(statsRaw.chess_blitz),
      bullet: extractRatingSnapshot(statsRaw.chess_bullet),
      daily: extractRatingSnapshot(statsRaw.chess_daily),
    },
    updatedAtIso: nowIso,
  };

  // Fetch up to the latest 2 monthly archives (respects Chess.com guidelines & avoids request storms)
  const archiveUrls = Array.isArray(archivesRaw.archives)
    ? archivesRaw.archives.slice(-2).reverse()
    : [];

  const collectedRaw: ChessComRawGame[] = [];
  for (const archiveUrl of archiveUrls) {
    if (!archiveUrl.startsWith('https://api.chess.com/pub/player/')) continue;
    const data = await fetchChessComJson<{ games?: ChessComRawGame[] }>(archiveUrl, username);
    if (Array.isArray(data.games)) {
      collectedRaw.push(...data.games);
    }
    if (collectedRaw.length >= 40) break;
  }

  // Keep standard chess games (chess.js handles standard rules cleanly), newest first, capped at 40
  const standardGames = collectedRaw
    .filter((g) => (!g.rules || g.rules === 'chess') && typeof g.pgn === 'string' && g.pgn.trim())
    .sort((a, b) => (b.end_time || 0) - (a.end_time || 0))
    .slice(0, 40);

  const games: ChessGameRecord[] = standardGames.map((g, idx) => {
    const pgn = (g.pgn || '').trim().slice(0, 15500);
    const headers = parsePgnHeaders(pgn);
    const whiteName = g.white?.username || headers.White || 'White';
    const blackName = g.black?.username || headers.Black || 'Black';
    const isWhite = whiteName.toLowerCase() === username;
    const userColor: ChessPlayerColor = isWhite ? 'white' : 'black';
    const userSide = isWhite ? g.white : g.black;
    const oppSide = isWhite ? g.black : g.white;

    const endMs = typeof g.end_time === 'number' ? g.end_time * 1000 : Date.now() - idx * 1000;
    const playedDate = new Date(endMs);
    const playedAtIso = playedDate.toISOString();
    const dateIso = playedAtIso.slice(0, 10);

    const urlId = g.url ? g.url.split('/').pop() || '' : '';
    const id = safeSlugId(urlId ? `cc_${urlId}` : `cc_${g.end_time || Date.now()}_${idx}`);

    const eco = (headers.ECO || '').trim().slice(0, 10) || undefined;
    const openingName = resolveOpeningName(eco, headers.Opening, g.eco || headers.ECOUrl);
    const moveCount = Math.ceil(countPliesFromPgn(pgn) / 2);

    const result = mapChessComResult(userSide?.result);
    const termination =
      result === 'win'
        ? oppSide?.result || headers.Termination
        : userSide?.result || headers.Termination;

    return {
      id,
      source: 'chess_com',
      url: typeof g.url === 'string' && g.url.startsWith('https://') ? g.url.slice(0, 300) : undefined,
      playedAtIso,
      dateIso,
      timeClass: normalizeTimeClass(g.time_class, g.time_control),
      timeControl: g.time_control ? String(g.time_control).slice(0, 32) : undefined,
      rated: Boolean(g.rated),
      userColor,
      whitePlayer: whiteName.slice(0, 64),
      blackPlayer: blackName.slice(0, 64),
      whiteRating:
        typeof g.white?.rating === 'number' && g.white.rating > 0
          ? Math.round(g.white.rating)
          : undefined,
      blackRating:
        typeof g.black?.rating === 'number' && g.black.rating > 0
          ? Math.round(g.black.rating)
          : undefined,
      result,
      termination: termination ? String(termination).slice(0, 80) : undefined,
      eco,
      openingName,
      pgn,
      moveCount,
      gameCount: 1,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
  });

  return {
    profile,
    games,
    archiveCountFetched: archiveUrls.length,
  };
}

function parsePgnDate(raw?: string): string {
  if (!raw) return new Date().toISOString().slice(0, 10);
  const cleaned = raw.trim().replace(/\./g, '-');
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned) && !cleaned.includes('?')) {
    return cleaned;
  }
  return new Date().toISOString().slice(0, 10);
}

function resolvePgnResult(
  resultTag: string | undefined,
  userColor: ChessPlayerColor
): ChessGameResult {
  const r = (resultTag || '').trim();
  if (r === '1-0') return userColor === 'white' ? 'win' : 'loss';
  if (r === '0-1') return userColor === 'black' ? 'win' : 'loss';
  return 'draw';
}

/**
 * Splits and validates single or multi-game PGN text (Lichess, OTB, Chess.com, or local .pgn file)
 * using chess.js so only legal, replayable games are imported.
 */
export function parsePgnImport(
  rawPgnText: string,
  options?: {
    myUsername?: string;
    defaultUserColor?: ChessPlayerColor;
    fallbackTimeClass?: ChessTimeClass;
  }
): { games: ChessGameRecord[]; skippedCount: number } {
  const normalized = rawPgnText.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    throw new Error('Paste a valid PGN or upload a .pgn file first.');
  }

  // Split multi-game PGNs on blank line before a [Event "..."] header
  const chunks = normalized
    .split(/\n(?=\[Event\s+")/g)
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 25);

  const myLower = (options?.myUsername || '').trim().toLowerCase();
  const defaultColor = options?.defaultUserColor || 'white';
  const nowIso = new Date().toISOString();

  const games: ChessGameRecord[] = [];
  let skippedCount = 0;

  chunks.forEach((chunk, idx) => {
    try {
      const chess = new Chess();
      chess.loadPgn(chunk);
      const history = chess.history();
      if (history.length === 0) {
        skippedCount += 1;
        return;
      }

      const headers = parsePgnHeaders(chunk);
      const whitePlayer = (headers.White || 'White').trim().slice(0, 64);
      const blackPlayer = (headers.Black || 'Black').trim().slice(0, 64);

      let userColor: ChessPlayerColor = defaultColor;
      if (myLower) {
        if (whitePlayer.toLowerCase() === myLower) userColor = 'white';
        else if (blackPlayer.toLowerCase() === myLower) userColor = 'black';
      }

      const dateIso = parsePgnDate(headers.UTCDate || headers.Date);
      const timeStr = headers.UTCTime && /^\d{2}:\d{2}:\d{2}$/.test(headers.UTCTime)
        ? headers.UTCTime
        : '12:00:00';
      const playedAtIso = `${dateIso}T${timeStr}.000Z`;

      const whiteElo = parseInt(headers.WhiteElo || '', 10);
      const blackElo = parseInt(headers.BlackElo || '', 10);
      const eco = (headers.ECO || '').trim().slice(0, 10) || undefined;
      const openingName = resolveOpeningName(eco, headers.Opening, headers.ECOUrl);

      const siteUrl =
        headers.Link?.startsWith('https://')
          ? headers.Link
          : headers.Site?.startsWith('https://')
          ? headers.Site
          : undefined;

      const eventTc = `${headers.Event || ''} ${headers.TimeControl || ''}`;
      const inferredTc = /bullet/i.test(eventTc)
        ? 'bullet'
        : /blitz/i.test(eventTc)
        ? 'blitz'
        : /rapid/i.test(eventTc)
        ? 'rapid'
        : /daily|correspondence/i.test(eventTc)
        ? 'daily'
        : /classical|otb|tournament/i.test(eventTc)
        ? 'classical'
        : normalizeTimeClass(options?.fallbackTimeClass, headers.TimeControl);

      games.push({
        id: safeSlugId(`pgn_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`),
        source: 'pgn_import',
        url: siteUrl ? siteUrl.slice(0, 300) : undefined,
        playedAtIso,
        dateIso,
        timeClass: inferredTc,
        timeControl: headers.TimeControl ? headers.TimeControl.slice(0, 32) : undefined,
        rated: !/casual|unrated/i.test(headers.Event || ''),
        userColor,
        whitePlayer,
        blackPlayer,
        whiteRating: Number.isFinite(whiteElo) && whiteElo > 0 ? whiteElo : undefined,
        blackRating: Number.isFinite(blackElo) && blackElo > 0 ? blackElo : undefined,
        result: resolvePgnResult(headers.Result, userColor),
        termination: headers.Termination ? headers.Termination.slice(0, 80) : undefined,
        eco,
        openingName,
        pgn: chunk.slice(0, 15500),
        moveCount: Math.ceil(history.length / 2),
        gameCount: 1,
        notes: headers.Event && headers.Event !== '?' ? headers.Event.slice(0, 200) : undefined,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      });
    } catch {
      skippedCount += 1;
    }
  });

  if (games.length === 0) {
    throw new Error(
      'Could not parse any valid chess moves from that PGN. Ensure the PGN contains standard algebraic moves (e.g. 1. e4 e5 2. Nf3 Nc6).'
    );
  }

  return { games, skippedCount };
}

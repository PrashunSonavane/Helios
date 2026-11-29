import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/classroom.courses.readonly',
  'https://www.googleapis.com/auth/classroom.coursework.me.readonly',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.events',
] as const;

const TOKEN_STORAGE_KEY = 'kairo_google_oauth_session_v2';
// Google OAuth access tokens typically live 60 mins; mark stale at 55 mins to allow clean refresh
const DEFAULT_TOKEN_TTL_MS = 55 * 60 * 1000;

interface StoredOAuthSession {
  accessToken: string;
  expiresAtMs: number;
  uid: string;
}

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(
  app,
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || '(default)'
);

// Ensure permanent browser persistence on boot
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Handled again right before signInWithPopup
});

// Startup Firestore connectivity validation
async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: Firestore client is offline.');
    }
  }
}
void testFirestoreConnection();

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

let cachedAccessToken: string | null = null;
let cachedExpiresAtMs = 0;

function readStoredToken(expectedUid?: string): StoredOAuthSession | null {
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredOAuthSession>;
    if (
      typeof parsed.accessToken !== 'string' ||
      !parsed.accessToken ||
      typeof parsed.expiresAtMs !== 'number'
    ) {
      return null;
    }
    if (expectedUid && parsed.uid && parsed.uid !== expectedUid) {
      return null;
    }
    return {
      accessToken: parsed.accessToken,
      expiresAtMs: parsed.expiresAtMs,
      uid: parsed.uid || expectedUid || '',
    };
  } catch {
    return null;
  }
}

function writeStoredToken(uid: string, accessToken: string, expiresAtMs: number): void {
  cachedAccessToken = accessToken;
  cachedExpiresAtMs = expiresAtMs;
  try {
    const payload: StoredOAuthSession = { accessToken, expiresAtMs, uid };
    localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAccessToken(): void {
  cachedAccessToken = null;
  cachedExpiresAtMs = 0;
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getAccessToken(): string | null {
  const uid = auth.currentUser?.uid;
  if (cachedAccessToken && Date.now() < cachedExpiresAtMs) {
    return cachedAccessToken;
  }
  const stored = readStoredToken(uid);
  if (stored && Date.now() < stored.expiresAtMs) {
    cachedAccessToken = stored.accessToken;
    cachedExpiresAtMs = stored.expiresAtMs;
    return stored.accessToken;
  }
  return null;
}

export function isAccessTokenExpired(): boolean {
  return getAccessToken() === null;
}

export interface AuthResolvedState {
  user: User | null;
  accessToken: string | null;
  tokenExpired: boolean;
}

/**
 * Waits for Firebase Auth to restore any saved browserLocalPersistence session
 * before notifying the app, preventing Sign-In page flashes on reload.
 */
export function initAuth(onAuthResolved: (state: AuthResolvedState) => void) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (!user) {
      clearAccessToken();
      onAuthResolved({ user: null, accessToken: null, tokenExpired: false });
      return;
    }

    const stored = readStoredToken(user.uid);
    const validToken =
      cachedAccessToken && Date.now() < cachedExpiresAtMs
        ? cachedAccessToken
        : stored && Date.now() < stored.expiresAtMs
        ? stored.accessToken
        : null;

    if (validToken && stored) {
      cachedAccessToken = validToken;
      cachedExpiresAtMs = stored.expiresAtMs;
    }

    onAuthResolved({
      user,
      accessToken: validToken,
      tokenExpired: !validToken,
    });
  });
}

export async function googleSignIn(
  reconnectHintEmail?: string | null
): Promise<{ user: User; accessToken: string }> {
  await setPersistence(auth, browserLocalPersistence);
  const signInProvider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    signInProvider.addScope(scope);
  }
  if (reconnectHintEmail) {
    signInProvider.setCustomParameters({ login_hint: reconnectHintEmail });
  } else {
    signInProvider.setCustomParameters({ prompt: 'select_account' });
  }

  const result = await signInWithPopup(auth, signInProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain Google Workspace access token. Please try signing in again.');
  }

  const expiresAtMs = Date.now() + DEFAULT_TOKEN_TTL_MS;
  writeStoredToken(result.user.uid, credential.accessToken, expiresAtMs);
  return { user: result.user, accessToken: credential.accessToken };
}

export async function logout(): Promise<void> {
  clearAccessToken();
  await auth.signOut();
}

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
import {
  getDefaultFinanceBudgets,
  normalizeCategoryForType,
  normalizeFinanceBudgets,
  normalizePaymentMethod,
} from './financeAnalytics';
import type { FinanceBudgetConfig, FinanceTransaction } from '../types/finance';

const TRANSACTIONS_LOCAL_KEY = 'helios_finance_transactions_v1';
const BUDGETS_LOCAL_KEY = 'helios_finance_budgets_v1';

// ---------- TRANSACTIONS (localStorage + /users/{uid}/transactions/{transactionId}) ----------

export function readLocalTransactions(): FinanceTransaction[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(TRANSACTIONS_LOCAL_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalTransactions(transactions: FinanceTransaction[]): void {
  const trimmed = transactions.slice(0, 600);
  mirrorRecordToIdb(TRANSACTIONS_LOCAL_KEY, trimmed);
  try {
    localStorage.setItem(scopedStorageKey(TRANSACTIONS_LOCAL_KEY), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export async function syncTransactionsFromFirestore(uid: string): Promise<FinanceTransaction[]> {
  const local = readLocalTransactions();
  if (!auth.currentUser?.emailVerified) return local;
  const colPath = `users/${uid}/transactions`;
  try {
    const q = query(collection(db, 'users', uid, 'transactions'), where('userId', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return local;

    const remote: FinanceTransaction[] = snap.docs.map((d) => {
      const data = d.data();
      const type = data.type === 'income' ? 'income' : 'expense';
      return {
        id: String(data.id || d.id),
        amount: Math.round(Math.max(0, Number(data.amount || 0)) * 100) / 100,
        type,
        category: normalizeCategoryForType(String(data.category || 'Other'), type),
        dateIso:
          typeof data.dateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.dateIso)
            ? data.dateIso
            : new Date().toISOString().slice(0, 10),
        description:
          typeof data.description === 'string' && data.description ? data.description : undefined,
        paymentMethod:
          typeof data.paymentMethod === 'string' && data.paymentMethod
            ? normalizePaymentMethod(data.paymentMethod)
            : undefined,
        merchant: typeof data.merchant === 'string' && data.merchant ? data.merchant : undefined,
        tags: Array.isArray(data.tags)
          ? data.tags.filter((t): t is string => typeof t === 'string').slice(0, 8)
          : undefined,
        isRecurring: typeof data.isRecurring === 'boolean' ? data.isRecurring : undefined,
        createdAtIso:
          typeof data.createdAt?.toDate === 'function'
            ? data.createdAt.toDate().toISOString()
            : new Date().toISOString(),
      };
    });

    const map = new Map<string, FinanceTransaction>();
    for (const item of [...remote, ...local]) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    const merged = Array.from(map.values())
      .sort(
        (a, b) => b.dateIso.localeCompare(a.dateIso) || b.createdAtIso.localeCompare(a.createdAtIso)
      )
      .slice(0, 600);
    writeLocalTransactions(merged);
    return merged;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      return local;
    }
  }
}

async function rawSaveTransaction(uid: string, tx: FinanceTransaction): Promise<void> {
  const safeId = sanitizeDocId(tx.id);
  const ref = doc(db, 'users', uid, 'transactions', safeId);
  const existingSnap = await getDoc(ref);
  const safeType = tx.type === 'income' ? 'income' : 'expense';
  const payload: Record<string, unknown> = {
    userId: uid,
    id: safeId,
    amount: Math.min(100_000_000, Math.max(0.01, Math.round(tx.amount * 100) / 100)),
    type: safeType,
    category: normalizeCategoryForType(tx.category, safeType),
    dateIso: /^\d{4}-\d{2}-\d{2}$/.test(tx.dateIso)
      ? tx.dateIso
      : new Date().toISOString().slice(0, 10),
    isRecurring: Boolean(tx.isRecurring),
    createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (tx.description?.trim()) {
    payload.description = tx.description.trim().slice(0, 240);
  }
  if (tx.paymentMethod) {
    payload.paymentMethod = tx.paymentMethod;
  }
  if (tx.merchant?.trim()) {
    payload.merchant = tx.merchant.trim().slice(0, 100);
  }
  if (Array.isArray(tx.tags) && tx.tags.length > 0) {
    payload.tags = tx.tags
      .map((t) => t.trim().slice(0, 32))
      .filter(Boolean)
      .slice(0, 8);
  }
  await setDoc(ref, payload);
}

async function rawDeleteTransaction(uid: string, transactionId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'transactions', sanitizeDocId(transactionId)));
}

registerSyncHandler('transactions', {
  upsert: (uid, payload) => rawSaveTransaction(uid, payload as FinanceTransaction),
  delete: (uid, docId) => rawDeleteTransaction(uid, docId),
});

export async function saveTransactionToFirestore(
  uid: string | null | undefined,
  tx: FinanceTransaction
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'transactions',
    docId: sanitizeDocId(tx.id),
    op: 'upsert',
    payload: tx,
  });
}

export async function deleteTransactionInFirestore(
  uid: string | null | undefined,
  transactionId: string
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'transactions',
    docId: sanitizeDocId(transactionId),
    op: 'delete',
  });
}

// ---------- FINANCE BUDGETS (localStorage + /users/{uid}/profile/financeBudgets) ----------

export function readLocalFinanceBudgets(): FinanceBudgetConfig {
  try {
    const raw = localStorage.getItem(scopedStorageKey(BUDGETS_LOCAL_KEY));
    if (!raw) return getDefaultFinanceBudgets();
    return normalizeFinanceBudgets(JSON.parse(raw));
  } catch {
    return getDefaultFinanceBudgets();
  }
}

export function writeLocalFinanceBudgets(config: FinanceBudgetConfig): void {
  mirrorRecordToIdb(BUDGETS_LOCAL_KEY, config);
  try {
    localStorage.setItem(scopedStorageKey(BUDGETS_LOCAL_KEY), JSON.stringify(config));
  } catch {
    // Ignore storage error
  }
}

export async function loadFinanceBudgetsFromFirestore(
  uid: string
): Promise<FinanceBudgetConfig | null> {
  if (!auth.currentUser?.emailVerified) return readLocalFinanceBudgets();
  const docPath = `users/${uid}/profile/financeBudgets`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'profile', 'financeBudgets'));
    if (!snap.exists()) return readLocalFinanceBudgets();
    const normalized = normalizeFinanceBudgets(snap.data());
    writeLocalFinanceBudgets(normalized);
    return normalized;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, docPath);
    } catch {
      return readLocalFinanceBudgets();
    }
  }
}

async function rawSaveFinanceBudgets(uid: string, config: FinanceBudgetConfig): Promise<void> {
  const normalized = normalizeFinanceBudgets(config);
  await setDoc(doc(db, 'users', uid, 'profile', 'financeBudgets'), {
    userId: uid,
    monthlyBudget: Math.min(100_000_000, Math.max(0, normalized.monthlyBudget)),
    categoryBudgets: normalized.categoryBudgets,
    warningThresholdPct: normalized.warningThresholdPct,
    currencySymbol: normalized.currencySymbol,
    updatedAt: serverTimestamp(),
  });
}

registerSyncHandler('financeBudgets', {
  upsert: (uid, payload) => rawSaveFinanceBudgets(uid, payload as FinanceBudgetConfig),
});

export async function saveFinanceBudgetsToFirestore(
  uid: string | null | undefined,
  config: FinanceBudgetConfig
): Promise<void> {
  const normalized = normalizeFinanceBudgets(config);
  writeLocalFinanceBudgets(normalized);
  await enqueueFirestoreMutation({
    uid,
    collection: 'financeBudgets',
    docId: 'financeBudgets',
    op: 'upsert',
    payload: normalized,
  });
}

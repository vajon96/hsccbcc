/**
 * Firebase Web Modular SDK (CDN ESM v11.4.0) initializer for pure Vanilla JS.
 * Loads non-secret public web config from /api/config/public and connects
 * explicitly to the provisioned Firestore databaseId.
 */
import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  collection,
  query,
  where,
  orderBy,
  limit,
  writeBatch,
  setDoc,
  addDoc,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

let cachedPromise = null;
let cachedAuth = null;
let cachedDb = null;
let cachedConfig = null;

export async function initFirebase() {
  if (cachedPromise) return cachedPromise;
  cachedPromise = (async () => {
    const res = await fetch('/api/config/public', { cache: 'no-store' });
    if (!res.ok) throw new Error('Failed to load Firebase client configuration.');
    const cfg = await res.json();
    const app = getApps().length ? getApp() : initializeApp(cfg);
    // CRITICAL: Always pass cfg.firestoreDatabaseId (never default to '(default)')
    const db = getFirestore(app, cfg.firestoreDatabaseId);
    const auth = getAuth(app);
    const googleProvider = new GoogleAuthProvider();

    cachedAuth = auth;
    cachedDb = db;
    cachedConfig = cfg;

    if (typeof window !== 'undefined') {
      testConnection(db);
    }

    return { app, db, auth, googleProvider, config: cfg };
  })();
  return cachedPromise;
}

async function testConnection(db) {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function handleFirestoreError(error, operationType, path) {
  const user = cachedAuth?.currentUser || null;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid || null,
      email: user?.email || null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId || null,
      providerInfo: (user?.providerData || []).map((provider) => ({
        providerId: provider.providerId,
        email: provider.email,
      })),
    },
    operationType,
    path: path || null,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getCachedConfig() {
  return cachedConfig;
}

export function getCachedDb() {
  return cachedDb;
}

export {
  doc,
  getDoc,
  getDocs,
  collection,
  query,
  where,
  orderBy,
  limit,
  writeBatch,
  setDoc,
  addDoc,
  serverTimestamp,
  signInWithPopup,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
};

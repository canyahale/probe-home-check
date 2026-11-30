// Firebase setup, guarded: the app runs in Demo mode when no config is
// present. Config comes from .env (gitignored) — never commit it.
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, signInAnonymously, type Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  type Firestore,
} from 'firebase/firestore';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  recaptchaSiteKey: string; // reCAPTCHA Enterprise (Fraud Defense) site key — v3 Classic is deprecated and the Firebase console rejects it
  appCheckDebug: boolean;
}

function readConfig(): FirebaseConfig | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY as string | undefined;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined;
  if (!apiKey || !projectId) return null;
  return {
    apiKey,
    authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) ?? '',
    projectId,
    storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined) ?? '',
    messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined) ?? '',
    appId: (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined) ?? '',
    recaptchaSiteKey: (import.meta.env.VITE_FIREBASE_RECAPTCHA_ENTERPRISE_SITE_KEY as string | undefined) ?? '',
    appCheckDebug: (import.meta.env.VITE_FIREBASE_APPCHECK_DEBUG as string | undefined) === 'true',
  };
}

export function isFirebaseConfigured(): boolean {
  return readConfig() !== null;
}

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let authReady: Promise<string | null> | null = null;

export function getFirebaseApp(): FirebaseApp | null {
  const config = readConfig();
  if (!config) return null;
  if (!app) {
    app = initializeApp(config);
    if (config.appCheckDebug) {
      // Localhost only. The debug token is printed in the console and must be
      // registered in the Firebase console (App Check > Manage debug tokens).
      (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    }
    if (config.recaptchaSiteKey) {
      initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(config.recaptchaSiteKey) });
    }
  }
  return app;
}

export function getFirebaseAuth(): Auth | null {
  const a = getFirebaseApp();
  if (!a) return null;
  if (!auth) auth = getAuth(a);
  return auth;
}

export function getFirebaseDb(): Firestore | null {
  const a = getFirebaseApp();
  if (!a) return null;
  if (!db) {
    try {
      db = initializeFirestore(a, { localCache: persistentLocalCache() });
    } catch {
      db = getFirestore(a);
    }
  }
  return db;
}

/** Anonymous sign-in (no account, no email). Resolves to the uid or null. */
export function ensureAnonymousAuth(): Promise<string | null> {
  if (authReady) return authReady;
  authReady = (async () => {
    const a = getFirebaseAuth();
    if (!a) return null;
    try {
      if (a.currentUser) return a.currentUser.uid;
      const cred = await signInAnonymously(a);
      return cred.user.uid;
    } catch {
      return null;
    }
  })();
  return authReady;
}

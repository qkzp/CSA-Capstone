import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, GoogleAuthProvider } from "firebase/auth";
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions } from "firebase/functions";
import { connectStorageEmulator, getStorage } from "firebase/storage";

const env = import.meta.env;

export const SCHOOL_ID: string = env.VITE_SCHOOL_ID ?? "mot";
export const ALLOWED_DOMAIN: string = env.VITE_ALLOWED_EMAIL_DOMAIN ?? "";

export const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  appId: env.VITE_FIREBASE_APP_ID,
});

export const auth = getAuth(app);

// Offline-first: reads come from a local IndexedDB cache, and writes made with no
// signal are queued and sent when the connection returns. The multi-tab manager
// lets several tabs (e.g. gym display + admin) share one cache safely.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

export const storage = getStorage(app);
export const functions = getFunctions(app, "us-east1");

if (env.VITE_USE_EMULATORS === "true") {
  // Use your computer's LAN IP here to test from a phone on the same Wi-Fi.
  const host = env.VITE_EMULATOR_HOST ?? "127.0.0.1";
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, 8080);
  connectStorageEmulator(storage, host, 9199);
  connectFunctionsEmulator(functions, host, 5001);
}

export const googleProvider = new GoogleAuthProvider();
// "hd" only pre-filters Google's account picker. The real domain check is in the
// onboarding Cloud Function, which can't be bypassed from the browser.
googleProvider.setCustomParameters({ prompt: "select_account", ...(ALLOWED_DOMAIN ? { hd: ALLOWED_DOMAIN } : {}) });

export const schoolPath = (...parts: string[]) => ["schools", SCHOOL_ID, ...parts].join("/");

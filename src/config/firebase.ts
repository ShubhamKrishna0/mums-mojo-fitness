// src/config/firebase.ts
import { Analytics, getAnalytics, isSupported } from 'firebase/analytics';
import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
    addDoc,
    collection,
    connectFirestoreEmulator,
    doc,
    getDocs,
    getFirestore,
    initializeFirestore,
    memoryLocalCache,
    query,
    setDoc,
    Timestamp,
    where
} from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';
import { connectStorageEmulator, getStorage } from 'firebase/storage';

const normalizeStorageBucket = (rawBucket: string | undefined, fallbackProjectId: string): string => {
  const trimmed = rawBucket?.trim();

  const ensureModernDomain = (value: string) => {
    const bucketOnly = value.replace(/\/.*$/, ''); // strip any accidental path segments
    return bucketOnly.replace(/\.appspot\.com$/i, '.firebasestorage.app');
  };

  if (!trimmed) {
    return `${fallbackProjectId}.firebasestorage.app`;
  }

  const withoutScheme = trimmed.replace(/^gs:\/\//i, '');

  if (!withoutScheme.includes('.')) {
    return `${withoutScheme}.firebasestorage.app`;
  }

  return ensureModernDomain(withoutScheme);
};

const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || 'demo-project';
const rawStorageBucket = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET;
const storageBucket = normalizeStorageBucket(rawStorageBucket, projectId);

const runtimeHostname = typeof window !== 'undefined' ? window.location.hostname : '';
const expectedProjectId = import.meta.env.VITE_FIREBASE_EXPECTED_PROJECT_ID || null;

export const FIREBASE_ENV_MISMATCH =
  !!expectedProjectId && projectId !== expectedProjectId;
export const FIREBASE_ENV_MISMATCH_DETAILS = FIREBASE_ENV_MISMATCH
  ? {
      hostname: runtimeHostname,
      expectedProjectId,
      actualProjectId: projectId,
      mode: import.meta.env.MODE,
      environment: import.meta.env.VITE_ENVIRONMENT,
    }
  : null;

if (import.meta.env.DEV && rawStorageBucket && storageBucket !== rawStorageBucket.replace(/^gs:\/\//i, '')) {
  console.warn('[Firebase] Normalized storage bucket value. Check your VITE_FIREBASE_STORAGE_BUCKET env var.', {
    provided: rawStorageBucket,
    normalized: storageBucket
  });
}

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'demo-api-key',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'demo-project.firebaseapp.com',
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL || 'https://demo-project-default-rtdb.firebaseio.com',
  projectId,
  storageBucket,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '123456789',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:123456789:web:abcdef',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-XXXXXXXXXX',
};

const maskSensitive = (value: string | undefined, keepPrefix = 6, keepSuffix = 4) => {
  if (!value) return value;
  if (value.length <= keepPrefix + keepSuffix) return value;
  return `${value.slice(0, keepPrefix)}…${value.slice(-keepSuffix)}`;
};

// 🚨 CRITICAL DEBUG: Always log the project ID being used
const shouldLogFirebaseConfig =
  (import.meta as any).env?.DEV ||
  ((import.meta as any).env?.VITE_DEBUG_FIREBASE === 'true');

// Flag to control local emulators.
// Primary control: VITE_USE_EMULATORS=true|false|auto
// DEV override: localStorage[MOJO_USE_EMULATORS] = 'true' (useful when Phone Auth is blocked on localhost).
const EMULATOR_OVERRIDE_KEY = 'MOJO_USE_EMULATORS';
const emulatorOverrideFromStorage = (() => {
  if (!import.meta.env.DEV || typeof window === 'undefined') return false;
  try {
    return window.localStorage?.getItem(EMULATOR_OVERRIDE_KEY) === 'true';
  } catch {
    return false;
  }
})();

export const USING_EMULATORS =
  emulatorOverrideFromStorage ||
  import.meta.env.VITE_USE_EMULATORS === 'true' ||
  (import.meta.env.VITE_USE_EMULATORS === 'auto' &&
    import.meta.env.DEV &&
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'));

// Helpful runtime check - only warn in development
if (import.meta.env.DEV) {
  // Log environment information
  console.log(`[Firebase] Environment: ${import.meta.env.VITE_ENVIRONMENT || 'development'}`);
  console.log(`[Firebase] Project ID: ${firebaseConfig.projectId}`);
  console.log(`[Firebase] Using emulators: ${USING_EMULATORS ? 'YES' : 'NO'}`);
  console.log('[Firebase] Runtime config (masked):', {
    origin: typeof window !== 'undefined' ? window.location.origin : 'server',
    mode: import.meta.env.MODE,
    apiKey: maskSensitive(firebaseConfig.apiKey),
    authDomain: firebaseConfig.authDomain,
    appId: maskSensitive(firebaseConfig.appId, 10, 6),
  });

  // Check for placeholder values
  for (const [k, v] of Object.entries(firebaseConfig)) {
    if (!v || v.includes('demo-') || v.includes('your_') || v === '123456789' || v === 'G-XXXXXXXXXX') {
      console.warn(`[Firebase] Using placeholder value for: ${k}`);
    }
  }
}

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// Log critical config only once after initialization
if (shouldLogFirebaseConfig) {
  console.log(`🚨 [CRITICAL] Firebase Project ID: ${firebaseConfig.projectId}`);
  console.log(`🚨 [CRITICAL] Firebase Auth Domain: ${firebaseConfig.authDomain}`);
  console.log(`🚨 [CRITICAL] Firebase Storage Bucket: ${firebaseConfig.storageBucket}`);
  console.log(`🚨 [CRITICAL] Environment Variables:`, {
    VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    VITE_FIREBASE_STORAGE_BUCKET: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    VITE_ENVIRONMENT: import.meta.env.VITE_ENVIRONMENT,
    MODE: import.meta.env.MODE
  });
}

// ✅ Firestore without persistent local cache
// Use different database based on environment
const databaseId = import.meta.env.VITE_FIREBASE_DATABASE_ID || '(default)';
// Initialize Firestore with memory-only cache (no persistence)
let firestoreInstance;
try {
  firestoreInstance = initializeFirestore(app, {
    localCache: memoryLocalCache(),
  }, databaseId);
} catch {
  firestoreInstance = getFirestore(app);
}
export const db = firestoreInstance;
if (typeof window !== 'undefined' && import.meta.env.DEV) {
  (window as any).__db = db;
  (window as any).__fs = { addDoc, collection, doc, getDocs, query, setDoc, Timestamp, where };
}

export const auth = getAuth(app);
if (typeof window !== 'undefined' && import.meta.env.DEV) {
  (window as any).__auth = auth;
}
export const storage = getStorage(app);

const defaultFunctionsRegion =
  (import.meta as any).env?.VITE_FIREBASE_FUNCTIONS_REGION || 'us-east1';

export const functions = getFunctions(app, defaultFunctionsRegion);
export const functionsUsCentral1 =
  defaultFunctionsRegion === 'us-central1' ? functions : getFunctions(app, 'us-central1');

// Helper to wrap Firestore calls with consistent error logging
export const withFirestoreErrorHandling = async <T>(fn: () => Promise<T>): Promise<T> => {
  try {
    return await fn();
  } catch (error) {
    console.error('[Firestore] Operation failed:', error);
    throw error;
  }
};

// Note: reCAPTCHA v2 configuration is now handled in src/utils/recaptcha.ts
// and initialized early in main.tsx to prevent Enterprise probing

// Auth emulator accepts local phone-auth test codes.
if (USING_EMULATORS) {
  try {
    (auth as any).settings.appVerificationDisabledForTesting = true;
  } catch {}
}

if (USING_EMULATORS) {
  try { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); } catch {}
  try { connectFirestoreEmulator(db, '127.0.0.1', 8080); } catch {}
  try { connectStorageEmulator(storage, '127.0.0.1', 9199); } catch {}
  try { connectFunctionsEmulator(functions, '127.0.0.1', 5001); } catch {}
  if (functionsUsCentral1 !== functions) {
    try { connectFunctionsEmulator(functionsUsCentral1, '127.0.0.1', 5001); } catch {}
  }
}

export let analytics: Analytics | undefined;
// export let perf: any | undefined;

if (typeof window !== 'undefined') {
  // Only initialize analytics if we have real Firebase config (not placeholder values)
  const hasRealConfig = firebaseConfig.measurementId !== 'G-XXXXXXXXXX' && 
                       firebaseConfig.projectId !== 'demo-project' &&
                       !firebaseConfig.apiKey.includes('demo-');
  
  if (hasRealConfig) {
    isSupported().then(ok => {
      if (ok) {
        analytics = getAnalytics(app);
        
        // Optional: Enable Analytics Debug Mode in development
        // Uncomment the next line if you want to debug analytics events
        // if (import.meta.env.DEV) {
        //   console.log('[Firebase] Analytics Debug Mode enabled - check Firebase Console for real-time events');
        // }
      }
    }).catch(() => {});
  } else {
    console.warn('[Firebase] Skipping analytics initialization - using placeholder config');
  }

  // Disabled Firebase Performance to prevent invalid attribute errors
  // try {
  //   perf = getPerformance(app);
  // } catch {}
}

export default app;

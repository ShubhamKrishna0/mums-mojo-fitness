import { createRequire } from 'node:module';
import path from 'node:path';
import { deleteApp, FirebaseApp, initializeApp } from 'firebase/app';
import { connectFirestoreEmulator, Firestore, getFirestore } from 'firebase/firestore';
import { connectStorageEmulator, FirebaseStorage, getStorage } from 'firebase/storage';

// Set by `firebase emulators:exec` (see `npm run test:rules`)
export const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-mojo-rules';
export const BUCKET = `${PROJECT_ID}.appspot.com`;
const [fsHost, fsPort] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
const [stHost, stPort] = (process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199').split(':');

// firebase-admin lives in functions/; it bypasses rules, so it seeds Firestore test data
const requireFromFunctions = createRequire(path.resolve('functions/package.json'));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const admin: any = requireFromFunctions('firebase-admin');
export const adminApp = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: PROJECT_ID, storageBucket: BUCKET });
export const adminDb = adminApp.firestore();

export interface Client {
  db: Firestore;
  storage: FirebaseStorage;
  app: FirebaseApp;
}

const apps: FirebaseApp[] = [];
let seq = 0;

/** A client signed in as `uid` (or signed out when uid is null), talking to the emulators */
export function client(uid: string | null, claims: Record<string, unknown> = {}): Client {
  const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'fake-api-key', storageBucket: BUCKET }, `c${seq++}`);
  apps.push(app);
  const db = getFirestore(app);
  const storage = getStorage(app);
  const mockUserToken = uid ? { sub: uid, user_id: uid, ...claims } : undefined;
  connectFirestoreEmulator(db, fsHost, Number(fsPort), mockUserToken ? { mockUserToken } : {});
  connectStorageEmulator(storage, stHost, Number(stPort), mockUserToken ? { mockUserToken } : {});
  return { db, storage, app };
}

export async function clearFirestore(): Promise<void> {
  const res = await fetch(
    `http://${fsHost}:${fsPort}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: 'DELETE' }
  );
  if (!res.ok) throw new Error(`Could not clear the Firestore emulator: ${res.status}`);
}

export async function closeClients(): Promise<void> {
  await Promise.all(apps.splice(0).map((a) => deleteApp(a)));
}

/** Resolves when the request is allowed; fails the test when rules deny it */
export async function allowed(p: Promise<unknown>): Promise<void> {
  await p;
}

/** Resolves when rules deny the request; fails the test when it is allowed */
export async function denied(p: Promise<unknown>): Promise<void> {
  try {
    await p;
  } catch (e) {
    const code = String((e as { code?: string }).code || '');
    if (code === 'permission-denied' || code === 'storage/unauthorized') return;
    throw e;
  }
  throw new Error('Expected the security rules to deny this request, but it was allowed');
}

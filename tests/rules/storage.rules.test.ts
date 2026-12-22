import { afterAll, beforeAll, describe, it } from 'vitest';
import { ref, uploadBytes } from 'firebase/storage';
import { adminDb, allowed, clearFirestore, client, closeClients, denied } from './emulator';

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// useStorage records the uploader in custom metadata; the rules rely on it for overwrites
const upload = (uid: string, path: string) =>
  uploadBytes(ref(client(uid).storage, path), png, { contentType: 'image/png', customMetadata: { userId: uid } });

beforeAll(async () => {
  await clearFirestore();
  const user = (role: string, extra: Record<string, unknown> = {}) => ({ displayName: role, role, status: 'approved', ...extra });
  await Promise.all([
    adminDb.doc('users/admin').set(user('admin')),
    adminDb.doc('users/member').set(user('member')),
    adminDb.doc('users/other').set(user('member')),
    adminDb.doc('users/sneaky').set(user('member', { isAdmin: true, isTrainer: true })),
  ]);
  // Uploaded through the emulator by another member, the way the app uploads event images
  await upload('other', 'events/others-image.png');
});

afterAll(closeClients);

describe('event images', () => {
  it('lets a signed-in user add a new event image', async () => {
    await allowed(upload('member', 'events/new-image.png'));
  });

  it("does not let a member replace someone else's event image", async () => {
    await denied(upload('member', 'events/others-image.png'));
    await denied(upload('sneaky', 'events/others-image.png'));
  });

  it('lets the uploader and admins replace it', async () => {
    await allowed(upload('other', 'events/others-image.png'));
    await allowed(upload('admin', 'events/others-image.png'));
  });
});

describe('sponsor logos', () => {
  it('are managed by admins only', async () => {
    await denied(upload('member', 'sponsors/logo.png'));
    await denied(upload('sneaky', 'sponsors/logo.png'));
    await allowed(upload('admin', 'sponsors/logo.png'));
  });
});

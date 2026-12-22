jest.mock('firebase-admin', () => ({ firestore: Object.assign(() => ({}), { FieldValue: {}, Timestamp: {} }), auth: () => ({}) }));
jest.mock('firebase-admin/firestore', () => ({ getFirestore: () => ({}) }));
jest.mock('firebase-functions/v2/https', () => ({ onCall: () => () => undefined, HttpsError: class extends Error {} }));

import { accountChangeRefusal, sameName, statusAfterReactivation } from './adminAccounts';

describe('account changes', () => {
  const member = { role: 'member', status: 'approved' };

  it('lets an admin deactivate a member, reactivate them, and delete only after deactivating', () => {
    expect(accountChangeRefusal('admin1', 'u1', member, 'deactivated')).toBeNull();
    expect(accountChangeRefusal('admin1', 'u1', member, 'deleted')).toMatch(/Deactivate the account first/);
    expect(accountChangeRefusal('admin1', 'u1', { ...member, status: 'deactivated' }, 'reactivated')).toBeNull();
    expect(accountChangeRefusal('admin1', 'u1', { ...member, status: 'deactivated' }, 'deleted')).toBeNull();
  });

  it('refuses changing your own account, another admin, a missing member, or the same change twice', () => {
    expect(accountChangeRefusal('admin1', 'admin1', member, 'deactivated')).toMatch(/your own account/);
    expect(accountChangeRefusal('admin1', 'admin2', { role: 'admin', status: 'approved' }, 'deactivated')).toMatch(/is an admin/);
    expect(accountChangeRefusal('admin1', 'u1', undefined, 'deactivated')).toMatch(/not found/);
    expect(accountChangeRefusal('admin1', 'u1', { ...member, status: 'deactivated' }, 'deactivated')).toMatch(/already deactivated/);
    expect(accountChangeRefusal('admin1', 'u1', member, 'reactivated')).toMatch(/not deactivated/);
  });

  it('reactivation restores the earlier status (a pending member stays pending)', () => {
    expect(statusAfterReactivation('approved')).toBe('approved');
    expect(statusAfterReactivation('pending')).toBe('pending');
    expect(statusAfterReactivation(undefined)).toBe('approved');
    expect(statusAfterReactivation('deactivated')).toBe('approved');
  });

  it('delete confirmation matches the name as typed, ignoring case, spaces and accents', () => {
    expect(sameName('  khushboo   KOUTU ', 'Khushboo  Koutu')).toBe(true);
    expect(sameName('Renée', 'Renee')).toBe(true);
    expect(sameName('Khushboo', 'Khushboo Koutu')).toBe(false);
    expect(sameName('', '')).toBe(false);
  });
});

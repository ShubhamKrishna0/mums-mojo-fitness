import * as admin from 'firebase-admin';
import { CallableRequest, HttpsError, onCall } from 'firebase-functions/v2/https';
import { cancelFamilyBooking } from './adminBookings';
import { ensureAdmin } from './utils/admin';

const db = admin.firestore();

/**
 * Admin account management (Admin → Members):
 * - deactivate: the member can no longer sign in (Firebase Auth disabled, sessions revoked) and the site
 *   treats them as signed out (users/{uid}.status = 'deactivated'); optionally their upcoming bookings
 *   are cancelled so the spots go to the waitlist (paid ones land in the refund queue).
 * - reactivate: sign-in works again and the status they had before comes back.
 * - delete: only for a deactivated account; removes the login and the profile with its sub-collections.
 *   Past attendance and payment records stay for the event and money history.
 * Every change is written to account_actions (admins only) with who, when and why.
 */

export type AccountAction = 'deactivated' | 'reactivated' | 'deleted';

/** Why an admin may not change this account, or null when they may. */
export function accountChangeRefusal(
  actorId: string,
  targetId: string,
  target: { role?: string; status?: string } | undefined,
  action: AccountAction
): string | null {
  if (!target) return 'Member not found.';
  if (actorId === targetId) return 'You cannot change your own account here.';
  if (target.role === 'admin') return 'This member is an admin. Change their role to member before removing them.';
  if (action === 'deactivated' && target.status === 'deactivated') return 'This account is already deactivated.';
  if (action === 'reactivated' && target.status !== 'deactivated') return 'This account is not deactivated.';
  if (action === 'deleted' && target.status !== 'deactivated') return 'Deactivate the account first; it can be deleted after that.';
  return null;
}

/** The status a reactivated account goes back to: what it had before, never 'deactivated'. */
export const statusAfterReactivation = (before: unknown): string =>
  typeof before === 'string' && before && before !== 'deactivated' ? before : 'approved';

/** Names compared the way a person types them: case, extra spaces and accents ignored. */
export const sameName = (a: unknown, b: unknown) => {
  const norm = (v: unknown) => String(v ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
  return norm(a) !== '' && norm(a) === norm(b);
};

const displayNameOf = (u: FirebaseFirestore.DocumentData | undefined) =>
  u?.displayName || `${u?.firstName || ''} ${u?.lastName || ''}`.trim() || 'Member';

async function actorName(uid: string) {
  return displayNameOf((await db.collection('users').doc(uid).get()).data());
}

/** Cancels the member's bookings for events that have not started yet. */
async function cancelUpcomingBookings(userId: string, adminId: string, note: string) {
  const upcoming = await db.collection('events').where('startAt', '>=', admin.firestore.Timestamp.now()).get();
  const cancelled: Array<{ eventId: string; title: string; people: number; refundDueCents: number }> = [];
  for (const ev of upcoming.docs) {
    const booked = await ev.ref.collection('attendees').where('userId', '==', userId).limit(1).get();
    if (booked.empty) continue;
    const result = await cancelFamilyBooking(ev.id, userId, adminId, { note });
    cancelled.push({ eventId: ev.id, title: ev.data().title || 'Event', people: result.removedAttendees, refundDueCents: result.refundDueCents });
  }
  return cancelled;
}

async function setSignIn(uid: string, enabled: boolean) {
  try {
    await admin.auth().updateUser(uid, { disabled: !enabled });
    if (!enabled) await admin.auth().revokeRefreshTokens(uid);
  } catch (err: any) {
    if (err?.code !== 'auth/user-not-found') throw err; // a profile without a login has nothing to switch
  }
}

async function logAction(entry: Record<string, unknown>) {
  await db.collection('account_actions').add({ ...entry, at: admin.firestore.FieldValue.serverTimestamp() });
}

export const adminSetAccountActive = onCall(
  { region: 'us-east1' },
  async (request: CallableRequest<{ userId: string; active: boolean; reason?: string; cancelUpcoming?: boolean }>) => {
    await ensureAdmin(request.auth);
    const adminId = request.auth!.uid;
    const { userId, active, reason, cancelUpcoming = false } = request.data || ({} as any);
    if (!userId || typeof active !== 'boolean') throw new HttpsError('invalid-argument', 'userId and active are required');

    const userRef = db.collection('users').doc(userId);
    const user = (await userRef.get()).data();
    const action: AccountAction = active ? 'reactivated' : 'deactivated';
    const refusal = accountChangeRefusal(adminId, userId, user, action);
    if (refusal) throw new HttpsError('failed-precondition', refusal);

    const now = admin.firestore.FieldValue.serverTimestamp();
    const byName = await actorName(adminId);
    const note = String(reason || '').trim().slice(0, 500);
    let cancelledBookings: Awaited<ReturnType<typeof cancelUpcomingBookings>> = [];

    if (!active) {
      // Profile first: the site signs the member out as soon as it sees 'deactivated'
      await userRef.update({
        status: 'deactivated',
        statusBeforeDeactivation: user!.status || 'approved',
        deactivatedAt: now,
        deactivatedBy: adminId,
        deactivatedByName: byName,
        deactivationReason: note || admin.firestore.FieldValue.delete(),
        updatedAt: now,
      });
      await setSignIn(userId, false);
      if (cancelUpcoming) cancelledBookings = await cancelUpcomingBookings(userId, adminId, 'Account deactivated');
    } else {
      await setSignIn(userId, true);
      await userRef.update({
        status: statusAfterReactivation(user!.statusBeforeDeactivation),
        statusBeforeDeactivation: admin.firestore.FieldValue.delete(),
        deactivatedAt: admin.firestore.FieldValue.delete(),
        deactivatedBy: admin.firestore.FieldValue.delete(),
        deactivatedByName: admin.firestore.FieldValue.delete(),
        deactivationReason: admin.firestore.FieldValue.delete(),
        reactivatedAt: now,
        reactivatedBy: adminId,
        updatedAt: now,
      });
    }

    await logAction({
      userId,
      action,
      name: displayNameOf(user),
      byId: adminId,
      byName,
      ...(note ? { reason: note } : {}),
      ...(cancelledBookings.length ? { cancelledBookings } : {}),
    });
    console.log(`👤 ${action} ${userId} by ${adminId}; cancelled bookings: ${cancelledBookings.length}`);
    return { status: active ? statusAfterReactivation(user!.statusBeforeDeactivation) : 'deactivated', cancelledBookings };
  }
);

export const adminDeleteAccount = onCall(
  { region: 'us-east1' },
  async (request: CallableRequest<{ userId: string; confirmName: string }>) => {
    await ensureAdmin(request.auth);
    const adminId = request.auth!.uid;
    const { userId, confirmName } = request.data || ({} as any);
    if (!userId) throw new HttpsError('invalid-argument', 'userId is required');

    const userRef = db.collection('users').doc(userId);
    const user = (await userRef.get()).data();
    const refusal = accountChangeRefusal(adminId, userId, user, 'deleted');
    if (refusal) throw new HttpsError('failed-precondition', refusal);
    const name = displayNameOf(user);
    if (!sameName(confirmName, name)) throw new HttpsError('failed-precondition', `Type the member's name exactly ("${name}") to delete.`);

    const cancelledBookings = await cancelUpcomingBookings(userId, adminId, 'Account deleted');
    // The record of who was removed outlives the profile
    await logAction({
      userId,
      action: 'deleted',
      name,
      email: user!.email || '',
      phoneNumber: user!.phoneNumber || '',
      byId: adminId,
      byName: await actorName(adminId),
      ...(cancelledBookings.length ? { cancelledBookings } : {}),
    });
    try {
      await admin.auth().deleteUser(userId);
    } catch (err: any) {
      if (err?.code !== 'auth/user-not-found') throw err;
    }
    await db.recursiveDelete(userRef);
    console.log(`🗑️ deleted account ${userId} by ${adminId}`);
    return { deleted: true, cancelledBookings };
  }
);

/** Sign-in details the profile does not hold: whether sign-in is switched off, and when they last signed in. */
export const adminListAccounts = onCall({ region: 'us-east1' }, async (request: CallableRequest) => {
  await ensureAdmin(request.auth);
  const accounts: Array<{ uid: string; disabled: boolean; lastSignIn: string | null; created: string | null }> = [];
  let pageToken: string | undefined;
  do {
    const page = await admin.auth().listUsers(1000, pageToken);
    page.users.forEach((u) =>
      accounts.push({ uid: u.uid, disabled: u.disabled, lastSignIn: u.metadata.lastSignInTime || null, created: u.metadata.creationTime || null })
    );
    pageToken = page.pageToken;
  } while (pageToken);
  return { accounts };
});

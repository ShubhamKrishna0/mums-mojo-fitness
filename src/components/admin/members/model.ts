/**
 * Members model for Admin → Members: a member's profile (users/{uid}) joined with their sign-in
 * account (Firebase Auth, from adminListAccounts). The profile status drives the site; the sign-in
 * account decides whether they can log in at all. Deactivating switches both (adminSetAccountActive).
 */

export type MemberState = 'active' | 'pending' | 'rejected' | 'deactivated';

export interface Member {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'admin' | 'trainer' | 'member';
  state: MemberState;
  joinedAt: Date | null;
  rsvpBlocked: boolean;
  postsNeedApproval: boolean;
  deactivatedAt: Date | null;
  deactivatedByName: string;
  deactivationReason: string;
}

export interface SignInInfo {
  uid: string;
  disabled: boolean;
  lastSignIn: string | null;
  created: string | null;
}

const toDate = (v: any): Date | null =>
  v?.toDate ? v.toDate() : v instanceof Date ? v : typeof v === 'string' || typeof v === 'number' ? new Date(v) : null;

export function stateOf(status: unknown): MemberState {
  if (status === 'deactivated') return 'deactivated';
  if (status === 'rejected') return 'rejected';
  if (status === 'approved') return 'active';
  return 'pending'; // pending, needs_clarification, or missing (treated as pending by the site)
}

export function toMember(id: string, d: Record<string, any>): Member {
  return {
    id,
    name: d.displayName || `${d.firstName || ''} ${d.lastName || ''}`.trim() || 'Member',
    email: d.email || '',
    phone: d.phoneNumber || d.phone || '',
    role: d.role === 'admin' || d.role === 'trainer' ? d.role : 'member',
    state: stateOf(d.status),
    joinedAt: toDate(d.createdAt),
    rsvpBlocked: Boolean(d.blockedFromRsvp),
    postsNeedApproval: Boolean(d.moderationSettings?.requireApproval),
    deactivatedAt: toDate(d.deactivatedAt),
    deactivatedByName: d.deactivatedByName || '',
    deactivationReason: d.deactivationReason || '',
  };
}

/** Two lists: 'blocked' (deactivated accounts) and everyone else, narrowed by the other filters */
export type MemberFilter = 'all' | 'active' | 'pending' | 'rejected' | 'rsvpBlocked' | 'admins' | 'blocked';

/** Search by name, email or phone; case and spaces ignored; phone digits match in any format. */
export function matchesSearch(m: Member, q: string): boolean {
  const text = q.trim().toLowerCase();
  if (!text) return true;
  const digits = text.replace(/\D/g, '');
  return (
    [m.name, m.email].some((v) => v.toLowerCase().includes(text)) ||
    (digits.length >= 3 && m.phone.replace(/\D/g, '').includes(digits))
  );
}

export function filterMembers(members: Member[], filter: MemberFilter, q: string): Member[] {
  return members
    .filter((m) => (filter === 'blocked' ? m.state === 'deactivated' : m.state !== 'deactivated'))
    .filter((m) =>
      filter === 'all' || filter === 'blocked'
        ? true
        : filter === 'rsvpBlocked'
          ? m.rsvpBlocked
          : filter === 'admins'
            ? m.role === 'admin'
            : m.state === filter
    )
    .filter((m) => matchesSearch(m, q))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function memberCounts(members: Member[]) {
  return {
    all: members.length,
    members: members.filter((m) => m.state !== 'deactivated').length,
    active: members.filter((m) => m.state === 'active').length,
    pending: members.filter((m) => m.state === 'pending').length,
    rejected: members.filter((m) => m.state === 'rejected').length,
    deactivated: members.filter((m) => m.state === 'deactivated').length,
    rsvpBlocked: members.filter((m) => m.rsvpBlocked && m.state !== 'deactivated').length,
    admins: members.filter((m) => m.role === 'admin').length,
  };
}

/** Why this admin cannot deactivate / delete this member (shown on the disabled button), or null. */
export function lockedReason(m: Member, currentUserId: string | undefined): string | null {
  if (m.id === currentUserId) return "You can't block your own account.";
  if (m.role === 'admin') return 'Admins cannot be blocked here. Change their role to member first.';
  return null;
}

/**
 * When sign-in and the profile disagree (sign-in switched off in the Firebase console but the profile
 * still active, or the other way round), the admin is told, so nobody is "active" who cannot log in.
 */
export function signInMismatch(m: Member, info: SignInInfo | undefined): string | null {
  if (!info) return null;
  if (info.disabled && m.state !== 'deactivated') return 'Sign-in was switched off in Firebase. Block to match.';
  if (!info.disabled && m.state === 'deactivated') return 'Sign-in is still on. Unblock, then block again.';
  return null;
}

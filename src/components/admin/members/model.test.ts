import { describe, expect, it } from 'vitest';
import { filterMembers, lockedReason, matchesSearch, memberCounts, signInMismatch, stateOf, toMember } from './model';

const members = [
  toMember('u1', { displayName: 'Khushboo Koutu', email: 'khushi@example.com', phoneNumber: '+19175550101', status: 'approved', role: 'member' }),
  toMember('u2', { firstName: 'Priya', lastName: 'Shah', phoneNumber: '+12015550102', status: 'deactivated', deactivatedByName: 'Aina', deactivationReason: 'Moved away' }),
  toMember('u3', { displayName: 'New Mom', status: 'pending', blockedFromRsvp: true }),
  toMember('u4', { displayName: 'Aina Rai', status: 'approved', role: 'admin' }),
  toMember('u5', { displayName: 'Old Applicant', status: 'rejected', moderationSettings: { requireApproval: true } }),
  toMember('u6', { displayName: 'No Status' }),
];

describe('members', () => {
  it('maps profile status to what the admin sees', () => {
    expect(members.map((m) => m.state)).toEqual(['active', 'deactivated', 'pending', 'active', 'rejected', 'pending']);
    expect(stateOf('needs_clarification')).toBe('pending');
    expect(members[1]).toMatchObject({ name: 'Priya Shah', deactivatedByName: 'Aina', deactivationReason: 'Moved away' });
    expect(members[4].postsNeedApproval).toBe(true);
  });

  it('finds people by name, email or phone in any format', () => {
    expect(matchesSearch(members[0], 'khush')).toBe(true);
    expect(matchesSearch(members[0], 'KHUSHI@')).toBe(true);
    expect(matchesSearch(members[0], '(917) 555-0101')).toBe(true);
    expect(matchesSearch(members[0], '555')).toBe(true);
    expect(matchesSearch(members[1], 'koutu')).toBe(false);
  });

  it('filters and counts', () => {
    // Blocking moves someone from the Members list to the Blocked list; unblocking moves them back
    expect(filterMembers(members, 'blocked', '').map((m) => m.name)).toEqual(['Priya Shah']);
    expect(filterMembers(members, 'all', '').map((m) => m.name)).not.toContain('Priya Shah');
    expect(filterMembers(members, 'rsvpBlocked', '').map((m) => m.name)).toEqual(['New Mom']);
    expect(filterMembers(members, 'all', 'a').map((m) => m.name)).toEqual(['Aina Rai', 'Khushboo Koutu', 'No Status', 'Old Applicant']);
    const unblocked = members.map((m) => (m.id === 'u2' ? { ...m, state: 'active' as const } : m));
    expect(filterMembers(unblocked, 'all', 'priya').map((m) => m.name)).toEqual(['Priya Shah']);
    expect(filterMembers(unblocked, 'blocked', '')).toEqual([]);
    expect(memberCounts(members)).toEqual({ all: 6, members: 5, active: 2, pending: 2, rejected: 1, deactivated: 1, rsvpBlocked: 1, admins: 1 });
  });

  it('admins and yourself cannot be removed', () => {
    expect(lockedReason(members[3], 'u9')).toMatch(/Admins cannot be blocked/);
    expect(lockedReason(members[0], 'u1')).toMatch(/your own account/);
    expect(lockedReason(members[0], 'u4')).toBeNull();
  });

  it('flags a sign-in that does not match the profile', () => {
    expect(signInMismatch(members[0], { uid: 'u1', disabled: true, lastSignIn: null, created: null })).toMatch(/switched off in Firebase. Block to match/);
    expect(signInMismatch(members[1], { uid: 'u2', disabled: false, lastSignIn: null, created: null })).toMatch(/still on. Unblock/);
    expect(signInMismatch(members[1], { uid: 'u2', disabled: true, lastSignIn: null, created: null })).toBeNull();
    expect(signInMismatch(members[0], undefined)).toBeNull();
  });
});

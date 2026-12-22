import { AlertTriangle, History, MoreHorizontal, ShieldOff, UserCheck, UserX, Users } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../contexts/AuthContext';
import { safeFormat } from '../../../utils/dateUtils';
import { useAdminEvents } from '../bookings/hooks';
import { AdminBadge, AdminCard, AdminEmptyState, AdminFilterBar, AdminHeader, AdminKpiCard, AdminTable, AdminTabs, Td, Th, type BadgeVariant } from '../ui';
import { AccountDialogs, type AccountDialog } from './AccountDialogs';
import { setPostsNeedApproval, setRsvpBlocked, useAccountActions, useMembers, useSignInInfo } from './data';
import { filterMembers, lockedReason, memberCounts, signInMismatch, type Member, type MemberFilter, type MemberState } from './model';

const STATE_BADGE: Record<MemberState, { label: string; variant: BadgeVariant }> = {
  active: { label: 'Active', variant: 'success' },
  pending: { label: 'Waiting for approval', variant: 'warning' },
  rejected: { label: 'Rejected', variant: 'neutral' },
  deactivated: { label: 'Blocked', variant: 'danger' },
};

const ACTION_TEXT = { deactivated: 'blocked', reactivated: 'unblocked', deleted: 'deleted the account of' } as const;

/**
 * Admin → Members & Blocking: two lists. Members holds everyone who can use the website; Block moves
 * someone to the Blocked list (their account is deactivated: no sign-in, signed out at once) and
 * Unblock moves them back. A blocked account can also be deleted for good. Per member as well:
 * stop their RSVPs only, and "posts need approval".
 */
export const MembersManager: React.FC = () => {
  const { currentUser } = useAuth();
  const [, setParams] = useSearchParams();
  const { members, loading, error } = useMembers();
  const { info, reload } = useSignInInfo();
  const actions = useAccountActions();
  const { data: events } = useAdminEvents();

  const [tab, setTab] = useState<'members' | 'blocked'>('members');
  const [filter, setFilter] = useState<MemberFilter>('all');
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<AccountDialog>(null);
  const [menu, setMenu] = useState<{ member: Member; rect: DOMRect } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const counts = useMemo(() => memberCounts(members), [members]);
  const visible = useMemo(() => filterMembers(members, tab === 'blocked' ? 'blocked' : filter, search), [members, tab, filter, search]);
  const showList = (next: 'members' | 'blocked', nextFilter: MemberFilter = 'all') => {
    setTab(next);
    setFilter(nextFilter);
  };

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    document.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [menu]);

  const toggle = async (key: string, fn: () => Promise<void>, done: string) => {
    setBusy(key);
    try {
      await fn();
      toast.success(done);
    } catch (err: any) {
      toast.error(err?.message || 'That did not work. Try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <AdminHeader
        category="Community"
        title="Members & Blocking"
        subtitle="Everyone with an account. Block someone to remove them from the website: they move to the Blocked list and can't sign in. Unblock moves them back."
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <AdminKpiCard title="Active" value={counts.active} variant="success" icon={<Users className="w-4 h-4" />} onClick={() => showList('members', 'active')} />
        <AdminKpiCard
          title="Pending"
          value={counts.pending}
          variant={counts.pending ? 'warning' : 'default'}
          subtitle={counts.pending ? 'Approve in Account Approvals' : 'none waiting'}
          onClick={() => setParams({ section: 'accountApprovals' })}
        />
        <AdminKpiCard title="Blocked" value={counts.deactivated} variant={counts.deactivated ? 'danger' : 'default'} icon={<UserX className="w-4 h-4" />} onClick={() => showList('blocked')} />
        <AdminKpiCard title="RSVPs stopped" value={counts.rsvpBlocked} icon={<ShieldOff className="w-4 h-4" />} onClick={() => showList('members', 'rsvpBlocked')} />
      </div>

      <AdminTabs<'members' | 'blocked'>
        activeTab={tab}
        onChange={(t) => showList(t)}
        tabs={[
          { id: 'members', label: 'Members', count: counts.members, icon: <Users className="w-4 h-4" /> },
          { id: 'blocked', label: 'Blocked', count: counts.deactivated, badgeVariant: counts.deactivated ? 'danger' : 'neutral', icon: <UserX className="w-4 h-4" /> },
        ]}
      />

      <AdminFilterBar
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search name, email or phone"
        activeFiltersCount={tab === 'members' && filter !== 'all' ? 1 : 0}
        onClearFilters={() => setFilter('all')}
        dropdowns={
          tab === 'members'
            ? [
                {
                  id: 'state',
                  label: 'Show',
                  value: filter,
                  onChange: (v) => setFilter(v as MemberFilter),
                  options: [
                    { label: `All members (${counts.members})`, value: 'all' },
                    { label: `Active (${counts.active})`, value: 'active' },
                    { label: `Waiting for approval (${counts.pending})`, value: 'pending' },
                    { label: `Rejected (${counts.rejected})`, value: 'rejected' },
                    { label: `RSVPs stopped (${counts.rsvpBlocked})`, value: 'rsvpBlocked' },
                    { label: `Admins (${counts.admins})`, value: 'admins' },
                  ],
                },
              ]
            : []
        }
      />

      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">Members could not load: {error}</p>}
      {loading ? (
        <p className="py-10 text-center text-sm text-gray-500">Loading members…</p>
      ) : visible.length === 0 ? (
        <AdminEmptyState
          title={tab === 'blocked' && !search ? 'Nobody is blocked' : 'No members match'}
          description={tab === 'blocked' && !search ? 'People you block appear here; unblock them to move them back.' : 'Try another filter, or clear the search.'}
        />
      ) : (
        <AdminTable footer={`Showing ${visible.length} of ${tab === 'blocked' ? counts.deactivated : counts.members} ${tab === 'blocked' ? 'blocked' : 'members'}`}>
          <thead>
            <tr>
              <Th>Member</Th>
              <Th>Contact</Th>
              <Th>Status</Th>
              <Th>Joined</Th>
              <Th>Last signed in</Th>
              <Th className="text-right">Actions</Th>
            </tr>
          </thead>
          <tbody>
            {visible.map((m) => (
              <MemberRow
                key={m.id}
                member={m}
                lastSignIn={info[m.id]?.lastSignIn || null}
                mismatch={signInMismatch(m, info[m.id])}
                locked={lockedReason(m, currentUser?.id)}
                menuOpen={menu?.member.id === m.id}
                onMenu={(rect) => setMenu(menu?.member.id === m.id ? null : { member: m, rect })}
                onDialog={(kind) => setDialog({ kind, member: m })}
              />
            ))}
          </tbody>
        </AdminTable>
      )}

      <AdminCard>
        <div className="flex items-center gap-2 mb-3">
          <History className="w-4 h-4 text-gray-500" />
          <h3 className="text-sm font-bold text-gray-900">Recent account changes</h3>
        </div>
        {actions.length === 0 ? (
          <p className="text-sm text-gray-500">Nobody has been blocked, unblocked or deleted yet.</p>
        ) : (
          <ul className="divide-y divide-gray-100 text-sm">
            {actions.map((a) => (
              <li key={a.id} className="py-2 flex flex-wrap items-baseline gap-x-2">
                <span className="text-xs text-gray-400 tabular-nums w-32 shrink-0">{safeFormat(a.at, 'MMM d, h:mm a', '')}</span>
                <span className="text-gray-800">
                  <b>{a.byName}</b> {ACTION_TEXT[a.action]} <b>{a.name}</b>
                  {a.reason ? <span className="text-gray-500"> · {a.reason}</span> : null}
                  {a.cancelledBookings?.length ? (
                    <span className="text-gray-500">
                      {' '}
                      · {a.cancelledBookings.length} upcoming {a.cancelledBookings.length === 1 ? 'booking' : 'bookings'} cancelled
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </AdminCard>

      {menu && (
        <RowMenu
          member={menu.member}
          rect={menu.rect}
          locked={lockedReason(menu.member, currentUser?.id)}
          busy={busy}
          onToggle={toggle}
          onDelete={() => {
            setDialog({ kind: 'delete', member: menu.member });
            setMenu(null);
          }}
        />
      )}

      <AccountDialogs dialog={dialog} events={events} onClose={() => setDialog(null)} onDone={reload} />
    </div>
  );
};

const MemberRow: React.FC<{
  member: Member;
  lastSignIn: string | null;
  mismatch: string | null;
  locked: string | null;
  menuOpen: boolean;
  onMenu: (rect: DOMRect) => void;
  onDialog: (kind: 'deactivate' | 'reactivate' | 'delete') => void;
}> = ({ member: m, lastSignIn, mismatch, locked, menuOpen, onMenu, onDialog }) => {
  const deactivated = m.state === 'deactivated';
  return (
    <tr className={`hover:bg-gray-50 ${deactivated ? 'bg-rose-50/30' : ''}`}>
      <Td>
        <div className="flex flex-wrap items-center gap-1.5 font-semibold text-gray-900">
          {m.name}
          {m.role === 'admin' && <AdminBadge variant="purple" size="sm">Admin</AdminBadge>}
          {m.rsvpBlocked && <AdminBadge variant="warning" size="sm">RSVPs stopped</AdminBadge>}
          {m.postsNeedApproval && <AdminBadge variant="info" size="sm">Posts need approval</AdminBadge>}
        </div>
      </Td>
      <Td className="text-xs text-gray-600">
        <div className="truncate max-w-[220px]">{m.email || '—'}</div>
        <div className="text-gray-400">{m.phone}</div>
      </Td>
      <Td>
        <AdminBadge variant={STATE_BADGE[m.state].variant} size="sm">
          {STATE_BADGE[m.state].label}
        </AdminBadge>
        {deactivated && (
          <div className="mt-1 text-[11px] text-gray-500 max-w-[220px]">
            {m.deactivatedAt ? safeFormat(m.deactivatedAt, 'MMM d, yyyy', '') : ''}
            {m.deactivatedByName ? ` by ${m.deactivatedByName}` : ''}
            {m.deactivationReason ? ` · ${m.deactivationReason}` : ''}
          </div>
        )}
        {mismatch && (
          <div className="mt-1 flex items-start gap-1 text-[11px] text-amber-700 max-w-[220px]">
            <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
            {mismatch}
          </div>
        )}
      </Td>
      <Td className="whitespace-nowrap text-xs text-gray-600">{m.joinedAt ? safeFormat(m.joinedAt, 'MMM d, yyyy', '—') : '—'}</Td>
      <Td className="whitespace-nowrap text-xs text-gray-600">{lastSignIn ? safeFormat(new Date(lastSignIn), 'MMM d, yyyy', '—') : '—'}</Td>
      <Td className="text-right whitespace-nowrap">
        <div className="inline-flex items-center gap-1.5">
          {deactivated ? (
            <button
              type="button"
              onClick={() => onDialog('reactivate')}
              disabled={Boolean(locked)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-emerald-700 border border-emerald-200 hover:bg-emerald-50 disabled:opacity-40"
            >
              <UserCheck className="w-3.5 h-3.5" />
              Unblock
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onDialog('deactivate')}
              disabled={Boolean(locked)}
              title={locked || undefined}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-700 border border-rose-200 hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <UserX className="w-3.5 h-3.5" />
              Block
            </button>
          )}
          <button
            type="button"
            aria-label={`More actions for ${m.name}`}
            aria-expanded={menuOpen}
            onClick={(e) => {
              e.stopPropagation();
              onMenu(e.currentTarget.getBoundingClientRect());
            }}
            className="p-1.5 rounded-lg text-gray-500 border border-gray-200 hover:bg-gray-100"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
        </div>
      </Td>
    </tr>
  );
};

/** The "⋯" menu, drawn over the page next to its button (opens upward near the bottom of the screen). */
const RowMenu: React.FC<{
  member: Member;
  rect: DOMRect;
  locked: string | null;
  busy: string | null;
  onToggle: (key: string, fn: () => Promise<void>, done: string) => void;
  onDelete: () => void;
}> = ({ member: m, rect, locked, busy, onToggle, onDelete }) => {
  const deactivated = m.state === 'deactivated';
  const up = rect.bottom + 200 > window.innerHeight;
  return (
    <div
      role="menu"
      style={{ position: 'fixed', right: Math.max(8, window.innerWidth - rect.right), ...(up ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }) }}
      className="z-50 w-60 rounded-xl border border-gray-100 bg-white py-1 text-left shadow-xl"
      onClick={(e) => e.stopPropagation()}
    >
      <MenuItem
        disabled={busy === `rsvp_${m.id}`}
        onClick={() => onToggle(`rsvp_${m.id}`, () => setRsvpBlocked(m.id, !m.rsvpBlocked), m.rsvpBlocked ? `${m.name} can RSVP again` : `${m.name} can no longer RSVP`)}
      >
        {m.rsvpBlocked ? 'Allow RSVPs again' : 'Stop their RSVPs only'}
      </MenuItem>
      <MenuItem
        disabled={busy === `mod_${m.id}`}
        onClick={() =>
          onToggle(
            `mod_${m.id}`,
            () => setPostsNeedApproval(m.id, !m.postsNeedApproval),
            m.postsNeedApproval ? `${m.name}'s posts publish without approval` : `${m.name}'s posts now need approval`
          )
        }
      >
        {m.postsNeedApproval ? 'Stop requiring approval for posts' : 'Require approval for their posts'}
      </MenuItem>
      {deactivated && !locked && (
        <MenuItem danger onClick={onDelete}>
          Delete account permanently…
        </MenuItem>
      )}
      {!deactivated && !locked && <p className="px-3 py-2 text-[11px] text-gray-400 border-t border-gray-100">To delete an account, block it first.</p>}
      {locked && <p className="px-3 py-2 text-[11px] text-gray-400 border-t border-gray-100">{locked}</p>}
    </div>
  );
};

const MenuItem: React.FC<{ onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }> = ({ onClick, disabled, danger, children }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`w-full px-3 py-2 text-xs font-semibold text-left disabled:opacity-50 ${danger ? 'text-rose-600 hover:bg-rose-50 border-t border-gray-100' : 'text-gray-700 hover:bg-gray-50'}`}
  >
    {children}
  </button>
);

export default MembersManager;

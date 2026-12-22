import { CalendarPlus, ExternalLink, Link2, Pencil, Star, Ticket, Trash2 } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useSearchParams } from 'react-router-dom';
import { auth } from '../../../config/firebase';
import type { EventDoc } from '../../../hooks/useEvents';
import { PaymentService } from '../../../services/paymentService';
import { EventDeletionService } from '../../../services/eventDeletionService';
import { EventFeaturedService } from '../../../services/eventFeaturedService';
import { safeISODate } from '../../../utils/dateUtils';
import { getPerSpotPrice } from '../../../utils/stripePricing';
import CreateEventModal from '../../events/CreateEventModal';
import { useAdminEvents, usePaidPayments, useRefundQueue } from '../bookings/hooks';
import { money, refundInfo } from '../bookings/model';
import { AdminBadge, AdminConfirmModal, AdminEmptyState, AdminFilterBar, AdminKpiCard, AdminTable, AdminTabs, Td, Th, type BadgeVariant } from '../ui';

type Tab = 'upcoming' | 'past';

const VISIBILITY: Record<string, { label: string; variant: BadgeVariant }> = {
  public: { label: 'Public', variant: 'info' },
  truly_public: { label: 'Open to guests', variant: 'purple' },
  members: { label: 'Members', variant: 'brand' },
  private: { label: 'Private', variant: 'neutral' },
};

const isPast = (e: EventDoc) => {
  const end = (e as any).endAt instanceof Date ? (e as any).endAt : e.startAt;
  return end instanceof Date && end.getTime() < Date.now();
};

const timeText = (d: unknown) =>
  d instanceof Date ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';

/**
 * Admin events list: upcoming events by default (past ones sit in their own tab), with the numbers
 * that matter per event and one clear place to create, edit, open bookings or delete.
 */
export const EventsManager: React.FC = () => {
  const [, setParams] = useSearchParams();
  const { data: events, loading } = useAdminEvents();
  const paid = usePaidPayments();
  const refunds = useRefundQueue();
  const [tab, setTab] = useState<Tab>('upcoming');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<EventDoc | null | 'new'>(null);
  const [toDelete, setToDelete] = useState<EventDoc | null>(null);
  const [deleting, setDeleting] = useState(false);

  const revenueByEvent = useMemo(() => {
    const m = new Map<string, number>();
    paid.data.forEach((t) => m.set(t.eventId, (m.get(t.eventId) || 0) + PaymentService.summarizeTransaction(t).refundableCents));
    return m;
  }, [paid.data]);
  const refundsByEvent = useMemo(() => {
    const m = new Map<string, number>();
    refunds.data.filter((t) => t.refundStatus !== 'full').forEach((t) => m.set(t.eventId, (m.get(t.eventId) || 0) + refundInfo(t).due));
    return m;
  }, [refunds.data]);

  const upcoming = useMemo(() => events.filter((e) => !isPast(e)).sort((a, b) => +a.startAt - +b.startAt), [events]);
  const past = useMemo(() => events.filter(isPast), [events]);
  const list = (tab === 'upcoming' ? upcoming : past).filter((e) =>
    `${e.title} ${(e as any).venueName || ''} ${(e as any).location || ''}`.toLowerCase().includes(search.trim().toLowerCase())
  );

  const booked = upcoming.reduce((s, e) => s + Number(e.attendingCount || 0), 0);
  const capacity = upcoming.reduce((s, e) => s + Number(e.maxAttendees || 0), 0);
  const upcomingRevenue = upcoming.reduce((s, e) => s + (revenueByEvent.get(e.id) || 0), 0);
  const refundsDue = [...refundsByEvent.values()].reduce((s, v) => s + v, 0);

  const openBookings = (id: string) => setParams({ section: 'bookings', view: 'bookings', event: id });
  const copyLink = async (e: EventDoc) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/events/${e.id}`);
      toast.success('Event link copied');
    } catch {
      toast.error('Copy failed');
    }
  };

  const [togglingFeaturedId, setTogglingFeaturedId] = useState<string | null>(null);
  const toggleFeatured = async (event: EventDoc) => {
    if (togglingFeaturedId) return;
    setTogglingFeaturedId(event.id);
    const isCurrentlyFeatured = Boolean(event.isFeatured || (event as any).featured);
    try {
      if (isCurrentlyFeatured) {
        await EventFeaturedService.unfeatureEvent(event.id);
        toast.success(`Removed “${event.title}” from featured spotlight`);
      } else {
        await EventFeaturedService.setFeaturedEvent(event.id);
        toast.success(`“${event.title}” is now the featured event`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update featured status');
    } finally {
      setTogglingFeaturedId(null);
    }
  };
  const confirmDelete = async () => {
    if (!toDelete || !auth.currentUser) return;
    setDeleting(true);
    try {
      const result = await EventDeletionService.deleteEvent(toDelete.id, auth.currentUser.uid);
      if (!result.success) throw new Error(result.errors?.join(', ') || 'The event could not be deleted');
      toast.success(`Deleted “${toDelete.title}”`);
      setToDelete(null);
    } catch (err: any) {
      toast.error(err?.message || 'The event could not be deleted');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <AdminKpiCard title="Upcoming events" value={upcoming.length} />
        <AdminKpiCard title="Spots booked" value={booked} subtitle={capacity ? `of ${capacity} (${Math.round((booked / capacity) * 100)}% full)` : 'no capacity limits'} />
        <AdminKpiCard title="Collected (upcoming)" value={money(upcomingRevenue)} variant="success" subtitle="ticket + support" />
        <AdminKpiCard title="Refunds due" value={money(refundsDue)} variant={refundsDue ? 'danger' : 'default'} onClick={refundsDue ? () => setParams({ section: 'bookings', view: 'refunds' }) : undefined} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <AdminTabs<Tab>
          variant="segmented"
          activeTab={tab}
          onChange={setTab}
          tabs={[
            { id: 'upcoming', label: 'Upcoming', count: upcoming.length },
            { id: 'past', label: 'Past', count: past.length },
          ]}
        />
        <button
          type="button"
          onClick={() => setEditing('new')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand hover:bg-brand-dark text-white text-sm font-semibold"
        >
          <CalendarPlus className="w-4 h-4" />
          Create event
        </button>
      </div>

      <AdminFilterBar searchQuery={search} onSearchChange={setSearch} searchPlaceholder="Search events by name or venue" />

      {loading ? (
        <p className="py-10 text-center text-sm text-gray-500">Loading events…</p>
      ) : list.length === 0 ? (
        <AdminEmptyState
          title={tab === 'upcoming' ? 'No upcoming events' : 'No past events'}
          description={tab === 'upcoming' ? 'Create one to start taking RSVPs.' : undefined}
        />
      ) : (
        <AdminTable footer={`Showing ${list.length} of ${tab === 'upcoming' ? upcoming.length : past.length} ${tab} events`}>
          <thead>
            <tr>
              <Th>Date</Th>
              <Th>Event</Th>
              <Th numeric>Price / spot</Th>
              <Th>Booked</Th>
              <Th numeric>Collected</Th>
              <Th>Status</Th>
              <Th className="text-right">Actions</Th>
            </tr>
          </thead>
          <tbody>
            {list.map((e) => {
              const going = Number(e.attendingCount || 0);
              const max = Number(e.maxAttendees || 0);
              const pct = max ? Math.min(100, Math.round((going / max) * 100)) : 0;
              const vis = VISIBILITY[e.visibility || 'public'] || VISIBILITY.public;
              const due = refundsByEvent.get(e.id) || 0;
              const status: { label: string; variant: BadgeVariant } = isPast(e)
                ? { label: 'Ended', variant: 'neutral' }
                : e.status === 'canceled'
                  ? { label: 'Cancelled', variant: 'danger' }
                  : e.isReadOnly
                    ? { label: 'RSVPs closed', variant: 'warning' }
                    : max && going >= max
                      ? { label: 'Full', variant: 'warning' }
                      : { label: 'Open', variant: 'success' };
              return (
                <tr key={e.id} className="hover:bg-gray-50">
                  <Td className="whitespace-nowrap">
                    <div className="font-medium text-gray-900">{e.startAt instanceof Date ? safeISODate(e.startAt) : '—'}</div>
                    <div className="text-xs text-gray-500">{timeText(e.startAt)}</div>
                  </Td>
                  <Td>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-gray-900">{e.title}</span>
                      {Boolean(e.isFeatured || (e as any).featured) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs">
                          ★ Featured
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <AdminBadge variant={vis.variant} size="sm">{vis.label}</AdminBadge>
                      <span className="text-xs text-gray-500 truncate max-w-[220px]">{(e as any).venueName || (e as any).location || ''}</span>
                    </div>
                  </Td>
                  <Td numeric>{getPerSpotPrice((e as any).pricing).label}</Td>
                  <Td className="min-w-[140px]">
                    <div className="text-xs tabular-nums text-gray-700">
                      {going}
                      {max ? ` / ${max}` : ''}
                    </div>
                    {max > 0 && (
                      <div className="mt-1 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                        <div className={`h-full rounded-full ${pct >= 100 ? 'bg-amber-500' : 'bg-brand'}`} style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </Td>
                  <Td numeric>
                    {money(revenueByEvent.get(e.id) || 0)}
                    {due > 0 && <div className="text-[11px] text-rose-600">{money(due)} to refund</div>}
                  </Td>
                  <Td><AdminBadge variant={status.variant} size="sm">{status.label}</AdminBadge></Td>
                  <Td className="text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <IconButton
                        label={e.isFeatured || (e as any).featured ? 'Featured spotlight (click to unfeature)' : 'Feature event (spotlight on /events)'}
                        onClick={() => toggleFeatured(e)}
                      >
                        <Star className={`w-4 h-4 ${Boolean(e.isFeatured || (e as any).featured) ? 'text-amber-500 fill-amber-500' : 'text-gray-400 hover:text-amber-500'}`} />
                      </IconButton>
                      <IconButton label="Edit event" onClick={() => setEditing(e)}><Pencil className="w-4 h-4" /></IconButton>
                      <IconButton label="Open bookings" onClick={() => openBookings(e.id)}><Ticket className="w-4 h-4" /></IconButton>
                      <IconButton label="View event page" href={`/events/${e.id}`}><ExternalLink className="w-4 h-4" /></IconButton>
                      <IconButton label="Copy event link" onClick={() => copyLink(e)}><Link2 className="w-4 h-4" /></IconButton>
                      <IconButton label="Delete event" danger onClick={() => setToDelete(e)}><Trash2 className="w-4 h-4" /></IconButton>
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </AdminTable>
      )}

      {editing && (
        <CreateEventModal
          eventToEdit={editing === 'new' ? null : (editing as any)}
          onClose={() => setEditing(null)}
          onEventCreated={() => setEditing(null)}
        />
      )}

      <AdminConfirmModal
        isOpen={!!toDelete}
        onClose={() => !deleting && setToDelete(null)}
        onConfirm={confirmDelete}
        isLoading={deleting}
        title={`Delete “${toDelete?.title || ''}”?`}
        confirmText="Delete event"
        message="This removes the event, its attendee list and its cover image. Payment records are kept for accounting. This cannot be undone."
        details={
          toDelete && Number(toDelete.attendingCount || 0) > 0 ? (
            <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">
              {toDelete.attendingCount} people are booked. Cancel their bookings in Bookings & Refunds first if they need refunds.
            </p>
          ) : undefined
        }
      />
    </div>
  );
};

const IconButton: React.FC<{ label: string; onClick?: () => void; href?: string; danger?: boolean; children: React.ReactNode }> = ({
  label,
  onClick,
  href,
  danger,
  children,
}) => {
  const cls = `p-1.5 rounded-md ${danger ? 'text-gray-400 hover:text-rose-600 hover:bg-rose-50' : 'text-gray-500 hover:text-brand-ink hover:bg-brand-tint'}`;
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls} title={label} aria-label={label}>
      {children}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={cls} title={label} aria-label={label}>
      {children}
    </button>
  );
};

export default EventsManager;

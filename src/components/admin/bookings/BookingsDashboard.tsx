import SeatReservationsPanel from './SeatReservationsPanel';
import StripeAccountingPanel from './StripeAccountingPanel';
import { CalendarDays, Download, Undo2, Users, Wallet } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import type { EventDoc } from '../../../hooks/useEvents';
import type { EventPricing } from '../../../types/payment';
import { safeISODate } from '../../../utils/dateUtils';
import { getPerSpotPrice } from '../../../utils/stripePricing';
import { AdminBadge, AdminEmptyState, AdminFilterBar, AdminHeader, AdminKpiCard, AdminTable, AdminTabs, Td, Th } from '../ui';
import { exportEventReport } from './actions';
import CancelBookingDialog from './CancelBookingDialog';
import FamilyBookingsTable from './FamilyBookingsTable';
import { useAdminEvents, useEventBookings, usePeople, useRefundQueue } from './hooks';
import { eventKpis, groupFamilies, money, refundInfo, type FamilyBooking } from './model';
import RefundsQueue from './RefundsQueue';

type View = 'bookings' | 'events' | 'refunds';
type PaymentFilter = 'all' | 'unpaid' | 'paid' | 'waitlist' | 'refund' | 'cancelled';
type Order = 'name' | 'rsvp';

const isUpcoming = (e: EventDoc) => (e.startAt instanceof Date ? e.startAt.getTime() >= Date.now() - 24 * 3600 * 1000 : false);

/**
 * Admin home: bookings per event (families as a tree, cancel/refund), all events at a glance, and the
 * refund queue across events. View and event live in the URL (?view=…&event=…) so links can be shared.
 */
export const BookingsDashboard: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const view = (params.get('view') as View) || 'bookings';
  const { data: events, loading: eventsLoading, error: eventsError } = useAdminEvents();
  const refundQueue = useRefundQueue();

  // Default event: the next upcoming one, else the most recent
  const defaultEventId = useMemo(() => {
    const upcoming = events.filter(isUpcoming).sort((a, b) => +a.startAt - +b.startAt);
    return upcoming[0]?.id || events[0]?.id || null;
  }, [events]);
  const eventId = params.get('event') || defaultEventId;
  const event = events.find((e) => e.id === eventId) || null;

  const setParam = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    Object.entries(next).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    setParams(p, { replace: true });
  };
  const openEvent = (id: string) => setParam({ view: 'bookings', event: id });

  const { attendees, payments, loading, error } = useEventBookings(eventId);
  const pricing = ((event as any)?.pricing || null) as EventPricing | null;
  const families = useMemo(() => (eventId ? groupFamilies(eventId, attendees, payments, pricing) : []), [eventId, attendees, payments, pricing]);
  const kpis = useMemo(() => eventKpis(families), [families]);
  const people = usePeople(families.map((f) => f.userId));

  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');
  const [order, setOrder] = useState<Order>('name');
  const [cancelTarget, setCancelTarget] = useState<FamilyBooking | null>(null);
  const [exporting, setExporting] = useState(false);

  const visibleFamilies = useMemo(() => {
    const q = search.trim().toLowerCase();
    const shown = families.filter((f) => {
      if (paymentFilter === 'unpaid' && (f.cancelled || (f.paymentState !== 'unpaid' && f.paymentState !== 'partial'))) return false;
      if (paymentFilter === 'paid' && (f.cancelled || f.paymentState !== 'paid')) return false;
      if (paymentFilter === 'waitlist' && (f.cancelled || f.waitlistedCount === 0)) return false;
      if (paymentFilter === 'refund' && f.refundState !== 'pending') return false;
      if (paymentFilter === 'cancelled' && !f.cancelled) return false;
      if (!q) return true;
      const p = people[f.userId];
      return [f.primaryName, p?.email, p?.phone, f.guestEmail, ...f.members.map((m) => m.attendee.name)]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
    // RSVP order: who booked first, first (cancelled bookings stay last; the waitlist keeps its queue order)
    const rsvpTime = (f: FamilyBooking) => f.bookedAt?.getTime() ?? Number.POSITIVE_INFINITY;
    return order === 'rsvp' ? [...shown].sort((a, b) => Number(a.cancelled) - Number(b.cancelled) || rsvpTime(a) - rsvpTime(b)) : shown;
  }, [families, paymentFilter, search, people, order]);

  const refundsByEvent = useMemo(() => {
    const m = new Map<string, number>();
    refundQueue.data.filter((t) => t.refundStatus !== 'full').forEach((t) => m.set(t.eventId, (m.get(t.eventId) || 0) + refundInfo(t).due));
    return m;
  }, [refundQueue.data]);
  const pendingRefunds = refundQueue.data.filter((t) => t.refundStatus !== 'full');

  const runExport = async () => {
    if (!event) return;
    setExporting(true);
    try {
      await exportEventReport(event, attendees, payments, people);
      toast.success('Excel report downloaded');
    } catch (err: any) {
      toast.error(err?.message || 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <AdminHeader
        category="Operations"
        title="Bookings & Refunds"
        subtitle="Who is coming, who has paid, and what needs to be refunded. Updates live."
      />

      <AdminTabs<View>
        activeTab={view}
        onChange={(v) => setParam({ view: v })}
        tabs={[
          { id: 'bookings', label: 'Bookings', icon: <Users className="w-4 h-4" /> },
          { id: 'events', label: 'Events', count: events.length, icon: <CalendarDays className="w-4 h-4" /> },
          { id: 'refunds', label: 'Refunds', count: pendingRefunds.length, badgeVariant: pendingRefunds.length ? 'warning' : 'neutral', icon: <Undo2 className="w-4 h-4" /> },
        ]}
      />

      {eventsError && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">Events could not load: {eventsError}</p>}

      {view === 'bookings' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex-1 min-w-[240px]">
              <span className="block text-xs font-medium text-gray-500 mb-1">Event</span>
              <select
                id="bookings-event"
                value={eventId || ''}
                onChange={(e) => openEvent(e.target.value)}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand/40"
              >
                {eventsLoading && <option>Loading events…</option>}
                {events.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.startAt instanceof Date ? safeISODate(e.startAt) : ''} · {e.title}
                    {isUpcoming(e) ? '' : ' (past)'}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={runExport}
              disabled={!event || exporting}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-gray-700 border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {exporting ? 'Preparing…' : 'Export Excel report'}
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <AdminKpiCard title="Families" value={kpis.families} icon={<Users className="w-4 h-4" />} />
            <AdminKpiCard
              title="People going"
              value={kpis.peopleGoing}
              subtitle={`${event?.maxAttendees ? `of ${event.maxAttendees} spots` : 'no capacity limit'}${
                kpis.peopleWaiting ? ` · ${kpis.peopleWaiting} on waitlist` : ''
              }`}
            />
            <AdminKpiCard title="Collected" value={money(kpis.collectedCents)} variant="success" icon={<Wallet className="w-4 h-4" />} subtitle="ticket + support at purchase" />
            <AdminKpiCard title="Outstanding" value={money(kpis.outstandingCents)} variant={kpis.outstandingCents ? 'warning' : 'default'} />
            <AdminKpiCard
              title="Refunds due"
              value={money(kpis.refundDueCents)}
              variant={kpis.refundDueCents ? 'danger' : 'default'}
              subtitle={kpis.refundPendingCount ? `${kpis.refundPendingCount} famil${kpis.refundPendingCount === 1 ? 'y' : 'ies'}` : 'none pending'}
            />
          </div>

          <StripeAccountingPanel payments={payments} currency={pricing?.currency || 'USD'} />
          {families.some(f => f.members.some(m => m.estimatedPrice)) && <p role="alert" className="text-sm text-amber-800">Some older paid bookings have no usable purchase breakdown. Their ticket/support amounts use current-price estimates.</p>}
          <AdminFilterBar
            searchQuery={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search name, email or phone"
            activeFiltersCount={paymentFilter === 'all' ? 0 : 1}
            onClearFilters={() => setPaymentFilter('all')}
            dropdowns={[
              {
                id: 'payment',
                label: 'Show',
                value: paymentFilter,
                onChange: (v) => setPaymentFilter(v as PaymentFilter),
                options: [
                  { label: 'All families', value: 'all' },
                  { label: 'Owes money', value: 'unpaid' },
                  { label: 'Fully paid', value: 'paid' },
                  { label: 'On waitlist', value: 'waitlist' },
                  { label: 'Refund to send', value: 'refund' },
                  { label: 'Cancelled', value: 'cancelled' },
                ],
              },
              {
                id: 'order',
                label: 'Order',
                value: order,
                onChange: (v) => setOrder(v as Order),
                options: [
                  { label: 'Name A–Z', value: 'name' },
                  { label: 'RSVP time (earliest first)', value: 'rsvp' },
                ],
              },
            ]}
          />

          {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">Bookings could not load: {error}</p>}
          {!eventId && !eventsLoading ? (
            <AdminEmptyState title="No events yet" description="Create an event under Events & Page Content to start taking bookings." />
          ) : loading ? (
            <p className="py-10 text-center text-sm text-gray-500">Loading bookings…</p>
          ) : (
            <>
            {eventId && <SeatReservationsPanel eventId={eventId} />}
            <FamilyBookingsTable eventId={eventId || undefined} families={visibleFamilies} totalFamilies={families.length} people={people} pricing={pricing} onCancel={setCancelTarget} />
            </>
          )}
        </div>
      )}

      {view === 'events' && (
        <AdminTable footer={`Showing ${events.length} most recent events`}>
          <thead>
            <tr>
              <Th>Date</Th>
              <Th>Event</Th>
              <Th numeric>Going</Th>
              <Th numeric>Price per spot</Th>
              <Th numeric>Refunds due</Th>
              <Th>Status</Th>
              <Th className="text-right">Bookings</Th>
            </tr>
          </thead>
          <tbody>
            {events.map((e) => {
              const due = refundsByEvent.get(e.id) || 0;
              const going = Number((e as any).attendingCount || 0);
              const full = e.maxAttendees ? going >= e.maxAttendees : false;
              return (
                <tr key={e.id} className="hover:bg-gray-50">
                  <Td className="whitespace-nowrap text-gray-600">{e.startAt instanceof Date ? safeISODate(e.startAt) : '—'}</Td>
                  <Td className="font-medium text-gray-900">{e.title}</Td>
                  <Td numeric>
                    {going}
                    {e.maxAttendees ? <span className="text-gray-400"> / {e.maxAttendees}</span> : null}
                  </Td>
                  <Td numeric>{getPerSpotPrice((e as any).pricing).label}</Td>
                  <Td numeric className={due ? 'text-rose-600 font-semibold' : 'text-gray-300'}>{due ? money(due) : '—'}</Td>
                  <Td>
                    {!isUpcoming(e) ? (
                      <AdminBadge variant="neutral" size="sm">Past</AdminBadge>
                    ) : full ? (
                      <AdminBadge variant="warning" size="sm">Full</AdminBadge>
                    ) : (
                      <AdminBadge variant="success" size="sm">Open</AdminBadge>
                    )}
                  </Td>
                  <Td className="text-right">
                    <button type="button" onClick={() => openEvent(e.id)} className="text-xs font-semibold text-brand-ink hover:underline">
                      Open bookings →
                    </button>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </AdminTable>
      )}

      {view === 'refunds' && <RefundsQueue payments={refundQueue.data} events={events} onOpenEvent={openEvent} />}

      <CancelBookingDialog family={cancelTarget} eventTitle={event?.title || ''} onClose={() => setCancelTarget(null)} />
    </div>
  );
};

export default BookingsDashboard;

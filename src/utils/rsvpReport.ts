import { PaymentService } from '../services/paymentService';
import type { Attendee } from '../types/attendee';
import type { EventPricing, PaymentTransaction } from '../types/payment';
import { getAgeGroupDisplayLabel, normalizeAgeGroup } from './ageGroupUtils';
import { confirmedForAccounting, purchasedAmounts, stripeAccountingTotals, verifiedStripeSettlement } from './paymentAccounting';
import { waitlistQueue } from './waitlist';

/**
 * Admin RSVP report data: everything the event team needs for check-in, onboarding, follow-up and
 * refunds, per family (one booking user) and per person. Amounts are in cents. "Due" and "paid" are
 * ticket + event support (what MFM keeps). Card processing fees are shown on their own: Stripe keeps
 * them and they are never refunded. The styled Excel workbook is drawn from this in rsvpReportWorkbook.ts.
 */

export interface ReportPerson {
  name: string;
  email: string;
  phone: string;
  /** users/{uid}.status for members: approved | pending | rejected | needs_clarification */
  accountStatus?: string;
  memberSince?: Date | null;
}

/** Attendee doc as stored: guest bookings carry their contact details; older docs use `status`. */
export type ReportAttendee = Partial<Attendee> & { isGuest?: boolean; guestEmail?: string; guestPhone?: string; status?: string };

export interface ReportInput {
  event: { id?: string; title: string; startAt?: unknown; location?: string; pricing?: Partial<EventPricing> | null };
  /** Current attendee docs for the event (any rsvpStatus). */
  attendees: ReportAttendee[];
  /** Every payment transaction of the event. Only paid and cancelled ones are money that moved. */
  payments: PaymentTransaction[];
  unpaidCancellations: { userId: string; name: string; cancelledAt: Date | null }[];
  /** Contact details by userId (members from users/{uid}; guests from their attendee doc). */
  people: Map<string, ReportPerson>;
  generatedAt: Date;
}

export type AgeBand = 'adult' | '11+' | '6-10' | '3-5' | '0-2';
export const AGE_BANDS: AgeBand[] = ['adult', '11+', '6-10', '3-5', '0-2'];

export type Role = 'Primary' | 'Spouse / partner' | 'Child' | 'Guest' | 'Family member';
export const ROLES: Role[] = ['Primary', 'Spouse / partner', 'Child', 'Family member', 'Guest'];

export type Membership = 'MFM member' | 'Guest (no account)';
/** Whether the person who booked has an MFM account. Only asked of the booker, never of the people they add. */
export type MfmStatus = 'Yes' | 'No' | 'Pending approval';
export type PersonPayment = 'Paid' | 'Free' | 'Unpaid' | 'Awaiting Zelle' | '';
export type FamilyPayment = 'Paid' | 'Partly paid' | 'Unpaid' | 'Awaiting Zelle' | 'Free' | 'Waitlisted' | 'Not going' | 'Cancelled';
export const FAMILY_PAYMENTS: FamilyPayment[] = ['Paid', 'Partly paid', 'Unpaid', 'Awaiting Zelle', 'Free'];

export interface PersonRow {
  attendeeId: string;
  name: string;
  role: Role;
  ageBand: AgeBand;
  ageGroup: string;
  rsvp: string;
  going: boolean;
  payment: PersonPayment;
  ticketCents: number;
  supportCents: number;
  totalCents: number;
  paidVia: string;
  paidOn: Date | null;
  pricingBasis?: string;
}

export interface FamilyRow {
  userId: string;
  name: string;
  membership: Membership;
  isMember: boolean;
  /** The booker's own membership (the people they add are never labelled) */
  mfmMember: MfmStatus;
  memberSince: Date | null;
  memberFor: string;
  onboarding: string;
  email: string;
  phone: string;
  /** Primary first, then going before waitlisted, then spouse, family, children, guests */
  people: PersonRow[];
  going: number;
  /** Going people per age band */
  byAge: Record<AgeBand, number>;
  dueCents: number;
  paidCents: number;
  outstandingCents: number;
  cardFeeCents: number;
  chargedCents: number;
  payment: FamilyPayment;
  paidVia: string;
  paidOn: Date | null;
  refundDueCents: number;
  refundedCents: number;
  action: string;
  bookedOn: Date | null;
  reference: string;
  cancelled: boolean;
}

export interface PaymentRow {
  date: Date | null;
  family: string;
  membership: Membership;
  method: string;
  status: string;
  people: string;
  count: number;
  ticketCents: number;
  supportCents: number;
  feeCents: number;
  chargedCents: number;
  refundedCents: number;
  refundDueCents: number;
  reference: string;
  actualStripeFeeCents?: number;
  stripeNetCents?: number;
  stripeFeeState?: string;
  stripeMethod?: string;
}

export interface RefundRow {
  family: string;
  membership: Membership;
  email: string;
  phone: string;
  method: string;
  cancelledOn: Date | null;
  status: string;
  ticketCents: number;
  supportCents: number;
  feeCents: number;
  refundedCents: number;
  dueCents: number;
  reference: string;
  /** supportCents is null for older payments that did not store support per person */
  people: { name: string; ageGroup: string; ticketCents: number; supportCents: number | null }[];
}

export interface ReportTotals {
  families: number;
  memberFamilies: number;
  guestFamilies: number;
  peopleGoing: number;
  /** Going people on bookings made by MFM members (the member and everyone they added) */
  memberPeople: number;
  /** Going people on guest (no account) bookings */
  guestPeople: number;
  waitlisted: number;
  byAge: Record<AgeBand, number>;
  byRole: Record<Role, number>;
  byPayment: Record<FamilyPayment, number>;
  ticketCents: number;
  supportCents: number;
  dueCents: number;
  collectedCents: number;
  outstandingCents: number;
  chargedCents: number;
  cardFeeCents: number;
  refundDueCents: number;
  refundedCents: number;
}

export interface RsvpReport {
  stripeAccounting: ReturnType<typeof stripeAccountingTotals>;
  event: {
    title: string;
    date: Date | null;
    location: string;
    paymentMethod: string;
    supportCents: number;
    supportMode: string;
    prices: { band: AgeBand; label: string; cents: number }[];
  };
  generatedAt: Date;
  families: FamilyRow[];
  payments: PaymentRow[];
  refunds: RefundRow[];
  totals: ReportTotals;
}

const toDate = (v: unknown): Date | null => {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(+v) ? null : v;
  const t = v as { toDate?: () => Date; seconds?: number };
  if (typeof t.toDate === 'function') return t.toDate();
  if (typeof t.seconds === 'number') return new Date(t.seconds * 1000);
  return null;
};
const earliest = (dates: (Date | null)[]) => dates.filter((d): d is Date => !!d).sort((a, b) => +a - +b)[0] || null;
const latest = (dates: (Date | null)[]) => dates.filter((d): d is Date => !!d).sort((a, b) => +b - +a)[0] || null;
const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const zeroBy = <K extends string>(keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

const isPrimary = (a: ReportAttendee) => a.attendeeType === 'primary' || a.relationship === 'self';
export const isGuestUserId = (userId: string) => userId.startsWith('guest_');

const roleOf = (a: ReportAttendee): Role =>
  isPrimary(a)
    ? 'Primary'
    : a.relationship === 'spouse'
      ? 'Spouse / partner'
      : a.relationship === 'child'
        ? 'Child'
        : a.relationship === 'guest' || a.attendeeType === 'guest'
          ? 'Guest'
          : 'Family member';
const rsvpOf = (a: ReportAttendee) => {
  const s = a.rsvpStatus || a.status || 'going';
  return s === 'going' ? 'Going' : s === 'waitlisted' ? 'Waitlisted' : s === 'not-going' ? 'Not going' : String(s);
};
const personPayment = (a: ReportAttendee, owesCents: number): PersonPayment => {
  if (a.paymentStatus === 'waiting_for_approval') return 'Awaiting Zelle';
  if (a.settledFree || (owesCents === 0 && a.paymentStatus === 'paid')) return 'Free';
  if (a.paymentStatus === 'paid') return 'Paid';
  return owesCents === 0 ? 'Free' : 'Unpaid';
};
export const methodLabel = (m?: string) =>
  m === 'card' ? 'Card' : m === 'zelle' ? 'Zelle' : m === 'other' ? 'Marked paid by admin' : m ? m[0].toUpperCase() + m.slice(1) : '';
const onboardingOf = (isMember: boolean, contact?: ReportPerson) => {
  if (!isMember) return 'New – invite to join MFM';
  const status = contact?.accountStatus;
  if (status === 'pending' || status === 'needs_clarification') return 'Account awaiting approval';
  if (status === 'rejected') return 'Account rejected';
  return 'Existing member';
};
/** How long someone has been a member, e.g. "2 yrs 3 mos", "7 mos", "Under 1 mo". */
export const memberFor = (since: Date, now: Date) => {
  const months = (now.getFullYear() - since.getFullYear()) * 12 + now.getMonth() - since.getMonth() - (now.getDate() < since.getDate() ? 1 : 0);
  if (months < 1) return 'Under 1 mo';
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? `${y} ${y === 1 ? 'yr' : 'yrs'}` : '', m ? `${m} ${m === 1 ? 'mo' : 'mos'}` : ''].filter(Boolean).join(' ');
};

/** What the money on a payment was: ticket, event support, card fee, and what is refundable. */
function refundOf(tx: PaymentTransaction) {
  const s = PaymentService.summarizeTransaction(tx);
  const refunded = tx.refundStatus === 'full' ? Math.min(tx.refundedAmount ?? s.refundableCents, s.refundableCents) : tx.refundedAmount || 0;
  const due = tx.status !== 'cancelled' || tx.refundStatus === 'full' ? 0 : Math.max(0, s.refundableCents - refunded);
  return { s, refunded, due };
}
const paymentStatusLabel = (tx: PaymentTransaction) =>
  tx.status === 'paid'
    ? 'Paid'
    : tx.refundStatus === 'full'
      ? 'Cancelled · refunded'
      : tx.refundStatus === 'partial'
        ? 'Cancelled · partly refunded'
        : 'Cancelled · refund pending';

export function buildRsvpReport(input: ReportInput): RsvpReport {
  const { event, attendees, payments, unpaidCancellations, people, generatedAt } = input;
  const pricing = (event.pricing || null) as EventPricing | null;
  const moved = payments.filter((t) => t.status === 'paid' || t.status === 'cancelled');
  const txById = new Map(moved.map((t) => [t.id, t]));

  // Place in the waitlist queue per booking (src/utils/waitlist.ts), as the site and promotions use it
  const waitlist = new Map(waitlistQueue(attendees as unknown as Attendee[]).map((p) => [p.userId, p.position]));

  const byUser = new Map<string, ReportAttendee[]>();
  attendees.forEach((a) => {
    const uid = a.userId || `unassigned_${a.attendeeId || a.id}`;
    byUser.set(uid, [...(byUser.get(uid) || []), a]);
  });
  // Families whose whole booking was cancelled still appear while they have a cancelled payment
  moved.forEach((t) => {
    if (t.status === 'cancelled' && t.userId && !byUser.has(t.userId)) byUser.set(t.userId, []);
  });

  const families: FamilyRow[] = [...byUser.entries()].map(([userId, list]) => {
    const going = list.filter((a) => (a.rsvpStatus || a.status || 'going') === 'going');
    const tickets = going.map((a) =>
      pricing?.requiresPayment ? PaymentService.getPriceForAgeGroup(a.ageGroup || 'adult', pricing) : 0
    );
    const support = pricing
      ? PaymentService.allocateEventSupport(
          going.map((a, i) => ({ ageGroup: a.ageGroup || 'adult', ticketPrice: tickets[i] })),
          pricing,
          false
        )
      : going.map(() => 0);

    const rows: PersonRow[] = list.map((a) => {
      const i = going.indexOf(a);
      const confirmed = confirmedForAccounting(a, payments);
      const saved = confirmed ? purchasedAmounts(a, payments) : undefined;
      const ticketCents = i >= 0 ? saved?.ticketCents ?? tickets[i] : 0;
      const supportCents = i >= 0 ? saved?.supportCents ?? support[i] : 0;
      const tx = a.paymentTransactionId ? txById.get(a.paymentTransactionId) : undefined;
      const payment = i >= 0 ? personPayment({ ...a, paymentTransactionId: undefined,
        paymentStatus: confirmed ? 'paid' : a.paymentStatus === 'waiting_for_approval' ? 'waiting_for_approval' : 'unpaid' }, ticketCents + supportCents) : '';
      return {
        attendeeId: a.attendeeId || a.id || '',
        name: a.name || 'Member',
        role: roleOf(a),
        ageBand: normalizeAgeGroup(a.ageGroup) as AgeBand,
        ageGroup: getAgeGroupDisplayLabel(a.ageGroup, event.id),
        rsvp: rsvpOf(a),
        going: i >= 0,
        payment,
        ticketCents,
        supportCents,
        totalCents: ticketCents + supportCents,
        paidVia: payment === 'Awaiting Zelle' ? 'Zelle (awaiting approval)' : payment === 'Paid' && tx ? methodLabel(tx.method) : '',
        paidOn: payment === 'Paid' && tx ? toDate(tx.paidAt) : null,
        pricingBasis: saved ? 'Purchase receipt' : confirmed && ticketCents + supportCents > 0 ? 'Current price estimate (receipt unavailable)' : 'Current offer / free',
      };
    });
    // Primary, then spouse, other family, children (oldest first), guests; going before waitlisted
    const ROLE_ORDER: Role[] = ['Primary', 'Spouse / partner', 'Family member', 'Child', 'Guest'];
    rows.sort(
      (x, y) =>
        Number(y.role === 'Primary') - Number(x.role === 'Primary') ||
        Number(y.going) - Number(x.going) ||
        ROLE_ORDER.indexOf(x.role) - ROLE_ORDER.indexOf(y.role) ||
        AGE_BANDS.indexOf(x.ageBand) - AGE_BANDS.indexOf(y.ageBand) ||
        x.name.localeCompare(y.name)
    );

    const goingRows = rows.filter((r) => r.going);
    const byAge = zeroBy(AGE_BANDS);
    goingRows.forEach((r) => byAge[r.ageBand]++);
    const dueCents = goingRows.reduce((s, r) => s + r.totalCents, 0);
    const paidCents = goingRows.filter((r) => r.payment === 'Paid' || r.payment === 'Free').reduce((s, r) => s + r.totalCents, 0);

    const userTx = moved.filter((t) => t.userId === userId);
    const paidTx = userTx.filter((t) => t.status === 'paid');
    const refunds = userTx.filter((t) => t.status === 'cancelled').map(refundOf);
    const refundDueCents = refunds.reduce((s, r) => s + r.due, 0);
    const refundedCents = refunds.reduce((s, r) => s + r.refunded, 0);
    const awaitingZelle = goingRows.some((r) => r.payment === 'Awaiting Zelle');
    const cancelled = list.length === 0;

    const payment: FamilyPayment = cancelled
      ? 'Cancelled'
      : goingRows.length === 0
        ? rows.some((r) => r.rsvp === 'Waitlisted')
          ? 'Waitlisted'
          : 'Not going'
        : awaitingZelle
          ? 'Awaiting Zelle'
          : dueCents === 0
            ? 'Free'
            : paidCents >= dueCents
              ? 'Paid'
              : paidCents === 0
                ? 'Unpaid'
                : 'Partly paid';

    const isMember = !isGuestUserId(userId);
    const contact = people.get(userId);
    const firstGuest = list.find((a) => a.isGuest);
    const name =
      rows.find((r) => r.role === 'Primary')?.name ||
      rows[0]?.name ||
      contact?.name ||
      userTx[0]?.metadata?.paidAttendees?.[0]?.name ||
      'Member';
    const outstandingCents = dueCents - paidCents;
    const onboarding = onboardingOf(isMember, contact);
    const memberSince = isMember ? contact?.memberSince || null : null;

    const actions: string[] = [];
    if (refundDueCents > 0) actions.push(`Refund ${usd(refundDueCents)}`);
    if (awaitingZelle) actions.push('Confirm Zelle payment');
    if (outstandingCents > 0) actions.push(`Collect ${usd(outstandingCents)}`);
    if (actions.length === 0 && goingRows.length > 0) actions.push('Ready for check-in');
    if (actions.length === 0 && cancelled && refundedCents > 0) actions.push('None – refunded');
    if (waitlist.has(userId)) actions.push(`Waitlist #${waitlist.get(userId)}`);

    const methods = [...new Set(paidTx.map((t) => methodLabel(t.method)))];
    if (awaitingZelle) methods.push('Zelle (awaiting approval)');

    return {
      userId,
      name,
      membership: isMember ? 'MFM member' : 'Guest (no account)',
      isMember,
      mfmMember: !isMember ? 'No' : onboarding === 'Account awaiting approval' ? 'Pending approval' : onboarding === 'Account rejected' ? 'No' : 'Yes',
      memberSince,
      memberFor: memberSince ? memberFor(memberSince, generatedAt) : '',
      onboarding,
      email: contact?.email || firstGuest?.guestEmail || '',
      phone: contact?.phone || firstGuest?.guestPhone || '',
      people: rows,
      going: goingRows.length,
      byAge,
      dueCents,
      paidCents,
      outstandingCents,
      cardFeeCents: paidTx.reduce((s, t) => s + PaymentService.summarizeTransaction(t).feeCents, 0),
      chargedCents: paidTx.reduce((s, t) => s + (t.amount || 0), 0),
      payment,
      paidVia: methods.join(', '),
      paidOn: latest(paidTx.map((t) => toDate(t.paidAt))),
      refundDueCents,
      refundedCents,
      action: actions.join(' · '),
      bookedOn: earliest(list.map((a) => toDate(a.createdAt))),
      reference: paidTx.map((t) => t.stripePaymentIntentId || t.id).join(', '),
      cancelled,
    };
  });

  // Coming families A–Z, then the waitlist in queue order and not going, then cancelled bookings
  const rank = (f: FamilyRow) => (f.cancelled ? 2 : f.going === 0 ? 1 : 0);
  const queue = (f: FamilyRow) => (rank(f) === 1 ? waitlist.get(f.userId) ?? Number.MAX_SAFE_INTEGER : 0);
  families.sort((a, b) => rank(a) - rank(b) || queue(a) - queue(b) || a.name.localeCompare(b.name));
  const nameOf = (userId: string) => families.find((f) => f.userId === userId)?.name || people.get(userId)?.name || 'Member';
  const membershipOf = (userId: string): Membership => (isGuestUserId(userId) ? 'Guest (no account)' : 'MFM member');

  const paymentRows: PaymentRow[] = moved
    .map((tx) => {
      const { s, refunded, due } = refundOf(tx);
      return {
        date: toDate(tx.paidAt) || toDate(tx.createdAt),
        family: nameOf(tx.userId),
        membership: membershipOf(tx.userId),
        method: methodLabel(tx.method),
        status: paymentStatusLabel(tx),
        people: s.attendeeNames.join(', '),
        count: s.attendeeNames.length || tx.metadata?.totalAttendees || 1,
        ticketCents: s.ticketCents,
        supportCents: s.supportCents,
        feeCents: s.feeCents,
        chargedCents: s.chargedCents,
        refundedCents: refunded,
        refundDueCents: due,
        reference: tx.stripePaymentIntentId || tx.id,
        actualStripeFeeCents: verifiedStripeSettlement(tx)?.feeCents,
        stripeNetCents: verifiedStripeSettlement(tx)?.netCents,
        stripeMethod: verifiedStripeSettlement(tx)?.methodType,
        stripeFeeState: tx.stripePaymentIntentId ? verifiedStripeSettlement(tx) ? 'Verified' : tx.stripeSettlement?.state === 'requires_review' ? 'Needs review' : 'Pending' : 'Not Stripe',
      };
    })
    .sort((a, b) => Number(!a.date) - Number(!b.date) || (a.date && b.date ? +a.date - +b.date : 0));

  const refunds: RefundRow[] = moved
    .filter((t) => t.status === 'cancelled')
    .map((tx) => {
      const { s, refunded, due } = refundOf(tx);
      const lines = tx.metadata?.breakdown || [];
      // Older transactions did not store support per person: it is shown on the family row only
      const perPersonSupport = lines.some((l) => typeof l.eventSupport === 'number');
      const contact = people.get(tx.userId);
      return {
        family: nameOf(tx.userId),
        membership: membershipOf(tx.userId),
        email: contact?.email || '',
        phone: contact?.phone || '',
        method: methodLabel(tx.method),
        cancelledOn: toDate(tx.cancelledAt),
        status: tx.refundStatus === 'full' ? 'Refunded' : PaymentService.refundLabel(tx),
        ticketCents: s.ticketCents,
        supportCents: s.supportCents,
        feeCents: s.feeCents,
        refundedCents: refunded,
        dueCents: due,
        reference: tx.stripePaymentIntentId || tx.id,
        people: lines.map((l) => ({
          name: l.attendeeName || 'Attendee',
          ageGroup: getAgeGroupDisplayLabel(l.ageGroup, event.id),
          ticketCents: l.ticketPrice ?? l.price ?? 0,
          supportCents: perPersonSupport ? l.eventSupport ?? 0 : null,
        })),
      };
    })
    .sort((a, b) => (b.dueCents > 0 ? 1 : 0) - (a.dueCents > 0 ? 1 : 0) || a.family.localeCompare(b.family));
  unpaidCancellations.forEach((c) => {
    const contact = people.get(c.userId);
    refunds.push({
      family: contact?.name || c.name,
      membership: membershipOf(c.userId),
      email: contact?.email || '',
      phone: contact?.phone || '',
      method: 'No payment',
      cancelledOn: c.cancelledAt,
      status: 'Nothing to refund',
      ticketCents: 0,
      supportCents: 0,
      feeCents: 0,
      refundedCents: 0,
      dueCents: 0,
      reference: '',
      people: [],
    });
  });

  const active = families.filter((f) => f.going > 0);
  const totals: ReportTotals = {
    families: active.length,
    memberFamilies: active.filter((f) => f.isMember).length,
    guestFamilies: active.filter((f) => !f.isMember).length,
    peopleGoing: active.reduce((s, f) => s + f.going, 0),
    memberPeople: active.filter((f) => f.isMember).reduce((s, f) => s + f.going, 0),
    guestPeople: active.filter((f) => !f.isMember).reduce((s, f) => s + f.going, 0),
    waitlisted: families.reduce((s, f) => s + f.people.filter((p) => p.rsvp === 'Waitlisted').length, 0),
    byAge: zeroBy(AGE_BANDS),
    byRole: zeroBy(ROLES),
    byPayment: zeroBy<FamilyPayment>([...FAMILY_PAYMENTS, 'Waitlisted', 'Not going', 'Cancelled']),
    ticketCents: 0,
    supportCents: 0,
    dueCents: 0,
    collectedCents: 0,
    outstandingCents: 0,
    chargedCents: families.reduce((s, f) => s + f.chargedCents, 0),
    cardFeeCents: families.reduce((s, f) => s + f.cardFeeCents, 0),
    refundDueCents: families.reduce((s, f) => s + f.refundDueCents, 0),
    refundedCents: families.reduce((s, f) => s + f.refundedCents, 0),
  };
  families.forEach((f) => totals.byPayment[f.payment]++);
  active.forEach((f) => {
    totals.dueCents += f.dueCents;
    totals.collectedCents += f.paidCents;
    totals.outstandingCents += f.outstandingCents;
    f.people
      .filter((p) => p.going)
      .forEach((p) => {
        totals.byAge[p.ageBand]++;
        totals.byRole[p.role]++;
        totals.ticketCents += p.ticketCents;
        totals.supportCents += p.supportCents;
      });
  });

  const bands = pricing?.configuredAgeGroups?.length
    ? AGE_BANDS.filter((b) => pricing.configuredAgeGroups!.some((g) => normalizeAgeGroup(g) === b))
    : AGE_BANDS;
  return {
    stripeAccounting: stripeAccountingTotals(payments, pricing?.currency || 'USD'),
    event: {
      title: event.title,
      date: toDate(event.startAt),
      location: event.location || '',
      paymentMethod: !pricing?.requiresPayment ? 'Free event' : pricing.payThere ? 'Pay at the event' : pricing.paymentMethod === 'zelle' ? 'Zelle' : 'Card (Stripe)',
      supportCents: pricing?.eventSupportAmount || 0,
      supportMode: pricing?.eventSupportMode === 'per_booking' ? 'once per family' : 'per person',
      prices: pricing?.requiresPayment
        ? bands.map((band) => ({ band, label: getAgeGroupDisplayLabel(band, event.id), cents: PaymentService.getPriceForAgeGroup(band, pricing) }))
        : [],
    },
    generatedAt,
    families,
    payments: paymentRows,
    refunds,
    totals,
  };
}

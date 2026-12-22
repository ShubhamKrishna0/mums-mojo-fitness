import { Copy } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import type { EventDoc } from '../../../hooks/useEvents';
import { PaymentService } from '../../../services/paymentService';
import type { PaymentTransaction } from '../../../types/payment';
import { safeISODate } from '../../../utils/dateUtils';
import { AdminBadge, AdminEmptyState, AdminTable, AdminTabs, Td, Th } from '../ui';
import { markRefunded } from './actions';
import { usePeople } from './hooks';
import { money, refundInfo } from './model';

type Filter = 'pending' | 'refunded' | 'all';

/** Every cancelled payment across events. Support refunds in Stripe/Zelle, then records it here. */
export const RefundsQueue: React.FC<{
  payments: PaymentTransaction[];
  events: EventDoc[];
  onOpenEvent: (eventId: string) => void;
}> = ({ payments, events, onOpenEvent }) => {
  const [filter, setFilter] = useState<Filter>('pending');
  const [busy, setBusy] = useState<string | null>(null);
  const people = usePeople(payments.map((p) => p.userId));
  const eventTitle = useMemo(() => new Map(events.map((e) => [e.id, e.title])), [events]);

  const pending = payments.filter((t) => t.refundStatus !== 'full');
  const refunded = payments.filter((t) => t.refundStatus === 'full');
  const rows = filter === 'pending' ? pending : filter === 'refunded' ? refunded : payments;
  const dueCents = pending.reduce((s, t) => s + refundInfo(t).due, 0);

  const record = async (tx: PaymentTransaction) => {
    setBusy(tx.id);
    try {
      await markRefunded(tx);
      toast.success(`${money(refundInfo(tx).due)} recorded as refunded`);
    } catch (err: any) {
      toast.error(err?.message || 'Could not record the refund');
    } finally {
      setBusy(null);
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied');
    } catch {
      toast.error('Copy failed; select the text instead');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AdminTabs<Filter>
          variant="segmented"
          activeTab={filter}
          onChange={setFilter}
          tabs={[
            { id: 'pending', label: 'To refund', count: pending.length, badgeVariant: 'warning' },
            { id: 'refunded', label: 'Refunded', count: refunded.length, badgeVariant: 'success' },
            { id: 'all', label: 'All', count: payments.length },
          ]}
        />
        <p className="text-xs text-gray-500">
          {money(dueCents)} to return. Amounts are ticket + event support; Stripe keeps the card fee. Refund card payments in the Stripe
          dashboard (search the reference), then mark them refunded here.
        </p>
      </div>

      {rows.length === 0 ? (
        <AdminEmptyState
          title={filter === 'pending' ? 'No refunds waiting' : 'Nothing here yet'}
          description={filter === 'pending' ? 'Cancelled payments that still need money returned will appear here.' : undefined}
        />
      ) : (
        <AdminTable footer={`Showing ${rows.length} of ${payments.length} cancelled payments`}>
          <thead>
            <tr>
              <Th>Cancelled</Th>
              <Th>Member</Th>
              <Th>Event</Th>
              <Th>People</Th>
              <Th>Method</Th>
              <Th numeric>Refund</Th>
              <Th>Status</Th>
              <Th>Reference</Th>
              <Th className="text-right">Action</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((tx) => {
              const info = refundInfo(tx);
              const names = PaymentService.summarizeTransaction(tx).attendeeNames;
              const person = people[tx.userId];
              const ref = tx.stripePaymentIntentId || tx.id;
              const done = tx.refundStatus === 'full';
              return (
                <tr key={tx.id} className="hover:bg-gray-50">
                  <Td className="whitespace-nowrap text-gray-600">{tx.cancelledAt?.toDate ? safeISODate(tx.cancelledAt.toDate()) : '—'}</Td>
                  <Td>
                    <div className="font-medium text-gray-900">{person?.name || names[0] || 'Member'}</div>
                    <div className="text-xs text-gray-500 truncate max-w-[200px]">{person?.email}</div>
                  </Td>
                  <Td>
                    <button type="button" onClick={() => onOpenEvent(tx.eventId)} className="text-left text-brand-ink hover:underline">
                      {eventTitle.get(tx.eventId) || 'Event'}
                    </button>
                  </Td>
                  <Td className="text-xs text-gray-600 max-w-[180px]">{names.join(', ') || '—'}</Td>
                  <Td className="text-xs text-gray-600">{tx.method === 'card' ? 'Card' : tx.method === 'zelle' ? 'Zelle' : 'Manual'}</Td>
                  <Td numeric className="font-semibold">{money(done ? info.refunded : info.due)}</Td>
                  <Td>
                    {done ? (
                      <AdminBadge variant="success" size="sm">Refunded{tx.refundedAt?.toDate ? ` ${safeISODate(tx.refundedAt.toDate())}` : ''}</AdminBadge>
                    ) : (
                      <AdminBadge variant="warning" size="sm">To refund</AdminBadge>
                    )}
                  </Td>
                  <Td>
                    <button
                      type="button"
                      onClick={() => copy(ref)}
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-gray-500 hover:text-gray-900"
                      title="Copy reference"
                    >
                      <Copy className="w-3 h-3" />
                      {ref.length > 20 ? `${ref.slice(0, 20)}…` : ref}
                    </button>
                  </Td>
                  <Td className="text-right">
                    {!done && (
                      <button
                        type="button"
                        disabled={busy === tx.id}
                        onClick={() => record(tx)}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold text-white bg-brand hover:bg-brand-dark disabled:opacity-50"
                      >
                        {busy === tx.id ? 'Saving…' : 'Mark refunded'}
                      </button>
                    )}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </AdminTable>
      )}
    </div>
  );
};

export default RefundsQueue;

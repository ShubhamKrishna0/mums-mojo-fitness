import type { PaymentTransaction } from '../../../types/payment';
import { stripeAccountingTotals } from '../../../utils/paymentAccounting';

export default function StripeAccountingPanel({ payments, currency }: { payments: PaymentTransaction[]; currency: string }) {
  const totals = stripeAccountingTotals(payments, currency);
  if (!totals.total && !totals.otherCurrencyCount) return null;
  const format = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
  return <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
    <h3 className="font-semibold">Stripe reconciliation</h3>
    <p className="text-sm text-slate-600">Verified {totals.verified} of {totals.total} payments. {totals.pending} pending, {totals.review} need review.</p>
    <dl className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-sm">
      <div><dt>Charged to customers</dt><dd className="font-semibold">{format(totals.chargedCents)}</dd></div>
      <div><dt>Processing fee charged</dt><dd className="font-semibold">{format(totals.processingFeeChargedCents)}</dd></div>
      <div><dt>Actual Stripe fees</dt><dd className="font-semibold">{totals.verified ? format(totals.actualFeeCents) : 'Pending'}</dd></div>
      <div><dt>Stripe net before refunds</dt><dd className="font-semibold">{totals.verified ? format(totals.netCents) : 'Pending'}</dd></div>
      <div><dt>Fee difference</dt><dd className="font-semibold">{totals.verified ? format(totals.feeDifferenceCents) : 'Pending'}</dd></div>
    </dl>
    <p className="text-xs text-slate-500">Actual fees, net and fee difference cover verified payments only. Bank deposits can also reflect payout timing, refunds and other adjustments.</p>
    {totals.otherCurrencyCount > 0 && <p role="alert" className="text-sm text-amber-800">{totals.otherCurrencyCount} payments in another currency are excluded from these totals.</p>}
  </section>;
}

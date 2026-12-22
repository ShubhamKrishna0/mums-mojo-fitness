import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import StripeAccountingPanel from './StripeAccountingPanel';
const payment = { amount: 8167, status: 'paid', currency: 'usd', method: 'card', stripePaymentIntentId: 'pi_test',
  metadata: { breakdown: [{ ticketPrice: 7900, eventSupport: 0 }] } } as any;
describe('Stripe accounting display', () => {
  it('clearly marks unknown actual fees as pending', () => {
    render(<StripeAccountingPanel payments={[payment]} currency="USD" />);
    expect(screen.getByText('Verified 0 of 1 payments. 1 pending, 0 need review.')).toBeInTheDocument();
    expect(screen.getAllByText('Pending')).toHaveLength(3);
    expect(screen.getByText('$2.67')).toBeInTheDocument();
  });
  it('shows actual provider values and the fee difference after reconciliation', () => {
    render(<StripeAccountingPanel payments={[{ ...payment, stripeSettlement: { state: 'available', paymentIntentId: 'pi_test', grossCents: 8167, feeCents: 242, netCents: 7925, currency: 'usd' } }]} currency="USD" />);
    expect(screen.getByText('$2.42')).toBeInTheDocument(); expect(screen.getByText('$79.25')).toBeInTheDocument();
    expect(screen.getByText('$0.25')).toBeInTheDocument();
  });
});

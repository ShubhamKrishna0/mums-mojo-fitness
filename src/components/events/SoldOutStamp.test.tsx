import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { seatStatus } from '../../utils/eventCapacity';
import { SoldOutStamp } from './SoldOutStamp';

const card = (attendingCount: number) => {
  const seats = seatStatus({ maxAttendees: 15, attendingCount, waitlistEnabled: true, startAt: new Date(Date.now() + 864e5) });
  return <SoldOutStamp show={seats.soldOut} waitlistOpen={seats.waitlistOpen} />;
};

describe('SoldOutStamp', () => {
  it('shows on a full event and goes away by itself when someone leaves', async () => {
    const { rerender } = render(card(15));
    expect(screen.getByRole('img', { name: 'Sold out, waitlist open' }).textContent).toBe('Sold outWaitlist open');

    rerender(card(14)); // a member cancelled: the live event now has 14 of 15
    await waitFor(() => expect(screen.queryByRole('img', { name: /Sold out/ })).toBeNull());

    rerender(card(15)); // the waitlist filled the spot again
    expect(screen.getByRole('img', { name: /Sold out/ })).toBeTruthy();
  });

  it('small version for thumbnails has no second line', () => {
    render(<SoldOutStamp show waitlistOpen size="sm" />);
    expect(screen.getByRole('img', { name: 'Sold out, waitlist open' }).textContent).toBe('Sold out');
  });
});

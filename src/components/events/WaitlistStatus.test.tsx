import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WaitlistStatus } from './WaitlistStatus';

describe('WaitlistStatus', () => {
  it('tells a member their number, how many are ahead, and what happens next', () => {
    render(<WaitlistStatus position={3} names={['Test LastName']} />);
    expect(screen.getByRole('status').textContent).toMatch(
      /You're #3 on the waitlist.*2 bookings are ahead of you.*When someone cancels or more spots open, we move people up automatically in the order they joined and let you know/
    );
  });

  it('first in line, paid events, and a family member waiting behind a confirmed spot', () => {
    const { rerender } = render(<WaitlistStatus position={1} names={['Asha']} paid />);
    expect(screen.getByRole('status').textContent).toMatch(/You're #1 on the waitlist.*Next in line.*so you can pay and confirm the spot/);
    rerender(<WaitlistStatus position={2} names={['Kid']} othersOnly />);
    expect(screen.getByRole('status').textContent).toMatch(/Kid is #2 on the waitlist.*1 booking is ahead of them/);
    rerender(<WaitlistStatus position={null} names={['Asha']} />);
    expect(screen.getByRole('status').textContent).toMatch(/You're on the waitlist.*The event is full right now/);
  });
});

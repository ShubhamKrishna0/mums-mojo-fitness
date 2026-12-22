import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const data = vi.hoisted(() => ({
  setAccountActive: vi.fn(async () => ({ status: 'deactivated', cancelledBookings: [{ eventId: 'e1', title: 'Hotworx', people: 1, refundDueCents: 0 }] })),
  deleteAccount: vi.fn(async () => ({ deleted: true, cancelledBookings: [] })),
  upcomingBookingsOf: vi.fn(async () => [{ eventId: 'e1', title: 'Hotworx Free Trial Class', startAt: new Date('2026-10-17T15:00:00'), people: 1, paid: false }]),
}));
vi.mock('./data', () => data);
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const { AccountDialogs } = await import('./AccountDialogs');
const { toMember } = await import('./model');

const priya = toMember('u2', { displayName: 'Priya Shah', status: 'approved' });
const confirmButton = (name: RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('AccountDialogs', () => {
  it('deactivating shows their upcoming bookings and cancels them unless unticked', async () => {
    const onDone = vi.fn();
    render(<AccountDialogs dialog={{ kind: 'deactivate', member: priya }} events={[]} onClose={() => undefined} onDone={onDone} />);
    await screen.findByText(/Hotworx Free Trial Class · Oct 17/);
    fireEvent.change(screen.getByPlaceholderText(/Moved away/), { target: { value: 'Asked to leave' } });
    fireEvent.click(confirmButton(/^Block$/));
    await waitFor(() => expect(data.setAccountActive).toHaveBeenCalledWith('u2', false, { reason: 'Asked to leave', cancelUpcoming: true }));
    expect(onDone).toHaveBeenCalled();
  });

  it('delete stays locked until the name is typed (case and spaces ignored)', async () => {
    const gone = toMember('u2', { displayName: 'Priya Shah', status: 'deactivated' });
    render(<AccountDialogs dialog={{ kind: 'delete', member: gone }} events={[]} onClose={() => undefined} onDone={() => undefined} />);
    const button = confirmButton(/Delete permanently/);
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Priya' } });
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '  priya   SHAH ' } });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(data.deleteAccount).toHaveBeenCalledWith('u2', '  priya   SHAH '));
  });
});

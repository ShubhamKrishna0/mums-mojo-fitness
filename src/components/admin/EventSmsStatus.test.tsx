import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../config/firebase', () => ({ db: {} }));
const mocks = vi.hoisted(() => ({ snapshot: vi.fn() }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), query: vi.fn(), orderBy: vi.fn(), limit: vi.fn(), onSnapshot: mocks.snapshot,
}));
import EventSmsStatus from './EventSmsStatus';

beforeEach(() => vi.clearAllMocks());
describe('Event SMS admin status', () => {
  it('shows accepted and failed outcomes without claiming that acceptance is delivery', () => {
    mocks.snapshot.mockImplementation((_query, next) => {
      next({ docs: [{ id: 'one', data: () => ({ eventId: 'event-1', kind: 'announcement', status: 'accepted', attempts: 1 }) },
        { id: 'two', data: () => ({ eventId: 'event-1', kind: 'reminder', status: 'failed', error: 'provider_rejected_403', attempts: 1 }) }] });
      return vi.fn();
    });
    render(<EventSmsStatus />);
    expect(screen.getByText('accepted')).toBeInTheDocument();
    expect(screen.getByText('failed')).toBeInTheDocument();
    expect(screen.getByText('provider_rejected_403')).toBeInTheDocument();
    expect(screen.getByText(/Accepted means the provider received the request/)).toBeInTheDocument();
  });
  it('reports a subscription error instead of showing a false clean status', () => {
    mocks.snapshot.mockImplementation((_query, _next, error) => { error(new Error('permission denied')); return vi.fn(); });
    render(<EventSmsStatus />);
    expect(screen.getByRole('alert')).toHaveTextContent('SMS status could not be loaded');
  });
});

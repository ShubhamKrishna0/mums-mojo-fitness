import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Timestamp } from 'firebase/firestore';

const mocks = vi.hoisted(() => ({
  updateDoc: vi.fn<(ref: unknown, data: Record<string, unknown>) => Promise<void>>(async () => undefined),
  addDoc: vi.fn(async () => ({ id: 'new-event' })),
  uploadFile: vi.fn(async (file: File) => `https://firebasestorage.googleapis.com/v0/b/test/o/events%2F${file.name}?alt=media`),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    addDoc: mocks.addDoc,
    updateDoc: mocks.updateDoc,
    doc: vi.fn(() => ({})),
    collection: vi.fn(() => ({})),
    query: vi.fn(() => ({})),
    where: vi.fn(() => ({})),
    limit: vi.fn(() => ({})),
    getDocs: vi.fn(async () => ({ docs: [], empty: true, size: 0, forEach: () => undefined })),
    writeBatch: vi.fn(() => ({ update: vi.fn(), set: vi.fn(), commit: vi.fn(async () => undefined) })),
    deleteField: () => '__deleteField__',
    serverTimestamp: () => '__serverTimestamp__',
  };
});
vi.mock('react-hot-toast', () => {
  const toast = Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), loading: vi.fn(), dismiss: vi.fn() });
  return { default: toast, toast };
});
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { id: 'admin-1', role: 'admin', displayName: 'Admin' } }),
}));
vi.mock('../../hooks/useStorage', () => ({
  useStorage: () => ({ uploadFile: mocks.uploadFile, getStoragePath: (_t: string, name: string) => `events/${name}` }),
}));
vi.mock('../../services/eventFeaturedService', () => ({
  EventFeaturedService: { getFeaturedEventDocIds: vi.fn(async () => []) },
}));

import CreateEventModal from './CreateEventModal';

const S = 'https://cdn.test/screenshot.png';
const G = 'https://cdn.test/group.jpg';
const H = 'https://cdn.test/hall.jpg';

function editEvent(photos: { imageUrl?: string; galleryImages?: string[] }) {
  const start = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  return {
    id: 'evt-1',
    title: 'Diwali Gala',
    description: 'A festive evening with friends and family.',
    startAt: Timestamp.fromDate(start),
    endAt: Timestamp.fromDate(new Date(start.getTime() + 4 * 60 * 60 * 1000)),
    location: '90 Rock Spring Road, West Orange',
    venueName: 'Rock Spring Golf Club',
    venueAddress: '90 Rock Spring Road, West Orange',
    visibility: 'public',
    createdBy: 'admin-1',
    attendingCount: 0,
    ...photos,
  };
}

function renderForm(eventToEdit?: ReturnType<typeof editEvent>) {
  return render(<CreateEventModal onClose={() => undefined} onEventCreated={() => undefined} eventToEdit={eventToEdit} />);
}

function coverSrc() {
  return screen.getByAltText('Cover photo').getAttribute('src');
}

async function savedPhotos() {
  fireEvent.click(screen.getByRole('button', { name: /update event/i }));
  await waitFor(() => expect(mocks.updateDoc).toHaveBeenCalled());
  const payload = mocks.updateDoc.mock.calls[0][1];
  return { imageUrl: payload.imageUrl, galleryImages: payload.galleryImages };
}

beforeEach(() => {
  mocks.updateDoc.mockClear();
  mocks.addDoc.mockClear();
  mocks.uploadFile.mockClear();
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:preview-${++n}`);
  URL.revokeObjectURL = vi.fn();
});

describe('Event photos in the event form', () => {
  it('shows the saved order with the first photo as the cover', () => {
    renderForm(editEvent({ imageUrl: S, galleryImages: [S, G, H] }));
    expect(coverSrc()).toBe(S);
    expect(screen.getAllByRole('button', { name: /make cover/i })).toHaveLength(2);
  });

  it('Make cover moves the photo to the front and saves it as imageUrl', async () => {
    renderForm(editEvent({ imageUrl: S, galleryImages: [S, G, H] }));
    fireEvent.click(screen.getAllByRole('button', { name: /make cover/i })[0]);
    expect(coverSrc()).toBe(G);
    expect(await savedPhotos()).toEqual({ imageUrl: G, galleryImages: [G, S, H] });
  });

  it('removing the cover makes the next photo the cover', async () => {
    renderForm(editEvent({ imageUrl: S, galleryImages: [S, G, H] }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove photo 1' }));
    expect(coverSrc()).toBe(G);
    expect(await savedPhotos()).toEqual({ imageUrl: G, galleryImages: [G, H] });
  });

  it('adding photos keeps the cover and appends them in order', async () => {
    renderForm(editEvent({ imageUrl: G, galleryImages: [G] }));
    const input = screen.getByLabelText(/upload photo/i, { selector: 'input' });
    const a = new File(['a'], 'a.jpg', { type: 'image/jpeg' });
    const b = new File(['b'], 'b.jpg', { type: 'image/jpeg' });
    fireEvent.change(input, { target: { files: [a, b] } });
    expect(coverSrc()).toBe(G);
    const saved = await savedPhotos();
    expect(mocks.uploadFile).toHaveBeenCalledTimes(2);
    expect(saved.imageUrl).toBe(G);
    expect(saved.galleryImages).toEqual([G, expect.stringContaining('a.jpg'), expect.stringContaining('b.jpg')]);
  });

  it('ignores files that are not images', () => {
    renderForm(editEvent({ imageUrl: G, galleryImages: [G] }));
    const input = screen.getByLabelText(/upload photo/i, { selector: 'input' });
    fireEvent.change(input, { target: { files: [new File(['x'], 'notes.pdf', { type: 'application/pdf' })] } });
    expect(screen.queryAllByRole('button', { name: /make cover/i })).toHaveLength(0);
  });

  it('removing every photo clears the cover and the gallery', async () => {
    renderForm(editEvent({ imageUrl: S, galleryImages: [S] }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove photo 1' }));
    expect(screen.queryByAltText('Cover photo')).toBeNull();
    expect(await savedPhotos()).toEqual({ imageUrl: '__deleteField__', galleryImages: '__deleteField__' });
  });

  it('an older event with only imageUrl keeps it as the cover', async () => {
    renderForm(editEvent({ imageUrl: S }));
    expect(coverSrc()).toBe(S);
    expect(await savedPhotos()).toEqual({ imageUrl: S, galleryImages: [S] });
  });

  it('a live refresh of the same event keeps unsaved photo changes; another event reloads them', () => {
    const view = renderForm(editEvent({ imageUrl: S, galleryImages: [S, G, H] }));
    fireEvent.click(screen.getAllByRole('button', { name: /make cover/i })[0]);
    expect(coverSrc()).toBe(G);
    const refreshed = { ...editEvent({ imageUrl: S, galleryImages: [S, G, H] }), attendingCount: 5 };
    view.rerender(<CreateEventModal onClose={() => undefined} onEventCreated={() => undefined} eventToEdit={refreshed} />);
    expect(coverSrc()).toBe(G);
    const other = { ...editEvent({ imageUrl: H, galleryImages: [H] }), id: 'evt-2' };
    view.rerender(<CreateEventModal onClose={() => undefined} onEventCreated={() => undefined} eventToEdit={other} />);
    expect(coverSrc()).toBe(H);
  });

  it('adding a photo link appends it and rejects repeats and bad links', () => {
    renderForm(editEvent({ imageUrl: G, galleryImages: [G] }));
    const link = screen.getByPlaceholderText('https://example.com/photo.jpg');
    const add = screen.getByRole('button', { name: 'Add' });
    fireEvent.change(link, { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(add);
    fireEvent.change(link, { target: { value: G } });
    fireEvent.click(add);
    expect(screen.queryAllByRole('button', { name: /make cover/i })).toHaveLength(0);
    fireEvent.change(link, { target: { value: H } });
    fireEvent.click(add);
    expect(screen.getAllByRole('button', { name: /make cover/i })).toHaveLength(1);
    expect(coverSrc()).toBe(G);
  });
});

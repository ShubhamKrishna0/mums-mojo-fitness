import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { db } from '../../../config/firebase';

interface Reservation { id: string; source: string; attendeeIds: string[]; requiresReview?: boolean }
export default function SeatReservationsPanel({ eventId }: { eventId: string }) {
  const [rows, setRows] = useState<Reservation[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    setLoading(true);
    return onSnapshot(query(collection(db, 'seat_reservations'), where('eventId', '==', eventId)), snapshot => {
    setRows(snapshot.docs.filter(doc => doc.data().status === 'active').map(doc => ({ id: doc.id, ...doc.data() } as Reservation)));
    setError('');
    setLoading(false);
  }, () => { setError('Could not load reserved seats. Check deployment and admin access.'); setLoading(false); });
  }, [eventId]);
  const release = async (row: Reservation) => {
    if (!window.confirm('Release these seats only after checking your bank and confirming no Zelle transfer was received. This does not issue a refund. Continue?')) return;
    setBusy(row.id);
    try { await httpsCallable(getFunctions(undefined, 'us-east1'), 'releaseUnpaidZelleReservation')({ transactionId: row.id, confirmedNoTransfer: true }); }
    catch (err: unknown) { setError(err instanceof Error ? err.message : 'Could not release these seats.'); }
    finally { setBusy(null); }
  };
  return <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
    <h3 className="font-semibold text-slate-900">Reserved seats</h3>
    <p className="text-sm text-slate-600">Checkout and waitlist offers reserve seats before payment is confirmed. Processing bank payments stay reserved.</p>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {loading ? <p className="text-sm text-slate-500">Loading reservations…</p> : !rows.length && !error ? <p className="text-sm text-slate-500">No active reservations.</p> : rows.map(row =>
      <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm">
        <span>{row.source} · {row.attendeeIds?.length || 0} seats {row.requiresReview ? '· Needs review' : ''}</span>
        {row.source === 'zelle' && <button type="button" disabled={busy === row.id} onClick={() => void release(row)}
          className="rounded-lg border px-3 py-1 text-slate-700 disabled:opacity-50">Verify no transfer & release</button>}
      </div>)}
  </section>;
}

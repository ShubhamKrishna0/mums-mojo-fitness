import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../../config/firebase';

interface SmsRow { id: string; eventId?: string; kind?: string; status?: string; error?: string; attempts?: number }

export default function EventSmsStatus() {
  const [rows, setRows] = useState<SmsRow[]>([]);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  useEffect(() => onSnapshot(query(collection(db, 'event_sms_queue'), orderBy('createdAt', 'desc'), limit(50)), snapshot => {
    setRows(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    setLoaded(true);
    setError('');
  }, () => { setError('SMS status could not be loaded. Check deployment and admin access.'); setLoaded(true); }), []);
  return <section className="rounded-xl border border-gray-200 bg-white p-5 space-y-3">
    <h2 className="text-lg font-semibold text-gray-900">Recent event SMS</h2>
    <p className="text-sm text-gray-600">Latest 50 messages. Accepted means the provider received the request; delivered means it reported delivery.
      Failed and unknown outcomes need investigation. Unknown messages are held to avoid duplicate texts and charges.</p>
    {error ? <p role="alert" className="text-red-700">{error}</p> : !loaded ? <p>Loading SMS status…</p>
      : !rows.length ? <p className="text-sm text-gray-600">No event SMS has been queued by the new worker yet.</p>
        : <div className="overflow-x-auto"><table className="w-full text-sm text-left">
          <thead><tr><th>Event</th><th>Type</th><th>Status</th><th>Attempts</th><th>Issue</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.id} className="border-t border-gray-100">
            <td className="py-2">{row.eventId}</td><td>{row.kind}</td><td>{row.status}</td>
            <td>{row.attempts || 0}</td><td>{row.error || '—'}</td>
          </tr>)}</tbody>
        </table></div>}
  </section>;
}

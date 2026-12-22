import { collection, doc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { db } from '../../../config/firebase';
import { ProfileAdminTab, type AdminToolsSection } from '../../../pages/ProfileAdminTab';
import { sanitizeFirebaseData } from '../../../utils/dataSanitizer';
import CreateEventModal from '../../events/CreateEventModal';
import { useAdminEvents } from '../bookings/hooks';

type BlockedUser = { id: string; displayName: string; email: string; blockedAt: any };

/**
 * Hosts one section of the legacy Admin Tools screen inside the console, with working data and
 * handlers (events list, create/edit event, share, RSVP blocking) instead of the Profile page.
 */
export const AdminToolsSectionView: React.FC<{ section: AdminToolsSection }> = ({ section }) => {
  const { data: events, loading } = useAdminEvents();
  const [eventToEdit, setEventToEdit] = useState<any | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [eventsPage, setEventsPage] = useState(0);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [loadingBlocked, setLoadingBlocked] = useState(false);

  const fetchBlockedUsers = useCallback(async () => {
    setLoadingBlocked(true);
    try {
      const snap = await getDocs(query(collection(db, 'users'), where('blockedFromRsvp', '==', true)));
      setBlockedUsers(snap.docs.map((d) => ({ id: d.id, ...(sanitizeFirebaseData(d.data()) as any) })));
    } catch (err: any) {
      toast.error(err?.message || 'Could not load blocked members');
    } finally {
      setLoadingBlocked(false);
    }
  }, []);

  useEffect(() => {
    if (section === 'users') fetchBlockedUsers();
  }, [section, fetchBlockedUsers]);

  const setBlocked = async (userId: string, blocked: boolean) => {
    try {
      await updateDoc(doc(db, 'users', userId), { blockedFromRsvp: blocked, updatedAt: serverTimestamp() });
      toast.success(blocked ? 'Member blocked from RSVPing' : 'Member can RSVP again');
      fetchBlockedUsers();
    } catch (err: any) {
      toast.error(err?.message || 'Could not update the member');
    }
  };

  const shareEvent = async (event: any) => {
    const url = `${window.location.origin}/events/${event.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Event link copied');
    } catch {
      toast.error(`Copy failed. Link: ${url}`);
    }
  };

  const userNames = Object.fromEntries(blockedUsers.map((u) => [u.id, u.displayName || u.email || u.id]));

  return (
    <>
      <ProfileAdminTab
        section={section}
        allEvents={events as any}
        userNames={userNames}
        setEventToEdit={setEventToEdit}
        setIsCreateModalOpen={setIsCreateOpen}
        shareEvent={shareEvent}
        blockUserFromRsvp={(id) => setBlocked(id, true)}
        unblockUser={(id) => setBlocked(id, false)}
        eventsPage={eventsPage}
        setEventsPage={setEventsPage}
        PAGE_SIZE={10}
        loadingAdminEvents={loading}
        blockedUsers={blockedUsers}
        loadingBlockedUsers={loadingBlocked}
      />
      {isCreateOpen && (
        <CreateEventModal
          eventToEdit={eventToEdit}
          onClose={() => {
            setIsCreateOpen(false);
            setEventToEdit(null);
          }}
          onEventCreated={() => {
            setIsCreateOpen(false);
            setEventToEdit(null);
          }}
        />
      )}
    </>
  );
};

export default AdminToolsSectionView;

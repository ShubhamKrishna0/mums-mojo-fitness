import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { EditEventsContentModal } from '../../events/EditEventsContentModal';
import { EditHomeContentModal } from '../../home/EditHomeContentModal';
import { subscribeToHomePageContent, type HomePageContent } from '../../../services/homeContentService';
import { subscribeToEventsPageContent, type EventsPageContent } from '../../../services/siteContentService';

/**
 * Home page / Events page content editors, shown as console pages (same editors as before, no pop-up).
 * The editor mounts once the saved content has loaded, so it always starts from what is live.
 */
export const PageContentSection: React.FC<{ page: 'home' | 'events' }> = ({ page }) => {
  const [home, setHome] = useState<HomePageContent | null>(null);
  const [events, setEvents] = useState<EventsPageContent | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => (page === 'home' ? subscribeToHomePageContent(setHome) : subscribeToEventsPageContent(setEvents)), [page]);

  const saved = () => {
    toast.success(page === 'home' ? 'Home page updated' : 'Events page updated');
    setVersion((v) => v + 1);
  };

  if (page === 'home') {
    return home ? (
      <EditHomeContentModal key={version} variant="page" isOpen onClose={() => undefined} currentContent={home} onSaved={saved} />
    ) : (
      <p className="py-10 text-center text-sm text-gray-500">Loading home page content…</p>
    );
  }
  return events ? (
    <EditEventsContentModal key={version} variant="page" isOpen onClose={() => undefined} currentContent={events} onSaved={saved} />
  ) : (
    <p className="py-10 text-center text-sm text-gray-500">Loading events page content…</p>
  );
};

export default PageContentSection;

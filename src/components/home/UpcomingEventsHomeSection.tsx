import React from 'react';
import { Link } from 'react-router-dom';
import { Calendar as CalendarIcon, MapPin, ArrowRight } from 'lucide-react';
import { HomePageContent } from '../../services/homeContentService';
import { EventDoc } from '../../hooks/useEvents';
import { StorageImage } from '../ui/StorageImage';
import { SoldOutStamp } from '../events/SoldOutStamp';
import { seatStatus } from '../../utils/eventCapacity';

interface UpcomingEventsHomeSectionProps {
  content: HomePageContent['upcomingEvents'];
  events: EventDoc[];
  loading?: boolean;
}

interface DisplayEvent {
  id: string;
  month: string;
  day: string;
  title: string;
  dateTime: string;
  location: string;
  price: string;
  imageUrl: string;
  link: string;
  /** Every spot taken (clears by itself when one opens: events are listened to live) */
  soldOut: boolean;
}

export const UpcomingEventsHomeSection: React.FC<UpcomingEventsHomeSectionProps> = ({
  content,
  events,
}) => {
  // Convert live Firestore events or fall back to preset items
  const displayEvents: DisplayEvent[] = React.useMemo(() => {
    const liveList: DisplayEvent[] = [];

    if (events && events.length > 0) {
      for (const ev of events) {
        if (liveList.length >= 3) break;

        let dateObj: Date | null = null;
        if (ev.startAt?.toDate) {
          dateObj = ev.startAt.toDate();
        } else if (ev.startAt instanceof Date) {
          dateObj = ev.startAt;
        } else if (typeof ev.startAt === 'string' || typeof ev.startAt === 'number') {
          dateObj = new Date(ev.startAt);
        }

        // Only include if date is in the future (or active today within last 2 hours)
        if (dateObj && dateObj.getTime() < Date.now() - 2 * 60 * 60 * 1000) {
          continue;
        }

        const month = dateObj
          ? dateObj.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()
          : 'UPCOMING';
        const day = dateObj ? String(dateObj.getDate()) : '•';

        const dayName = dateObj
          ? dateObj.toLocaleDateString('en-US', { weekday: 'short' })
          : '';
        const monthDay = dateObj
          ? dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
          : '';
        const timeStr = dateObj
          ? dateObj.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
          : '';
        const dateTimeFormatted = dateObj
          ? `${dayName}, ${monthDay} • ${timeStr}`
          : 'Scheduled Soon';

        const locationStr =
          ev.venueName || ev.venueAddress || ev.location || 'Local Community Spot';

        let priceStr = 'FREE';
        if (ev.pricing && (!ev.pricing.isFree || ev.pricing.requiresPayment)) {
          if (ev.pricing.payThere) {
            priceStr = 'Pay at Door';
          } else {
            const adultNet = ev.pricing.adultPrice || 0;
            const supportNet = ev.pricing.eventSupportAmount || 0;
            if (adultNet > 0) {
              priceStr = `$${(adultNet / 100).toFixed(2)}`;
            } else if (supportNet > 0) {
              priceStr = `$${(supportNet / 100).toFixed(2)}`;
            } else if (ev.pricing.adultChargePrice) {
              priceStr = `$${(ev.pricing.adultChargePrice / 100).toFixed(2)}`;
            } else if ((ev.pricing as any).ticketPrice) {
              priceStr = `$${(ev.pricing as any).ticketPrice}`;
            } else {
              priceStr = 'Paid';
            }
          }
        }

        liveList.push({
          id: ev.id,
          month,
          day,
          title: ev.title || 'Moms Community Event',
          dateTime: dateTimeFormatted,
          location: locationStr,
          price: priceStr,
          imageUrl:
            ev.imageUrl ||
            'https://images.unsplash.com/photo-1545205597-3d9d02c29597?auto=format&fit=crop&w=600&q=80',
          link: `/events/${ev.id}`,
          soldOut: seatStatus(ev).soldOut,
        });
      }
    }

    return liveList;
  }, [events]);

  return (
    <section className="py-14 sm:py-20 bg-[#FAF8F5]/80 border-t border-[#F25129]/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header with View All Link */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 sm:mb-12">
          <div>
            <h2 className="font-['Playfair_Display',serif] text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
              {content.title}
            </h2>
          </div>

          <div>
            <Link
              to={content.viewAllLink}
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#F25129] hover:text-[#E0451F] hover:translate-x-0.5 transition-all"
            >
              <span>{content.viewAllText}</span>
            </Link>
          </div>
        </div>

        {/* Empty State when no upcoming events are live */}
        {displayEvents.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200/90 p-8 sm:p-12 text-center max-w-xl mx-auto shadow-xs">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#FFEFE8] text-[#F25129] flex items-center justify-center text-xl mb-3.5">
              ✨
            </div>
            <h3 className="font-['Playfair_Display',serif] text-xl sm:text-2xl font-bold text-slate-900 mb-2">
              New Exciting Events Coming Soon!
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mb-6">
              We're currently preparing our next round of uplifting fitness workouts and community social meetups for moms. Check out our past event memories or explore our full calendar.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/events"
                className="px-6 py-2.5 rounded-full bg-[#F25129] text-white text-xs sm:text-sm font-bold shadow-xs hover:bg-[#E0451F] hover:shadow-md transition-all"
              >
                Explore Events Calendar
              </Link>
              <Link
                to="/media"
                className="px-6 py-2.5 rounded-full bg-slate-100 text-slate-700 text-xs sm:text-sm font-bold hover:bg-slate-200 transition-all"
              >
                View Past Event Photos
              </Link>
            </div>
          </div>
        ) : (
          /* Event Cards Grid */
          <div
            className={`grid grid-cols-1 ${
              displayEvents.length === 1
                ? 'max-w-md mx-auto'
                : displayEvents.length === 2
                ? 'md:grid-cols-2 max-w-3xl mx-auto'
                : 'md:grid-cols-3'
            } gap-6`}
          >
          {displayEvents.map((item) => (
            <Link
              key={item.id}
              to={item.link}
              className="group bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs hover:shadow-md hover:border-[#F25129]/40 transition-all flex flex-col justify-between text-left"
            >
              <div>
                {/* Top: Date Badge + Thumbnail + Title */}
                <div className="flex items-start gap-3">
                  {/* Calendar Date Block */}
                  <div className="w-13 sm:w-14 h-15 rounded-xl border border-slate-200 bg-white flex flex-col items-center justify-center text-center shadow-2xs flex-shrink-0">
                    <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider leading-tight">
                      {item.month}
                    </span>
                    <span className="text-xl sm:text-2xl font-black text-[#F25129] leading-none mt-0.5">
                      {item.day}
                    </span>
                  </div>

                  {/* Event Thumbnail */}
                  <div className="relative w-20 sm:w-24 h-15 rounded-xl overflow-hidden bg-slate-100 flex-shrink-0 border border-slate-100">
                    <StorageImage
                      src={item.imageUrl}
                      size="medium"
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      fallbackSrc="https://images.unsplash.com/photo-1545205597-3d9d02c29597?auto=format&fit=crop&w=600&q=80"
                    />
                    <SoldOutStamp show={item.soldOut} size="sm" />
                  </div>

                  {/* Event Title */}
                  <div className="min-w-0 flex-1">
                    <h3 className="font-bold text-sm sm:text-base text-slate-900 group-hover:text-[#F25129] transition-colors line-clamp-2 leading-snug">
                      {item.title}
                    </h3>
                  </div>
                </div>

                {/* Meta details: Time and Location */}
                <div className="mt-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <CalendarIcon className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    <span className="truncate">{item.dateTime}</span>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    <span className="truncate">{item.location}</span>
                  </div>
                </div>
              </div>

              {/* Bottom Row: Price badge + Round coral arrow button */}
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                <span
                  className={`text-[11px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md ${
                    item.price === 'FREE'
                      ? 'bg-slate-100 text-slate-700'
                      : 'bg-[#FFEFE8] text-[#F25129]'
                  }`}
                >
                  {item.price}
                </span>
                {item.soldOut && (
                  <span className="ml-2 mr-auto text-[11px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-rose-600 text-white">
                    Sold out
                  </span>
                )}

                <div className="w-7 h-7 rounded-full bg-[#F25129] text-white flex items-center justify-center shadow-xs group-hover:bg-[#E0451F] group-hover:scale-110 transition-all">
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </div>
            </Link>
          ))}
          </div>
        )}
      </div>
    </section>
  );
};

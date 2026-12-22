import React from 'react';
import { TicketTheme } from './ticketThemes';
import { TicketAttendee, TicketEventInfo, holdsTicket, ticketSerial, useTicketQr } from './ticketUtils';
import { TicketPass } from './TicketPass';

interface PrintableTicketsSheetProps {
  theme: TicketTheme;
  event: TicketEventInfo;
  party: TicketAttendee[];
  note?: string;
}

const PrintableAttendeePass: React.FC<{
  theme: TicketTheme;
  event: TicketEventInfo;
  attendee: TicketAttendee;
  index: number;
  total: number;
  note?: string;
}> = ({ theme, event, attendee, index, total, note }) => {
  const serial =
    attendee.ticketNumber ||
    ticketSerial(theme.serialPrefix, event.id, attendee.attendeeId || attendee.name || 'guest', index, total);
  const qrUrl = useTicketQr(event.id, `${event.title || 'Event Check-in'} - ${attendee.name || ''}`);

  return (
    <div className="printable-pass-page">
      <div className="print-ticket-wrapper">
        <TicketPass
          theme={theme}
          event={event}
          attendee={attendee}
          serial={serial}
          qrUrl={qrUrl}
          note={note}
          passIndex={index}
          passTotal={total}
          stamped={true}
          interactive={false}
          width={360}
          isConfirmed={true}
          isPaid={true}
        />
      </div>
    </div>
  );
};

/**
 * Dedicated print-only container that renders every attendee ticket on its own clean page.
 * Generates exactly N pages for N attendees (e.g. 2 attendees = 2 pages) without UI clutter.
 * Every page is a valid admission pass with a QR code, so unpaid guests are never printed.
 */
export const PrintableTicketsSheet: React.FC<PrintableTicketsSheetProps> = ({
  theme,
  event,
  party,
  note,
}) => {
  const holders = (party || []).filter((a) => holdsTicket(a, event.pricing));
  if (holders.length === 0) return null;

  return (
    <div id="printable-tickets-root" aria-hidden="true">
      {holders.map((attendee, index) => (
        <PrintableAttendeePass
          key={attendee.attendeeId || attendee.id || index}
          theme={theme}
          event={event}
          attendee={attendee}
          index={index}
          total={holders.length}
          note={note}
        />
      ))}
    </div>
  );
};

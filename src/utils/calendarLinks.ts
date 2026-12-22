export function getGoogleCalendarUrl({
  title,
  description,
  location,
  startAt,
  endAt,
}: {
  title: string;
  description?: string;
  location?: string;
  startAt: Date;
  endAt?: Date;
}): string {
  const formatTime = (d: Date) => d.toISOString().replace(/-|:|\.\d+/g, '');
  const startStr = formatTime(startAt);
  const endStr = endAt
    ? formatTime(endAt)
    : formatTime(new Date(startAt.getTime() + 2 * 60 * 60 * 1000));
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${startStr}/${endStr}`,
    details: description || '',
    location: location || '',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadIcsFile({
  title,
  description,
  location,
  startAt,
  endAt,
}: {
  title: string;
  description?: string;
  location?: string;
  startAt: Date;
  endAt?: Date;
}) {
  const formatTime = (d: Date) => d.toISOString().replace(/-|:|\.\d+/g, '');
  const startStr = formatTime(startAt);
  const endStr = endAt
    ? formatTime(endAt)
    : formatTime(new Date(startAt.getTime() + 2 * 60 * 60 * 1000));
  const icsContent = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Moms Fitness Mojo//Events//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `SUMMARY:${title}`,
    `DESCRIPTION:${(description || '').replace(/\n/g, '\\n')}`,
    `LOCATION:${location || ''}`,
    `DTSTART:${startStr}`,
    `DTEND:${endStr}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${title.replace(/[^a-zA-Z0-9]/g, '_')}.ics`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}

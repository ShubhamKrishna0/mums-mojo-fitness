/** Presentation exception for the Diwali Gala; does not change category IDs or prices. */
export const DIWALI_GALA_EVENT_ID = 'hum6d7mAyygeVZePJgka';

export function getEventAgeLabel(eventId: string | undefined, ageGroup: string): string | undefined {
  if (eventId !== DIWALI_GALA_EVENT_ID) return undefined;
  switch (ageGroup) {
    case 'adult': return 'Adult (18+)';
    case '11+': return 'Teen (13+)';
    case '5-10':
    case '6-10': return 'Kids (5–12)';
    default: return undefined;
  }
}

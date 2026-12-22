import { AgeGroup } from '../types/attendee';
import { getEventAgeLabel } from '../../functions/src/shared/eventAgeLabels';
export { DIWALI_GALA_EVENT_ID } from '../../functions/src/shared/eventAgeLabels';

/** Display-only exception for this event. Keep stored category IDs and payment prices unchanged. */
export function eventAgeGroupLabel(ag?: string | null, eventId?: string): string | undefined {
  return getEventAgeLabel(eventId, normalizeAgeGroup(ag));
}

/**
 * Normalizes any age group representation to the canonical AgeGroup union:
 * '0-2' | '3-5' | '6-10' | '11+' | 'adult'
 */
export function normalizeAgeGroup(ag?: string | null): AgeGroup {
  if (!ag) return 'adult';
  const clean = String(ag).trim().toLowerCase();
  if (clean === '0-2' || clean === 'infant' || clean === 'baby') return '0-2';
  if (clean === '3-5' || clean === '3-4' || clean === 'toddler' || clean === 'under 5' || clean === 'under 4') return '3-5';
  if (clean === '6-10' || clean === '5-10' || clean === 'child' || clean === 'kid' || clean === 'children') return '6-10';
  if (clean === '11+' || clean === 'teen' || clean === 'youth') return '11+';
  return 'adult';
}

/**
 * Returns human-readable display label for any age group key
 */
export function getAgeGroupDisplayLabel(ag?: string | null, eventId?: string): string {
  const eventLabel = eventAgeGroupLabel(ag, eventId);
  if (eventLabel) return eventLabel;
  const norm = normalizeAgeGroup(ag);
  switch (norm) {
    case '0-2':
      return 'Infant (0–2 yrs)';
    case '3-5':
      return 'Toddler (3–4 yrs)';
    case '6-10':
      return 'Child (5–10 yrs)';
    case '11+':
      return 'Teen (11+ yrs)';
    case 'adult':
    default:
      return 'Adult';
  }
}

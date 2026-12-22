import { TicketTemplateId } from '../../../types';
import { MOJO_SAFFRON_BACKDROP } from './DiwaliOrnaments';

export type RevealStyle = 'doors' | 'seal' | 'print' | 'envelope';

export interface TicketTheme {
  id: TicketTemplateId;
  name: string;
  /** Short line for the admin picker */
  mood: string;
  /** How the reveal feels, written for the admin picker */
  story: string;
  passLabel: string;
  serialPrefix: string;
  reveal: RevealStyle;
  dark: boolean;
  /** Ticket paper background */
  paper: string;
  /** Stub background (slightly different stock) */
  stub: string;
  ink: string;
  muted: string;
  accent: string;
  /** Hairline rules & frames */
  rule: string;
  /** Rubber-stamp ink */
  stamp: string;
  /** Foil sheen gradient that follows the pointer */
  foil: string;
  /** Ambient glow behind the ticket */
  glow: string;
  /** Page behind the modal (the Mojo saffron ground for festive themes; never plain black for Diwali) */
  backdrop: string;
  /** Panel that frames the pass and receipt */
  stage: string;
  /** Show diyas, marigolds and hanging lanterns around the card */
  festiveDecor: boolean;
  /** Particles used in the reveal burst */
  particles: string[];
  defaultNote: string;
}

export type PassThemeId = Exclude<TicketTemplateId, 'none'>;

export const TICKET_THEMES: Record<PassThemeId, TicketTheme> = {
  diwali_diya: {
    id: 'diwali_diya',
    name: 'Festival of Lights',
    mood: 'Warm, festive, ceremonial',
    story: 'Carved temple doors part slowly, a diya rises with a living flame, and embers drift up as the pass settles in.',
    passLabel: 'Festive Pass',
    serialPrefix: 'MFM-DW',
    reveal: 'doors',
    dark: true,
    // Mojo saffron & gold, matched to the Diwali Gala artwork
    paper: 'linear-gradient(165deg, #F7934F 0%, #E8602F 45%, #C9401D 100%)',
    stub: 'linear-gradient(165deg, #D24A24 0%, #A83317 100%)',
    ink: '#FFF6E8',
    muted: 'rgba(255, 239, 210, 0.85)',
    accent: '#FFD778',
    rule: 'rgba(255, 215, 120, 0.6)',
    stamp: '#FFE3A1',
    foil: 'linear-gradient(115deg, transparent 18%, rgba(255, 227, 161, 0.45) 38%, rgba(255, 255, 240, 0.7) 50%, rgba(244, 195, 90, 0.45) 62%, transparent 82%)',
    glow: 'rgba(255, 196, 90, 0.65)',
    particles: ['#FFD778', '#F4C35A', '#FFF6E8', '#FFA928', '#FF7A3D'],
    backdrop: MOJO_SAFFRON_BACKDROP,
    stage: 'linear-gradient(165deg, #D24A24 0%, #B03516 55%, #8E2A12 100%)',
    festiveDecor: true,
    defaultNote: 'May your home glow as bright as your smile. See you there!',
  },
  golden_vip: {
    id: 'golden_vip',
    name: 'Black & Gold',
    mood: 'Elegant, exclusive, evening',
    story: 'A sealed invitation arrives. Tap the gold wax seal — it cracks apart, gold dust spills, and the pass slides out.',
    passLabel: 'VIP Admission',
    serialPrefix: 'MFM-VIP',
    reveal: 'seal',
    dark: true,
    paper: 'linear-gradient(160deg, #22201c 0%, #141311 50%, #0b0b0a 100%)',
    stub: 'linear-gradient(160deg, #1a1916 0%, #0d0d0c 100%)',
    ink: '#f6ecd4',
    muted: 'rgba(236, 222, 190, 0.55)',
    accent: '#d9b25f',
    rule: 'rgba(217, 178, 95, 0.35)',
    stamp: '#d9b25f',
    foil: 'linear-gradient(115deg, transparent 15%, rgba(217, 178, 95, 0.25) 35%, rgba(255, 246, 214, 0.55) 50%, rgba(217, 178, 95, 0.25) 65%, transparent 85%)',
    glow: 'rgba(217, 178, 95, 0.35)',
    particles: ['#f3d88e', '#d9b25f', '#fff6d6', '#b8923f'],
    backdrop: 'radial-gradient(120% 80% at 50% 0%, #2a2620 0%, #151411 60%, #0b0b0a 100%)',
    stage: 'linear-gradient(165deg, #22201c 0%, #141311 55%, #0b0b0a 100%)',
    festiveDecor: false,
    defaultNote: 'Your seat is saved. Dress up, show up, shine.',
  },
  mojo_coral: {
    id: 'mojo_coral',
    name: 'Mojo Coral',
    mood: 'Friendly, bright, everyday',
    story: 'Your ticket prints fresh out of the Mojo box — line by line — then a little confetti pop to say you’re in.',
    passLabel: 'Mojo Pass',
    serialPrefix: 'MFM',
    reveal: 'print',
    dark: false,
    paper: 'linear-gradient(170deg, #fffaf6 0%, #fff3ec 60%, #ffe9df 100%)',
    stub: 'linear-gradient(170deg, #fff1e8 0%, #ffe4d6 100%)',
    ink: '#2b1a14',
    muted: 'rgba(60, 40, 32, 0.58)',
    accent: '#F25129',
    rule: 'rgba(242, 81, 41, 0.28)',
    stamp: '#e0452a',
    foil: 'linear-gradient(115deg, transparent 20%, rgba(255, 180, 150, 0.35) 40%, rgba(255, 255, 255, 0.7) 50%, rgba(255, 210, 120, 0.3) 60%, transparent 80%)',
    glow: 'rgba(242, 81, 41, 0.35)',
    particles: ['#F25129', '#FF9A6B', '#FFD166', '#06D6A0', '#4EA8DE'],
    backdrop: MOJO_SAFFRON_BACKDROP,
    stage: 'linear-gradient(165deg, #E4572E 0%, #C23B1B 60%, #9E2E14 100%)',
    festiveDecor: false,
    defaultNote: 'Can’t wait to sweat, laugh and catch up with you!',
  },
  holiday_envelope: {
    id: 'holiday_envelope',
    name: 'Holiday Envelope',
    mood: 'Cozy, giftable, celebratory',
    story: 'A deep-green envelope with a satin ribbon. The ribbon slips, the flap lifts, and your pass rises out like a card from a friend.',
    passLabel: 'Celebration Pass',
    serialPrefix: 'MFM-CEL',
    reveal: 'envelope',
    dark: true,
    paper: 'linear-gradient(165deg, #134a34 0%, #0b3322 50%, #061c13 100%)',
    stub: 'linear-gradient(165deg, #0c2e20 0%, #051710 100%)',
    ink: '#f2f7ef',
    muted: 'rgba(220, 238, 226, 0.6)',
    accent: '#e8c26a',
    rule: 'rgba(232, 194, 106, 0.32)',
    stamp: '#e8c26a',
    foil: 'linear-gradient(115deg, transparent 20%, rgba(232, 194, 106, 0.3) 40%, rgba(255, 255, 255, 0.45) 50%, rgba(160, 230, 190, 0.25) 60%, transparent 80%)',
    glow: 'rgba(80, 200, 140, 0.3)',
    particles: ['#e8c26a', '#c0392b', '#f2f7ef', '#5fd39a'],
    backdrop: 'radial-gradient(120% 80% at 50% 0%, #1d6a4a 0%, #0f3d2a 60%, #082418 100%)',
    stage: 'linear-gradient(165deg, #134a34 0%, #0b3322 55%, #061c13 100%)',
    festiveDecor: false,
    defaultNote: 'Bring your warmest smile — we’ll bring the cocoa.',
  },
};

export const TICKET_THEME_ORDER: PassThemeId[] = ['mojo_coral', 'diwali_diya', 'golden_vip', 'holiday_envelope'];

export function getTicketTheme(id?: TicketTemplateId | null): TicketTheme {
  if (id && id !== 'none' && (TICKET_THEMES as Record<string, TicketTheme>)[id]) {
    return (TICKET_THEMES as Record<string, TicketTheme>)[id];
  }
  return TICKET_THEMES.mojo_coral;
}

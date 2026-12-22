import { QRCodeService } from '../../../services/qrCodeService';
import { STUB_HEIGHT } from './TicketPass';
import { TicketTheme } from './ticketThemes';
import { TicketAttendee, TicketEventInfo, eventTimeLabels, formatAgeGroup, holdsTicket, ticketSerial, venueLabel } from './ticketUtils';

/**
 * Saving a pass on phones. window.print() does nothing in home-screen web apps on iOS and in the
 * in-app browsers of Instagram, Facebook, Gmail etc., so "Save pass" there turns each pass into a
 * PNG instead. The pass is drawn straight onto a canvas (no DOM capture), which works in every
 * mobile browser and WebView. Layout mirrors TicketPass at its print width.
 */

export interface PassImage {
  name: string;
  file: File;
  url: string;
}

/** Phones and tablets get the image; desktop browsers keep the print dialog (PDF, one pass per page). */
export function shouldSavePassAsImage(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const iPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return /Android|iPhone|iPad|iPod/i.test(ua) || iPadOS;
}

export function canSharePassFiles(files: File[]): boolean {
  try {
    return typeof navigator !== 'undefined' && !!navigator.canShare?.({ files });
  } catch {
    return false;
  }
}

const W = 360;
const PAD = 28;
const SCALE = 3;
const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const SERIF = '"Playfair Display", Georgia, serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
const SCRIPT = 'Caveat, "Dancing Script", cursive';

// lucide-react paths for ThemeEmblem (24px grid)
const EMBLEM_PATHS: Record<TicketTheme['reveal'], { d: string[]; fill: boolean }> = {
  doors: {
    d: ['M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z'],
    fill: false,
  },
  seal: { d: ['m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14'], fill: false },
  envelope: {
    d: [
      'M4 8h16a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z',
      'M12 8v13',
      'M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7',
      'M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5',
    ],
    fill: false,
  },
  print: {
    d: ['M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z'],
    fill: true,
  },
};

type Ctx = CanvasRenderingContext2D;

/** Split on commas that are not inside parentheses (rgba(...) stops) */
function splitTopLevel(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** CSS `linear-gradient(<deg>deg, <color> <pct>%, ...)` (the form the ticket themes use) as a canvas fill */
function cssGradient(ctx: Ctx, css: string, x: number, y: number, w: number, h: number): string | CanvasGradient {
  const m = /^linear-gradient\((.*)\)$/i.exec(css.trim());
  if (!m) return css;
  const parts = splitTopLevel(m[1]);
  const angle = /^(-?[\d.]+)deg$/.exec(parts[0] || '');
  const deg = angle ? parseFloat(angle[1]) : 180;
  const stops = (angle ? parts.slice(1) : parts)
    .map((p) => /^(.*?)\s+([\d.]+)%$/.exec(p))
    .filter((s): s is RegExpExecArray => !!s);
  if (stops.length === 0) return '#ffffff';
  const rad = (deg * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const g = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
  stops.forEach((s) => g.addColorStop(Math.min(1, parseFloat(s[2]) / 100), s[1]));
  return g;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function font(ctx: Ctx, weight: number, size: number, family = SANS) {
  ctx.font = `${weight} ${size}px ${family}`;
}

/** Letter-spaced text (CSS tracking); returns the drawn width */
function tracked(ctx: Ctx, text: string, x: number, y: number, spacing: number, align: 'left' | 'right' | 'center' = 'left'): number {
  const chars = [...text];
  const width = chars.reduce((sum, c) => sum + ctx.measureText(c).width, 0) + spacing * Math.max(0, chars.length - 1);
  let cx = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
  ctx.textAlign = 'left';
  for (const c of chars) {
    ctx.fillText(c, cx, y);
    cx += ctx.measureText(c).width + spacing;
  }
  return width;
}

function trackedWidth(ctx: Ctx, text: string, spacing: number): number {
  const chars = [...text];
  return chars.reduce((sum, c) => sum + ctx.measureText(c).width, 0) + spacing * Math.max(0, chars.length - 1);
}

/** Word-wrap to at most maxLines, ending the last line with an ellipsis if it was cut */
function wrap(ctx: Ctx, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  const push = (l: string) => lines.push(l);
  for (let i = 0; i < words.length; i++) {
    let word = words[i];
    // Very long words break anywhere, like overflow-wrap: anywhere
    while (ctx.measureText(word).width > maxWidth) {
      let cut = word.length - 1;
      while (cut > 1 && ctx.measureText(word.slice(0, cut)).width > maxWidth) cut--;
      if (line) {
        push(line);
        line = '';
      }
      push(word.slice(0, cut));
      word = word.slice(cut);
    }
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) line = next;
    else {
      push(line);
      line = word;
    }
  }
  if (line) push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last.trimEnd()}…`;
  return kept;
}

function ellipsize(ctx: Ctx, text: string, maxWidth: number): string {
  return wrap(ctx, text, maxWidth, 1)[0] || '';
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image failed to load'));
    img.src = src;
  });
}

async function fontsReady() {
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!fonts?.load) return;
  const loads = Promise.all([
    fonts.load(`600 44px ${SERIF}`),
    fonts.load(`600 22px ${SERIF}`),
    fonts.load(`400 19px ${SCRIPT}`),
  ]).catch(() => undefined);
  // Never let a slow font CDN block the save; system fonts are fine as a fallback
  await Promise.race([loads, new Promise((r) => setTimeout(r, 1500))]);
}

function drawStamp(ctx: Ctx, theme: TicketTheme, cx: number, cy: number, label: string) {
  const k = 0.96; // 96px stamp drawn from a 100-unit viewBox
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-14 * Math.PI) / 180);
  ctx.globalAlpha = 0.88;
  ctx.globalCompositeOperation = theme.dark ? 'screen' : 'multiply';
  ctx.strokeStyle = theme.stamp;
  ctx.fillStyle = theme.stamp;

  ctx.lineWidth = 2.5 * k;
  ctx.beginPath();
  ctx.arc(0, 0, 46 * k, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.5 * k;
  ctx.beginPath();
  ctx.arc(0, 0, 27 * k, 0, Math.PI * 2);
  ctx.stroke();

  // Text along the r=36 circle, starting at the left and running clockwise over the top (SVG textPath)
  const r = 36 * k;
  font(ctx, 800, 10.5 * k);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const circumference = Math.PI * 2 * r;
  let pos = circumference * 0.02;
  for (const ch of 'CONFIRMED • MOJO • CONFIRMED •') {
    const w = ctx.measureText(ch).width;
    if (pos + w > circumference) break;
    const a = Math.PI + pos / r;
    ctx.save();
    ctx.rotate(a + Math.PI / 2);
    ctx.translate(0, -r);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    pos += w + 3.2 * k;
  }

  ctx.textAlign = 'center';
  font(ctx, 800, 9 * k);
  tracked(ctx, 'ADMIT', 0, -3 * k, 1 * k, 'center');
  font(ctx, 700, 8 * k);
  tracked(ctx, label, 0, 9 * k, 0.8 * k, 'center');
  ctx.restore();
}

function drawEmblem(ctx: Ctx, theme: TicketTheme, cx: number, cy: number) {
  ctx.save();
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.arc(cx, cy, 16, 0, Math.PI * 2);
  ctx.fill();
  const icon = EMBLEM_PATHS[theme.reveal];
  const color = theme.dark ? '#7A2A0C' : '#fff';
  ctx.translate(cx - 8, cy - 8);
  ctx.scale(16 / 24, 16 / 24);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const d of icon.d) {
    const p = new Path2D(d);
    if (icon.fill) ctx.fill(p);
    ctx.stroke(p);
  }
  ctx.restore();
}

/** Draws one pass (no notches yet) onto ctx at (0,0) and returns its height */
function drawPass(
  ctx: Ctx,
  theme: TicketTheme,
  event: TicketEventInfo,
  attendee: TicketAttendee,
  serial: string,
  qr: HTMLImageElement | null,
  note: string,
  passIndex: number,
  passTotal: number,
  measureOnly: boolean
): number {
  const labels = eventTimeLabels(event);
  const venue = venueLabel(event);
  const x0 = 24;
  const right = W - 24;
  ctx.textBaseline = 'alphabetic';

  // Header
  let y = 24;
  // Date block + title
  const dateTop = y + 32 + 24;
  font(ctx, 700, 10);
  const monthW = trackedWidth(ctx, labels.month.toUpperCase(), 2);
  font(ctx, 600, 44, SERIF);
  const dayW = ctx.measureText(labels.day).width;
  font(ctx, 600, 9.5);
  const weekday = labels.weekday.slice(0, 3).toUpperCase();
  const weekW = trackedWidth(ctx, weekday, 1.33);
  const blockW = Math.max(monthW, dayW, weekW);
  const titleX = x0 + blockW + 16 + 1 + 16;
  font(ctx, 600, 22, SERIF);
  const titleLines = wrap(ctx, event.title || '', right - titleX, 3);
  const dateBottom = dateTop + 10 + 42 + 14;
  const titleBottom = dateTop + 4 + titleLines.length * 25.3;
  y = Math.max(dateBottom, titleBottom);

  // When / Where
  font(ctx, 700, 9.5);
  const labelCol = Math.max(trackedWidth(ctx, 'WHEN', 1.52), trackedWidth(ctx, 'WHERE', 1.52));
  const valueX = x0 + labelCol + 16;
  font(ctx, 600, 12);
  const whenText = ellipsize(ctx, labels.time || labels.dateLong, right - valueX);
  const whereLines = wrap(ctx, venue, right - valueX, 2);
  const whenTop = y + 20;
  const whereTop = whenTop + 16 + 8;
  y = whereTop + whereLines.length * 16;

  // Admit
  const admitTop = y + 20;
  // Hand-written note
  font(ctx, 400, 19, SCRIPT);
  const noteLines = wrap(ctx, `“${note}”`, right - x0, 4);
  const noteTop = admitTop + 16 + 14 + 25 + 17 + 16;
  const bodyHeight = noteTop + noteLines.length * 26 + 20;
  const height = bodyHeight + STUB_HEIGHT;
  if (measureOnly) return height;

  // Paper and stub stock
  ctx.save();
  roundRect(ctx, 0, 0, W, height, 26);
  ctx.clip();
  ctx.fillStyle = cssGradient(ctx, theme.paper, 0, 0, W, height);
  ctx.fillRect(0, 0, W, height);
  ctx.fillStyle = cssGradient(ctx, theme.stub, 0, bodyHeight, W, STUB_HEIGHT);
  ctx.fillRect(0, bodyHeight, W, STUB_HEIGHT);

  // Inner printed frame (+ the festive second frame)
  ctx.strokeStyle = theme.rule;
  ctx.lineWidth = 1;
  roundRect(ctx, 9.5, 9.5, W - 19, bodyHeight - 19, 20);
  ctx.stroke();
  if (theme.festiveDecor) {
    ctx.save();
    ctx.globalAlpha = 0.7;
    ctx.setLineDash([3, 3]);
    roundRect(ctx, 14.5, 14.5, W - 29, bodyHeight - 29, 16);
    ctx.stroke();
    ctx.restore();
  }

  // Header row
  drawEmblem(ctx, theme, x0 + 16, 24 + 16);
  ctx.fillStyle = theme.muted;
  font(ctx, 800, 9.5);
  tracked(ctx, 'MOMS FITNESS MOJO', x0 + 42, 24 + 13, 2.09);
  ctx.fillStyle = theme.accent;
  font(ctx, 700, 11);
  tracked(ctx, theme.passLabel.toUpperCase(), x0 + 42, 24 + 28, 1.54);
  ctx.fillStyle = theme.muted;
  font(ctx, 700, 8.5);
  tracked(ctx, 'NO.', right, 24 + 11, 1.7, 'right');
  ctx.fillStyle = theme.ink;
  font(ctx, 600, 11, MONO);
  tracked(ctx, serial, right, 24 + 26, 0.55, 'right');

  // Date block
  const blockCx = x0 + blockW / 2;
  ctx.fillStyle = theme.accent;
  font(ctx, 700, 10);
  tracked(ctx, labels.month.toUpperCase(), blockCx, dateTop + 9, 2, 'center');
  ctx.fillStyle = theme.ink;
  font(ctx, 600, 44, SERIF);
  ctx.textAlign = 'center';
  ctx.fillText(labels.day, blockCx, dateTop + 10 + 36);
  ctx.fillStyle = theme.muted;
  font(ctx, 600, 9.5);
  tracked(ctx, weekday, blockCx, dateTop + 10 + 42 + 10, 1.33, 'center');
  ctx.strokeStyle = theme.rule;
  ctx.beginPath();
  ctx.moveTo(x0 + blockW + 16.5, dateTop);
  ctx.lineTo(x0 + blockW + 16.5, dateBottom);
  ctx.stroke();

  // Title
  ctx.fillStyle = theme.ink;
  font(ctx, 600, 22, SERIF);
  ctx.textAlign = 'left';
  titleLines.forEach((line, i) => ctx.fillText(line, titleX, dateTop + 4 + 19 + i * 25.3));

  // When / Where
  ctx.fillStyle = theme.muted;
  font(ctx, 700, 9.5);
  tracked(ctx, 'WHEN', x0, whenTop + 11, 1.52);
  tracked(ctx, 'WHERE', x0, whereTop + 11, 1.52);
  ctx.fillStyle = theme.ink;
  font(ctx, 600, 12);
  ctx.textAlign = 'left';
  ctx.fillText(whenText, valueX, whenTop + 12);
  whereLines.forEach((line, i) => ctx.fillText(line, valueX, whereTop + 12 + i * 16));

  // Admit
  ctx.strokeStyle = theme.rule;
  ctx.beginPath();
  ctx.moveTo(x0, admitTop + 0.5);
  ctx.lineTo(right, admitTop + 0.5);
  ctx.stroke();
  ctx.fillStyle = theme.muted;
  font(ctx, 700, 9.5);
  tracked(ctx, 'ADMIT', x0, admitTop + 16 + 10, 1.9);
  ctx.fillStyle = theme.ink;
  font(ctx, 700, 19);
  ctx.textAlign = 'left';
  ctx.fillText(ellipsize(ctx, attendee.name || '', right - 96 - x0), x0, admitTop + 16 + 14 + 21);
  const relationship = attendee.relationship && attendee.relationship !== 'self' ? attendee.relationship : null;
  const meta = `${formatAgeGroup(attendee.ageGroup, event.id)}${relationship ? ` · ${relationship}` : ''}${passTotal > 1 ? ` · ${passIndex + 1} of ${passTotal}` : ''}`;
  ctx.fillStyle = theme.muted;
  font(ctx, 500, 11);
  ctx.fillText(meta.replace(/\b\w/g, (c) => c.toUpperCase()), x0, admitTop + 16 + 14 + 25 + 13);

  // Hand-written note
  ctx.save();
  ctx.translate(x0, noteTop);
  ctx.rotate((-1.5 * Math.PI) / 180);
  ctx.fillStyle = theme.accent;
  font(ctx, 400, 19, SCRIPT);
  noteLines.forEach((line, i) => ctx.fillText(line, 0, 20 + i * 26));
  ctx.restore();

  drawStamp(ctx, theme, W - 18 - 48, bodyHeight * 0.47 + 48, labels.month ? `${labels.month.toUpperCase()} ${labels.day}` : 'ONE');

  // Stub
  ctx.save();
  ctx.strokeStyle = theme.rule;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(18, bodyHeight + 1);
  ctx.lineTo(W - 18, bodyHeight + 1);
  ctx.stroke();
  ctx.restore();

  const stubMid = bodyHeight + STUB_HEIGHT / 2;
  ctx.fillStyle = theme.muted;
  font(ctx, 700, 9.5);
  tracked(ctx, 'SCAN AT THE DOOR', x0, stubMid - 14, 1.9);
  ctx.fillStyle = theme.ink;
  font(ctx, 600, 13, MONO);
  tracked(ctx, serial, x0, stubMid + 5, 0.65);
  ctx.fillStyle = theme.muted;
  font(ctx, 400, 11);
  ctx.textAlign = 'left';
  ctx.fillText(labels.dateShort, x0, stubMid + 23);

  ctx.fillStyle = '#ffffff';
  roundRect(ctx, right - 96, stubMid - 48, 96, 96, 12);
  ctx.fill();
  if (qr) ctx.drawImage(qr, right - 90, stubMid - 42, 84, 84);
  ctx.restore();

  // Ticket notches where the stub tears off
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (const nx of [0, W]) {
    ctx.beginPath();
    ctx.arc(nx, bodyHeight, 13, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return height;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (canvas.toBlob) {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the pass'))), 'image/png');
      return;
    }
    fetch(canvas.toDataURL('image/png'))
      .then((r) => r.blob())
      .then(resolve, reject);
  });
}

function fileSlug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'pass'
  );
}

/** One PNG per ticket holder: the pass on its stage, with the same check-in QR the screen shows */
export async function renderPassImages(params: {
  theme: TicketTheme;
  event: TicketEventInfo;
  party: TicketAttendee[];
  note?: string;
}): Promise<PassImage[]> {
  const { theme, event, party } = params;
  const holders = party.filter((a) => holdsTicket(a, event.pricing));
  const note = params.note?.trim() || theme.defaultNote;
  await fontsReady();

  const images: PassImage[] = [];
  for (let i = 0; i < holders.length; i++) {
    const attendee = holders[i];
    const serial =
      attendee.ticketNumber ||
      ticketSerial(theme.serialPrefix, event.id, attendee.attendeeId || attendee.name || 'guest', i, holders.length);
    let qr: HTMLImageElement | null = null;
    try {
      const data = QRCodeService.generateQRData(event.id, `${event.title || 'Event Check-in'} - ${attendee.name || ''}`);
      qr = await loadImage(await QRCodeService.generateQRCodeImage(data));
    } catch (err) {
      console.warn('Pass QR could not be drawn:', err);
    }

    const pass = document.createElement('canvas');
    const pctx = pass.getContext('2d');
    if (!pctx) throw new Error('Canvas is not available');
    const passHeight = drawPass(pctx, theme, event, attendee, serial, qr, note, i, holders.length, true);
    pass.width = W * SCALE;
    pass.height = passHeight * SCALE;
    pctx.scale(SCALE, SCALE);
    drawPass(pctx, theme, event, attendee, serial, qr, note, i, holders.length, false);

    const out = document.createElement('canvas');
    out.width = (W + PAD * 2) * SCALE;
    out.height = (passHeight + PAD * 2) * SCALE;
    const ctx = out.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available');
    ctx.scale(SCALE, SCALE);
    ctx.fillStyle = cssGradient(ctx, theme.stage, 0, 0, W + PAD * 2, passHeight + PAD * 2);
    ctx.fillRect(0, 0, W + PAD * 2, passHeight + PAD * 2);
    ctx.shadowColor = `rgba(110,28,6,${theme.dark ? 0.45 : 0.3})`;
    ctx.shadowBlur = 24 * SCALE;
    ctx.shadowOffsetY = 10 * SCALE;
    ctx.drawImage(pass, PAD, PAD, W, passHeight);

    const blob = await canvasToBlob(out);
    const name = holders.length > 1 ? `${fileSlug(event.title)}-pass-${i + 1}-${fileSlug(attendee.name)}.png` : `${fileSlug(event.title)}-pass.png`;
    const file = new File([blob], name, { type: 'image/png' });
    images.push({ name: attendee.name, file, url: URL.createObjectURL(blob) });
  }
  return images;
}

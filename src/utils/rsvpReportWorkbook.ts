import ExcelJS from 'exceljs';
import type { Borders, CellValue, Fill, Font, Workbook, Worksheet } from 'exceljs';
import {
  AGE_BANDS,
  FAMILY_PAYMENTS,
  ROLES,
  type AgeBand,
  type FamilyPayment,
  type FamilyRow,
  type MfmStatus,
  type PaymentRow,
  type PersonRow,
  type RefundRow,
  type RsvpReport,
} from './rsvpReport';

/**
 * Styled Excel workbook for the admin RSVP report (rsvpReport.ts explains the numbers). Tabs:
 * Attendees (everyone once: the primary heads the family with their membership, the people they
 * added sit under it with tree connectors; money and check-in),
 * Summary (headline numbers and breakdowns), Families (one row per booking), Payments (every payment
 * that moved money) and Refunds (cancelled bookings). Each table has its own fixed columns, a frozen header, filters and a totals row that adds
 * up only the rows left after filtering. exceljs is large, so callers load this module on demand.
 */

interface Tone {
  fill: string;
  text: string;
}

const BRAND = 'FFF25129';
const BRAND_DARK = 'FFC7401F';
const BRAND_SOFT = 'FFFFF5F1';
const BRAND_TINT = 'FFFDE4DA';
const INK = 'FF1F2937';
const MUTED = 'FF6B7280';
const LINE = 'FFE5E7EB';
const GROUP_LINE = 'FFCBD5E1';
const LINK = 'FF2563EB';
const WHITE = 'FFFFFFFF';

const TONES = {
  brand: { fill: BRAND_TINT, text: BRAND_DARK },
  green: { fill: 'FFDCFCE7', text: 'FF166534' },
  red: { fill: 'FFFEE2E2', text: 'FF991B1B' },
  amber: { fill: 'FFFEF3C7', text: 'FF92400E' },
  blue: { fill: 'FFDBEAFE', text: 'FF1E40AF' },
  violet: { fill: 'FFEDE9FE', text: 'FF5B21B6' },
  teal: { fill: 'FFCCFBF1', text: 'FF115E59' },
  pink: { fill: 'FFFCE7F3', text: 'FF9D174D' },
  gray: { fill: 'FFF3F4F6', text: 'FF4B5563' },
} satisfies Record<string, Tone>;

const MONEY = '"$"#,##0.00;[Red]-"$"#,##0.00;"–"';
const COUNT = '0;-0;"–"';
const DATE = 'mmm d, yyyy';
const PERCENT = '0%';

const SHORT_AGE: Record<AgeBand, string> = {
  adult: 'Adult',
  '11+': 'Teen 11+',
  '6-10': 'Kid 5–10',
  '3-5': 'Toddler 3–4',
  '0-2': 'Infant 0–2',
};
const AGE_PLURAL: Record<AgeBand, string> = {
  adult: 'Adults',
  '11+': 'Teens 11+',
  '6-10': 'Kids 5–10',
  '3-5': 'Toddlers 3–4',
  '0-2': 'Infants 0–2',
};
const AGE_TONE: Record<AgeBand, Tone> = {
  adult: TONES.gray,
  '11+': TONES.violet,
  '6-10': TONES.blue,
  '3-5': TONES.teal,
  '0-2': TONES.pink,
};
const PAYMENT_TONE: Record<string, Tone> = {
  Paid: TONES.green,
  Free: TONES.blue,
  Unpaid: TONES.red,
  'Partly paid': TONES.amber,
  'Awaiting Zelle': TONES.amber,
  Waitlisted: TONES.violet,
  'Not going': TONES.gray,
  Cancelled: TONES.gray,
};
const membershipTone = (m: string) => (m === 'MFM member' ? TONES.brand : TONES.teal);
const MFM_TONE: Record<MfmStatus, Tone> = { Yes: TONES.green, No: TONES.gray, 'Pending approval': TONES.amber };
const onboardingTone = (o: string) => (o.startsWith('New') ? TONES.teal : o.startsWith('Account') ? TONES.amber : TONES.gray);
const actionTone = (a: string) =>
  a.startsWith('Refund') ? TONES.amber : a.includes('Collect') ? TONES.red : a.startsWith('Confirm') ? TONES.amber : a.startsWith('Ready') ? TONES.green : TONES.gray;
const statusTone = (s: string) => (s === 'Paid' ? TONES.green : /refund pending|partly/i.test(s) ? TONES.amber : TONES.gray);

const solid = (argb: string): Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const hair = { style: 'thin' as const, color: { argb: LINE } };
const grid: Partial<Borders> = { top: hair, left: hair, bottom: hair, right: hair };
const dollars = (cents: number) => Math.round(cents) / 100;
const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
/** exceljs stores dates as UTC; shift them so Excel shows the admin's local date */
const local = (d: Date | null) => (d ? new Date(d.getTime() - d.getTimezoneOffset() * 60_000) : null);
const mailto = (email: string): CellValue => (email ? { text: email, hyperlink: `mailto:${email}` } : '');
const share = (n: number, of: number) => (of > 0 ? n / of : 0);
const TREE = 'FF9CA3AF';
/** "├─ " / "└─ " for the people a primary added, like the tree in Admin → Bookings */
const branch = (last: boolean) => (last ? '└─ ' : '├─ ');
/** Name in dark text with "Role · Age" in grey after it; added people get a tree connector in front. */
const treeName = (name: string, detail: string, head: boolean, last = false): CellValue => ({
  richText: [
    ...(head ? [] : [{ text: branch(last), font: { size: 10, color: { argb: TREE } } }]),
    { text: name, font: { size: head ? 11 : 10, bold: head, color: { argb: INK } } },
    { text: detail ? `  ${detail}` : '', font: { size: 9, color: { argb: MUTED } } },
  ],
});
const bar = (fraction: number) => (fraction > 0 ? '█'.repeat(Math.max(1, Math.round(fraction * 14))) : '');

interface Column<R> {
  header: string;
  width: number;
  value: (r: R) => CellValue;
  fmt?: string;
  align?: 'left' | 'center' | 'right';
  /** Coloured status chip */
  tone?: (r: R) => Tone | null;
  wrap?: boolean;
  link?: boolean;
  bold?: (r: R) => boolean;
  indent?: (r: R) => number;
  /** Add this column up in the totals row */
  sum?: boolean;
}

interface Band {
  label: string;
  span: number;
  tone: Tone;
}

interface TableOptions<R> {
  bands?: Band[];
  empty: string;
  totalLabel?: string;
  /** Totals add up only these rows, as fixed numbers instead of filter-aware formulas */
  totalRows?: (r: R) => boolean;
  rowFill?: (r: R, i: number) => string | null;
  /** First row of a family: drawn with a stronger top rule */
  groupStart?: (r: R, i: number) => boolean;
}

/** Title bar and one-line subtitle across the sheet. */
function banner(ws: Worksheet, lastCol: number, title: string, subtitle: string) {
  ws.mergeCells(1, 1, 1, lastCol);
  const t = ws.getCell(1, 1);
  t.value = title;
  t.font = { size: 15, bold: true, color: { argb: WHITE } };
  t.fill = solid(BRAND);
  t.alignment = { vertical: 'middle', indent: 1 };
  ws.getRow(1).height = 30;
  ws.mergeCells(2, 1, 2, lastCol);
  const s = ws.getCell(2, 1);
  s.value = subtitle;
  s.font = { size: 10, color: { argb: BRAND_DARK } };
  s.fill = solid(BRAND_SOFT);
  s.alignment = { vertical: 'middle', indent: 1, wrapText: true };
  ws.getRow(2).height = 30;
}

function table<R>(ws: Worksheet, top: number, cols: Column<R>[], rows: R[], opts: TableOptions<R>) {
  let r = top;
  cols.forEach((col, i) => (ws.getColumn(i + 1).width = col.width));

  if (opts.bands) {
    let c = 1;
    opts.bands.forEach((b) => {
      if (b.span > 1) ws.mergeCells(r, c, r, c + b.span - 1);
      const cell = ws.getCell(r, c);
      cell.value = b.label;
      cell.font = { size: 9, bold: true, color: { argb: b.tone.text } };
      cell.fill = solid(b.tone.fill);
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = { left: { style: 'thin', color: { argb: WHITE } }, right: { style: 'thin', color: { argb: WHITE } } };
      c += b.span;
    });
    ws.getRow(r).height = 18;
    r++;
  }

  const headerRow = r;
  cols.forEach((col, i) => {
    const cell = ws.getCell(r, i + 1);
    cell.value = col.header;
    cell.font = { size: 10, bold: true, color: { argb: WHITE } };
    cell.fill = solid(INK);
    cell.alignment = { vertical: 'middle', horizontal: col.align || 'left', wrapText: true };
    cell.border = { ...grid, bottom: { style: 'medium', color: { argb: BRAND } } };
  });
  ws.getRow(r).height = 44;
  r++;

  const first = r;
  if (rows.length === 0) {
    ws.mergeCells(r, 1, r, cols.length);
    const cell = ws.getCell(r, 1);
    cell.value = opts.empty;
    cell.font = { italic: true, color: { argb: MUTED } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(r).height = 28;
    return { headerRow, first, last: r, next: r + 2 };
  }

  rows.forEach((row, i) => {
    const fill = opts.rowFill?.(row, i) || null;
    const groupTop = opts.groupStart?.(row, i);
    let lines = 1;
    cols.forEach((col, j) => {
      const cell = ws.getCell(r, j + 1);
      const value = col.value(row);
      cell.value = value ?? null;
      if (col.fmt) cell.numFmt = col.fmt;
      cell.border = groupTop ? { ...grid, top: { style: 'thin', color: { argb: GROUP_LINE } } } : grid;
      const tone = col.tone?.(row);
      if (tone && value !== '' && value !== null) {
        cell.fill = solid(tone.fill);
        cell.font = { size: 10, bold: true, color: { argb: tone.text } };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        return;
      }
      if (fill) cell.fill = solid(fill);
      const font: Partial<Font> = { size: 10, bold: col.bold?.(row) || false, color: { argb: INK } };
      cell.font = col.link && value ? { ...font, color: { argb: LINK }, underline: true } : font;
      cell.alignment = { vertical: 'middle', horizontal: col.align || 'left', wrapText: !!col.wrap, indent: col.indent?.(row) || 0 };
      if (col.wrap && typeof value === 'string') {
        const perLine = Math.max(8, Math.floor(col.width * 1.15));
        lines = Math.max(lines, value.split('\n').reduce((n, part) => n + Math.max(1, Math.ceil(part.length / perLine)), 0));
      }
    });
    ws.getRow(r).height = Math.max(20, lines * 14 + 6);
    r++;
  });
  const last = r - 1;

  if (opts.totalLabel) {
    const counted = opts.totalRows ? rows.filter(opts.totalRows) : rows;
    cols.forEach((col, j) => {
      const cell = ws.getCell(r, j + 1);
      if (j === 0) cell.value = opts.totalLabel;
      if (col.sum) {
        const result = counted.reduce((s, row) => s + (Number(col.value(row)) || 0), 0);
        const letter = ws.getColumn(j + 1).letter;
        cell.value = opts.totalRows ? result : { formula: `SUBTOTAL(109,${letter}${first}:${letter}${last})`, result };
        if (col.fmt) cell.numFmt = col.fmt;
      }
      cell.font = { size: 10, bold: true, color: { argb: BRAND_DARK } };
      cell.fill = solid(BRAND_TINT);
      cell.alignment = { vertical: 'middle', horizontal: j === 0 ? 'left' : col.align || 'left' };
      cell.border = { top: { style: 'medium', color: { argb: BRAND } }, bottom: hair };
    });
    ws.getRow(r).height = 22;
    r++;
  }
  return { headerRow, first, last, next: r + 1 };
}

function finishSheet(ws: Worksheet, headerRow: number, freezeCols: number, filter: { last: number; cols: number } | null) {
  ws.views = [{ state: 'frozen', xSplit: freezeCols, ySplit: headerRow, showGridLines: false }];
  if (filter && filter.last > headerRow) ws.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: filter.last, column: filter.cols } };
  ws.pageSetup = {
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    printTitlesRow: `${headerRow}:${headerRow}`,
  };
  ws.headerFooter.oddFooter = '&L&8Moms Fitness Mojo · &A&R&8Page &P of &N';
}

// ─── Summary ──────────────────────────────────────────────────────────────────────────────────────

function sectionTitle(ws: Worksheet, row: number, c1: number, c2: number, text: string) {
  ws.mergeCells(row, c1, row, c2);
  const cell = ws.getCell(row, c1);
  cell.value = text;
  cell.font = { size: 10, bold: true, color: { argb: WHITE } };
  cell.fill = solid(INK);
  cell.alignment = { vertical: 'middle', indent: 1 };
  ws.getRow(row).height = 22;
}

function miniHeader(ws: Worksheet, row: number, cells: [number, string][], mergeLast?: number) {
  cells.forEach(([c, text]) => {
    const cell = ws.getCell(row, c);
    cell.value = text;
    cell.font = { size: 9, bold: true, color: { argb: MUTED } };
    cell.border = { bottom: { style: 'thin', color: { argb: GROUP_LINE } } };
  });
  if (mergeLast) {
    const lastCol = cells[cells.length - 1][0];
    ws.mergeCells(row, lastCol, row, mergeLast);
  }
}

function line(ws: Worksheet, row: number, cells: [number, CellValue, string?][], opts: { color?: string; bold?: boolean } = {}) {
  cells.forEach(([c, value, fmt]) => {
    const cell = ws.getCell(row, c);
    cell.value = value;
    if (fmt) cell.numFmt = fmt;
    cell.font = { size: 10, bold: opts.bold, color: { argb: opts.color || INK } };
    cell.border = { bottom: hair };
    cell.alignment = { vertical: 'middle' };
  });
  ws.getRow(row).height = 19;
}

function kpi(ws: Worksheet, row: number, col: number, label: string, value: number, fmt: string, caption: string, tone: Tone) {
  const parts: [number, CellValue, Partial<Font>][] = [
    [row, label.toUpperCase(), { size: 9, bold: true, color: { argb: tone.text } }],
    [row + 1, value, { size: 22, bold: true, color: { argb: tone.text } }],
    [row + 2, caption, { size: 9, color: { argb: tone.text } }],
  ];
  parts.forEach(([r, v, font]) => {
    ws.mergeCells(r, col, r, col + 1);
    const cell = ws.getCell(r, col);
    cell.value = v;
    cell.font = font;
    cell.fill = solid(tone.fill);
    cell.numFmt = r === row + 1 ? fmt : '@';
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: r === row + 2 };
    cell.border = { left: { style: 'thick', color: { argb: tone.text } }, right: { style: 'medium', color: { argb: WHITE } } };
  });
  ws.getRow(row).height = 18;
  ws.getRow(row + 1).height = 34;
  ws.getRow(row + 2).height = 28;
}

function summarySheet(wb: Workbook, report: RsvpReport) {
  const { event, totals: t, generatedAt } = report;
  const ws = wb.addWorksheet('Summary', { properties: { tabColor: { argb: BRAND } }, views: [{ showGridLines: false }] });
  [2, 22, 10, 9, 18, 26, 14, 16, 16].forEach((w, i) => (ws.getColumn(i + 1).width = w));

  const head: [string, Partial<Font>, number][] = [
    ['MOMS FITNESS MOJO  ·  RSVP & PAYMENTS REPORT', { size: 9, bold: true, color: { argb: 'FFFFE4D9' } }, 20],
    [event.title, { size: 20, bold: true, color: { argb: WHITE } }, 36],
    [
      [event.date?.toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }), event.location]
        .filter(Boolean)
        .join('  ·  '),
      { size: 11, color: { argb: WHITE } },
      22,
    ],
  ];
  head.forEach(([text, font, height], i) => {
    ws.mergeCells(i + 1, 2, i + 1, 9);
    const cell = ws.getCell(i + 1, 2);
    cell.value = text;
    cell.font = font;
    cell.fill = solid(BRAND);
    cell.alignment = { vertical: 'middle', indent: 1 };
    ws.getRow(i + 1).height = height;
  });
  ws.mergeCells(4, 2, 4, 9);
  const note = ws.getCell(4, 2);
  note.value = `Exported ${generatedAt.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}. Amounts in USD. "Due" and "paid" are ticket + event support; checkout processing fees and actual Stripe fees are separate. Refunds follow event policy.`;
  note.font = { size: 9, italic: true, color: { argb: BRAND_DARK } };
  note.fill = solid(BRAND_SOFT);
  note.alignment = { vertical: 'middle', indent: 1, wrapText: true };
  ws.getRow(4).height = 30;

  const kids = t.peopleGoing - t.byAge.adult;
  const followUp = t.byPayment.Unpaid + t.byPayment['Partly paid'] + t.byPayment['Awaiting Zelle'];
  const refundCount = report.refunds.filter((r) => r.dueCents > 0).length;
  kpi(ws, 6, 2, 'Families booked', t.families, COUNT, `${t.memberFamilies} by MFM members · ${t.guestFamilies} guest bookings`, TONES.brand);
  kpi(ws, 6, 4, 'People going', t.peopleGoing, COUNT, `${t.byAge.adult} adults · ${kids} kids${t.waitlisted ? ` · ${t.waitlisted} waitlisted` : ''}`, TONES.blue);
  kpi(ws, 6, 6, 'Collected', dollars(t.collectedCents), MONEY, `of ${usd(t.dueCents)} due (ticket + event support)`, TONES.green);
  kpi(ws, 6, 8, 'Outstanding', dollars(t.outstandingCents), MONEY, followUp ? `${followUp} ${followUp === 1 ? 'family' : 'families'} to follow up` : 'Nothing left to collect', t.outstandingCents > 0 ? TONES.red : TONES.green);
  kpi(ws, 10, 2, 'Guests to onboard', t.guestFamilies, COUNT, `${t.guestPeople} people booked without an MFM account`, TONES.teal);
  kpi(ws, 10, 4, 'Total charged', dollars(t.chargedCents), MONEY, `incl. ${usd(t.cardFeeCents)} processing fees charged`, TONES.violet);
  kpi(ws, 10, 6, 'Refunds due', dollars(t.refundDueCents), MONEY, refundCount ? `${refundCount} cancelled ${refundCount === 1 ? 'booking' : 'bookings'} to refund` : 'No refunds waiting', t.refundDueCents > 0 ? TONES.amber : TONES.gray);
  kpi(ws, 10, 8, 'Already refunded', dollars(t.refundedCents), MONEY, 'Ticket + event support returned', TONES.gray);

  // Left column: who is coming
  let left = 14;
  sectionTitle(ws, left++, 2, 5, "WHO'S COMING (people going)");
  miniHeader(ws, left++, [[2, 'Age group'], [3, 'People'], [4, 'Share'], [5, '']]);
  AGE_BANDS.forEach((band) => {
    const n = t.byAge[band];
    line(ws, left, [[2, SHORT_AGE[band]], [3, n, COUNT], [4, share(n, t.peopleGoing), PERCENT], [5, bar(share(n, t.peopleGoing))]]);
    ws.getCell(left, 5).font = { color: { argb: AGE_TONE[band].text } };
    left++;
  });
  line(ws, left++, [[2, 'Total'], [3, t.peopleGoing, COUNT], [4, ''], [5, '']], { bold: true });
  left++;

  sectionTitle(ws, left++, 2, 5, 'BY ROLE IN THE FAMILY');
  miniHeader(ws, left++, [[2, 'Role'], [3, 'People'], [4, 'Share'], [5, '']]);
  ROLES.forEach((role) => {
    const n = t.byRole[role];
    line(ws, left, [[2, role], [3, n, COUNT], [4, share(n, t.peopleGoing), PERCENT], [5, bar(share(n, t.peopleGoing))]]);
    ws.getCell(left, 5).font = { color: { argb: BRAND } };
    left++;
  });
  left++;

  sectionTitle(ws, left++, 2, 5, 'BOOKED BY');
  miniHeader(ws, left++, [[2, 'Booker'], [3, 'Families'], [4, 'People'], [5, '']]);
  const bookedBy: [string, number, number, Tone][] = [
    ['MFM member', t.memberFamilies, t.memberPeople, TONES.green],
    ['Guest (no account)', t.guestFamilies, t.guestPeople, TONES.teal],
  ];
  bookedBy.forEach(([label, families, n, tone]) => {
    line(ws, left, [[2, label], [3, families, COUNT], [4, n, COUNT], [5, bar(share(n, t.peopleGoing))]]);
    ws.getCell(left, 2).font = { size: 10, bold: true, color: { argb: tone.text } };
    ws.getCell(left, 5).font = { color: { argb: tone.text } };
    left++;
  });

  // Right column: money, payment status, prices
  let right = 14;
  sectionTitle(ws, right++, 6, 9, 'MONEY');
  miniHeader(ws, right++, [[6, 'Item'], [7, 'Amount'], [8, 'What it means']], 9);
  const money: [string, number | null, string, string?][] = [
    ['Tickets', t.ticketCents, 'Tickets for everyone going'],
    ['Event support', t.supportCents, `$${(event.supportCents / 100).toFixed(2)} ${event.supportMode}`],
    ['Total due', t.dueCents, 'Ticket + event support'],
    ['Collected', t.collectedCents, 'Confirmed ticket + support at purchase', TONES.green.text],
    ['Outstanding', t.outstandingCents, 'Still to collect', t.outstandingCents > 0 ? TONES.red.text : undefined],
    ['Total charged', t.chargedCents, 'What families paid, incl. card fees'],
    ['Processing fees charged', t.cardFeeCents, 'Customer checkout fees; actual Stripe fees may differ'],
    ['Actual Stripe fees', report.stripeAccounting.verified ? report.stripeAccounting.actualFeeCents : null, `${report.stripeAccounting.verified}/${report.stripeAccounting.total} verified; others pending/review`],
    ['Stripe net before refunds', report.stripeAccounting.verified ? report.stripeAccounting.netCents : null, 'Verified payments only; payout timing/adjustments may differ'],
    ['Fee difference', report.stripeAccounting.verified ? report.stripeAccounting.feeDifferenceCents : null, 'Fee charged less actual Stripe fee; verified payments only'],
    ['Refunds due', t.refundDueCents, 'Cancelled bookings to refund', t.refundDueCents > 0 ? TONES.amber.text : undefined],
    ['Already refunded', t.refundedCents, 'Returned to families'],
  ];
  money.forEach(([label, cents, meaning, color]) => {
    line(ws, right, [[6, label], [7, cents === null ? null : dollars(cents), MONEY], [8, meaning], [9, '']], { color, bold: !!color || label === 'Total due' });
    ws.mergeCells(right, 8, right, 9);
    ws.getCell(right, 8).font = { size: 9, color: { argb: MUTED } };
    right++;
  });
  right++;

  sectionTitle(ws, right++, 6, 9, 'PAYMENT STATUS (families)');
  miniHeader(ws, right++, [[6, 'Status'], [7, 'Families'], [8, '']], 9);
  const statuses: FamilyPayment[] = [...FAMILY_PAYMENTS, 'Waitlisted', 'Cancelled'];
  const statusTotal = statuses.reduce((s, k) => s + t.byPayment[k], 0);
  statuses
    .filter((k) => FAMILY_PAYMENTS.includes(k) || t.byPayment[k] > 0)
    .forEach((k) => {
      line(ws, right, [[6, k], [7, t.byPayment[k], COUNT], [8, bar(share(t.byPayment[k], statusTotal))], [9, '']]);
      ws.mergeCells(right, 8, right, 9);
      const tone = PAYMENT_TONE[k] || TONES.gray;
      ws.getCell(right, 6).fill = solid(tone.fill);
      ws.getCell(right, 6).font = { size: 10, bold: true, color: { argb: tone.text } };
      ws.getCell(right, 8).font = { color: { argb: tone.text } };
      right++;
    });
  right++;

  sectionTitle(ws, right++, 6, 9, 'TICKET PRICES');
  if (event.prices.length) {
    miniHeader(ws, right++, [[6, 'Age group'], [7, 'Ticket'], [8, '']], 9);
    event.prices.forEach((p) => {
      line(ws, right, [[6, p.label], [7, dollars(p.cents), MONEY], [8, ''], [9, '']]);
      ws.mergeCells(right, 8, right, 9);
      right++;
    });
  }
  line(ws, right, [[6, 'Event support'], [7, dollars(event.supportCents), MONEY], [8, event.supportMode], [9, '']]);
  ws.mergeCells(right, 8, right, 9);
  right++;
  line(ws, right, [[6, 'Payment method'], [7, event.paymentMethod], [8, ''], [9, '']]);
  ws.mergeCells(right, 7, right, 9);
  right++;

  // Guide
  let row = Math.max(left, right) + 1;
  sectionTitle(ws, row++, 2, 9, "WHAT'S IN THIS WORKBOOK");
  const guide: [string, string][] = [
    ['Attendees', 'Everyone once: the primary\'s row heads the family (MFM member or not, and for how long), and the people they added are always listed under it with ├─ / └─. Pick Yes in "Checked in" at the door.'],
    ['Families', 'One row per booking: the primary\'s membership and how long, contact, who is coming by age, what was due, paid and charged, refunds, and the next step.'],
    ['Payments', 'Every payment that moved money, with the reference to search for in Stripe.'],
    ['Refunds', 'Cancelled bookings: what to refund (ticket + event support, never the card fee) and how, with each person listed under the booking.'],
    ['Tip', 'Every table has filters. The orange totals row adds up only the rows you filter to.'],
  ];
  guide.forEach(([tab, text]) => {
    ws.getCell(row, 2).value = tab;
    ws.getCell(row, 2).font = { size: 10, bold: true, color: { argb: BRAND_DARK } };
    ws.getCell(row, 2).alignment = { vertical: 'top' };
    ws.mergeCells(row, 3, row, 9);
    ws.getCell(row, 3).value = text;
    ws.getCell(row, 3).font = { size: 10, color: { argb: INK } };
    ws.getCell(row, 3).alignment = { vertical: 'top', wrapText: true };
    ws.getRow(row).height = 30;
    row++;
  });

  ws.pageSetup = { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } };
}

// ─── Families ─────────────────────────────────────────────────────────────────────────────────────

/** The people the primary added (the primary is the row itself), one per line with tree connectors */
const addedPeople = (f: FamilyRow) =>
  f.people
    .slice(1)
    .map((p, i, list) => `${branch(i === list.length - 1)}${p.name} · ${p.role}, ${SHORT_AGE[p.ageBand]}${p.going ? '' : ` (${p.rsvp.toLowerCase()})`}`)
    .join('\n');
const mfmLabel = (f: FamilyRow) => (f.mfmMember === 'No' && !f.isMember ? 'No (guest)' : f.mfmMember);
const mfmTone = (f: FamilyRow) => MFM_TONE[f.mfmMember];

function familiesSheet(wb: Workbook, report: RsvpReport) {
  const ws = wb.addWorksheet('Families', { properties: { tabColor: { argb: TONES.blue.text } } });
  const cols: Column<FamilyRow>[] = [
    { header: 'Family (primary)', width: 24, value: (f) => f.name, bold: () => true },
    { header: 'MFM member?', width: 12, value: mfmLabel, tone: mfmTone },
    { header: 'Member since', width: 13, value: (f) => local(f.memberSince), fmt: DATE },
    { header: 'Member for', width: 12, value: (f) => f.memberFor },
    { header: 'Onboarding', width: 24, value: (f) => f.onboarding, tone: (f) => onboardingTone(f.onboarding) },
    { header: 'Email', width: 28, value: (f) => mailto(f.email), link: true },
    { header: 'Phone', width: 16, value: (f) => f.phone },
    { header: 'Going', width: 8, value: (f) => f.going, fmt: COUNT, align: 'center', bold: () => true, sum: true },
    ...AGE_BANDS.map<Column<FamilyRow>>((band) => ({
      header: AGE_PLURAL[band],
      width: band === '3-5' || band === '0-2' ? 11 : 9,
      value: (f) => f.byAge[band],
      fmt: COUNT,
      align: 'center',
      sum: true,
    })),
    { header: 'Added to this booking', width: 40, value: addedPeople, wrap: true },
    { header: 'Payment', width: 14, value: (f) => f.payment, tone: (f) => PAYMENT_TONE[f.payment] || null },
    { header: 'Due', width: 11, value: (f) => dollars(f.dueCents), fmt: MONEY, align: 'right', sum: true },
    { header: 'Paid', width: 11, value: (f) => dollars(f.paidCents), fmt: MONEY, align: 'right', sum: true },
    { header: 'Outstanding', width: 12, value: (f) => dollars(f.outstandingCents), fmt: MONEY, align: 'right', bold: (f) => f.outstandingCents > 0, sum: true },
    { header: 'Processing fee charged', width: 14, value: (f) => dollars(f.cardFeeCents), fmt: MONEY, align: 'right', sum: true },
    { header: 'Total charged', width: 13, value: (f) => dollars(f.chargedCents), fmt: MONEY, align: 'right', sum: true },
    { header: 'Paid via', width: 15, value: (f) => f.paidVia, wrap: true },
    { header: 'Paid on', width: 12, value: (f) => local(f.paidOn), fmt: DATE },
    { header: 'Refund due', width: 11, value: (f) => dollars(f.refundDueCents), fmt: MONEY, align: 'right', bold: (f) => f.refundDueCents > 0, sum: true },
    { header: 'Refunded', width: 11, value: (f) => dollars(f.refundedCents), fmt: MONEY, align: 'right', sum: true },
    { header: 'Next step', width: 24, value: (f) => f.action, tone: (f) => (f.action ? actionTone(f.action) : null) },
    { header: 'Booked on', width: 12, value: (f) => local(f.bookedOn), fmt: DATE },
    { header: 'Payment reference (Stripe)', width: 30, value: (f) => f.reference, wrap: true },
  ];
  banner(
    ws,
    cols.length,
    `Families · ${report.event.title}`,
    'One row per booking, named after the primary. "MFM member?" and "Member for" are about the primary; guests booked without an account. Money columns are ticket + event support unless they say card fee or charged.'
  );
  const t = table(ws, 3, cols, report.families, {
    bands: [
      { label: 'PRIMARY & MFM MEMBERSHIP', span: 5, tone: TONES.brand },
      { label: 'CONTACT', span: 2, tone: TONES.gray },
      { label: "WHO'S COMING", span: 7, tone: TONES.blue },
      { label: 'TICKET + EVENT SUPPORT', span: 4, tone: TONES.green },
      { label: 'WHAT WAS CHARGED', span: 4, tone: TONES.violet },
      { label: 'REFUNDS', span: 2, tone: TONES.amber },
      { label: 'FOLLOW-UP', span: 3, tone: TONES.gray },
    ],
    empty: 'No bookings yet.',
    totalLabel: 'Totals (visible rows)',
    rowFill: (f, i) => (f.cancelled ? TONES.gray.fill : i % 2 ? BRAND_SOFT : null),
  });
  finishSheet(ws, t.headerRow, 1, { last: t.last, cols: cols.length });
}

// ─── Attendees ────────────────────────────────────────────────────────────────────────────────────

interface AttendeeRow {
  family: FamilyRow;
  person: PersonRow;
  /** The family's first person (the primary): heads the family, shown once */
  head: boolean;
  last: boolean;
}

/**
 * One row per person, each person once. The primary's row heads the family and carries the
 * membership (MFM member or not, since when, for how long) and contact; the people they added sit
 * under it with tree connectors, always visible (no grouping to expand).
 */
function attendeesSheet(wb: Workbook, report: RsvpReport) {
  const ws = wb.addWorksheet('Attendees', {
    properties: { tabColor: { argb: TONES.green.text } },
  });
  const rows: AttendeeRow[] = report.families
    .filter((f) => f.people.length > 0)
    .flatMap((family) => family.people.map((person, i) => ({ family, person, head: i === 0, last: i === family.people.length - 1 })));
  const paid = (p: PersonRow) => (p.going && (p.payment === 'Paid' || p.payment === 'Free') ? p.totalCents : 0);
  const owed = (p: PersonRow) => (p.going && (p.payment === 'Unpaid' || p.payment === 'Awaiting Zelle') ? p.totalCents : 0);
  /** Membership belongs to the booker: shown on the primary's row only */
  const booker = (r: AttendeeRow) => r.head && r.person.role === 'Primary';
  const cols: Column<AttendeeRow>[] = [
    {
      header: 'Family / person',
      width: 38,
      value: (r) => treeName(r.person.name, `${r.person.role} · ${r.person.ageGroup}`, r.head, r.last),
    },
    { header: 'Role', width: 15, value: (r) => r.person.role, bold: (r) => r.head },
    { header: 'MFM member?', width: 12, value: (r) => (booker(r) ? mfmLabel(r.family) : ''), tone: (r) => (booker(r) ? mfmTone(r.family) : null) },
    { header: 'Member since', width: 13, value: (r) => (booker(r) ? local(r.family.memberSince) : ''), fmt: DATE },
    { header: 'Member for', width: 12, value: (r) => (booker(r) ? r.family.memberFor : '') },
    { header: 'Age group', width: 17, value: (r) => r.person.ageGroup, tone: (r) => AGE_TONE[r.person.ageBand] },
    { header: 'RSVP', width: 11, value: (r) => r.person.rsvp, tone: (r) => (r.person.going ? null : TONES.violet) },
    { header: 'Payment', width: 14, value: (r) => r.person.payment, tone: (r) => PAYMENT_TONE[r.person.payment] || null },
    { header: 'Price basis', width: 24, value: (r) => r.person.pricingBasis || 'Unknown', wrap: true },
    { header: 'Ticket', width: 10, value: (r) => dollars(r.person.ticketCents), fmt: MONEY, align: 'right', sum: true },
    { header: 'Event support', width: 13, value: (r) => dollars(r.person.supportCents), fmt: MONEY, align: 'right', sum: true },
    { header: 'Total due', width: 11, value: (r) => dollars(r.person.totalCents), fmt: MONEY, align: 'right', bold: () => true, sum: true },
    { header: 'Paid', width: 11, value: (r) => dollars(paid(r.person)), fmt: MONEY, align: 'right', sum: true },
    { header: 'Outstanding', width: 12, value: (r) => dollars(owed(r.person)), fmt: MONEY, align: 'right', bold: (r) => owed(r.person) > 0, sum: true },
    { header: 'Paid via', width: 18, value: (r) => r.person.paidVia, wrap: true },
    { header: 'Paid on', width: 12, value: (r) => local(r.person.paidOn), fmt: DATE },
    { header: 'Email', width: 26, value: (r) => (r.head ? mailto(r.family.email) : ''), link: true },
    { header: 'Phone', width: 15, value: (r) => (r.head ? r.family.phone : '') },
    { header: 'Checked in', width: 11, value: () => '', align: 'center' },
    { header: 'Notes', width: 28, value: () => '' },
  ];
  banner(
    ws,
    cols.length,
    `Attendees · ${report.event.title}`,
    'Everyone once. The primary\'s row heads the family with their MFM membership and how long; the people they added are listed under it (├─ / └─). Money is ticket + event support.'
  );
  const t = table(ws, 3, cols, rows, {
    bands: [
      { label: 'WHO', span: 2, tone: TONES.brand },
      { label: 'MFM MEMBERSHIP (primary)', span: 3, tone: TONES.green },
      { label: 'DETAILS', span: 2, tone: TONES.blue },
      { label: 'MONEY (ticket + event support)', span: 9, tone: TONES.violet },
      { label: 'CONTACT', span: 2, tone: TONES.gray },
      { label: 'AT THE EVENT', span: 2, tone: TONES.amber },
    ],
    empty: 'No one has RSVP\'d yet.',
    totalLabel: 'Total',
    rowFill: (r) => (r.head ? BRAND_SOFT : null),
    groupStart: (r, i) => r.head && i > 0,
  });
  if (rows.length) {
    const checkCol = cols.findIndex((c) => c.header === 'Checked in') + 1;
    const letter = ws.getColumn(checkCol).letter;
    for (let r = t.first; r <= t.last; r++) {
      ws.getCell(r, checkCol).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Yes,No"'], showErrorMessage: true, errorTitle: 'Checked in', error: 'Pick Yes or No.' };
    }
    ws.addConditionalFormatting({
      ref: `${letter}${t.first}:${letter}${t.last}`,
      rules: [
        { type: 'cellIs', operator: 'equal', formulae: ['"Yes"'], priority: 1, style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: TONES.green.fill } }, font: { bold: true, color: { argb: TONES.green.text } } } },
        { type: 'cellIs', operator: 'equal', formulae: ['"No"'], priority: 2, style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: TONES.red.fill } }, font: { bold: true, color: { argb: TONES.red.text } } } },
      ],
    });
    // The totals row counts the people visible after filtering (every person has a role)
    ws.getCell(t.last + 1, 2).value = { formula: `SUBTOTAL(103,B${t.first}:B${t.last})&" people"`, result: `${rows.length} people` };
  }
  finishSheet(ws, t.headerRow, 1, { last: t.last, cols: cols.length });
}

// ─── Payments ─────────────────────────────────────────────────────────────────────────────────────

function paymentsSheet(wb: Workbook, report: RsvpReport) {
  const ws = wb.addWorksheet('Payments', { properties: { tabColor: { argb: TONES.violet.text } } });
  const cols: Column<PaymentRow>[] = [
    { header: 'Date', width: 12, value: (p) => local(p.date), fmt: DATE },
    { header: 'Family', width: 24, value: (p) => p.family, bold: () => true },
    { header: 'Membership', width: 18, value: (p) => p.membership, tone: (p) => membershipTone(p.membership) },
    { header: 'Method', width: 18, value: (p) => p.method },
    { header: 'Status', width: 22, value: (p) => p.status, tone: (p) => statusTone(p.status) },
    { header: 'People covered', width: 36, value: (p) => p.people, wrap: true },
    { header: 'People', width: 8, value: (p) => p.count, fmt: COUNT, align: 'center', sum: true },
    { header: 'Ticket', width: 11, value: (p) => dollars(p.ticketCents), fmt: MONEY, align: 'right', sum: true },
    { header: 'Event support', width: 13, value: (p) => dollars(p.supportCents), fmt: MONEY, align: 'right', sum: true },
    { header: 'Processing fee charged', width: 14, value: (p) => dollars(p.feeCents), fmt: MONEY, align: 'right', sum: true },
    { header: 'Charged', width: 11, value: (p) => dollars(p.chargedCents), fmt: MONEY, align: 'right', bold: () => true, sum: true },
    { header: 'Actual Stripe fee', width: 16, value: (p) => p.actualStripeFeeCents == null ? null : dollars(p.actualStripeFeeCents), fmt: MONEY, align: 'right', sum: true },
    { header: 'Stripe net before refunds', width: 20, value: (p) => p.stripeNetCents == null ? null : dollars(p.stripeNetCents), fmt: MONEY, align: 'right', sum: true },
    { header: 'Stripe fee status', width: 17, value: (p) => p.stripeFeeState || 'Pending' },
    { header: 'Stripe method', width: 15, value: (p) => p.stripeMethod || '' },
    { header: 'Refunded', width: 11, value: (p) => dollars(p.refundedCents), fmt: MONEY, align: 'right', sum: true },
    { header: 'Refund due', width: 11, value: (p) => dollars(p.refundDueCents), fmt: MONEY, align: 'right', bold: (p) => p.refundDueCents > 0, sum: true },
    { header: 'Reference (search in Stripe)', width: 32, value: (p) => p.reference },
  ];
  banner(ws, cols.length, `Payments · ${report.event.title}`, 'Payments that moved money. Processing fee charged is the checkout fee. Actual Stripe fee/net are blank until verified; totals include verified rows only. Net is before refunds/payout adjustments.');
  const t = table(ws, 3, cols, report.payments, {
    empty: 'No payments yet.',
    totalLabel: 'Totals (visible rows)',
    rowFill: (_, i) => (i % 2 ? BRAND_SOFT : null),
  });
  finishSheet(ws, t.headerRow, 2, { last: t.last, cols: cols.length });
}

// ─── Refunds ──────────────────────────────────────────────────────────────────────────────────────

type RefundPerson = RefundRow['people'][number];
/** The primary's line heads the booking (with the booking's status and totals); others are listed under it. */
type RefundLine = { kind: 'head'; r: RefundRow; p?: RefundPerson } | { kind: 'person'; r: RefundRow; p: RefundPerson; last: boolean };

function refundsSheet(wb: Workbook, report: RsvpReport) {
  const ws = wb.addWorksheet('Refunds', { properties: { tabColor: { argb: TONES.amber.text } } });
  const rows: RefundLine[] = report.refunds.flatMap((r) => {
    const headIndex = Math.max(0, r.people.findIndex((p) => p.name === r.family));
    const others = r.people.filter((_, i) => i !== headIndex);
    return [
      { kind: 'head' as const, r, p: r.people[headIndex] },
      ...others.map((p, i) => ({ kind: 'person' as const, r, p, last: i === others.length - 1 })),
    ];
  });
  const head = (fn: (r: RefundRow) => CellValue) => (l: RefundLine) => (l.kind === 'head' ? fn(l.r) : '');
  /** Older payments did not store support per person: the booking's support goes on the head row */
  const support = (l: RefundLine): CellValue => {
    if (l.kind === 'person') return l.p.supportCents === null ? '' : dollars(l.p.supportCents);
    return l.p && l.p.supportCents !== null ? dollars(l.p.supportCents) : dollars(l.r.supportCents);
  };
  const cols: Column<RefundLine>[] = [
    {
      header: 'Family / person',
      width: 34,
      value: (l) =>
        l.kind === 'head' ? treeName(l.p?.name || l.r.family, l.p?.ageGroup || '', true) : treeName(l.p.name, l.p.ageGroup, false, l.last),
    },
    { header: 'Booked as', width: 18, value: head((r) => r.membership), tone: (l) => (l.kind === 'head' ? membershipTone(l.r.membership) : null) },
    { header: 'Paid by', width: 15, value: head((r) => r.method) },
    { header: 'Cancelled on', width: 13, value: head((r) => local(r.cancelledOn)), fmt: DATE },
    { header: 'Refund status', width: 18, value: head((r) => r.status), tone: (l) => (l.kind === 'head' ? (l.r.dueCents > 0 ? TONES.amber : l.r.refundedCents > 0 ? TONES.green : TONES.gray) : null) },
    { header: 'Ticket', width: 11, value: (l) => dollars(l.p ? l.p.ticketCents : l.r.ticketCents), fmt: MONEY, align: 'right', sum: true },
    { header: 'Event support', width: 13, value: support, fmt: MONEY, align: 'right', sum: true },
    { header: 'Processing fee excluded', width: 14, value: head((r) => dollars(r.feeCents)), fmt: MONEY, align: 'right', sum: true },
    { header: 'Refund due (booking)', width: 13, value: head((r) => dollars(r.dueCents)), fmt: MONEY, align: 'right', bold: () => true, sum: true },
    { header: 'Refunded (booking)', width: 13, value: head((r) => dollars(r.refundedCents)), fmt: MONEY, align: 'right', sum: true },
    { header: 'Email', width: 26, value: head((r) => mailto(r.email)), link: true },
    { header: 'Phone', width: 15, value: head((r) => r.phone) },
    { header: 'Refund reference (search in Stripe)', width: 32, value: head((r) => r.reference) },
  ];
  banner(
    ws,
    cols.length,
    `Refunds · ${report.event.title}`,
    'Refund = ticket + event support; the card fee stays with Stripe. Card payments: refund in Stripe (search the reference). Zelle: send it back by Zelle. Then press "Mark refunded" in Admin → Bookings & Refunds.'
  );
  const t = table(ws, 3, cols, rows, {
    empty: 'No cancelled bookings. Nothing to refund.',
    totalLabel: 'Totals (visible rows)',
    rowFill: (l) => (l.kind === 'head' ? BRAND_SOFT : null),
    groupStart: (l, i) => l.kind === 'head' && i > 0,
  });
  finishSheet(ws, t.headerRow, 1, null);
}

/** The full report workbook. Write it with `await workbook.xlsx.writeBuffer()`. */
export function createRsvpWorkbook(report: RsvpReport): Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Moms Fitness Mojo';
  wb.created = report.generatedAt;
  wb.title = `${report.event.title} – RSVP report`;
  wb.calcProperties.fullCalcOnLoad = true;
  attendeesSheet(wb, report);
  summarySheet(wb, report);
  familiesSheet(wb, report);
  paymentsSheet(wb, report);
  refundsSheet(wb, report);
  return wb;
}

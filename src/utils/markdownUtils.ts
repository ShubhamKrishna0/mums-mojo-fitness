/**
 * Markdown utilities for normalizing, cleaning, and formatting event descriptions.
 * Handles ChatGPT-pasted markdown artifacts, unicode bullets, unclosed asterisks,
 * and irregular paragraph spacing.
 */

/**
 * Normalizes and sanitizes event description text so it renders cleanly in CommonMark.
 * 
 * Fixes common issues with user/AI generated descriptions:
 * 1. Autocloses unclosed bold (**) and italic (*) markers on individual lines
 * 2. Converts unicode bullets (•, ◦, ▪, ●, ■) to standard Markdown list items (- )
 * 3. Ensures proper blank-line spacing before and after lists
 * 4. Collapses excessive vertical whitespace (3+ blank lines -> 1 blank line)
 * 5. Cleans up trailing whitespace on lines
 */
export function sanitizeEventDescription(raw?: string | null): string {
  if (!raw) return '';
  const normalized = String(raw).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');
  const processedLines: string[] = [];

  let inList = false;

  for (let i = 0; i < rawLines.length; i++) {
    let line = rawLines[i].trimEnd();

    // 1. Fix unclosed bold markers on a single line: e.g. "🥂 **BAR: Cash Bar" -> "🥂 **BAR: Cash Bar**"
    const boldMatches = line.match(/\*\*/g);
    if (boldMatches && boldMatches.length % 2 !== 0) {
      line = line + '**';
    }

    // Fix unclosed single-asterisk italic if line has an odd number of * that aren't parts of **
    const strippedBold = line.replace(/\*\*/g, '');
    const italicMatches = strippedBold.match(/\*/g);
    if (italicMatches && italicMatches.length % 2 !== 0 && !line.startsWith('* ') && !line.startsWith(' * ')) {
      line = line + '*';
    }

    // 2. Convert unicode bullets (•, ◦, ▪, ●, ■) to standard markdown list items "- "
    const bulletMatch = line.match(/^(\s*)[•◦▪●■]\s*(.*)$/);
    if (bulletMatch) {
      const indent = bulletMatch[1];
      const content = bulletMatch[2];
      line = `${indent}- ${content}`;
    }

    const isListItem = /^\s*[-*+]\s+/.test(line) || /^\s*\d+\.\s+/.test(line);

    // If starting a list after a non-empty, non-list line, insert a blank line for proper Markdown parsing
    if (isListItem && !inList && processedLines.length > 0 && processedLines[processedLines.length - 1].trim() !== '') {
      processedLines.push('');
    }

    // If exiting a list into a regular line, ensure clean separation
    if (!isListItem && inList && line.trim() !== '' && processedLines.length > 0 && processedLines[processedLines.length - 1].trim() !== '') {
      processedLines.push('');
    }

    inList = isListItem;
    processedLines.push(line);
  }

  // Collapse 3 or more blank lines down to maximum 1 blank line (2 newlines)
  return processedLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Strips markdown formatting for preview cards, meta descriptions, and plain text previews.
 */
export function stripMarkdownToPlainText(raw?: string | null): string {
  if (!raw) return '';
  const sanitized = sanitizeEventDescription(raw);
  return sanitized
    .replace(/^#+\s+/gm, '') // headings
    .replace(/(\*\*|__)(.*?)\1/g, '$2') // bold
    .replace(/(\*|_)(.*?)\1/g, '$2') // italic
    .replace(/~~(.*?)~~/g, '$1') // strikethrough
    .replace(/`([^`]+)`/g, '$1') // inline code
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // links [text](url) -> text
    .replace(/^\s*[-*+]\s+/gm, '') // list markers
    .replace(/^\s*\d+\.\s+/gm, '') // ordered list markers
    .replace(/^\s*>\s*/gm, '') // blockquotes
    .replace(/\*{1,2}/g, '') // remove any stray orphan asterisks
    .replace(/\n+/g, ' ') // paragraph breaks to space
    .replace(/\s+/g, ' ')
    .trim();
}

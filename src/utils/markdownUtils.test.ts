import { describe, expect, it } from 'vitest';
import { sanitizeEventDescription, stripMarkdownToPlainText } from './markdownUtils';

describe('sanitizeEventDescription', () => {
  it('returns empty string for null, undefined, or empty text', () => {
    expect(sanitizeEventDescription(null)).toBe('');
    expect(sanitizeEventDescription(undefined)).toBe('');
    expect(sanitizeEventDescription('')).toBe('');
    expect(sanitizeEventDescription('   ')).toBe('');
  });

  it('autocloses unclosed bold asterisks on a line', () => {
    const raw = '🥂 **BAR: Cash Bar\n\n✨ **Your pricing includes:**';
    const result = sanitizeEventDescription(raw);
    expect(result).toBe('🥂 **BAR: Cash Bar**\n\n✨ **Your pricing includes:**');
  });

  it('converts unicode bullets to standard markdown list items with clean spacing', () => {
    const raw = 'Menu options:\n• Appetizers\n• Main Course\n• Dessert';
    const result = sanitizeEventDescription(raw);
    expect(result).toBe('Menu options:\n\n- Appetizers\n- Main Course\n- Dessert');
  });

  it('separates list exit into standard paragraph', () => {
    const raw = 'Menu:\n• Appetizers\n• Dessert\nNext section is here.';
    const result = sanitizeEventDescription(raw);
    expect(result).toBe('Menu:\n\n- Appetizers\n- Dessert\n\nNext section is here.');
  });

  it('collapses excessive vertical whitespace (3+ blank lines)', () => {
    const raw = 'Paragraph 1\n\n\n\n\nParagraph 2';
    const result = sanitizeEventDescription(raw);
    expect(result).toBe('Paragraph 1\n\nParagraph 2');
  });

  it('preserves indented bullets and existing markdown', () => {
    const raw = 'Items:\n  • Sub-item 1\n  • Sub-item 2';
    const result = sanitizeEventDescription(raw);
    expect(result).toBe('Items:\n\n  - Sub-item 1\n  - Sub-item 2');
  });
});

describe('stripMarkdownToPlainText', () => {
  it('strips bold, headers, and bullet markdown tokens', () => {
    const raw = '## Diwali Gala\n\nJoin us for **festive celebration** with:\n- Dancing\n- Dinner';
    expect(stripMarkdownToPlainText(raw)).toBe('Diwali Gala Join us for festive celebration with: Dancing Dinner');
  });

  it('strips bold tokens surrounded by emojis or punctuation', () => {
    const raw = '🪔✨ **ARE YOU READY FOR THE MFM DIWALI GALA — 1980s BOLLYWOOD STYLE?!** ✨🪔 This Diwali';
    expect(stripMarkdownToPlainText(raw)).toBe('🪔✨ ARE YOU READY FOR THE MFM DIWALI GALA — 1980s BOLLYWOOD STYLE?! ✨🪔 This Diwali');
  });

  it('handles null and undefined gracefully', () => {
    expect(stripMarkdownToPlainText(null)).toBe('');
    expect(stripMarkdownToPlainText(undefined)).toBe('');
  });
});

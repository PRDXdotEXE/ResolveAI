import { describe, expect, it } from 'vitest';
import {
  confidencePercent,
  formatRelativeTime,
  previewText,
} from './format';

describe('format helpers', () => {
  it('converts draft confidence into a percentage', () => {
    expect(confidencePercent(0.876)).toBe(88);
    expect(confidencePercent(null)).toBeNull();
    expect(confidencePercent(1.4)).toBe(100);
  });

  it('truncates conversation previews', () => {
    expect(previewText('  hello   world  ')).toBe('hello world');
    expect(previewText('abcdefghijklmnopqrstuvwxyz', 10)).toBe('abcdefghi…');
  });

  it('formats recent timestamps as relative time', () => {
    const now = Date.parse('2026-12-27T12:00:00.000Z');
    expect(formatRelativeTime('2026-12-27T11:59:40.000Z', now)).toBe('just now');
    expect(formatRelativeTime('2026-12-27T11:50:00.000Z', now)).toBe('10m ago');
  });
});

import { describe, expect, it } from 'vitest';
import { initials, summarize, type Reading } from './api';

describe('summary uses measurements rather than arrival order', () => {
  const base = { meterId: 'A', receivedAt: '2026-11-12T19:00:00Z', value: 5 };
  it('finds latest measurement and counts unique meters without changing input', () => {
    const rows: Reading[] = [
      { ...base, id: '1', timestamp: '2026-11-12T10:00:00Z' },
      { ...base, id: '2', meterId: 'B', timestamp: '2026-11-12T12:00:00Z', value: 19 },
      { ...base, id: '3', timestamp: '2026-11-12T11:00:00Z' },
    ];
    expect(summarize(rows)).toEqual({ count: 3, meters: 2, latest: rows[1] });
    expect(rows.map(r => r.id)).toEqual(['1', '2', '3']);
  });
  it('handles an empty database', () => { expect(summarize([])).toEqual({ count: 0, meters: 0, latest: undefined }); });
});
it('creates readable Cyrillic profile initials', () => { expect(initials('Иван Петров')).toBe('ИП'); expect(initials('')).toBe('АС'); });

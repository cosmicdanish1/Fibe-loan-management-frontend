import { describe, expect, it } from 'vitest';
import { buildPool, favouriteQuestion, pickSuggestions, readRecent, recordQuestion, ymd } from '../../../src/service/Utility/KovaAI/lib/kovaSuggestions';

const mem = () => { const m: Record<string, string> = {}; return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; } }; };
const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const MID = new Date(2026, 11, 15); // 15 Dec 2026: neither month end nor month start

describe('Kova quick suggestions', () => {
  it('uses real, current dates and never an invented member number', () => {
    const texts = buildPool(MID).map((s) => s.text);
    expect(texts).toContain(`Cash book of ${ymd(new Date(2026, 11, 14))}`);
    expect(texts.join(' ')).not.toMatch(/\d{9}/);
  });

  it('gives three different lines and only lines the person may use', () => {
    const picks = pickSuggestions({ allowed: ['CASH_BOOK'], now: MID, recent: [], random: seeded() });
    expect(picks).toHaveLength(3);
    expect(new Set(picks).size).toBe(3);
    const pool = buildPool(MID);
    for (const p of picks) {
      const s = pool.find((x) => x.text === p)!;
      expect(!s.needs || s.needs.includes('CASH_BOOK')).toBe(true);
    }
  });

  it('an unrestricted administrator can be offered anything, a person with no rights only help lines', () => {
    const none = pickSuggestions({ allowed: [], now: MID, recent: [], random: seeded(3) });
    const pool = buildPool(MID);
    expect(none.every((p) => !pool.find((x) => x.text === p)!.needs)).toBe(true);
    const seen = new Set<string>();
    for (let i = 1; i < 40; i++) pickSuggestions({ allowed: null, now: MID, recent: [], random: seeded(i) }).forEach((p) => seen.add(p));
    expect(seen.size).toBeGreaterThan(12);
  });

  it('changes from one opening to the next', () => {
    const a = pickSuggestions({ allowed: null, now: MID, recent: [], random: seeded(5) }).join('|');
    const b = pickSuggestions({ allowed: null, now: MID, recent: [], random: seeded(99) }).join('|');
    expect(a).not.toBe(b);
  });

  it('puts month-end and month-start lines forward at the right time only', () => {
    const end = new Date(2026, 11, 29);
    const start = new Date(2026, 11, 3);
    const hits = (now: Date, word: string) => { let n = 0; for (let i = 1; i <= 30; i++) if (pickSuggestions({ allowed: null, now, recent: [], random: seeded(i) }).some((p) => p.includes(word))) n++; return n; };
    expect(hits(end, 'Demand list of DEC')).toBeGreaterThan(10);
    expect(hits(MID, 'Demand list of DEC')).toBe(0);
    expect(hits(start, 'not paid the demand of NOV')).toBeGreaterThan(10);
    expect(hits(MID, 'not paid the demand')).toBe(0);
  });

  it('offers the favourite question first, else the latest, without repeating it', () => {
    expect(favouriteQuestion(['a', 'Cash book of x', 'b', 'cash book of X'])).toBe('cash book of X');
    expect(favouriteQuestion(['a', 'b'])).toBeNull();
    const fav = pickSuggestions({ allowed: null, now: MID, recent: ['Show the defaulter list', 'x', 'show the defaulter list'], random: seeded() });
    expect(fav[0]).toBe('show the defaulter list');
    expect(fav.filter((p) => p.toLowerCase() === 'show the defaulter list')).toHaveLength(1);
    expect(pickSuggestions({ allowed: null, now: MID, recent: ['one', 'two'], random: seeded() })[0]).toBe('two');
  });

  it('remembers questions per person, skips hand-overs and long text, keeps the last 30', () => {
    const st = mem();
    recordQuestion('ann', 'Find member Sharma', st);
    recordQuestion('ann', 'Why did this fail and what should I do? The screen said: x', st);
    recordQuestion('ann', 'y'.repeat(200), st);
    recordQuestion('bob', 'Cash book', st);
    expect(readRecent('ann', st)).toEqual(['Find member Sharma']);
    expect(readRecent('bob', st)).toEqual(['Cash book']);
    for (let i = 0; i < 40; i++) recordQuestion('ann', `q${i}`, st);
    expect(readRecent('ann', st)).toHaveLength(30);
    expect(readRecent('ann', st).at(-1)).toBe('q39');
    expect(readRecent('nobody', { getItem: () => '{bad' })).toEqual([]);
  });
});

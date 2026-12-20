import { describe, it, expect } from 'vitest';
import { resultToCsv, groupChats, rowsToTurns, refusalText, type KovaResult } from '../../../src/service/Utility/KovaAI/lib/kovaApi';

const ok = (rows: Array<Record<string, unknown>>): Extract<KovaResult, { status: 'ok' }> => ({
  status: 'ok', tool: 'member_search', title: 'Members', totalRows: rows.length, truncated: false, args: {},
  columns: [{ key: 'no', label: 'Member no' }, { key: 'name', label: 'Name' }], rows,
});

describe('Kova AI CSV and storage', () => {
  it('writes a header, quotes values and keeps commas and quotes safe', () => {
    const csv = resultToCsv(ok([{ no: '610031521', name: 'Sharma, "Raj"' }]));
    expect(csv).toContain('"Member no","Name"');
    expect(csv).toContain('"610031521","Sharma, ""Raj"""');
  });
  it('never lets a value run as a spreadsheet formula', () => {
    const csv = resultToCsv(ok([{ no: '1', name: '=HYPERLINK("http://x")' }, { no: '2', name: '+1+1' }]));
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(csv).toContain(`"'+1+1"`);
  });
  it('groups chats by day, newest first', () => {
    const now = new Date('2026-12-19T12:00:00');
    const mk = (id: string, iso: string) => ({ id, title: id, createdAt: iso, updatedAt: iso });
    const g = groupChats([mk('a', '2026-12-19T08:00:00'), mk('b', '2026-12-18T20:00:00'), mk('c', '2026-12-14T10:00:00'), mk('d', '2026-11-30T10:00:00'), mk('e', '2026-06-01T10:00:00')], now);
    expect(g.map((x) => x.label)).toEqual(['Today', 'Yesterday', 'Previous 7 days', 'Previous 30 days', 'Older']);
    expect(groupChats([], now)).toEqual([]);
  });
  it('a stored table answer comes back as a note with a button to ask again, never as rows', () => {
    const t = rowsToTurns([
      { id: '1', question: 'ledger of 610031521', replyKind: 'result', tool: 'member_detail_ledger', status: 'ok', replyText: 'Ledger - 38 row(s)', rowCount: 38, createdAt: '2026-12-19T08:00:00Z' },
      { id: '2', question: 'how do I reverse?', replyKind: 'message', tool: null, status: null, replyText: 'Open Reverse Voucher', rowCount: 0, createdAt: '2026-12-19T08:01:00Z' },
    ]);
    expect(t).toHaveLength(4);
    expect(t[1]).toMatchObject({ role: 'kova', message: 'Ledger - 38 row(s)', askAgain: 'ledger of 610031521' });
    expect((t[3] as any).askAgain).toBeUndefined();
    expect((t[1] as any).result).toBeUndefined();
  });
});

import { parseAskWindows, KOVA_ASK_DEFAULT_WINDOWS, setKovaAskHidden, kovaAskHiddenForMe } from '../../../src/service/Utility/KovaAI/lib/kovaPrefs';

describe('Kova AI Ask-button preferences', () => {
  it('uses the default list when the setting is missing or broken', () => {
    expect(parseAskWindows('')).toEqual(KOVA_ASK_DEFAULT_WINDOWS);
    expect(parseAskWindows('not json')).toEqual(KOVA_ASK_DEFAULT_WINDOWS);
    expect(parseAskWindows('{"a":1}')).toEqual(KOVA_ASK_DEFAULT_WINDOWS);
  });
  it('honours an empty list from the administrator (no window shows the button)', () => {
    expect(parseAskWindows('[]')).toEqual([]);
    expect(parseAskWindows('["MEMBER_LEDGER_REPORT",5]')).toEqual(['MEMBER_LEDGER_REPORT']);
  });
  it('remembers that a person hid the button for themselves', () => {
    localStorage.clear();
    setKovaAskHidden('MEMBER_LEDGER_REPORT', true);
    expect(kovaAskHiddenForMe('MEMBER_LEDGER_REPORT')).toBe(true);
    setKovaAskHidden('MEMBER_LEDGER_REPORT', false);
    expect(kovaAskHiddenForMe('MEMBER_LEDGER_REPORT')).toBe(false);
  });
});

describe('server refusals reach the person (ES-1209)', () => {
  it('429 and 503 with a plain sentence are shown, anything else is not', () => {
    const msg = 'The AI model needs about 3.1 GB of memory, more than the 2 GB allowed in the AI settings. Ask your administrator.';
    expect(refusalText({ status: 503, message: msg })).toBe(msg);
    expect(refusalText({ response: { status: 429, data: { message: 'You reached the limit of 30 AI questions per hour. Try again later.' } } })).toMatch(/limit of 30/);
    expect(refusalText({ status: 500, message: 'boom' })).toBeNull();
    expect(refusalText({ status: 503 })).toBeNull();
    expect(refusalText({ status: 503, message: 'x'.repeat(500) })).toBeNull();
    expect(refusalText(undefined)).toBeNull();
  });
});

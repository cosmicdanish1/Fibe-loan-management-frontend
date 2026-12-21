import { describe, it, expect } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import React from 'react';
import { KovaCards, KovaChartView, KovaValueLine } from '../../../src/service/Utility/KovaAI/components/KovaViews';
import { ResultCard } from '../../../src/service/Utility/KovaAI/components/KovaThread';
import { KovaText, parseKovaText } from '../../../src/service/Utility/KovaAI/components/KovaText';

const ok = (over: any = {}): any => ({ status: 'ok', tool: 't', title: 'Title', columns: [{ key: 'a', label: 'A' }], rows: [{ a: 5 }], totalRows: 1, truncated: false, args: {}, ...over });

describe('answer shapes', () => {
  it('cards show label, value and note with their tone', () => {
    const { container } = render(<KovaCards cards={[{ label: 'Income', value: '1,00,000' }, { label: 'Difference', value: '5', tone: 'bad', note: 'assets are lower' }]} />);
    expect(container.querySelectorAll('.kv-stat').length).toBe(2);
    expect(container.querySelector('.kv-stat.kv-bad')?.textContent).toContain('assets are lower');
  });

  it('a bar chart draws one bar per point, coloured by group, with the values', () => {
    const { container } = render(<KovaChartView chart={{ kind: 'bar', title: 'Heads', points: [{ label: 'Interest', value: 100, group: 'Income' }, { label: 'Rent', value: 40, group: 'Expense' }] }} />);
    expect(container.querySelectorAll('.kv-bar-row').length).toBe(2);
    expect(container.textContent).toContain('100');
    expect((container.querySelectorAll('.kv-bar-fill')[0] as HTMLElement).style.width).toBe('100%');
    expect((container.querySelectorAll('.kv-bar-fill')[1] as HTMLElement).style.width).toBe('40%');
  });

  it('a line chart draws one polyline and names the first and last point', () => {
    const { container } = render(<KovaChartView chart={{ kind: 'line', title: 'Balance over time', points: [{ label: '2026-01-01', value: 10 }, { label: '2026-01-02', value: 30 }, { label: '2026-01-03', value: 20 }] }} />);
    expect(container.querySelectorAll('polyline').length).toBe(1);
    expect(container.textContent).toContain('2026-01-01');
    expect(container.textContent).toContain('2026-01-03');
  });

  it('one short row is said as a sentence, not drawn as a table', () => {
    const { container } = render(<ResultCard r={ok({ shape: 'value', columns: [{ key: 'name', label: 'Name' }, { key: 'shares', label: 'Shares' }], rows: [{ name: 'A B', shares: 1500 }] })} />);
    expect(container.querySelector('table')).toBeNull();
    expect(container.querySelector('.kv-value')?.textContent).toContain('Shares 1,500');
  });

  it('a table shows the lead sentence, cards and chart above it', () => {
    const { container } = render(<ResultCard r={ok({ shape: 'table', lead: '2 row(s), total amount 15', cards: [{ label: 'Income', value: '9' }], chart: { kind: 'bar', title: 'C', points: [{ label: 'x', value: 1 }] }, rows: [{ a: 1 }, { a: 2 }], totalRows: 2 })} />);
    expect(container.querySelector('.kv-summary')?.textContent).toBe('2 row(s), total amount 15');
    expect(container.querySelector('.kv-cards')).not.toBeNull();
    expect(container.querySelector('.kv-chart')).not.toBeNull();
    expect(container.querySelector('table')).not.toBeNull();
  });

  it('a comparison colours the change: an expense that went down and an income that went up are good', () => {
    const cols = [{ key: 'side', label: 'Side' }, { key: 'head', label: 'Head' }, { key: 'change', label: 'Change' }];
    const { container } = render(<ResultCard r={ok({ compare: true, shape: 'table', columns: cols, rows: [{ side: 'Income', head: 'I', change: 50 }, { side: 'Expense', head: 'E', change: -40 }, { side: 'Expense', head: 'F', change: 20 }], totalRows: 3 })} />);
    const cells = [...container.querySelectorAll('tbody td:last-child')];
    expect(cells.map((c) => c.className)).toEqual(['kv-chg-good', 'kv-chg-good', 'kv-chg-bad']);
    expect(cells[0]?.textContent).toBe('+50');
  });

  it('value line shows a dash for an empty value', () => {
    const { container } = render(<KovaValueLine columns={[{ key: 'a', label: 'A' }]} row={{ a: '' }} />);
    expect(container.textContent).toContain('-');
  });
});

describe('checklist answers', () => {
  it('parses tick-box lines and lets the person tick them', () => {
    expect(parseKovaText('- [ ] one\n- [x] two').map((b) => b.kind)).toEqual(['check']);
    const { container } = render(<KovaText text={'✅ **Day-End**\n\n- [ ] Open **Day-End**\n- [x] Done already'} />);
    const boxes = container.querySelectorAll('input[type=checkbox]') as NodeListOf<HTMLInputElement>;
    expect(boxes.length).toBe(2);
    expect(boxes[0]?.checked).toBe(false);
    expect(boxes[1]?.checked).toBe(true);
    fireEvent.click(boxes[0]!);
    expect(boxes[0]?.checked).toBe(true);
    expect(container.textContent).not.toContain('[ ]');
    expect(container.querySelector('label strong')?.textContent).toBe('Day-End');
  });
});

import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { KovaText, parseKovaText } from '../../../src/service/Utility/KovaAI/components/KovaText';

describe('KovaText', () => {
  it('turns **bold** into bold text and numbered lines into a list (no raw asterisks)', () => {
    const { container } = render(<KovaText text={'To print:\n\n1. Go to the **Administration** menu.\n2. Click **Find**.'} />);
    expect(container.textContent).not.toContain('**');
    expect(container.querySelectorAll('ol li').length).toBe(2);
    expect(container.querySelector('li strong')?.textContent).toBe('Administration');
  });

  it('keeps emoji and bullet lists', () => {
    const { container } = render(<KovaText text={'✅ Done\n- one\n- two'} />);
    expect(container.textContent).toContain('✅ Done');
    expect(container.querySelectorAll('ul li').length).toBe(2);
  });

  it('never inserts HTML from the answer', () => {
    const { container } = render(<KovaText text={'<img src=x onerror=alert(1)> **ok**'} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img');
  });

  it('finds a mermaid diagram and holds back one that is still streaming', () => {
    expect(parseKovaText('a\n```mermaid\nflowchart TD\nA-->B\n```\nb').map((b) => b.kind)).toEqual(['p', 'diagram', 'p']);
    expect(parseKovaText('a\n```mermaid\nflowchart TD\nA-->').map((b) => b.kind)).toEqual(['p', 'pending-diagram']);
  });
});

import { KovaProof } from '../../../src/service/Utility/KovaAI/components/KovaThread';

describe('KovaProof (where the answer came from)', () => {
  const base = { id: 'k1', role: 'kova' as const, ts: 1 };
  it('a data answer shows report, filters, service and time', () => {
    const turn: any = { ...base, result: { status: 'ok', tool: 'member_list', title: 'Member list', columns: [], rows: [], totalRows: 12, truncated: false, args: { wing: 'A', empty: '' }, source: { service: 'MemberService', method: 'findAll', at: '2027-01-05T10:00:00Z' } } };
    const { container } = render(<KovaProof turn={turn} />);
    expect(container.textContent).toContain('Member list');
    expect(container.textContent).toContain('wing: A');
    expect(container.textContent).not.toContain('empty:');
    expect(container.textContent).toContain('MemberService');
  });
  it('a help answer lists its guides, says so when none was found, and stays silent for an old chat', () => {
    const withGuides: any = { ...base, message: 'x', sources: [{ title: 'Loan Application documentation', heading: 'Sanction' }] };
    expect(render(<KovaProof turn={withGuides} />).container.textContent).toContain('Loan Application documentation');
    const none: any = { ...base, message: 'x', sources: [] };
    expect(render(<KovaProof turn={none} />).container.textContent).toContain('no guide was found');
    const old: any = { ...base, message: 'x' };
    expect(render(<KovaProof turn={old} />).container.textContent).toBe('');
  });
});

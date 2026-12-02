import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import DateInput, { outsideRange } from '../../../src/components/shared/kit/DateInput';
import dayjs from 'dayjs';

describe('DateInput (the one calendar box of the app)', () => {
  it('shows the value as DD-MMM-YYYY in the Ant Design picker, not a native date box', () => {
    const { container } = render(<DateInput id="d1" value="2026-12-02" onChange={() => {}} />);
    expect(container.querySelector('.ant-picker')).not.toBeNull();
    expect(container.querySelector('input[type="date"]')).toBeNull();
    expect((container.querySelector('#d1') as HTMLInputElement).value).toBe('02-Dec-2026');
  });

  it('an empty or invalid value shows an empty box, never "Invalid Date"', () => {
    for (const v of ['', null, undefined, 'garbage']) {
      const { container, unmount } = render(<DateInput id="d2" value={v as any} />);
      expect((container.querySelector('#d2') as HTMLInputElement).value).toBe('');
      unmount();
    }
  });

  it('min and max are a day-level range: the bounds themselves stay selectable', () => {
    const min = '2026-04-01', max = '2027-03-31';
    expect(outsideRange(dayjs('2026-03-31'), min, max)).toBe(true);
    expect(outsideRange(dayjs('2026-04-01'), min, max)).toBe(false);
    expect(outsideRange(dayjs('2027-03-31'), min, max)).toBe(false);
    expect(outsideRange(dayjs('2027-04-01'), min, max)).toBe(true);
    expect(outsideRange(dayjs('2030-01-01'))).toBe(false);
    expect(outsideRange(dayjs('2030-01-01'), 'bad', '')).toBe(false);
  });

  it('a disabled box does not open', () => {
    const { container } = render(<DateInput id="d3" value="2026-12-02" disabled onChange={vi.fn()} />);
    expect(container.querySelector('.ant-picker-disabled')).not.toBeNull();
    expect(screen.queryByText('Dec')).toBeNull();
  });
});

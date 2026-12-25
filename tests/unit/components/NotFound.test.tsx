// Page Not Found on the shared design (ES-1262), with wording meant for users.
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const reportEgg = vi.hoisted(() => vi.fn());
vi.mock('../../../src/utils/eggHunt', () => ({ reportEgg }));

import NotFound from '../../../src/components/NotFound';

describe('NotFound', () => {
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    reportEgg.mockClear();
    log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());
  const show = () => render(<MemoryRouter initialEntries={['/no/such-window']}><NotFound /></MemoryRouter>);

  it('tells the user what to do, with the path for support and no developer hint', () => {
    const { container } = show();
    expect(screen.getByRole('heading', { name: 'Page Not Found' })).toBeInTheDocument();
    expect(screen.getByText('/no/such-window')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/App\.tsx|route/i);
    expect(container.innerHTML).not.toMatch(/(gray|red|slate)-\d/);
  });

  it('still logs the path for developers and reports the egg', () => {
    show();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('/no/such-window'));
    expect(reportEgg).toHaveBeenCalledWith('notfound');
    expect(screen.getByText(/Riddle:/)).toBeInTheDocument();
  });

  it('Close Window closes the window', () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Close Window' }));
    expect(close).toHaveBeenCalledTimes(1);
  });
});

// Quick Search on the shared design (ES-1259): new look, same search behaviour.
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ request: vi.fn(), onShown: null as any }));
vi.mock('react-redux', () => ({ useDispatch: () => vi.fn(), useSelector: (pick: any) => pick({ theme: { interfaceMode: 'light' } }) }));
vi.mock('../../../src/auth/context/AuthContext', () => ({ useAuth: () => ({ user: { username: 'tester', allowedActions: null } }) }));
vi.mock('../../../src/services/api', () => ({ apiService: { request: h.request } }));

import QuickSearch from '../../../src/pages/QuickSearch';

const hide = vi.fn();
const openNewWindow = vi.fn();
const box = () => document.querySelector('.qs-box') as HTMLElement;
const input = () => screen.getByRole('textbox');
const type = (value: string) => fireEvent.change(input(), { target: { value } });
const active = () => document.querySelector('[data-active="true"]') as HTMLElement;

describe('Quick Search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
    h.request.mockResolvedValue({ data: [] });
    (window as any).electronAPI = {
      openNewWindow,
      quickSearch: { hide, ready: vi.fn(), resize: vi.fn(), onShown: (cb: any) => { h.onShown = cb; return () => undefined; } },
    };
    render(<QuickSearch />);
  });

  it('uses the shared colours in all three styles, with no fixed ones', () => {
    expect(box()).toHaveClass('is-panel');
    act(() => h.onShown({ config: { backdrop: 'screen' }, shot: 'data:image/png;base64,AA', mode: 'screen' }));
    expect(box()).toHaveClass('is-screen');
    act(() => h.onShown({ config: { backdrop: 'liquid' }, shot: 'data:image/png;base64,AA', mode: 'screen' }));
    expect(box()).toHaveClass('is-liquid');
    expect(box().innerHTML).not.toMatch(/(slate|zinc|emerald|indigo|amber)-\d/);
  });

  it('finds a window, marks the match, and Enter opens it', () => {
    type('my prof');
    expect(active()).toHaveTextContent('My Profile');
    expect(active().querySelector('mark')).toHaveTextContent(/my/i);
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(openNewWindow).toHaveBeenCalledWith('/my-profile');
    expect(hide).toHaveBeenCalled();
  });

  it('arrow keys move the highlight', () => {
    type('member');
    const first = active().textContent;
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    expect(active().textContent).not.toBe(first);
    fireEvent.keyDown(input(), { key: 'ArrowUp' });
    expect(active()).toHaveTextContent(first!.slice(0, 8));
  });

  it('shows a member from the server with its actions, the first one selected', async () => {
    h.request.mockResolvedValue({ data: [{ memberNo: '900000001', memberName: 'Test Person' }] });
    type('m: test');
    await waitFor(() => expect(active()).toHaveTextContent('Test Person'));
    await act(async () => {}); // let the new row's effects finish (they reset the selected action)
    const acts = document.querySelectorAll('.qs-act');
    expect(acts.length).toBeGreaterThan(1);
    expect(acts[0]).toHaveClass('is-on');
    fireEvent.keyDown(input(), { key: 'ArrowRight' });
    expect(document.querySelectorAll('.qs-act')[1]).toHaveClass('is-on');
  });

  it('works out a sum, and pins with the star', () => {
    type('12*4');
    expect(active()).toHaveTextContent('= 48');
    type('my prof');
    fireEvent.click(active().querySelector('.qs-pin') as HTMLElement);
    expect(active().querySelector('.qs-pin')).toHaveClass('is-pinned');
  });

  it('Esc clears the text first, then closes', () => {
    type('abc');
    fireEvent.keyDown(input(), { key: 'Escape' });
    expect(input()).toHaveValue('');
    expect(hide).not.toHaveBeenCalled();
    fireEvent.keyDown(input(), { key: 'Escape' });
    expect(hide).toHaveBeenCalledTimes(1);
  });
});

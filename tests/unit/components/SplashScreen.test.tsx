import React from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-redux', () => ({ useSelector: (pick: any) => pick({ theme: { interfaceMode: 'light' } }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (s: string) => s }) }));
// Animations off: the still picture. The rules for WHEN the intro leaves are the same for every style.
vi.mock('../../../src/config/motion', () => ({ currentResolved: () => ({ mode: 'off', lite: false, reason: 'chosen' }) }));

import SplashScreen from '../../../src/components/SplashScreen';
import { dashboardMounted, resetStartupGate, trackStartupLoad } from '../../../src/services/startupGate';

const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('SplashScreen: when the intro lets go', () => {
  const proto = HTMLImageElement.prototype as any;
  const originalDecode = proto.decode;

  beforeEach(() => {
    vi.useFakeTimers();
    resetStartupGate();
    proto.decode = () => Promise.resolve();
  });
  afterEach(() => { vi.useRealTimers(); proto.decode = originalDecode; });

  it('stays until the last dashboard card has loaded, then leaves', async () => {
    const onDone = vi.fn();
    render(<SplashScreen onDone={onDone} />);
    const settled = trackStartupLoad('cards');
    dashboardMounted();
    await pass(5000);
    expect(onDone).not.toHaveBeenCalled();
    settled();
    await pass(1000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('never locks the user out when a card does not answer', async () => {
    const onDone = vi.fn();
    render(<SplashScreen onDone={onDone} />);
    trackStartupLoad('hangs');
    dashboardMounted();
    await pass(14000);
    expect(onDone).not.toHaveBeenCalled();
    await pass(2000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('Esc skips, but only once there is a dashboard to show', async () => {
    const onDone = vi.fn();
    render(<SplashScreen onDone={onDone} />);
    trackStartupLoad('cards');
    await pass(100);
    fireEvent.keyDown(window, { key: 'Escape' });
    await pass(1000);
    expect(onDone).not.toHaveBeenCalled(); // nothing behind it yet: that was the white screen
    act(() => dashboardMounted());
    await pass(100);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  dashboardMounted, onStartupChange, releaseStartup, resetStartupGate, startupState, trackStartupLoad,
} from '../../src/services/startupGate';

// The intro may only slide away onto a dashboard that has loaded (no white screen, no half-empty cards).
describe('startupGate', () => {
  beforeEach(resetStartupGate);

  it('is not ready while the dashboard is not on screen, even when no load is pending', () => {
    const settled = trackStartupLoad('cards');
    settled();
    expect(startupState()).toMatchObject({ mounted: false, ready: false });
  });

  it('is ready only when the dashboard is on screen and every card has its answer', () => {
    const a = trackStartupLoad('a');
    const b = trackStartupLoad('b');
    dashboardMounted();
    expect(startupState()).toEqual({ mounted: true, ready: false, total: 2, done: 0 });
    a();
    expect(startupState()).toMatchObject({ ready: false, done: 1 });
    b();
    expect(startupState()).toMatchObject({ ready: true, done: 2 });
  });

  it('counts a card once, however often it is mounted or settled', () => {
    const first = trackStartupLoad('a');
    const again = trackStartupLoad('a');
    dashboardMounted();
    again();
    expect(startupState()).toMatchObject({ ready: false, total: 1, done: 0 });
    first();
    first();
    expect(startupState()).toMatchObject({ ready: true, total: 1, done: 1 });
  });

  it('stays open: a later refresh never closes it again', () => {
    dashboardMounted();
    trackStartupLoad('late');
    expect(startupState()).toMatchObject({ ready: true, total: 0 });
  });

  it('opens at once when another screen needs the user (license, signed out)', () => {
    trackStartupLoad('a');
    releaseStartup();
    expect(startupState()).toMatchObject({ mounted: true, ready: true });
  });

  it('tells a listener the current state at once, then every change, until it unsubscribes', () => {
    const listener = vi.fn();
    const stop = onStartupChange(listener);
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ ready: false }));
    dashboardMounted();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ ready: true }));
    stop();
    releaseStartup();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

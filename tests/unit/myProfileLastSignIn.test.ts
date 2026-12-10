import { describe, it, expect } from 'vitest';
import { previousSignIn } from '../../src/service/Administration/Security/MyProfile/utils/previousSignIn';

const row = (d: string, active: boolean) => ({ loginDate: d, loginTime: '10:00:00', logoutTime: active ? null : '11:00:00', active });

describe('ES-988 My Profile "Last sign-in"', () => {
  it('skips the session in use and shows the one before it', () => {
    const rows = [row('2026-12-10', true), row('2026-12-09', false), row('2026-12-08', false)];
    expect(previousSignIn(rows)).toBe(rows[1]);
  });
  it('a first-ever sign-in has no previous one', () => {
    expect(previousSignIn([row('2026-12-10', true)])).toBeNull();
  });
  it('when the newest row is already closed it is the last sign-in', () => {
    const rows = [row('2026-12-09', false), row('2026-12-08', false)];
    expect(previousSignIn(rows)).toBe(rows[0]);
  });
  it('no rows (or not loaded yet) gives nothing', () => {
    expect(previousSignIn([])).toBeNull();
    expect(previousSignIn(null)).toBeNull();
    expect(previousSignIn(undefined)).toBeNull();
  });
});

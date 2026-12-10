/**
 * ES-988: "Last sign-in" on My Profile is the sign-in BEFORE this one. The newest row of the login log is the session the
 * person is using right now (still open), so it always read "now". Rows are newest first.
 */
export interface SignInRow { loginDate: string; loginTime: string; logoutTime: string | null; active: boolean }

export const previousSignIn = <T extends { active: boolean }>(rows: T[] | null | undefined): T | null => {
  if (!rows || rows.length === 0) return null;
  // the newest row is this session while it is still open; then the one after it is the last time before now
  const newest = rows[0] as T;
  return newest.active ? (rows[1] ?? null) : newest;
};

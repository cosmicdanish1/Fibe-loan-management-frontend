// Designation Master rules (same limits as the server): pure functions.
export const CODE_MAX = 20;
export const NAME_MAX = 100;
export const LEVEL_MAX = 9999;

/** Problems with the entry as plain messages (empty = fine). */
export function designationProblems(code: string, name: string, level: string): string[] {
  const out: string[] = [];
  const c = String(code ?? '').trim();
  const n = String(name ?? '').trim();
  if (!c) out.push('Designation Code is required');
  else if (c.length > CODE_MAX) out.push(`Designation Code can have at most ${CODE_MAX} characters`);
  else if (/[<>]/.test(c)) out.push('Designation Code must not contain < or >');
  if (!n) out.push('Designation Name is required');
  else if (n.length > NAME_MAX) out.push(`Designation Name can have at most ${NAME_MAX} characters`);
  else if (/[<>]/.test(n)) out.push('Designation Name must not contain < or >');
  const l = String(level ?? '').trim();
  if (l !== '' && (!/^\d+$/.test(l) || Number(l) > LEVEL_MAX)) out.push(`Designation Level must be a whole number up to ${LEVEL_MAX}`);
  return out;
}

/** Rows whose code or name contains the text (any letter case); an empty text keeps every row. */
export function filterDesignations<T extends { code: string; name: string }>(rows: T[], query: string): T[] {
  const q = String(query ?? '').trim().toLowerCase();
  return q ? rows.filter((r) => r.code.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)) : rows;
}

/** True when a code exists in the list (the same code in any letter case is the same designation key only for the display; the key itself is exact). */
export function hasCode(rows: Array<{ code: string }>, code: string): boolean {
  const c = String(code ?? '').trim();
  return !!c && rows.some((r) => r.code === c);
}

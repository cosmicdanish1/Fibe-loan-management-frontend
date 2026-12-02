// The Designation box of Member Master is built from Designation Master (nothing is typed into the screen).
// Members keep the designation as text (the name), as the legacy does.

/** Names from the Designation Master rows: trimmed, no blanks, no repeats (any letter case), sorted. */
export function designationNamesFrom(rows: unknown): string[] {
  if (!Array.isArray(rows)) return [];
  const seen = new Map<string, string>();
  for (const r of rows as any[]) {
    const n = String(r?.name ?? r?.designationName ?? r?.designationname ?? r?.code ?? '').trim();
    if (n && !seen.has(n.toUpperCase())) seen.set(n.toUpperCase(), n);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }));
}

/** The list for the box: the master's names, plus the member's current value when the master does not have it (so it stays visible). */
export function designationOptionList(names: string[], current: string): string[] {
  const cur = String(current ?? '').trim();
  if (!cur || names.some((n) => n.toUpperCase() === cur.toUpperCase())) return names;
  return [cur, ...names];
}

export interface OfficeRef { officeNo: number | string; name: string; city?: string; divNo?: number | string }

/** The legacy Branch box text: office no - name - city - division no, for example 1-BHILAI-BHILAI-61. */
export const branchLabel = (o: OfficeRef): string =>
  [o.officeNo, o.name, o.city ?? o.name, o.divNo].filter(v => v !== undefined && v !== null && String(v) !== '').join('-');

/** Division names without repeats, in alphabetical order. */
export const divisionNames = (offices: OfficeRef[]): string[] =>
  [...new Set(offices.map(o => String(o.name ?? '').trim()).filter(Boolean))].sort();

/** The offices a division owns (all of them when no division is chosen), in office-number order. */
export const branchesOf = (offices: OfficeRef[], division: string): OfficeRef[] =>
  offices.filter(o => !division || String(o.name).trim() === division).sort((a, b) => Number(a.officeNo) - Number(b.officeNo));

/**
 * Division and Branch move together, as in the legacy: choosing a division keeps the branch only when it belongs to it
 * (and picks the division's single branch), choosing a branch sets its division, choosing "all" clears both.
 */
export const pickDivision = (offices: OfficeRef[], division: string, currentBranch: string): { division: string; branch: string } => {
  if (!division) return { division: '', branch: '' };
  const own = branchesOf(offices, division);
  if (own.some(o => String(o.officeNo) === currentBranch)) return { division, branch: currentBranch };
  return { division, branch: own.length === 1 ? String(own[0]!.officeNo) : '' };
};

export const pickBranch = (offices: OfficeRef[], branch: string): { division: string; branch: string } => {
  if (!branch) return { division: '', branch: '' };
  const office = offices.find(o => String(o.officeNo) === branch);
  return { division: office ? String(office.name).trim() : '', branch };
};

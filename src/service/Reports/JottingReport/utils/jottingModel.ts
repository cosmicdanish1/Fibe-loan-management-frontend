export interface JottingRow {
  memberNo: string | number;
  memberName: string;
  srNo?: string | null;
  office?: string | number | null;
  balance: number | string;
  cbsAcNo?: string | null;
}

export const SOCIETY_LINES = [
  'Espat Karmchari Co-Operative Credit Society Limited.',
  'Avenue A,Sahakari Sadan,Sector-6, AT Post:Bhilai Nagar,Dist:DURG-490006',
];

const W_MBNO = 11, W_NAME = 34, W_SR = 12, W_OFF = 8, W_BAL = 16;
export const LINE_WIDTH = W_MBNO + W_NAME + W_SR + W_OFF + W_BAL;

/** 1234567.5 -> "12,34,567.50" (Indian grouping, two decimals); a non-number prints as 0.00. */
export const money = (n: number | string | null | undefined): string => {
  const v = Number(n);
  return (Number.isFinite(v) ? v : 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

/** The total of the balance column, rounded to paise so 0.1 + 0.2 style drift never shows. */
export const totalBalance = (rows: Pick<JottingRow, 'balance'>[]): number =>
  Math.round(rows.reduce((a, r) => a + (Number(r.balance) || 0), 0) * 100) / 100;

const centre = (s: string) => (s.length >= LINE_WIDTH ? s : ' '.repeat(Math.floor((LINE_WIDTH - s.length) / 2)) + s);
const clip = (s: string, w: number) => (s.length > w - 1 ? s.slice(0, w - 1) : s);

export interface JottingMeta { headLabel: string; division: string; office: string; asOn: string; sortBy: string; printedAt: string }

/** The legacy monospace register: member, name, serial number, office, balance, and a grand total. */
export const buildJottingText = (rows: JottingRow[], meta: JottingMeta): string => {
  const SEP = '-'.repeat(LINE_WIDTH);
  const lines: string[] = [
    ...SOCIETY_LINES.map(centre),
    '',
    centre('JOTTING REPORT'),
    '',
    `Head   :- ${meta.headLabel}`,
    `Wing   :- ${meta.division || 'All'}   Office :- ${meta.office || 'All'}`,
    `As on  :- ${meta.asOn}   Sort by :- ${meta.sortBy}   Printed :- ${meta.printedAt}`,
    SEP,
    'Member No'.padEnd(W_MBNO) + 'Name'.padEnd(W_NAME) + 'Sr No'.padEnd(W_SR) + 'Office'.padEnd(W_OFF) + 'Balance'.padStart(W_BAL),
    SEP,
  ];
  for (const r of rows) {
    lines.push(
      String(Number(r.memberNo) || r.memberNo).padEnd(W_MBNO) +
      clip(String(r.memberName ?? '').trim(), W_NAME).padEnd(W_NAME) +
      clip(String(r.srNo ?? '').trim(), W_SR).padEnd(W_SR) +
      String(r.office ?? '').padEnd(W_OFF) +
      money(r.balance).padStart(W_BAL),
    );
  }
  if (!rows.length) { lines.push(''); lines.push(centre('No member has a balance on this head as on this date.')); lines.push(''); }
  lines.push(SEP);
  lines.push('Total :-'.padEnd(LINE_WIDTH - W_BAL) + money(totalBalance(rows)).padStart(W_BAL));
  lines.push(SEP);
  lines.push(`Members : ${rows.length}`);
  return lines.join('\n');
};

export const csvHeader = ['Member No', 'Name', 'Sr No', 'Office', 'CBS A/c', 'Balance'];
export const csvRows = (rows: JottingRow[]): (string | number)[][] =>
  rows.map(r => [String(Number(r.memberNo) || r.memberNo), String(r.memberName ?? '').trim(), r.srNo ?? '', r.office ?? '', r.cbsAcNo ?? '', Number(r.balance) || 0]);

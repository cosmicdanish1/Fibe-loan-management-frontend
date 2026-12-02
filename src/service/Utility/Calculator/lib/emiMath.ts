// Plain loan arithmetic of the Calculator window (bank-style reducing balance). The society's own method lives in the
// Society Calculator and on the server; this one is kept for a quick check against an ordinary loan.

export interface ScheduleRow { month: number; emi: number; principal: number; interest: number; balance: number }
export interface LoanCalculation { emi: number; totalAmount: number; totalInterest: number; monthlyBreakdown: ScheduleRow[] }

/** Upper bound on months so a typo like 99999999 cannot freeze the window building a schedule. */
export const MAX_TENURE_MONTHS = 600;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Equated monthly instalment for a principal, a yearly rate (%) and a number of months. */
export const calculateEMI = (p: number, annualRate: number, n: number): number => {
  const mr = annualRate / (12 * 100);
  if (mr === 0) return round2(p / n);
  return round2((p * mr * Math.pow(1 + mr, n)) / (Math.pow(1 + mr, n) - 1));
};

export const generateSchedule = (p: number, annualRate: number, n: number, emi: number): ScheduleRow[] => {
  const mr = annualRate / (12 * 100);
  let balance = p;
  return Array.from({ length: n }, (_, i) => {
    const interest = round2(balance * mr);
    const principal = round2(emi - interest);
    balance = round2(balance - principal);
    return { month: i + 1, emi, principal, interest, balance: Math.max(0, balance) };
  });
};

/** The whole loan from three typed texts, or null while they are empty, not numbers or out of range. */
export const calculateLoan = (principal: string, annualRate: string, tenure: string): LoanCalculation | null => {
  const p = parseFloat(principal), r = parseFloat(annualRate), n = parseInt(tenure, 10);
  if (isNaN(p) || isNaN(r) || isNaN(n) || p <= 0 || r < 0 || n <= 0 || n > MAX_TENURE_MONTHS) return null;
  const emi = calculateEMI(p, r, n);
  const totalAmount = round2(emi * n);
  return { emi, totalAmount, totalInterest: round2(totalAmount - p), monthlyBreakdown: generateSchedule(p, r, n, emi) };
};

export interface LoanTypeRow { name: string; code: string; rate: number; maxAmount: number; maxTenure: number }
export interface ComparisonRow { loanType: string; rate: number; adjustedAmount: number; adjustedTenure: number; emi: number; totalAmount: number; totalInterest: number }

/** The same amount and months under every loan type, each held to its own limits. */
export const compareLoanTypes = (principal: string, tenure: string, types: LoanTypeRow[]): ComparisonRow[] => {
  const p = parseFloat(principal), n = parseInt(tenure, 10);
  if (isNaN(p) || isNaN(n) || p <= 0 || n <= 0 || n > MAX_TENURE_MONTHS) return [];
  return types.map((lt) => {
    const amount = lt.maxAmount > 0 ? Math.min(p, lt.maxAmount) : p;
    const months = lt.maxTenure > 0 ? Math.min(n, lt.maxTenure) : n;
    const emi = calculateEMI(amount, lt.rate, months);
    const total = round2(emi * months);
    return { loanType: lt.name, rate: lt.rate, adjustedAmount: amount, adjustedTenure: months, emi, totalAmount: total, totalInterest: round2(total - amount) };
  });
};

/** 1234567 -> "₹12,34,567" */
export const rupees = (n: number): string => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n);
export const rupees2 = (n: number): string => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

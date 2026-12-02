export interface PlLine { headCode: string; headName: string; amount: number }

export interface ProfitLossData {
  fromDate: string;
  toDate: string;
  income: PlLine[];
  expenses: PlLine[];
  totals: { totalIncome: number; totalExpense: number; netResult: number; result: 'SURPLUS' | 'DEFICIT' };
}

/** The server wraps the payload in { success, data } and the api layer wraps it once more. */
export const unwrapProfitLoss = (response: any): ProfitLossData | null => {
  const direct = response?.data;
  const payload = direct?.income && direct?.expenses ? direct : direct?.data;
  if (!payload || !Array.isArray(payload.income) || !Array.isArray(payload.expenses) || !payload.totals) return null;
  return payload as ProfitLossData;
};

/** "Net surplus" / "Net deficit" for the result row and the card. */
export const resultLabel = (netResult: number): string => (netResult >= 0 ? 'Net surplus' : 'Net deficit');

/** The legacy layout: expenses on the left, income on the right, one row per head, the shorter side padded. */
export const pairSides = (data: Pick<ProfitLossData, 'income' | 'expenses'>): Array<{ expense: PlLine | null; income: PlLine | null }> => {
  const n = Math.max(data.income.length, data.expenses.length);
  return Array.from({ length: n }, (_, i) => ({ expense: data.expenses[i] ?? null, income: data.income[i] ?? null }));
};

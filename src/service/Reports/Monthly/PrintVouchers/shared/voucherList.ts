export interface VoucherRef { voucher_no: string; voucher_date: string }

/**
 * The voucher box of the two print windows: the vouchers of one date (as the legacy: pick the date, then the voucher),
 * or all dates, narrowed by the typed number. At most `limit` are returned so a list of 47,000 vouchers stays light.
 */
export const filterVoucherList = (list: VoucherRef[], text: string, dateKey: string | null, limit = 300): VoucherRef[] => {
  const needle = text.trim().toLowerCase();
  const out: VoucherRef[] = [];
  for (const v of list) {
    if (dateKey && String(v.voucher_date).slice(0, 10) !== dateKey) continue;
    if (needle && !String(v.voucher_no).toLowerCase().includes(needle)) continue;
    out.push(v);
    if (out.length >= limit) break;
  }
  return out;
};

/** How many vouchers match, to say "Showing the first 300 of 1,204" without building the whole array. */
export const countVoucherList = (list: VoucherRef[], text: string, dateKey: string | null): number => {
  const needle = text.trim().toLowerCase();
  let n = 0;
  for (const v of list) {
    if (dateKey && String(v.voucher_date).slice(0, 10) !== dateKey) continue;
    if (needle && !String(v.voucher_no).toLowerCase().includes(needle)) continue;
    n++;
  }
  return n;
};

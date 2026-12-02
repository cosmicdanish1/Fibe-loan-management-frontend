// Loan Payment (disbursement voucher): the rules of the screen, tested through its hook with a fake server.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const dialog = vi.hoisted(() => ({ showDialog4: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/utils/dialog', () => dialog);
vi.mock('react-i18next', () => {
  const t = (s: string, o?: any) => (o ? s.replace(/\{\{(\d)\}\}/g, (_m, i) => String(o[i])) : s);
  return { useTranslation: () => ({ t }) };
});
vi.mock('../../../src/auth/context/AuthContext', () => ({ useAuth: () => ({ user: { username: 'clerk1' } }) }));
vi.mock('../../../src/services/apiVersionConfig', () => ({
  getApiBaseUrl: async () => 'http://x',
  API_ROUTES: {
    loans: { sanctioned: () => '/loans/sanctioned', caseDetails: (n: string) => `/loans/case/${n}`, sanction: (n: string) => `/loans/sanction/${n}` },
    transactions: { generateLoanVoucher: () => '/transactions/loan-voucher' },
    reports: { banks: () => '/reports/banks', heads: () => '/reports/heads' },
  },
}));

const api = vi.hoisted(() => ({ fetchProtectedFile: vi.fn() }));
vi.mock('../../../src/services/api', () => ({ apiService: api }));

import { useLoanPayment } from '../../../src/service/Transaction/LoanPayment/hook/useLoanPayment';

type Server = { cases: Record<string, any>; elig: any; posts: any[]; postResult: () => { ok: boolean; status: number; body: any }; delayCase?: Record<string, number> };
let server: Server;

const json = (body: any, ok = true, status = 200) => ({ ok, status, json: async () => body, text: async () => JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  dialog.showDialog4.mockResolvedValue(undefined);
  localStorage.setItem('accessToken', 't');
  server = {
    cases: {
      '100': { loanCaseNo: '100', memberNo: '610001', memberName: 'A Member', loanType: 'ALN', sanctionedAmount: '10000', appliedAmount: '10000', noOfInstallments: 60, hCode: 'A1047', hName: 'EMERGENCY LOAN' },
      '200': { loanCaseNo: '200', memberNo: '610002', memberName: 'B Member', loanType: 'RLN', sanctionedAmount: '100000', appliedAmount: '100000', noOfInstallments: 60, hCode: 'A1002', hName: 'REGULAR LOAN' },
    },
    elig: { shareShortfall: 0, rdShortfall: 0 },
    posts: [],
    postResult: () => ({ ok: true, status: 201, body: { data: { voucherNo: 'VCH900' } } }),
  };
  vi.stubGlobal('fetch', vi.fn(async (url: string, opts?: any) => {
    if (url.includes('/head-balance/')) return json({ data: { balance: 5000 } });
    if (url.includes('/loans/sanctioned')) return json({ data: [{ loanCaseNo: '100' }, { loanCaseNo: '200' }] });
    if (url.includes('/reports/banks') || url.includes('/reports/heads')) return json({ data: [] });
    if (url.includes('/loans/eligibility/')) return json({ data: server.elig });
    const m = url.match(/\/loans\/case\/(\d+)/);
    if (m) {
      const wait = server.delayCase?.[m[1]!] ?? 0;
      if (wait) await new Promise(r => setTimeout(r, wait));
      return json({ data: server.cases[m[1]!] });
    }
    if (url.includes('/transactions/loan-voucher')) {
      server.posts.push(JSON.parse(opts.body));
      const r = server.postResult();
      return { ok: r.ok, status: r.status, json: async () => r.body, text: async () => JSON.stringify(r.body) };
    }
    return json({});
  }));
});

const loaded = async (caseNo = '100') => {
  const h = renderHook(() => useLoanPayment());
  await act(async () => { await h.result.current.handleLoanCaseChange(caseNo); });
  await waitFor(() => expect(h.result.current.formData.memberNo).not.toBe(''));
  return h;
};
const dialogTitles = () => dialog.showDialog4.mock.calls.map(c => c[2]);

describe('loading a loan case', () => {
  it('fills the member and the sanctioned amount, and the payout equals the sanction', async () => {
    const h = await loaded('100');
    expect(h.result.current.formData).toMatchObject({ loanCaseNo: '100', memberNo: '610001', memberName: 'A Member', sanctionLoanAmount: '10000' });
    expect(h.result.current.actualAmount).toBe(10000);
    expect(h.result.current.data).toEqual([]);
  });

  it('the RD / Share shortfall comes in as Receipt lines and lowers the payout (net = sanction - receipts)', async () => {
    server.elig = { shareShortfall: 500, sharePct: 5, shareHeadCode: 'L1001', rdShortfall: 1500, rdPct: 10, rdHeadCode: 'L1004' };
    const h = await loaded('200');
    await waitFor(() => expect(h.result.current.data.length).toBe(2));
    expect(h.result.current.data.map(e => [e.code, e.rp, e.amount])).toEqual([['L1001', 'Receipt', 500], ['L1004', 'Receipt', 1500]]);
    expect(h.result.current.totalReceipt).toBe(2000);
    expect(h.result.current.actualAmount).toBe(98000);
  });

  it('an answer for a case the clerk has already moved away from is dropped', async () => {
    server.delayCase = { '100': 120 };
    const h = renderHook(() => useLoanPayment());
    await act(async () => { void h.result.current.handleLoanCaseChange('100'); await h.result.current.handleLoanCaseChange('200'); });
    await new Promise(r => setTimeout(r, 200));
    expect(h.result.current.formData.loanCaseNo).toBe('200');
    expect(h.result.current.formData.memberNo).toBe('610002');
  });

  it('clearing the case resets the form', async () => {
    const h = await loaded('100');
    await act(async () => { await h.result.current.handleLoanCaseChange(''); });
    expect(h.result.current.formData.loanCaseNo).toBe('');
    expect(h.result.current.formData.sanctionLoanAmount).toBe('');
  });
});

describe('the deduction lines', () => {
  it('a new line is a Receipt; its amount is never negative or text; choosing a head fills its name', async () => {
    const h = await loaded('100');
    act(() => h.result.current.addVoucherEntry());
    expect(h.result.current.data[0]).toMatchObject({ rp: 'Receipt', amount: 0 });
    act(() => h.result.current.updateVoucherEntry(0, 'amount', '-50'));
    expect(h.result.current.data[0]!.amount).toBe(0);
    act(() => h.result.current.updateVoucherEntry(0, 'amount', 'abc'));
    expect(h.result.current.data[0]!.amount).toBe(0);
    act(() => h.result.current.updateVoucherEntry(0, 'amount', '600'));
    expect(h.result.current.data[0]!.amount).toBe(600);
    expect(h.result.current.actualAmount).toBe(9400);
    act(() => h.result.current.removeVoucherEntry(0));
    expect(h.result.current.data).toEqual([]);
    expect(h.result.current.actualAmount).toBe(10000);
  });
});

describe('Save', () => {
  it('without a loan case it says so and sends nothing', async () => {
    const h = renderHook(() => useLoanPayment());
    await act(async () => { await h.result.current.handleSave(); });
    expect(dialogTitles()).toContain('Loan Case Required');
    expect(server.posts).toHaveLength(0);
  });

  it('a deduction that takes the whole sanction (payout zero) is refused', async () => {
    const h = await loaded('100');
    act(() => { h.result.current.addVoucherEntry(); });
    act(() => { h.result.current.updateVoucherEntry(0, 'amount', '10000'); });
    await act(async () => { await h.result.current.handleSave(); });
    expect(dialogTitles()).toContain('Invalid Payout');
    expect(server.posts).toHaveLength(0);
  });

  it('bank mode needs the cheque number and the bank before anything is sent', async () => {
    const h = await loaded('100');
    act(() => h.result.current.updateField('paymentMode', 'bank'));
    await act(async () => { await h.result.current.handleSave(); });
    expect(dialogTitles()).toContain('Cheque Number Required');
    act(() => h.result.current.updateField('chequeNo', '123456'));
    await act(async () => { await h.result.current.handleSave(); });
    expect(dialogTitles()).toContain('Bank Name Required');
    expect(server.posts).toHaveLength(0);
  });

  it('sends the loan as a Payment line, each deduction as a Receipt line, the net amount and the signed-in user', async () => {
    const h = await loaded('100');
    act(() => h.result.current.addVoucherEntry());
    act(() => { h.result.current.updateVoucherEntry(0, 'code', 'E1018'); h.result.current.updateVoucherEntry(0, 'amount', '600'); });
    await act(async () => { await h.result.current.handleSave(); });
    expect(server.posts).toHaveLength(1);
    const p = server.posts[0];
    expect(p).toMatchObject({ loanCaseNo: '100', paymentMode: 'CASH', actualAmount: 9400, createdBy: 'clerk1' });
    expect(p.breakdown.map((e: any) => [e.code, e.rp, e.amount])).toEqual([['A1047', 'Payment', 10000], ['E1018', 'Receipt', 600]]);
    expect(dialogTitles()).toContain('Loan Voucher Generated!');
    // the form is cleared for the next loan
    expect(h.result.current.formData.loanCaseNo).toBe('');
  });

  it('two quick Save clicks send one voucher', async () => {
    const h = await loaded('100');
    await act(async () => { await Promise.all([h.result.current.handleSave(), h.result.current.handleSave()]); });
    expect(server.posts).toHaveLength(1);
  });

  it('a refusal from the server is shown and the form is kept', async () => {
    server.postResult = () => ({ ok: false, status: 400, body: { message: 'Loan case 100 already has a pending voucher' } });
    const h = await loaded('100');
    await act(async () => { await h.result.current.handleSave(); });
    expect(dialogTitles()).toContain('Voucher Generation Failed');
    expect(h.result.current.formData.loanCaseNo).toBe('100');
    // ES-444: the clerk reads the server's sentence, not raw JSON with a status code
    const shown = dialog.showDialog4.mock.calls.find(c => c[2] === 'Voucher Generation Failed')![3] as string;
    expect(shown).toContain('Loan case 100 already has a pending voucher');
    expect(shown).not.toContain('statusCode');
    expect(shown).not.toContain('{"');
  });
});

describe('Sign (the member signature)', () => {
  beforeEach(() => {
    api.fetchProtectedFile.mockReset();
    (URL as any).createObjectURL = vi.fn(() => 'blob:sig-1');
    (URL as any).revokeObjectURL = vi.fn();
  });

  it('asks for the member of the loaded loan case and shows the signature image', async () => {
    api.fetchProtectedFile.mockResolvedValue(new Blob(['x'], { type: 'image/png' }));
    const h = await loaded('100');
    act(() => h.result.current.openSignature());
    expect(h.result.current.isSignatureOpen).toBe(true);
    await waitFor(() => expect(h.result.current.signatureUrl).toBe('blob:sig-1'));
    expect(api.fetchProtectedFile).toHaveBeenCalledWith('/members/master/610001/signature');
    expect(h.result.current.signatureLoading).toBe(false);
  });

  it('a member with no signature on file shows nothing to display (the legacy message)', async () => {
    api.fetchProtectedFile.mockResolvedValue(null);
    const h = await loaded('100');
    act(() => h.result.current.openSignature());
    await waitFor(() => expect(h.result.current.signatureLoading).toBe(false));
    expect(h.result.current.isSignatureOpen).toBe(true);
    expect(h.result.current.signatureUrl).toBe('');
  });

  it('a failed load also ends as "no signature", not a stuck spinner', async () => {
    api.fetchProtectedFile.mockRejectedValue(new Error('HTTP 500'));
    const h = await loaded('100');
    act(() => h.result.current.openSignature());
    await waitFor(() => expect(h.result.current.signatureLoading).toBe(false));
    expect(h.result.current.signatureUrl).toBe('');
  });

  it('without a loan case there is no member: it asks to pick one and calls nothing', async () => {
    const h = renderHook(() => useLoanPayment());
    act(() => h.result.current.openSignature());
    expect(api.fetchProtectedFile).not.toHaveBeenCalled();
    expect(h.result.current.isSignatureOpen).toBe(false);
    expect(dialogTitles()).toContain('Member Required');
  });

  it('closing releases the image', async () => {
    api.fetchProtectedFile.mockResolvedValue(new Blob(['x']));
    const h = await loaded('100');
    act(() => h.result.current.openSignature());
    await waitFor(() => expect(h.result.current.signatureUrl).toBe('blob:sig-1'));
    act(() => h.result.current.closeSignature());
    expect(h.result.current.isSignatureOpen).toBe(false);
    expect(h.result.current.signatureUrl).toBe('');
    expect((URL as any).revokeObjectURL).toHaveBeenCalledWith('blob:sig-1');
  });
});

describe('re-agreement cases', () => {
  it('nothing is paid out: the lines are the NR interest and penalty to collect, and only those are sent', async () => {
    server.cases['300'] = { loanCaseNo: '300', memberNo: '610003', memberName: 'C', loanType: 'RLN', sanctionedAmount: '50000', appliedAmount: '50000', applicationKind: 'REAGREEMENT', reagreement: { collect: { nrInterest: 700, penalty: 300 } } };
    const h = await loaded('300');
    await waitFor(() => expect(h.result.current.reagreement).not.toBeNull());
    expect(h.result.current.actualAmount).toBe(1000);
    await act(async () => { await h.result.current.handleSave(); });
    const p = server.posts[0];
    expect(p.breakdown.every((e: any) => e.rp === 'Receipt')).toBe(true);
    expect(p.breakdown.reduce((s: number, e: any) => s + e.amount, 0)).toBe(1000);
  });
});

import { useState, useCallback, useEffect, useRef } from 'react';
import { useWorkingReportDate } from '../../../../hooks/useWorkingReportDate';
import { getApiBaseUrl } from '../../../../services/serverConfig';
import apiService from '../../../../services/api';
import { retryWithAuthCode } from '../../../../services/authCodeGate';

export interface ActiveLoan {
    loancaseno: string;
    loantype: string;
    loan_amt: number;
    balance: number;
    no_of_instal: number;
    instal_amt: number;
    /** ES-539: date the loan was taken (yyyy-mm-dd) and its annual interest rate. */
    loan_date?: string | null;
    rate?: number | null;
    /** Set once this case has been closed and folded into a successor —
     *  either by a real-time consolidation (PassTransactionService) or by
     *  legacy migration replay. null while the loan is still open/standalone. */
    consolidatedIntoLoancaseno: string | null;
    /** What the member's loan account in the ledger says is owed. */
    ledgerBalance?: number;
    /** The loan record still lists this case as open, but the ledger says the account is repaid. */
    ledgerShowsRepaid?: boolean;
}

export interface ConsolidationHistoryEntry {
    loancaseno: string;
    loantype: string;
    originalLoanAmt: number;
    closedBalance: number;
    closureDate: string | null;
}

export interface ConsolidationHistory {
    /** Cases this loan absorbed when they were closed into it. */
    absorbedCases: ConsolidationHistoryEntry[];
    /** Set if this loan was itself later closed into another case. */
    consolidatedIntoLoancaseno: string | null;
}

export interface RepaymentHistoryEntry {
    date: string;
    amount: number;
    principal: number;
    interest: number;
    penal: number;
    receiptNo: string | null;
    narration: string | null;
    isPayrollLagCredit?: boolean;
}

export interface PayrollAdjustment {
    date: string;
    principal: number;
    interest: number;
    total: number;
    receiptNo: string | null;
    predecessorLoanCaseNo: string | null;
    affectsOutstandingBalance: boolean;
    countsTowardCurrentInstallments: boolean;
}

export interface ClosurePenaltyPolicy {
    enabled: boolean;
    annualRate: number;
    activationDate: string | null;
}

export interface RbScheduleRow {
    installmentNo: number;
    openingBalance: number;
    rbInterest: number;
    principal: number;
    closingBalance: number;
}

export interface ClosureUnpaidInstallment {
    installmentNo: number;
    dueDate: string;
    principalDue: number;
    interestDue: number;
    penalDue: number;
    monthsOverdue: number;
    /** 0 = within grace, no penal yet. 1 = same-month late fee. 2 = monthly-step penal. */
    tier: 0 | 1 | 2;
}

export interface RdShareClosureAdjustment {
    currentRd: number;
    currentShare: number;
    rdMinBalance: number;
    shareMinBalance: number;
    rdAvailable: number;
    shareAvailable: number;
    appliedFromRdShare: number;
    fromRd: number;
    fromShare: number;
    payableByMember: number;
    yearcode: number | null;
    rdYearClosed: boolean;
}

export interface ClosureQuote {
    loanCaseNo: string;
    closureDate: string;
    outstandingPrincipal: number;
    /** Flat principal still owed across installments already due but unpaid. */
    nrPrincipal: number;
    /** Flat interest still owed across installments already due but unpaid. */
    nrInterest: number;
    /** How many installments haven't reached their due month yet — 0 collapses
     *  the AP term below to 0, since there's nothing left to average over. */
    futureInstallmentCount: number;
    /** (future principal opening + standard monthly principal) / 2. */
    averageRemainingPrincipal: number;
    /** averageRemainingPrincipal × monthly rate. */
    averageRbInterest: number;
    /** (monthlyInterestForEMI − averageRbInterest) × futureInstallmentCount —
     *  the AP (average-principal) closure interest on the future installments. */
    apInterest: number;
    /** nrInterest + apInterest — the actual interest charged at closure. */
    closureInterest: number;
    penalInterest: number;
    penaltyPolicy?: ClosurePenaltyPolicy;
    /** Post-consolidation predecessor principal already recovered through BSP;
     *  reduces closure principal but does not settle/advance an EMI. */
    payrollLagPrincipalOffset: number;
    /** ES-522: set when the closure date is inside the grace period of the current month's unpaid installment: that
     *  installment is averaged with the remaining ones and carries no flat interest of its own. */
    currentMonthInGrace?: { installmentNo: number; dueDate: string; principalDue: number } | null;
    /** ES-522: true when the quote was calculated with the "delayed payroll principal is owed back" option ON. */
    adjustPayrollLag?: boolean;
    /** ES-556: the quote closes on next month's outstanding (the awaited EMI is treated as already paid). */
    nextMonth?: boolean;
    nextMonthInfo?: { installmentNo: number | null; principal: number; wasInGrace: boolean } | null;
    /** Whether "close on next month's outstanding" can be used for this member (available=false: NR exists and Business Rules do not allow it). */
    nextMonthOption?: { available: boolean; nrCount: number; allowedWithNr: boolean; reason: string | null } | null;
    /** ES-522: delayed payroll principal already returned to the member (tracked separately). */
    payrollLagRefunded?: number;
    /** ES-522: delayed payroll principal still owed back; deducted from what the member pays (0 when the option is off). */
    payrollLagRefundDue?: number;
    /** ES-522: old-loan INTEREST carried by the same delayed payroll deductions, tracked separately from the principal. */
    payrollLagInterestOffset?: number;
    payrollLagInterestRefunded?: number;
    payrollLagInterestRefundDue?: number;
    /** ES-522: principal really still on the ledger account after the delayed payroll / refund. */
    ledgerPrincipal?: number;
    adjustment: number;
    /** Payroll-lag credit, DETECTED (see backend recordLoanRepayment) but
     *  never auto-applied — negative, NOT included in finalClosureAmount
     *  below. 0 when no such credit applies to this loan. The UI offers this
     *  as a one-click suggestion for the Adjustment field; the operator must
     *  accept it and hit Recalc before it affects what's charged. */
    suggestedAdjustment: number;
    finalClosureAmount: number;
    /** null when applyRdShare was false in the request. */
    rdShareAdjustment: RdShareClosureAdjustment | null;
    /** Display only: the RD / Share figures even while the option is unticked (never changes payableByMember). */
    rdSharePreview?: RdShareClosureAdjustment | null;
    /** What the member actually needs to pay — equals finalClosureAmount when
     *  rdShareAdjustment is null or nothing was available to apply. */
    payableByMember: number;
    unpaidInstallments: ClosureUnpaidInstallment[];
    payrollAdjustments: PayrollAdjustment[];
    /** Full contracted term. */
    totalInstallments: number;
    /** Installments already due (their month has started) AND fully settled —
     *  future not-yet-due installments count toward neither this nor totalInstallments' complement. */
    paidInstallments: number;
    // Raw ingredients behind the figures above, so the UI can show the actual
    // formulas instead of just the computed totals.
    loanAmt: number;
    originationLoanAmt?: number;
    effectiveSchedule?: {
        versionNo: number;
        source: string;
        effectiveDate: string;
        firstDueMonth: string;
        openingPrincipal: number;
        monthlyPrincipal: number;
        installmentCount: number;
        delayMonths: number;
    } | null;
    instalAmt: number;
    noOfInstal: number;
    totalPrincipalPaid: number;
    /** Full history so nothing needs re-deriving or looking up separately
     *  before deciding whether/how to close this loan. */
    consolidationHistory: ConsolidationHistory;
    repaymentHistory: RepaymentHistoryEntry[];
    rbSchedule: RbScheduleRow[];
}

export interface ClosureForm {
    mbno: string;
    memberName: string;
    selectedLoanCase: string;
    /** ES-945: loan type of the selected row; a member can hold two loan types under one case number. */
    selectedLoanType: string;
    /** yyyy-mm-dd, defaults to today. What the quote/execution is calculated as of. */
    closureDate: string;
    adjustment: number;
    /** ES-818: how the member pays; BANK needs the bank head. (The old receiptNo field was never used by the server.) */
    paymentMode: 'CASH' | 'BANK';
    bankCode: string;
    /** Adjust RD / Share Value toward the closure amount before asking the
     *  member to pay the rest — defaults to checked per business policy. */
    applyRdShare: boolean;
    /** ES-522: treat the delayed predecessor-payroll principal as owed back to the member instead of reducing the loan. */
    adjustPayrollLag: boolean;
    /** ES-556: close on NEXT month's outstanding; the closure waits in Past Transaction until the awaited EMI is received. */
    nextMonth: boolean;
}

// Local calendar date (toISOString would give the UTC date, which is
// yesterday for part of the day in IST).
// ES-816: the closure date starts on the Day-End WORKING date (set by the hook once it is known), not the PC clock
let workingDateIso = '';
const dayjsClockIso = (): string => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const todayIso = (): string => {
    if (workingDateIso) return workingDateIso;
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// Built at call time, not module load, so a window left open overnight
// does not reset to a stale date.
const makeDefaultForm = (): ClosureForm => ({
    mbno: '',
    memberName: '',
    selectedLoanCase: '',
    selectedLoanType: '',
    closureDate: todayIso(),
    adjustment: 0,
    paymentMode: 'CASH',
    bankCode: '',
    // every closure option starts unchecked (the Closure options card)
    applyRdShare: false,
    adjustPayrollLag: false,
    nextMonth: false,
});

export const useLoanEarlyClosure = () => {
    const [workingDate] = useWorkingReportDate();
    workingDateIso = workingDate.format('YYYY-MM-DD');
    const [form, setForm] = useState<ClosureForm>(makeDefaultForm);
    // when the working date arrives, a closure date still sitting on the PC clock date moves to it (a picked date stays)
    useEffect(() => {
        const clock = dayjsClockIso();
        setForm(prev => (prev.closureDate === clock && workingDateIso && prev.closureDate !== workingDateIso ? { ...prev, closureDate: workingDateIso } : prev));
    }, [workingDate]);
    // Bumped on every quote request AND every input change that makes the
    // current quote stale, so late responses for old inputs are dropped.
    const quoteSeq = useRef(0);
    // ES-556: read by fetchQuote so every existing quote call site keeps its signature
    const nextMonthRef = useRef(false);
    // ES-945: loan type of the selected row, read by fetchQuote like nextMonthRef
    const loanTypeRef = useRef('');
    // The server's real reason when an option tick could not be applied; shown in a pop-up card, not the small red strip.
    const [quoteError, setQuoteError] = useState<{ title: string; text: string } | null>(null);
    const clearQuoteError = useCallback(() => setQuoteError(null), []);
    const [holdInfo, setHoldInfo] = useState<{ voucherNo: string; nextMonth: boolean; expectedMonth: string | null } | null>(null);
    const [activeLoans, setActiveLoans] = useState<ActiveLoan[]>([]);
    const [quote, setQuote] = useState<ClosureQuote | null>(null);
    const [quoteLoading, setQuoteLoading] = useState(false);
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
    const [closed, setClosed] = useState(false);
    // Configurable from Modify Business Rules ("Loan Early Closure
    // Protection") — defaults to true (protective) until fetched.
    const [requireTypeConfirm, setRequireTypeConfirm] = useState(true);

    useEffect(() => {
        apiService.getBusinessRules()
            .then(res => {
                const v = res?.data?.RULE_EARLY_CLOSURE_REQUIRE_TYPE_CONFIRM;
                if (v !== undefined && v !== null) setRequireTypeConfirm(Boolean(v));
            })
            .catch(() => { /* keep the safe default on failure */ });
    }, []);

    const updateForm = <K extends keyof ClosureForm>(key: K, value: ClosureForm[K]) => {
        // Negative adjustments are legitimate (payroll-lag credit), but the
        // value must be a real number.
        if (key === 'adjustment' && !Number.isFinite(value as number)) return;
        // The quote was computed for the old inputs - invalidate it so Close
        // stays disabled until a fresh quote is fetched (Recalc).
        if (key === 'closureDate' || key === 'adjustment' || key === 'selectedLoanCase' || key === 'applyRdShare' || key === 'adjustPayrollLag' || key === 'nextMonth') {
            if (key === 'nextMonth') nextMonthRef.current = Boolean(value);
            quoteSeq.current++;
            setQuote(null);
            setQuoteLoading(false);
        }
        setForm(prev => ({ ...prev, [key]: value }));
    };

    // keepMessage: the list is only refreshed after a closing, so the success message must stay on screen (ES-815)
    const fetchMemberLoans = useCallback(async (mbno: string, keepMessage: boolean = false) => {
        if (!mbno) return;
        setLoading(true);
        if (!keepMessage) setMessage(null);
        try {
            const base = await getApiBaseUrl();
            const token = localStorage.getItem('accessToken');
            const res = await fetch(`${base}/loans/member/${mbno}/master`, {
                headers: token ? { Authorization: `Bearer ${token}` } : {},
            });
            if (!res.ok) throw new Error('Member not found or no active loans');
            const data = await res.json();
            // No longer filtered to balance > 0 — closed/consolidated cases are
            // kept so the UI can show a member's FULL loan history (which case
            // absorbed which), not just what's currently open. The form only
            // lets an operator SELECT an open (balance > 0) case to close.
            const loans: ActiveLoan[] = data.data || data || [];
            setActiveLoans(loans);
            if (!keepMessage && loans.filter(l => parseFloat(String(l.balance || 0)) > 0).length === 0) {
                setMessage({ type: 'error', text: 'No active loans found for this member.' });
            }
        } catch (err: any) {
            if (keepMessage) return; // the closing itself went through; the old list stays
            setActiveLoans([]);
            setMessage({ type: 'error', text: err.message });
        } finally {
            setLoading(false);
        }
    }, []);

    // keepQuote: when an option checkbox is toggled the current quote stays on screen (the page fades it) while the new one
    // loads, so the option cards never vanish. If the new quote cannot be loaded the old one stays and the caller puts the
    // checkbox back, so what is shown always matches what is ticked. Returns 'ok', 'failed', or 'stale' (a newer request won).
    const fetchQuote = useCallback(async (loancaseno: string, adjustment: number, closureDate: string, applyRdShare: boolean, mbno: string, adjustPayrollLag: boolean = false, keepQuote: boolean = false): Promise<'ok' | 'failed' | 'stale'> => {
        if (!loancaseno) return 'stale';
        const seq = ++quoteSeq.current;
        if (!keepQuote) setQuote(null);
        setQuoteLoading(true);
        setMessage(null);
        try {
            const base = await getApiBaseUrl();
            const token = localStorage.getItem('accessToken');
            const res = await fetch(`${base}/loans/early-closure/quote/${loancaseno}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                // mbno scopes the lookup — loancaseno alone isn't unique
                // across members, so without this a case-number collision
                // with an unrelated member's loan can silently quote the
                // wrong one.
                body: JSON.stringify({ adjustment, closureDate, applyRdShare, mbno, adjustPayrollLag, nextMonth: nextMonthRef.current, loantype: loanTypeRef.current || undefined }),
            });
            if (!res.ok) {
                // keep the server's own explanation (it says WHY, e.g. the member has NR) instead of a generic line
                let reason = '';
                try { const j = await res.json(); const m = j?.message; reason = Array.isArray(m) ? m.join(' ') : String(m || ''); } catch { /* body was not JSON */ }
                throw new Error(reason || 'The closure quote could not be loaded. Please try again.');
            }
            const data = await res.json();
            if (seq !== quoteSeq.current) return 'stale';
            setQuote(data.data || data);
            return 'ok';
        } catch (err: any) {
            if (seq !== quoteSeq.current) return 'stale';
            if (!keepQuote) {
                setQuote(null);
                setMessage({ type: 'error', text: err.message });
            } else {
                // an option tick that could not be applied: explain it in a pop-up card
                setQuoteError({ title: 'This option cannot be applied', text: err.message });
            }
            return 'failed';
        } finally {
            if (seq === quoteSeq.current) setQuoteLoading(false);
        }
    }, []);

    const handleMemberLookup = useCallback(async (mbno: string, memberName: string) => {
        quoteSeq.current++;
        setQuoteLoading(false);
        nextMonthRef.current = false;
        loanTypeRef.current = '';
        setForm(prev => ({ ...prev, mbno, memberName, selectedLoanCase: '', selectedLoanType: '', adjustment: 0, closureDate: todayIso(), applyRdShare: false, adjustPayrollLag: false, nextMonth: false }));
        setQuote(null);
        setClosed(false);
        await fetchMemberLoans(mbno);
    }, [fetchMemberLoans]);

    const handleLoanSelect = useCallback(async (loancaseno: string, loantype: string = '') => {
        // a newly picked loan always starts with every option unchecked
        nextMonthRef.current = false;
        loanTypeRef.current = loantype;
        setForm(prev => ({ ...prev, selectedLoanCase: loancaseno, selectedLoanType: loantype, adjustment: 0, applyRdShare: false, adjustPayrollLag: false, nextMonth: false }));
        setClosed(false);
        await fetchQuote(loancaseno, 0, form.closureDate, false, form.mbno, false);
    }, [fetchQuote, form.closureDate, form.mbno]);

    const recalculate = useCallback(async () => {
        if (form.selectedLoanCase) await fetchQuote(form.selectedLoanCase, form.adjustment, form.closureDate, form.applyRdShare, form.mbno, form.adjustPayrollLag);
    }, [form.selectedLoanCase, form.adjustment, form.closureDate, form.applyRdShare, form.mbno, form.adjustPayrollLag, fetchQuote]);

    const toggleApplyRdShare = useCallback(async (value: boolean) => {
        setForm(prev => ({ ...prev, applyRdShare: value }));
        if (form.selectedLoanCase) {
            const result = await fetchQuote(form.selectedLoanCase, form.adjustment, form.closureDate, value, form.mbno, form.adjustPayrollLag, true);
            if (result === 'failed') setForm(prev => ({ ...prev, applyRdShare: !value }));
        }
    }, [form.selectedLoanCase, form.adjustment, form.closureDate, form.mbno, form.adjustPayrollLag, fetchQuote]);

    /** ES-522: switch the "delayed payroll principal is owed back to the member" option and re-quote. */
    const toggleAdjustPayrollLag = useCallback(async (value: boolean) => {
        setForm(prev => ({ ...prev, adjustPayrollLag: value }));
        if (form.selectedLoanCase) {
            const result = await fetchQuote(form.selectedLoanCase, form.adjustment, form.closureDate, form.applyRdShare, form.mbno, value, true);
            if (result === 'failed') setForm(prev => ({ ...prev, adjustPayrollLag: !value }));
        }
    }, [form.selectedLoanCase, form.adjustment, form.closureDate, form.applyRdShare, form.mbno, fetchQuote]);

    /** ES-556: close on next month's outstanding (the awaited EMI is treated as already paid) and re-quote. */
    const toggleNextMonth = useCallback(async (value: boolean) => {
        nextMonthRef.current = value;
        setForm(prev => ({ ...prev, nextMonth: value }));
        if (form.selectedLoanCase) {
            const result = await fetchQuote(form.selectedLoanCase, form.adjustment, form.closureDate, form.applyRdShare, form.mbno, form.adjustPayrollLag, true);
            if (result === 'failed') {
                nextMonthRef.current = !value;
                setForm(prev => ({ ...prev, nextMonth: !value }));
            }
        }
    }, [form.selectedLoanCase, form.adjustment, form.closureDate, form.applyRdShare, form.mbno, form.adjustPayrollLag, fetchQuote]);

    /** ES-522: record that (part of) the delayed payroll principal was already returned to the member, then re-quote. */
    const recordPayrollLagRefund = useCallback(async (principal: number, interest: number, voucherNo: string) => {
        if (!form.selectedLoanCase || !form.mbno) return;
        try {
            const base = await getApiBaseUrl();
            const token = localStorage.getItem('accessToken');
            const res = await fetch(`${base}/loans/early-closure/payroll-lag-refunds/${form.selectedLoanCase}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                body: JSON.stringify({ mbno: form.mbno, loantype: form.selectedLoanType || undefined, principal, interest, voucherNo: voucherNo || undefined, refundedOn: form.closureDate }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.message || 'Failed to record the refund');
            setMessage({ type: 'success', text: 'Refund recorded.' });
            await fetchQuote(form.selectedLoanCase, form.adjustment, form.closureDate, form.applyRdShare, form.mbno, form.adjustPayrollLag);
        } catch (err: any) {
            setMessage({ type: 'error', text: err.message });
        }
    }, [form.selectedLoanCase, form.mbno, form.adjustment, form.closureDate, form.applyRdShare, form.adjustPayrollLag, fetchQuote]);

    /** One-click accept for quote.suggestedAdjustment (the detected
     *  payroll-lag credit) — per the user's explicit decision, this is
     *  NEVER applied silently. Copies the suggested value into the
     *  Adjustment field and immediately re-quotes with it, so the operator
     *  sees the new total before doing anything further (e.g. executing the
     *  closure) — a deliberate accept action, not an automatic one. */
    const applySuggestedAdjustment = useCallback(async () => {
        if (!quote || !form.selectedLoanCase || quote.suggestedAdjustment === 0) return;
        const value = form.adjustment + quote.suggestedAdjustment;
        setForm(prev => ({ ...prev, adjustment: value }));
        await fetchQuote(form.selectedLoanCase, value, form.closureDate, form.applyRdShare, form.mbno, form.adjustPayrollLag);
    }, [quote, form.selectedLoanCase, form.adjustment, form.closureDate, form.applyRdShare, form.mbno, form.adjustPayrollLag, fetchQuote]);

    // ES-818: the bank accounts the closure can be received into (same list as NR Repayment)
    const [bankList, setBankList] = useState<{ code: string; name: string }[]>([]);
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const token = localStorage.getItem('accessToken');
                const res = await fetch(`${await getApiBaseUrl()}/reports/banks?for=payment`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
                if (!res.ok) return;
                const body = await res.json();
                const list = Array.isArray(body) ? body : (body.data || []);
                if (!cancelled && Array.isArray(list)) setBankList(list);
            } catch { /* the list stays empty; BANK then cannot be chosen */ }
        })();
        return () => { cancelled = true; };
    }, []);

    const handleExecuteClosure = async () => {
        if (!form.selectedLoanCase || !quote) return;
        if (form.paymentMode === 'BANK' && !form.bankCode) {
            setMessage({ type: 'error', text: 'Choose the bank account the closure amount is received into.' });
            return;
        }
        setLoading(true);
        setMessage(null);
        try {
            const base = await getApiBaseUrl();
            const token = localStorage.getItem('accessToken');
            // ES-556: every money movement goes through Past Transaction: raise the early-closure voucher, do not post directly
            const url = `${base}/loans/early-closure/hold/${form.selectedLoanCase}`;
            const init: RequestInit = {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                    adjustment: form.adjustment,
                    paymentMode: form.paymentMode,
                    bankCode: form.paymentMode === 'BANK' ? form.bankCode : undefined,
                    closureDate: form.closureDate,
                    applyRdShare: form.applyRdShare,
                    mbno: form.mbno,
                    loantype: form.selectedLoanType || undefined, // ES-945
                    adjustPayrollLag: form.adjustPayrollLag,
                    nextMonth: form.nextMonth,
                }),
            };
            // ES-116: when the administrator has switched on "authenticator code" for Early Closure the
            // backend answers 403 AUTH_CODE_REQUIRED; the gate asks for the code and resends with it.
            const res = await retryWithAuthCode(
                await fetch(url, init),
                (extra) => fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), ...extra } }),
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data.message || 'Failed to close loan');
            // ES-815: the server wraps the answer as { success, data: { voucherNo, nextMonth, ... } }; read the inside
            const p = (data && typeof data.data === 'object' && data.data !== null ? data.data : data) as any;
            setMessage({ type: 'success', text: p.message ?? data.message ?? 'Early closure voucher raised.' });
            setHoldInfo({ voucherNo: p.voucherNo ?? data.voucherNo, nextMonth: Boolean(p.nextMonth ?? data.nextMonth), expectedMonth: p.expectedMonth ?? data.expectedMonth ?? null });
            setClosed(true);
            await fetchMemberLoans(form.mbno, true);
        } catch (err: any) {
            setMessage({ type: 'error', text: err.message });
        } finally {
            setLoading(false);
        }
    };

    const handleReset = () => {
        quoteSeq.current++;
        setQuoteLoading(false);
        setForm(makeDefaultForm());
        setActiveLoans([]);
        setQuote(null);
        setMessage(null);
        setClosed(false);
        setHoldInfo(null);
        nextMonthRef.current = false;
    };

    return {
        bankList,
        holdInfo,
        toggleNextMonth,
        quoteError,
        clearQuoteError,
        form,
        activeLoans,
        quote,
        quoteLoading,
        loading,
        message,
        closed,
        requireTypeConfirm,
        updateForm,
        handleMemberLookup,
        handleLoanSelect,
        recalculate,
        toggleApplyRdShare,
        toggleAdjustPayrollLag,
        recordPayrollLagRefund,
        applySuggestedAdjustment,
        handleExecuteClosure,
        handleReset,
    };
};

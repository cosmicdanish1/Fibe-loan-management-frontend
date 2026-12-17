// hook/useLoanPayment.ts

import { useState, useCallback, useEffect, useRef } from 'react';
import dayjs from 'dayjs';
import {
    LoanPaymentData,
    ModalData,
    LoanPaymentHookReturn,
    LoanCase,
    PaymentEntry
} from '../interface/LoanPaymentInterfaces';
import { API_ROUTES, getApiBaseUrl } from '../../../../services/apiVersionConfig';
import { apiService } from '../../../../services/api';
import { useAuth } from '../../../../auth/context/AuthContext';
import { useTranslation } from 'react-i18next';
import { showDialog4 as showDialog } from '@/utils/dialog';

// BUG FIX: removed 'message' and 'Modal' from antd — both silently fail in Electron renderer windows.
// All notifications now use window.electronAPI?.showMessageBox (native OS dialog).

// BUG FIX: Modal.confirm is also broken in Electron — replaced with native question dialog.
const showConfirm = async (title: string, detail: string): Promise<boolean> => {
    if ((window as any).electronAPI?.showMessageBox) {
        const result = await (window as any).electronAPI.showMessageBox({
            type: 'question',
            title: 'Loan Payment',
            message: title,
            detail,
            buttons: ['Confirm', 'Cancel'],
            defaultId: 0,
            cancelId: 1,
        });
        return result?.response === 0;
    }
    return window.confirm(`${title}\n\n${detail}`);
};

export const useLoanPayment = (): LoanPaymentHookReturn => {
  const { t } = useTranslation();
    // Logged-in user for the voucher's createdBy (hook must stay usable even if
    // rendered outside an AuthProvider, so the throw is swallowed).
    let authUsername = '';
    try { authUsername = useAuth().user?.username || ''; } catch { /* no provider */ }

    // Save in-flight flag. The ref is set synchronously so two fast clicks
    // (button + toolbar) cannot both pass the guard; the state drives the UI.
    const savingRef = useRef(false);
    const [isSaving, setIsSaving] = useState(false);
    // Sequence guard for loan-case loading, plus the case the form is
    // currently fully loaded for (Save is blocked unless it matches).
    const loanCaseSeq = useRef(0);
    const loadedCaseRef = useRef('');
    const [formData, setFormData] = useState<LoanPaymentData>({
        loanCaseNo: '',
        memberNo: '',
        memberName: '',
        sanctionAmount: '',
        officeNo: '',
        subDivision: '',
        hCode: '',
        hName: '',
        paymentMode: 'cash',
        chequeDate: dayjs(),
        chequeNo: '',
        bankName: '',
        narration: '',
        sanctionLoanAmount: '',
        noOfInstallments: ''
    });

    const [modalData, setModalData] = useState<ModalData>({
        isOpen: false,
        loanCaseNo: '',
        loanType: '',
        memberNo: '',
        memberName: '',
        officeNo: '',
        subDivision: '',
        appliedAmount: '',
        applicationDate: '',
        basicPay: '',
        currentBalance: '0',
        shareAmount: '',
        purpose: '',
        formNumber: '0',
        surety1Gr: '',
        surety1Name: '',
        surety1Office: '',
        surety1Division: '',
        surety1LoanBalance: '0',
        surety2Gr: '',
        surety2Name: '',
        surety2Office: '',
        surety2Division: '',
        surety2LoanBalance: '0',
        sanctionedAmount: '',
        sanctionDate: '',
        noOfInstallments: '',
        rate: '',
        penalRate: '',
        installmentAmount: '',
        intAmount: ''
    });

    const [loanCases, setLoanCases] = useState<LoanCase[]>([]);
    const [isLoadingCases, setIsLoadingCases] = useState(false);
    const [actualAmount, setActualAmount] = useState(0);
    const [bankBalance, setBankBalance] = useState(0);
    const [totalReceipt, setTotalReceipt] = useState(0);
    const [totalPayment, setTotalPayment] = useState(0);
    const [voucherEntries, setVoucherEntries] = useState<PaymentEntry[]>([]);
    const [headList, setHeadList] = useState<{ code: string; name: string }[]>([]);
    const [bankList, setBankList] = useState<{ code: string; name: string }[]>([]);
    // A re-agreement is not a disbursement: nothing is paid out, only NR interest + penalty are collected.
    const [reagreement, setReagreement] = useState<any | null>(null);

    useEffect(() => {
        const sanctionAmt = parseFloat(formData.sanctionLoanAmount) || 0;
        let receipts = 0;
        let payments = 0;
        voucherEntries.forEach(entry => {
            if (entry.rp === 'Receipt') receipts += entry.amount || 0;
            else if (entry.rp === 'Payment') payments += entry.amount || 0;
        });
        setTotalReceipt(receipts);
        setTotalPayment(payments);
        // Actual Amount = Sanction - all deductions (Receipt entries); for a re-agreement it is simply what is collected
        setActualAmount(reagreement ? receipts : sanctionAmt - receipts);
    }, [voucherEntries, formData.sanctionLoanAmount, reagreement]);

    useEffect(() => {
        fetchPendingLoans();
        fetchHeadList();
        fetchBankList();
    }, []);

    // Live balance of the disbursing account — cash (A1001) or the selected bank account
    const activeAccount = formData.paymentMode === 'bank' ? (formData.bankName || 'A1001') : 'A1001';
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const token = localStorage.getItem('accessToken');
                const response = await fetch(`${await getApiBaseUrl()}/utilities/head-balance/${activeAccount}`, {
                    headers: token ? { Authorization: `Bearer ${token}` } : {}
                });
                if (!response.ok) { if (!cancelled) setBankBalance(0); return; }
                const result = await response.json();
                const bal = result?.data?.balance ?? result?.data?.data?.balance ?? 0;
                if (!cancelled) setBankBalance(Number(bal) || 0);
            } catch { if (!cancelled) setBankBalance(0); }
        })();
        return () => { cancelled = true; };
    }, [activeAccount]);

    const fetchBankList = async () => {
        try {
            const endpoint = `${API_ROUTES.reports.banks()}?for=payment`; // ES-814: only heads a payment may post to
            const token = localStorage.getItem('accessToken');
            const response = await fetch(`${await getApiBaseUrl()}${endpoint}`, {
                headers: token ? { Authorization: `Bearer ${token}` } : {}
            });
            if (response.ok) {
                const result = await response.json();
                const banks = Array.isArray(result) ? result : (result.data || []);
                setBankList(Array.isArray(banks) ? banks : []);
            } else {
                setBankList([]);
            }
        } catch (error) {
            console.error('Error fetching bank list:', error);
            setBankList([]);
        }
    };

    const fetchHeadList = async () => {
        try {
            const endpoint = API_ROUTES.reports.heads();
            const token = localStorage.getItem('accessToken');
            const response = await fetch(`${await getApiBaseUrl()}${endpoint}`, {
                headers: token ? { Authorization: `Bearer ${token}` } : {}
            });
            if (response.ok) {
                const result = await response.json();
                const heads = Array.isArray(result) ? result : (result.data || []);
                setHeadList(Array.isArray(heads) ? heads : []);
            } else {
                setHeadList([]);
            }
        } catch (error) {
            console.error('Error fetching head list:', error);
            setHeadList([]);
        }
    };

    const addVoucherEntry = useCallback(() => {
        setVoucherEntries(prev => {
            const nextSrNo = (prev.length + 1).toString();
            const newEntry: PaymentEntry = {
                key: Date.now().toString(),
                srNo: nextSrNo,
                code: '',
                name: '',
                rp: 'Receipt',  // Default to Receipt = deduction from loan amount
                amount: 0
            };
            return [...prev, newEntry];
        });
    }, []);

    const updateVoucherEntry = useCallback((index: number, field: keyof PaymentEntry, value: any) => {
        setVoucherEntries(prev => {
            const newEntries: PaymentEntry[] = [...prev];
            const entry: PaymentEntry = { ...newEntries[index] } as PaymentEntry;
            if (field === 'code') {
                entry.code = value;
                const head = headList.find(h => h.code === value);
                if (head) entry.name = head.name;
            } else if (field === 'amount') {
                const n = parseFloat(value);
                entry.amount = Number.isFinite(n) && n > 0 ? n : 0;
            } else {
                (entry as any)[field] = value;
            }
            const updatedEntries = [...newEntries];
            updatedEntries[index] = entry;
            return updatedEntries;
        });
    }, [headList]);

    const removeVoucherEntry = useCallback((index: number) => {
        setVoucherEntries(prev => prev.filter((_, i) => i !== index));
    }, []);

    const fetchPendingLoans = async () => {
        setIsLoadingCases(true);
        try {
            const endpoint = API_ROUTES.loans.sanctioned();
            const token = localStorage.getItem('accessToken');
            const response = await fetch(`${await getApiBaseUrl()}${endpoint}`, {
                headers: token ? { Authorization: `Bearer ${token}` } : {}
            });
            if (response.ok) {
                const result = await response.json();
                const loans = Array.isArray(result) ? result : (result.data || []);
                setLoanCases(loans);
            } else {
                setLoanCases([]);
            }
        } catch (error) {
            console.error('Error fetching pending loans:', error);
            setLoanCases([]);
        } finally {
            setIsLoadingCases(false);
        }
    };

    const updateField = useCallback((field: keyof LoanPaymentData, value: any) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    }, []);

    const updateModalField = useCallback((field: keyof ModalData, value: any) => {
        setModalData(prev => ({ ...prev, [field]: value }));
    }, []);

    const handleLoanCaseChange = async (caseNo: string) => {
        const seq = ++loanCaseSeq.current;
        loadedCaseRef.current = '';
        if (!caseNo) {
            handleReset(true);
            return;
        }
        // Drop the previous case's data right away so it can never mix with the new case.
        setFormData(prev => ({ ...prev, loanCaseNo: caseNo, memberNo: '', memberName: '', sanctionLoanAmount: '' }));
        setVoucherEntries([]);
        setReagreement(null);
        try {
            const endpoint = API_ROUTES.loans.caseDetails(caseNo);
            const token = localStorage.getItem('accessToken');
            const response = await fetch(`${await getApiBaseUrl()}${endpoint}`, {
                headers: token ? { Authorization: `Bearer ${token}` } : {}
            });
            if (seq !== loanCaseSeq.current) return;
            if (response.ok) {
                const result = await response.json();
                if (seq !== loanCaseSeq.current) return;
                const loanData = result.data;
                if (!loanData) return;
                const sancAmt = loanData.sanctionedAmount || loanData.appliedAmount || '0';
                setFormData(prev => ({
                    ...prev,
                    memberNo: loanData.memberNo,
                    memberName: loanData.memberName,
                    sanctionAmount: loanData.appliedAmount,
                    sanctionLoanAmount: sancAmt,
                    noOfInstallments: loanData.noOfInstallments,
                    officeNo: loanData.officeName || loanData.officeNo,
                    subDivision: loanData.subDivision,
                    hCode: loanData.hCode,
                    hName: loanData.hName,
                }));
                setModalData(prev => ({
                    ...prev,
                    loanCaseNo: loanData.loanCaseNo,
                    loanType: loanData.loanType,
                    memberNo: loanData.memberNo,
                    memberName: loanData.memberName,
                    officeNo: loanData.officeNo,
                    subDivision: loanData.subDivision,
                    appliedAmount: loanData.appliedAmount,
                    applicationDate: loanData.applicationDate,
                    basicPay: loanData.basicPay,
                    currentBalance: loanData.currentBalance,
                    shareAmount: loanData.shareAmount,
                    purpose: loanData.purpose,
                    formNumber: loanData.formNumber,
                    rate: loanData.rate,
                    penalRate: loanData.penalRate,
                    noOfInstallments: loanData.noOfInstallments,
                    installmentAmount: loanData.installmentAmount,
                    sanctionedAmount: sancAmt,
                    sanctionDate: loanData.sanctionDate || '',
                    surety1Gr: loanData.surety1Gr || '0',
                    surety1Name: loanData.surety1Name || '',
                    surety1Office: loanData.surety1Office || '',
                    surety1LoanBalance: loanData.surety1LoanBalance || '0',
                    surety2Gr: loanData.surety2Gr || '0',
                    surety2Name: loanData.surety2Name || '',
                    surety2Office: loanData.surety2Office || '',
                    surety2LoanBalance: loanData.surety2LoanBalance || '0',
                }));
                // Auto-populate RD/Share shortfall deductions (Regular Loan only —
                // the backend returns an exempt/zero result for ALN/ELN, so this
                // is a no-op for those types without needing a client-side check).
                //
                // Pushing these into voucherEntries (rather than a separate
                // read-only panel) means they show up in the existing Transaction
                // Breakdown table AND flow through the existing
                // `actualAmount = sanctionAmt - receipts` effect above — so
                // "ACTUAL AMOUNT" already reflects the net payable with no extra
                // wiring. The backend's own save-time computation
                // (getDisbursementDeductions) recognises these by GL code and
                // won't double them.
                //
                // BUG FIX: this used to omit loanType entirely, so the backend's
                // now-type-scoped rule treated every loan as exempt and always
                // returned zero — the deduction never appeared for a real
                // Regular Loan. It also skipped the deduction whenever the
                // member had ANY existing loan ("top-up detection"), which is
                // backwards — a top-up is exactly the case this rule is for
                // (see the matching fix in voucher.service.ts). And it hardcoded
                // stale codes (L1001 was right, but FD/'A003' was a nonexistent
                // head — RD has no head of its own and posts to L1004
                // elsewhere in this app). Head codes now come from the
                // eligibility response itself, so they always match whatever is
                // actually configured on the Business Rules screen.
                setVoucherEntries([]);
                const ra = loanData.applicationKind === 'REAGREEMENT' ? (loanData.reagreement || null) : null;
                setReagreement(ra);
                if (ra) {
                    // Receipts of NR interest and penalty (the server builds the real voucher lines; these are shown read-only)
                    const raEntries: PaymentEntry[] = [];
                    // ES-46: per-loan-type child of I1002 (mirrors interestHeadForLoanType on the server)
                    const raInterestHead = loanData.loanType === 'RLN' ? 'I1013' : loanData.loanType === 'ALN' ? 'I1014' : 'I1002';
                    if (Number(ra.collect?.nrInterest) > 0) raEntries.push({ key: 'ra-nr', srNo: '1', code: raInterestHead, name: 'NR interest recovered (re-agreement)', rp: 'Receipt', amount: Number(ra.collect.nrInterest) });
                    if (Number(ra.collect?.penalty) > 0) raEntries.push({ key: 'ra-pen', srNo: String(raEntries.length + 1), code: raInterestHead, name: 'Penalty recovered (re-agreement)', rp: 'Receipt', amount: Number(ra.collect.penalty) });
                    setVoucherEntries(raEntries);
                }
                loadedCaseRef.current = caseNo;
                const memberNo = loanData.memberNo;
                const loanAmount = parseFloat(sancAmt) || 0;
                const loanType = loanData.loanType;
                if (!ra && memberNo && loanAmount > 0) {
                    try {
                        const eligResp = await fetch(
                            `${await getApiBaseUrl()}/loans/eligibility/${memberNo}?amount=${loanAmount}&loanType=${loanType}`,
                            { headers: token ? { Authorization: `Bearer ${token}` } : {} }
                        );
                        if (seq !== loanCaseSeq.current) return;
                        if (eligResp.ok) {
                            const eligResult = await eligResp.json();
                            if (seq !== loanCaseSeq.current) return;
                            const elig = eligResult.data || eligResult;
                            const autoEntries: PaymentEntry[] = [];

                            if (elig.shareShortfall > 0) {
                                autoEntries.push({
                                    key: 'auto-share-' + Date.now(),
                                    srNo: '1',
                                    code: elig.shareHeadCode || 'L1001',
                                    name: `SHARE VALUE (${elig.sharePct}% shortfall)`,
                                    rp: 'Receipt',
                                    amount: elig.shareShortfall,
                                });
                            }
                            if (elig.rdShortfall > 0) {
                                autoEntries.push({
                                    key: 'auto-rd-' + Date.now(),
                                    srNo: String(autoEntries.length + 1),
                                    code: elig.rdHeadCode || 'L1004',
                                    name: `RD/CD (${elig.rdPct}% shortfall)`,
                                    rp: 'Receipt',
                                    amount: elig.rdShortfall,
                                });
                            }
                            if (autoEntries.length > 0) {
                                setVoucherEntries(autoEntries);
                            }
                        }
                    } catch (e) {
                        console.warn('[LoanPayment] Could not fetch eligibility for auto-deductions:', e);
                    }
                }
            }
        } catch (error) {
            console.error('Error fetching loan case details:', error);
        }
    };

    // Always-on listener for the Sanction window's "loan-sanctioned" signal.
    // It used to be attached only when the Sanction button was clicked, and it
    // reloaded the dropdown only when the sanctioned case was the one already
    // selected here. A case being sanctioned is by definition not yet in this
    // list, so the dropdown stayed stale until the window was closed and reopened.
    // Now every sanction reloads the list, and the new case is selected for the
    // clerk when nothing is selected yet. Refs keep the handler on current state.
    const currentCaseRef = useRef('');
    currentCaseRef.current = formData.loanCaseNo;
    const selectCaseRef = useRef<(caseNo: string) => void>(() => { });
    selectCaseRef.current = (caseNo: string) => { void handleLoanCaseChange(caseNo); };

    useEffect(() => {
        const api = (window as any).electronAPI;
        if (!api?.on) return;
        // The shared IPC bridge calls listeners as (event, ...args): the payload is the SECOND argument.
        const off = api.on('loan-sanctioned', async (_event: any, data: any) => {
            if (!data?.loanCaseNo) return;
            const sanctioned = String(data.loanCaseNo);
            if (localSanctionRef.current === sanctioned) { localSanctionRef.current = ''; return; }
            await fetchPendingLoans();
            if (!currentCaseRef.current) {
                selectCaseRef.current(sanctioned);
            } else if (currentCaseRef.current === sanctioned) {
                updateField('sanctionLoanAmount', data.sanctionedAmount);
                showDialog('info', 'Loan Payment', t('Loan Sanctioned'), t('Loan Case {{1}} has been sanctioned for ₹{{2}}.', { 1: data.loanCaseNo, 2: parseFloat(data.sanctionedAmount).toLocaleString('en-IN') }));
            }
        });
        return () => { if (typeof off === 'function') off(); };
    }, []);

    // Sanction happens in a dialog inside this screen (same form as the Loan Sanction window),
    // so the clerk never leaves Loan Payment and there is no second window to keep in step.
    const [isSanctionOpen, setIsSanctionOpen] = useState(false);
    const openSanctionWindow = useCallback(() => setIsSanctionOpen(true), []);
    const closeSanctionDialog = useCallback(() => setIsSanctionOpen(false), []);

    // Called by the dialog right after the sanction is saved: reload the list and open that case here.
    const localSanctionRef = useRef('');
    const handleSanctionedInDialog = useCallback(async (caseNo: string) => {
        localSanctionRef.current = caseNo;   // the broadcast of this same sanction must not repeat the work
        setIsSanctionOpen(false);
        await fetchPendingLoans();
        void handleLoanCaseChange(caseNo);
    }, []);

    // "Sign": the member's signature on file (Member Master / Signature Scanning), or "No signature available for display"
    const [isSignatureOpen, setIsSignatureOpen] = useState(false);
    const [signatureLoading, setSignatureLoading] = useState(false);
    const [signatureUrl, setSignatureUrl] = useState('');
    const signatureSeq = useRef(0);
    const releaseSignature = () => setSignatureUrl(prev => { if (prev) URL.revokeObjectURL(prev); return ''; });
    const openSignature = useCallback(() => {
        const mbno = String(formData.memberNo || '').trim();
        if (!mbno) {
            void showDialog('warning', 'Loan Payment', t('Member Required'), t('Please select a loan case first, so the member is known.'));
            return;
        }
        const seq = ++signatureSeq.current;
        releaseSignature();
        setSignatureLoading(true);
        setIsSignatureOpen(true);
        apiService.fetchProtectedFile(`/members/master/${encodeURIComponent(mbno)}/signature`)
            .then(blob => { if (seq === signatureSeq.current) setSignatureUrl(blob ? URL.createObjectURL(blob) : ''); })
            .catch(() => { if (seq === signatureSeq.current) setSignatureUrl(''); })
            .finally(() => { if (seq === signatureSeq.current) setSignatureLoading(false); });
    }, [formData.memberNo, t]);
    const closeSignature = useCallback(() => {
        signatureSeq.current++;
        setIsSignatureOpen(false);
        setSignatureLoading(false);
        releaseSignature();
    }, []);

    const closeModal = useCallback(() => {
        setModalData(prev => ({ ...prev, isOpen: false }));
    }, []);

    const handleModalSave = async () => {
        try {
            const sanctionData = {
                sanctionedAmount: modalData.sanctionedAmount,
                sanctionDate: modalData.sanctionDate,
                noOfInstallments: parseInt(modalData.noOfInstallments) || 0,
                rate: parseFloat(modalData.rate) || 0,
                penalRate: parseFloat(modalData.penalRate) || 0,
                installmentAmount: parseFloat(modalData.installmentAmount) || 0
            };

            const endpoint = API_ROUTES.loans.sanction(modalData.loanCaseNo);
            const token = localStorage.getItem('accessToken');
            const response = await fetch(`${await getApiBaseUrl()}${endpoint}`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {})
                },
                body: JSON.stringify(sanctionData)
            });

            if (response.ok) {
                updateField('sanctionLoanAmount', modalData.sanctionedAmount);
                updateField('noOfInstallments', modalData.noOfInstallments);
                await showDialog('info', 'Loan Payment', t('Loan Sanctioned'), t('Loan Case {{1}} has been sanctioned for ₹{{2}}.', { 1: modalData.loanCaseNo, 2: parseFloat(modalData.sanctionedAmount).toLocaleString('en-IN') }));
                closeModal();
                fetchPendingLoans();
            } else {
                throw new Error('Failed to save sanction');
            }
        } catch (error: any) {
            console.error('Error saving sanction:', error);
            await showDialog('error', 'Loan Payment', t('Sanction Failed'), t('Failed to save loan sanction. Technical: {{1}}', { 1: error.message }));
        }
    };

    const handleSave = async () => {
        if (savingRef.current) return;
        savingRef.current = true;
        setIsSaving(true);
        try {
            await doSave();
        } finally {
            savingRef.current = false;
            setIsSaving(false);
        }
    };

    const doSave = async () => {
        if (!formData.loanCaseNo) {
            await showDialog('warning', 'Loan Payment', t('Loan Case Required'), t('Please select a loan case before generating the voucher.'));
            return;
        }
        if (!formData.sanctionLoanAmount || parseFloat(formData.sanctionLoanAmount) <= 0) {
            await showDialog('warning', 'Loan Payment', t('Loan Not Sanctioned'), t('Please sanction the loan first before generating the payment voucher.'));
            return;
        }
        if (loadedCaseRef.current !== formData.loanCaseNo) {
            await showDialog('warning', 'Loan Payment', t('Loan Case Not Loaded'), t('The selected loan case is still loading or failed to load. Please wait or re-select the case.'));
            return;
        }
        if (voucherEntries.some(e => !Number.isFinite(e.amount) || e.amount < 0)) {
            await showDialog('warning', 'Loan Payment', t('Invalid Amount'), t('Deduction amounts must be zero or more.'));
            return;
        }
        if (!reagreement && actualAmount <= 0) {
            await showDialog('warning', 'Loan Payment', t('Invalid Payout'), t('The deductions equal or exceed the sanctioned amount, so the payout would be zero or negative. Please correct the breakdown.'));
            return;
        }
        const actor = authUsername || (() => { try { return JSON.parse(localStorage.getItem('user') || '{}')?.username || ''; } catch { return ''; } })();
        if (!actor) {
            await showDialog('warning', 'Loan Payment', t('Not Signed In'), t('Could not determine the logged-in user. Please sign in again.'));
            return;
        }
        // BUG FIX: validate cheque fields for bank mode
        if (formData.paymentMode === 'bank' || formData.paymentMode === 'BANK') {
            if (!formData.chequeNo) {
                await showDialog('warning', 'Loan Payment', t('Cheque Number Required'), t('Please enter the cheque number for bank/cheque payment mode.'));
                return;
            }
            if (!formData.bankName) {
                await showDialog('warning', 'Loan Payment', t('Bank Name Required'), t('Please enter the bank name for bank/cheque payment mode.'));
                return;
            }
        }

        try {
            // Build full breakdown: main loan payment + user-added deduction entries
            const sanctionAmt = parseFloat(formData.sanctionLoanAmount) || 0;
            const mainLoanEntry: PaymentEntry = {
                key: 'main',
                srNo: '0',
                code: formData.hCode || 'A1047',
                name: formData.hName || 'EMERGENCY LOAN',
                rp: 'Payment',
                amount: sanctionAmt
            };
            const fullBreakdown = reagreement ? voucherEntries : [mainLoanEntry, ...voucherEntries];

            const voucherData = {
                loanCaseNo: formData.loanCaseNo,
                paymentMode: formData.paymentMode.toUpperCase(),
                actualAmount: actualAmount || sanctionAmt,
                bankName: formData.bankName,
                chequeNo: formData.chequeNo,
                chequeDate: formData.chequeDate ? formData.chequeDate.format('YYYY-MM-DD') : null,
                narration: formData.narration || (reagreement ? `Loan re-agreement for case ${formData.loanCaseNo}` : `Loan disbursement for case ${formData.loanCaseNo}`),
                breakdown: fullBreakdown,
                createdBy: actor
            };

            const endpoint = API_ROUTES.transactions.generateLoanVoucher();
            const token = localStorage.getItem('accessToken');
            const response = await fetch(`${await getApiBaseUrl()}${endpoint}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {})
                },
                body: JSON.stringify(voucherData)
            });

            if (!response.ok) {
                // ES-444: show the server's own sentence, not the raw JSON ("400 — {"statusCode":400,...}")
                const errorText = await response.text();
                let reason = errorText;
                try {
                    const j = JSON.parse(errorText);
                    reason = Array.isArray(j?.message) ? j.message.join('; ') : (j?.message || j?.error || errorText);
                } catch { /* not JSON: use the text as it is */ }
                throw new Error(String(reason).slice(0, 400));
            }

            const result = await response.json();
            const vNo = result.voucherNo || result.data?.voucherNo;

            await showDialog(
                'info',
                'Loan Payment',
                reagreement ? t('Re-agreement Voucher Generated!') : t('Loan Voucher Generated!'),
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `VOUCHER NO    : ${vNo || '—'}\n` +
                `LOAN CASE     : ${formData.loanCaseNo}\n` +
                `MEMBER        : ${formData.memberNo} — ${formData.memberName}\n` +
                (reagreement
                    ? `PRINCIPAL      : ₹${parseFloat(formData.sanctionLoanAmount).toLocaleString('en-IN')} (carried over, nothing paid out)\nTO COLLECT    : ₹${(actualAmount || 0).toLocaleString('en-IN')} (NR interest + penalty)\n`
                    : `AMOUNT        : ₹${parseFloat(formData.sanctionLoanAmount).toLocaleString('en-IN')}\n`) +
                `MODE          : ${formData.paymentMode.toUpperCase()}\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `✓ Voucher staged (status: PENDING)\n` +
                `➜ Go to 'Pass Transactions' to post to ledger`
            );

            fetchPendingLoans();
            handleReset(true);

        } catch (error: any) {
            console.error('Error saving voucher:', error);
            await showDialog('error', 'Loan Payment', t('Voucher Generation Failed'), t('Failed to generate loan voucher. Technical: {{1}}', { 1: error.message }));
        }
    };

    const handleReset = useCallback((skipConfirm = false) => {
        const doReset = () => {
            loanCaseSeq.current++;
            loadedCaseRef.current = '';
            setFormData({
                loanCaseNo: '',
                memberNo: '',
                memberName: '',
                sanctionAmount: '',
                officeNo: '',
                subDivision: '',
                hCode: '',
                hName: '',
                paymentMode: 'cash',
                chequeDate: dayjs(),
                chequeNo: '',
                bankName: '',
                narration: '',
                sanctionLoanAmount: '',
                noOfInstallments: ''
            });
            setVoucherEntries([]);
            setReagreement(null);
        };

        if (skipConfirm) {
            doReset();
        } else {
            // BUG FIX: Modal.confirm silently no-ops in Electron — replaced with native confirm dialog
            showConfirm('Reset Form?', 'This will clear all current inputs and the voucher breakdown. Continue?')
                .then(confirmed => { if (confirmed) doReset(); });
        }
    }, []);

    const handleExit = useCallback(() => {
        if ((window as any).electron?.ipcRenderer) {
            (window as any).electron.ipcRenderer.send('window-close');
        }
    }, []);

    return {
        reagreement,
        formData,
        modalData,
        loanCases,
        isLoadingCases,
        isSaving,
        actualAmount,
        bankBalance,
        totalReceipt,
        totalPayment,
        data: voucherEntries,
        updateField,
        updateModalField,
        headList,
        bankList,
        addVoucherEntry,
        updateVoucherEntry,
        removeVoucherEntry,
        handleLoanCaseChange,
        openSanctionWindow,
        isSanctionOpen,
        closeSanctionDialog,
        handleSanctionedInDialog,
        isSignatureOpen,
        signatureLoading,
        signatureUrl,
        openSignature,
        closeSignature,
        closeModal,
        handleModalSave,
        handleSave,
        handleReset,
        handleExit,
    };
};

import { useState, useCallback, useEffect, useRef } from 'react';
import dayjs from 'dayjs';
import {
    DividendPaymentData,
    DividendPaymentHookReturn,
    DividendEntry
} from '../interface/DividendPaymentInterfaces';
import { apiService } from '../../../../../services/api';
import { useTranslation } from 'react-i18next';
import { showDialog4 as showDialog } from '@/utils/dialog';

export const useDividendPayment = (): DividendPaymentHookReturn => {
  const { t } = useTranslation();
    const [formData, setFormData] = useState<DividendPaymentData>({
        memberNo: '',
        subDivision: '',
        paymentMode: 'cash',
        transDate: dayjs().format('YYYY-MM-DD'),
        chequeDate: dayjs(),
        chequeNo: '',
        bankName: '',
        bankCode: '',
        narration: ''
    });

    const [actualAmount, setActualAmount] = useState(0);
    const [bankBalance, setBankBalance] = useState(0);
    const [bankAccounts, setBankAccounts] = useState<{ code: string; name: string }[]>([]);
    const [data, setData] = useState<DividendEntry[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [showLookupModal, setShowLookupModal] = useState(false);

    // Load real bank current accounts (from /reports/banks) for the pay-from selector
    useEffect(() => {
        apiService.getBankList(true)
            .then(response => {
                const banks = Array.isArray(response.data) ? response.data : (response.data?.data || []);
                const mapped = (Array.isArray(banks) ? banks : []).map((b: any) => ({ code: b.code, name: b.name || b.head_name || b.code }));
                if (mapped.length > 0) {
                    setBankAccounts(mapped);
                    setFormData(prev => prev.bankCode ? prev : { ...prev, bankCode: mapped[0]?.code ?? prev.bankCode });
                }
            })
            .catch(() => { /* leave empty */ });
    }, []);

    // Live balance of the funding account — cash (A1001) for cash, the selected bank for bank
    const activeAccount = formData.paymentMode === 'bank' ? (formData.bankCode || 'A1008') : 'A1001';
    useEffect(() => {
        let cancelled = false;
        apiService.getHeadBalance(activeAccount)
            .then(response => {
                if (cancelled) return;
                const bal = response?.data?.balance ?? response?.data?.data?.balance ?? 0;
                setBankBalance(Number(bal) || 0);
            })
            .catch(() => { if (!cancelled) setBankBalance(0); });
        return () => { cancelled = true; };
    }, [activeAccount]);

    // Member the currently loaded `data` / `actualAmount` belong to. Save is
    // blocked unless this equals formData.memberNo.
    const [loadedFor, setLoadedFor] = useState('');
    const fetchSeq = useRef(0);

    const updateField = useCallback((field: keyof DividendPaymentData, value: any) => {
        if (field === 'memberNo') {
            // Drop the previous member's dividends immediately and invalidate
            // any fetch still in flight.
            fetchSeq.current++;
            setData([]);
            setActualAmount(0);
            setLoadedFor('');
            setIsLoading(false);
        }
        setFormData(prev => ({
            ...prev,
            [field]: value
        }));
    }, []);

    const fetchPendingDividends = useCallback(async (memberNo: string) => {
        const seq = ++fetchSeq.current;
        if (!memberNo) {
            setData([]);
            setActualAmount(0);
            setLoadedFor('');
            return;
        }

        setIsLoading(true);
        try {
            const response = await apiService.getPendingDividends(memberNo);
            if (seq !== fetchSeq.current) return;
            if (response.success && Array.isArray(response.data)) {
                const entries: DividendEntry[] = response.data.map((item: any) => ({
                    key: item.id?.toString() || '',
                    id: item.id,
                    // the dividend's financial year (2026 -> 2026-27) instead of an internal "DIV-2026" code
                    wrNo: item.voucherNo || `FY ${item.year}-${String((Number(item.year) + 1) % 100).padStart(2, '0')}`,
                    year: item.year,
                    shareAmount: parseFloat(item.shareAmount || 0),
                    balance: parseFloat(item.shareAmount || 0),
                    rate: parseFloat(item.dividendRate || 0),
                    dividend: parseFloat(item.dividendAmount || 0),
                }));

                setData(entries);
                const total = entries.reduce((sum, item) => sum + item.dividend, 0);
                setActualAmount(total);
                setLoadedFor(memberNo);

                if (entries.length === 0) {
                    await showDialog('info', 'electron-react-ts', t('No Pending Dividends'), t('No pending dividends were found for this member.'));
                }
            } else {
                setData([]);
                setActualAmount(0);
                setLoadedFor('');
            }
        } catch (error: any) {
            if (seq !== fetchSeq.current) return;
            console.error('Error fetching dividends:', error);
            setData([]);
            setActualAmount(0);
            setLoadedFor('');
            await showDialog('error', t('Load Error'), t('Failed to Fetch Dividends'), t('Could not retrieve pending dividends. Technical details: {{1}}', { 1: error.message }));
        } finally {
            if (seq === fetchSeq.current) setIsLoading(false);
        }
    }, []);

    // Debounce fetch on memberNo change
    useEffect(() => {
        const timer = setTimeout(() => {
            if (formData.memberNo) {
                fetchPendingDividends(formData.memberNo);
            }
        }, 600);
        return () => clearTimeout(timer);
    }, [formData.memberNo, fetchPendingDividends]);

    const handleSave = useCallback(async () => {
        if (!formData.memberNo) {
            await showDialog('warning', t('Input Validation Error'), t('Member Required'), t('Please select a member before processing dividend payment.'));
            return;
        }
        // The loaded dividends must belong to the member currently shown
        // (they are cleared on member change and reloaded after a short debounce).
        if (loadedFor !== formData.memberNo) {
            await showDialog('warning', t('Input Validation Error'), t('Dividends Not Loaded'), t('The pending dividends for this member are still loading. Please wait a moment and try again.'));
            return;
        }
        if (data.length === 0) {
            await showDialog('warning', t('Input Validation Error'), t('No Pending Dividends'), t('There are no pending dividends to pay for this member.'));
            return;
        }
        // BUG FIX: validate amount > 0 to prevent saving ₹0 dividend records
        if (actualAmount <= 0) {
            await showDialog('warning', t('Input Validation Error'), t('Invalid Dividend Amount'), t('Total dividend amount must be greater than zero.'));
            return;
        }
        // BUG FIX: validate cheque fields when bank mode selected
        if (formData.paymentMode === 'bank') {
            if (!formData.chequeNo) {
                await showDialog('warning', t('Input Validation Error'), t('Cheque Number Required'), t('Please enter the cheque number for bank/cheque payment mode.'));
                return;
            }
            if (!formData.bankName) {
                await showDialog('warning', t('Input Validation Error'), t('Bank Name Required'), t('Please enter the bank name for bank/cheque payment mode.'));
                return;
            }
        }

        setIsLoading(true);
        try {
            const payload = {
                memberNo: formData.memberNo,
                // BUG FIX: was `vouchers: data.map(d => d.wrNo)` — sent wrNo strings but backend
                // expects `dividendIds: number[]` for `WHERE id = ANY($5)`. With the wrong key,
                // dividendIds arrived as undefined and the UPDATE dividend_master never executed,
                // leaving all dividends permanently "unpaid" in the DB.
                dividendIds: data.map(d => d.id),
                totalAmount: actualAmount,
                paymentMode: formData.paymentMode,
                transDate: formData.transDate,
                chequeNo: formData.paymentMode === 'bank' ? formData.chequeNo : null,
                chequeDate: formData.paymentMode === 'bank' ? (formData.chequeDate ? dayjs(formData.chequeDate).format('YYYY-MM-DD') : null) : null,
                bankName: formData.paymentMode === 'bank' ? formData.bankName : null,
                bankCode: formData.paymentMode === 'bank' ? (formData.bankCode || 'A1008') : 'A1001',
                narration: formData.narration || 'Dividend Payment',
            };

            const response = await apiService.processDividendPayment(payload);

            if (response.success) {
                const result = response.data;
                const vchr = result?.voucherNo || '—';
                await showDialog(
                    'info',
                    'electron-react-ts',
                    t('Dividend Payment Processed Successfully!'),
                    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                    `VOUCHER NO    : ${vchr}\n` +
                    `MEMBER NO     : ${formData.memberNo}\n` +
                    `TOTAL AMOUNT  : ₹${actualAmount.toLocaleString('en-IN')}\n` +
                    `MODE OF PAY   : ${formData.paymentMode === 'bank' ? 'Bank/Cheque' : 'Cash'}\n` +
                    `DIVIDENDS     : ${data.length} record(s) marked paid\n` +
                    (formData.paymentMode === 'bank' && formData.chequeNo ? `CHEQUE NO     : ${formData.chequeNo}\n` : '') +
                    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                    `✓ Saved to ledger\n` +
                    `✓ Dividend records marked as paid`,
                );
                handleReset();
            } else {
                // BUG FIX: was response.error — apiService returns response.message, not response.error
                await showDialog('error', t('Dividend Payment Error'), t('Payment Processing Failed'), response.message || t('An unexpected error occurred. Please try again.'));
            }
        } catch (error: any) {
            console.error('Save error:', error);
            await showDialog('error', t('System Connection Error'), t('Unable to Connect to Server'), t('Technical details: {{1}}', { 1: error.message }));
        } finally {
            setIsLoading(false);
        }
    }, [formData, data, actualAmount, loadedFor]);

    const handleReset = useCallback(() => {
        fetchSeq.current++;
        setLoadedFor('');
        setFormData(prev => ({
            memberNo: '',
            subDivision: '',
            paymentMode: 'cash',
            transDate: dayjs().format('YYYY-MM-DD'),
            chequeDate: dayjs(),
            chequeNo: '',
            bankName: '',
            bankCode: prev.bankCode, // keep the loaded default bank account
            narration: ''
        }));
        setData([]);
        setActualAmount(0);
    }, []);

    const handleExit = useCallback(() => {
        if ((window as any).electron?.ipcRenderer) {
            (window as any).electron.ipcRenderer.send('window-close');
        }
    }, []);

    return {
        formData,
        actualAmount,
        bankBalance,
        bankAccounts,
        data,
        isLoading,
        showLookupModal,
        setShowLookupModal,
        updateField,
        handleSave,
        handleReset,
        handleExit,
    };
};

import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import dayjs from 'dayjs';
import { ReceiptData, ReceiptHookReturn, ReceiptRow } from '../interfaces/ReceiptInterfaces';
import { apiService } from '../../../../../services/api';
import { useTranslation } from 'react-i18next';
import { showDialog4 as showDialog } from '@/utils/dialog';

const emptyForm = (): ReceiptData => ({
  memberNo: '',
  memberName: '',
  voucherNo: '',
  transDate: dayjs().format('YYYY-MM-DD'),
  receiptType: 'receipt',
  officeNo: '',
  month: dayjs().format('MMM').toUpperCase(),
  year: dayjs().year().toString(),
  rlnBal: 0, rlnIntt: 0,
  elnBal: 0, elnIntt: 0,
  flnBal: 0, flnIntt: 0,
  bankBal: 0,
  modeOfPay: 'cash',
  bankCode: 'A1008',
  chequeDate: dayjs().format('YYYY-MM-DD'),
  chequeNo: '',
  bankName: '',
  customerBankName: '',
  narration: '',
  rows: [],
});

/** ES-1007: the demand month offered first is the month of the working date, not of the computer clock */
const monthOf = (day: string) => ({ month: dayjs(day).format('MMM').toUpperCase(), year: day.slice(0, 4) });

const newRow = (): ReceiptRow => ({
  id: Date.now().toString() + Math.random().toString(36).slice(2),
  code: '', accType: '', description: '', amount: '', rdSrNo: '',
});

export const useReceipt = (): ReceiptHookReturn => {
  const { t } = useTranslation();
  const [formData, setFormData] = useState<ReceiptData>(emptyForm());
  // The voucher is dated by this window's Date setting (Day End > Date settings: the working date by default), which this
  // window can not change: the date shown is the one the server will use (the server ignores any date sent).
  const workingDateRef = useRef<string | null>(null);
  const withWorkingDate = <T extends { transDate: string }>(form: T): T => (workingDateRef.current ? { ...form, transDate: workingDateRef.current, ...monthOf(workingDateRef.current) } : form);
  useEffect(() => {
    let alive = true;
    const opened = { month: formData.month, year: formData.year };
    apiService.getPostingDate('RECEIPT_PAYMENT').then(res => {
      const d = (res as any)?.data?.date ?? (res as any)?.data?.data?.date;
      if (alive && res.success && typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) { workingDateRef.current = d; setFormData(prev => ({ ...prev, transDate: d, ...(prev.month === opened.month && prev.year === opened.year ? monthOf(d) : {}) })); }
    }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const [bankHeads, setBankHeads] = useState<{ code: string; name: string }[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMember, setIsLoadingMember] = useState(false);
  const [lastSaved, setLastSaved] = useState<{ voucherNo: string; memberNo: string; memberName: string; total: number } | null>(null);
  const [demandNote, setDemandNote] = useState<{ tone: 'info' | 'warn'; text: string } | null>(null);
  const demandSeq = useRef(0);
  const memberSeq = useRef(0);   // order guard for member balance lookups
  const savingRef = useRef(false); // in-flight guard for Save

  // Load the real bank current accounts on mount (from /reports/banks)
  useEffect(() => {
    apiService.getBankList(true)
      .then(response => {
        const banks = Array.isArray(response.data) ? response.data : (response.data?.data || []);
        const mapped = (Array.isArray(banks) ? banks : []).map((b: any) => ({ code: b.code, name: b.name || b.head_name || b.code }));
        if (mapped.length > 0) setBankHeads(mapped);
      })
      .catch(() => { /* leave empty; bankCode default still applies */ });
  }, []);

  // Live balance of the DR account — cash (A1001) for cash mode, the selected bank for bank mode
  const activeDrCode = formData.modeOfPay === 'cash' ? 'A1001' : (formData.bankCode || 'A1008');
  useEffect(() => {
    let cancelled = false;
    apiService.getHeadBalance(activeDrCode)
      .then(response => {
        if (cancelled) return;
        const bal = response?.data?.balance ?? response?.data?.data?.balance ?? 0;
        setFormData(prev => ({ ...prev, bankBal: Number(bal) || 0 }));
      })
      .catch(() => { if (!cancelled) setFormData(prev => ({ ...prev, bankBal: 0 })); });
    return () => { cancelled = true; };
  }, [activeDrCode]);

  // ES-27: on the Demand Receipt tab, load the member's demand for the chosen month into the rows
  useEffect(() => {
    const { receiptType, memberNo, month, year } = formData;
    if (receiptType !== 'demand' || !/^\d+$/.test(String(memberNo || '').trim()) || memberNo === '0') { setDemandNote(null); return; }
    const seq = ++demandSeq.current;
    // ES-1000: rows of the previous member / month must not stay (and be saved) when this selection has no loadable demand
    const clearRows = () => setFormData(prev => (prev.receiptType === 'demand' && prev.memberNo === memberNo && prev.month === month && prev.year === year) ? { ...prev, rows: [newRow()] } : prev);
    apiService.getDemandDues(String(memberNo), month, year).then(res => {
      if (seq !== demandSeq.current) return;
      const d: any = (res as any)?.data?.data ?? (res as any)?.data;
      if (!res.success || !d) { setDemandNote({ tone: 'warn', text: t('Could not load the demand: {{1}}', { 1: (res as any)?.message || '' }) }); clearRows(); return; }
      const label = `${month} ${year}`;
      if (!d.found) { setDemandNote({ tone: 'warn', text: t('No demand was generated for this member for {{1}}. Enter the rows by hand.', { 1: label }) }); clearRows(); return; }
      if (d.posted) { setDemandNote({ tone: 'warn', text: t('The demand for {{1}} is already posted for this member; it cannot be received again.', { 1: label }) }); clearRows(); return; }
      const rows: ReceiptRow[] = (d.lines || []).map((l: any) => ({ ...newRow(), code: l.code, accType: l.accType, description: l.description, amount: String(l.amount) }));
      setFormData(prev => (prev.receiptType === 'demand' && prev.memberNo === memberNo && prev.month === month && prev.year === year) ? { ...prev, rows } : prev);
      setDemandNote(d.unmappedAmount > 0
        ? { tone: 'warn', text: t('Demand for {{1}} loaded. ₹{{2}} of the demand (other heads) is not loaded; add it by hand if it is being received.', { 1: label, 2: d.unmappedAmount }) }
        : { tone: 'info', text: t('Demand for {{1}} loaded: ₹{{2}}. Change an amount if the member pays part.', { 1: label, 2: d.total }) });
    }).catch(() => { if (seq === demandSeq.current) { setDemandNote({ tone: 'warn', text: t('Could not load the demand. Enter the rows by hand.') }); clearRows(); } });
  }, [formData.receiptType, formData.memberNo, formData.month, formData.year, t]);

  const totalAmount = useMemo(() =>
    formData.rows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0),
    [formData.rows]
  );

  const updateField = useCallback((field: keyof ReceiptData, value: any) => {
    setFormData(prev => {
      const updated = { ...prev, [field]: value };
      // When switching to General Receipt, clear member fields and set memberNo to '0'
      if (field === 'receiptType' && value === 'general') {
        updated.memberNo = '0';
        updated.memberName = '';
        updated.officeNo = '';
        updated.rlnBal = 0; updated.rlnIntt = 0;
        updated.elnBal = 0; updated.elnIntt = 0;
        updated.flnBal = 0; updated.flnIntt = 0;
      }
      // When switching away from General Receipt, clear the '0'
      if (field === 'receiptType' && value !== 'general' && prev.memberNo === '0') {
        updated.memberNo = '';
      }
      return updated;
    });
  }, []);

  // Load loan balances for a member
  const loadMemberBalances = useCallback(async (memberNo: string, memberName: string, officeNo: string) => {
    const seq = ++memberSeq.current;
    setIsLoadingMember(true);
    try {
      const response = await apiService.get(`/utilities/member/balance?memberNo=${memberNo}`);
      if (seq !== memberSeq.current) return; // a newer member was picked meanwhile
      // Response is double-wrapped by the transform interceptor: data.data holds the payload.
      const data = response?.data?.data ?? response?.data;
      const loan = data?.loan_summary || {};

      setFormData(prev => ({
        ...prev,
        memberNo,
        memberName,
        officeNo: officeNo || prev.officeNo,
        rlnBal: Number(loan.rln_balance) || 0,
        rlnIntt: 0, // interest balance not tracked in member_balances (only rates)
        elnBal: Number(loan.eln_balance) || 0,
        elnIntt: 0,
        flnBal: 0,  // no FLN (festival loan) balance source
        flnIntt: 0,
      }));
    } catch {
      if (seq !== memberSeq.current) return;
      // Lookup failed: never leave the previous member's loan balances under this member
      setFormData(prev => ({
        ...prev, memberNo, memberName, officeNo: officeNo || prev.officeNo,
        rlnBal: 0, rlnIntt: 0, elnBal: 0, elnIntt: 0, flnBal: 0, flnIntt: 0,
      }));
    } finally {
      if (seq === memberSeq.current) setIsLoadingMember(false);
    }
  }, []);

  const handleMemberSelect = useCallback((memberNo: string, memberData?: any) => {
    const actualNo = memberData?.memberNo || memberNo;
    const name = memberData?.memberName || '';
    const officeNo = memberData?.officeNo?.toString() || '';
    loadMemberBalances(actualNo, name, officeNo);
  }, [loadMemberBalances]);

  const addRow = useCallback(() => {
    setFormData(prev => ({ ...prev, rows: [...prev.rows, newRow()] }));
  }, []);

  const updateRow = useCallback((id: string, field: keyof ReceiptRow, value: string) => {
    setFormData(prev => ({
      ...prev,
      rows: prev.rows.map(r => r.id === id ? { ...r, [field]: value } : r)
    }));
  }, []);

  const removeRow = useCallback((id: string) => {
    setFormData(prev => ({ ...prev, rows: prev.rows.filter(r => r.id !== id) }));
  }, []);

  const handleSave = useCallback(async () => {
    if (savingRef.current) return;
    if (!formData.memberNo) {
      await showDialog('warning', t('Input Validation Error'), t('Member Required'), t('Please select a member before saving.'));
      return;
    }
    const validRows = formData.rows.filter(r => r.code && parseFloat(r.amount) > 0);
    if (validRows.length === 0) {
      await showDialog('warning', t('Input Validation Error'), t('No Valid Rows'), t('Please add at least one row with a head code and amount greater than zero.'));
      return;
    }
    // Only the rows that are actually posted count towards the total shown/validated
    const validTotal = Math.round(validRows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0) * 100) / 100;
    if (validTotal <= 0) {
      await showDialog('warning', t('Input Validation Error'), t('Invalid Total Amount'), t('Total receipt amount must be greater than zero.'));
      return;
    }
    if (!formData.transDate || !/^\d{4}-\d{2}-\d{2}$/.test(formData.transDate) || !dayjs(formData.transDate).isValid()) {
      await showDialog('warning', t('Input Validation Error'), t('Date Required'), t('Please enter a valid transaction date.'));
      return;
    }
    const isBank = formData.modeOfPay === 'bank';
    if (isBank && !formData.chequeNo.trim()) {
      await showDialog('warning', t('Input Validation Error'), t('Cheque Number Required'), t('Please enter the cheque number for bank/cheque payment mode.'));
      return;
    }

    savingRef.current = true;
    setIsLoading(true);
    try {
      // BUG FIX: cash mode must DR A1001 (CINH), not A1008 (bank).
      // Previously bankCode always defaulted to 'A1008' even for cash receipts,
      // causing cash collections to be posted to the bank account in the ledger.
      const resolvedBankCode = formData.modeOfPay === 'cash' ? 'A1001' : (formData.bankCode || 'A1008');

      const payload = {
        memberNo: parseInt(formData.memberNo),
        voucherNo: formData.voucherNo || '',
        transDate: formData.transDate,
        modeOfPay: formData.modeOfPay === 'bank' ? 'B' : 'C',
        bankCode: resolvedBankCode,
        // ES-611: which tab it was entered on, and the demand month / year, travel with the voucher
        receiptType: formData.receiptType,
        month: formData.receiptType === 'demand' ? formData.month : undefined,
        year: formData.receiptType === 'demand' ? formData.year : undefined,
        // the cheque details have their own columns now; the narration stays the user's own text (max 100)
        narration: formData.narration || '',
        cheqNo: isBank ? formData.chequeNo.trim() : '',
        cheqDate: isBank ? (formData.chequeDate || '') : '',
        bankName: isBank ? (formData.customerBankName || '') : '',
        rows: validRows.map(r => ({
          code: r.code,
          accType: r.accType || 'OTH',
          amount: parseFloat(r.amount) || 0,
          rdSrNo: (r.rdSrNo || '').trim(),
        })),
      };

      const response = await apiService.saveReceipt(payload);
      if (response.success) {
        const result = response.data;
        const vchr = result?.voucherNo || '—';
        await showDialog(
          'info',
          'electron-react-ts',
          t('Receipt Saved Successfully!'),
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `VOUCHER NO    : ${vchr}\n` +
          `MEMBER NO     : ${formData.memberNo} - ${formData.memberName || 'N/A'}\n` +
          `TRANS DATE    : ${formData.transDate}\n` +
          (formData.receiptType === 'demand' ? `DEMAND FOR    : ${formData.month} ${formData.year}\n` : '') +
          `MODE OF PAY   : ${formData.modeOfPay === 'bank' ? 'Bank/Cheque' : 'Cash'}\n` +
          `TOTAL AMOUNT  : ₹${validTotal.toLocaleString('en-IN')}\n` +
          `ROWS          : ${validRows.length}\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `✓ Saved (Pending Pass)\n` +
          `✓ Go to Pass Transactions to approve`,
        );
        setLastSaved({
          voucherNo: vchr,
          memberNo: formData.memberNo,
          memberName: formData.memberName,
          total: validTotal,
        });
        setFormData(withWorkingDate(emptyForm()));
      } else {
        // BUG FIX: was response.error — apiService returns response.message, not response.error
        await showDialog('error', t('Receipt Error'), t('Failed to Save Receipt'), response.message || t('An unexpected error occurred. Please try again.'));
      }
    } catch (err: any) {
      await showDialog('error', t('System Connection Error'), t('Unable to Connect to Server'), t('Technical details: {{1}}', { 1: err.message }));
    } finally {
      savingRef.current = false;
      setIsLoading(false);
    }
  }, [formData]);

  const handleCancel = useCallback(() => {
    setFormData(withWorkingDate(emptyForm()));
    setLastSaved(null);
  }, []);

  const handleExit = useCallback(() => {
    if ((window as any).electron?.ipcRenderer) {
      (window as any).electron.ipcRenderer.send('window-close');
    }
  }, []);

  return {
    formData, totalAmount, bankHeads, lastSaved, isLoadingMember, demandNote,
    updateField, handleMemberSelect,
    addRow, updateRow, removeRow,
    handleSave, handleCancel, handleExit,
    isLoading,
  };
};

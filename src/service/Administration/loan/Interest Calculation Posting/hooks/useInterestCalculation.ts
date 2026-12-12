import { useState, useCallback, useEffect } from 'react';
import dayjs from 'dayjs';
import { fetchWorkingDay, workingBaseDate } from '../../../../../hooks/useWorkingDay';
import type { InterestCalculationData, MemberRecord } from '../types/types';
import { getApiBaseUrl } from '../../../../../services/apiVersionConfig';
import { message } from 'antd';
import { useTranslation } from 'react-i18next';

export const useInterestCalculation = () => {
  const { t } = useTranslation();
  // ES-1007: the date range opens on the Day-End working date, not the PC clock
  useEffect(() => {
    let alive = true;
    const pcFrom = dayjs().subtract(1, 'month').format('YYYY-MM-DD');
    const pcTo = dayjs().format('YYYY-MM-DD');
    fetchWorkingDay().then((d) => {
      if (!alive || !d) return;
      setFormData((prev) => ({
        ...prev,
        fromDate: prev.fromDate === pcFrom ? dayjs(d).subtract(1, 'month').format('YYYY-MM-DD') : prev.fromDate,
        toDate: prev.toDate === pcTo ? d : prev.toDate,
      }));
    });
    return () => { alive = false; };
  }, []);
  const [formData, setFormData] = useState<InterestCalculationData>({
    calcInterestFor: 'all_members',
    accountType: 'SB',
    fromDate: dayjs(workingBaseDate()).subtract(1, 'month').format('YYYY-MM-DD'),
    toDate: dayjs(workingBaseDate()).format('YYYY-MM-DD'),
    memberNo: '',
    memberName: '',
    interestRate: 4.0,
  });

  const [memberRecords, setMemberRecords] = useState<MemberRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLookupOpen, setIsLookupOpen] = useState(false);

  // Fetch current interest rate on load
  useEffect(() => {
    const fetchCurrentRate = async () => {
      try {
        const token = localStorage.getItem('accessToken');
        const response = await fetch(`${await getApiBaseUrl()}/interest/current-rate`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (response.ok) {
          const body = await response.json();
          // BUG FIX 53: every response is wrapped as {success, data, ...} by the
          // global TransformInterceptor — this read body.rate directly, which was
          // always undefined (the real value is body.data.rate), so the current
          // rate never prefilled.
          const rate = body?.data?.rate;
          if (rate !== undefined) setFormData(prev => ({ ...prev, interestRate: rate }));
        }
      } catch (err) {
        console.error('Error fetching interest rate:', err);
      }
    };
    fetchCurrentRate();
  }, []);

  // Fields that change what the preview/post would compute: editing any of them
  // invalidates a loaded preview so Post can't submit new parameters under the old preview.
  const PREVIEW_AFFECTING_FIELDS = ['calcInterestFor', 'accountType', 'fromDate', 'toDate', 'memberNo', 'interestRate'];

  const handleInputChange = useCallback((name: string, value: any) => {
    setFormData(prev => {
      const next = { ...prev, [name]: value };
      // Yearly Fund Process works on a whole financial year: start from the current financial year (1 April to 31 March),
      // not from the one-month window the other interest runs use, so the clerk cannot close the wrong year by default.
      if (name === 'calcInterestFor' && value === 'yearly_fund_process') {
        const today = dayjs(workingBaseDate()); // ES-1007: the working date
        const startYear = today.month() >= 3 ? today.year() : today.year() - 1;
        next.fromDate = `${startYear}-04-01`;
        next.toDate = `${startYear + 1}-03-31`;
      }
      return next;
    });
    if (PREVIEW_AFFECTING_FIELDS.includes(name)) setMemberRecords([]);
  }, []);

  const handleMemberLookup = useCallback(() => {
    setIsLookupOpen(true);
  }, []);

  const handleMemberSelect = useCallback((member: any) => {
    setFormData(prev => ({
      ...prev,
      memberNo: member.memberNo || member.mbno || member.memberNumber || '',
      memberName: member.memberName || member.name || '',
    }));
    setMemberRecords([]);
    setIsLookupOpen(false);
  }, []);

  // Blank/NaN falls back to the 4% default; a typed 0 stays 0. Backend accepts 0-50.
  const resolveRate = (raw: unknown): number => {
    const n = typeof raw === 'number' ? raw : parseFloat(String(raw ?? ''));
    return Number.isFinite(n) ? n : 4;
  };

  const rateError = (raw: unknown): string | null => {
    const n = resolveRate(raw);
    return n < 0 || n > 50 ? 'Interest rate must be between 0 and 50' : null;
  };

  const buildPayload = useCallback((formData: InterestCalculationData) => {
    const payload: Record<string, any> = {
      fromDate: formData.fromDate,
      toDate: formData.toDate,
      interestRate: resolveRate(formData.interestRate),
      // Backend treats accountHead as the account-type code (SB/RD/FD), not a GL head;
      // the DTO has no accountType property (forbidNonWhitelisted would reject it).
      accountType: formData.accountType,
      narration: `Interest posting for ${formData.accountType} — ${formData.fromDate} to ${formData.toDate}`,
    };
    if (formData.calcInterestFor === 'yearly_fund_process' && Number(formData.insuranceLumpSum) > 0) {
      payload.insuranceLumpSum = Number(formData.insuranceLumpSum);
    }
    if (formData.calcInterestFor === 'specific_member' && formData.memberNo) {
      payload.memberNo = formData.memberNo;
    }
    return payload;
  }, []);

  const mapResponseToRecords = (memberCalculations: any[]): MemberRecord[] =>
    memberCalculations.map((calc, index) => ({
      srNo: index + 1,
      mbNo: calc.memberNumber,
      name: calc.memberName,
      openBal: calc.openingBalance,
      debit: calc.totalDebit,
      credit: calc.totalCredit,
      balance: calc.closingBalance,
      interest: calc.interestAmount,
      avgBalance: calc.averageBalance,
      days: calc.days,
    }));

  // Preview — loads records into table without posting
  const handlePrintList = useCallback(async () => {
    if (!formData.calcInterestFor) {
      message.warning(t('Please select an Interest Type first'));
      return;
    }
    const rateErr = rateError(formData.interestRate);
    if (rateErr) { message.warning(rateErr); return; }
    try {
      setIsLoading(true);
      setMemberRecords([]);

      const endpoint = formData.calcInterestFor === 'yearly_fund_process'
        ? `${await getApiBaseUrl()}/interest/preview-yearly-fund`
        : `${await getApiBaseUrl()}/interest/preview-calculation`;

      const token = localStorage.getItem('accessToken');
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(buildPayload(formData)),
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.message || 'Failed to fetch preview');
      }

      const body = await response.json();
      // BUG FIX 53: same envelope-unwrap issue — data.memberCalculations was always
      // undefined (real path is body.data.memberCalculations), so Preview always
      // rendered "no eligible members" regardless of what the backend computed.
      const data = body?.data ?? {};
      const records = mapResponseToRecords(data.memberCalculations ?? []);
      setMemberRecords(records);

      if (records.length === 0) {
        message.info(t('No eligible members found for the selected parameters'));
      } else {
        message.success(t('Preview loaded — {{1}} record(s)', { 1: records.length }));
      }
    } catch (err: any) {
      message.error(err.message || t('Error fetching interest preview'));
      console.error('Preview error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [formData, buildPayload]);

  // Post — commits interest to ledger
  const handlePost = useCallback(async () => {
    if (memberRecords.length === 0) {
      message.warning(t('Run Preview first to load records before posting'));
      return;
    }
    const rateErr = rateError(formData.interestRate);
    if (rateErr) { message.warning(rateErr); return; }
    try {
      setIsLoading(true);

      const endpoint = formData.calcInterestFor === 'yearly_fund_process'
        ? `${await getApiBaseUrl()}/interest/process-yearly-fund`
        : `${await getApiBaseUrl()}/interest/update-saving-interest`;

      const token = localStorage.getItem('accessToken');
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(buildPayload(formData)),
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.message || 'Failed to post interest');
      }

      const body = await response.json();
      // BUG FIX 53: same envelope-unwrap issue as above — real fields live under
      // body.data, not body directly.
      const data = body?.data ?? {};
      const postedAmt = Number(data.totalInterestAmount).toLocaleString('en-IN');
      if (window.electronAPI?.showMessageBox) {
        await window.electronAPI.showMessageBox({
          type: 'info',
          title: t('Interest Posted Successfully'),
          message: 'Interest posting completed.',
          detail: `Posted ₹${postedAmt} for ${data.totalMembers} member(s)\nVoucher: ${data.voucherNumber}`,
          buttons: ['OK'],
        });
      } else {
        alert('✅ ' + t('Interest Posted ₹{{1}} for {{2}} member(s) Voucher: {{3}}', { 1: postedAmt, 2: data.totalMembers, 3: data.voucherNumber }));
      }
      setMemberRecords([]);
    } catch (err: any) {
      if (window.electronAPI?.showMessageBox) {
        await window.electronAPI.showMessageBox({
          type: 'error',
          title: t('Posting Failed'),
          message: 'Failed to post interest to ledger.',
          detail: err.message || 'Server error occurred.',
          buttons: ['OK'],
        });
      } else {
        alert('❌ ' + t('Error posting interest: {{1}}', { 1: err.message }));
      }
      console.error('Post error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [formData, memberRecords.length, buildPayload]);

  const resetForm = useCallback(() => {
    setFormData({
      calcInterestFor: 'all_members',
      accountType: 'SB',
      fromDate: dayjs(workingBaseDate()).subtract(1, 'month').format('YYYY-MM-DD'),
      toDate: dayjs(workingBaseDate()).format('YYYY-MM-DD'),
      memberNo: '',
      memberName: '',
      interestRate: 4.0,
    });
    setMemberRecords([]);
  }, []);

  return {
    formData,
    memberRecords,
    isLoading,
    handleInputChange,
    handleMemberLookup,
    handlePrintList,
    handlePost,
    resetForm,
    isLookupOpen,
    setIsLookupOpen,
    handleMemberSelect,
  };
};

import { useState, useEffect, useCallback, useRef } from 'react';
import { isFailure, toastError } from '@/utils/dialog';
import { apiService } from '../../../../services/api';
import { useTranslation } from 'react-i18next';
import { inputProblems, parseCreditLimit, money, type TransferEntry, type Totals } from '../utils/transferRules';

export interface HeadOption { code: string; name: string }
export interface Notice { type: 'success' | 'error' | 'info'; text: string }

const EMPTY_TOTALS: Totals = { totalDebit: 0, totalCredit: 0, excCredit: 0 };

// A yes / no question in the app's dialog (browser confirm when there is none)
const ask = async (message: string, detail: string, yes: string): Promise<boolean> => {
  const eAPI = (window as any).electronAPI;
  if (eAPI?.showMessageBox) {
    const res = await eAPI.showMessageBox({ type: 'question', title: 'Member Balance Transfer', message, detail, buttons: [yes, 'Cancel'], defaultId: 1, cancelId: 1 });
    return res?.response === 0;
  }
  return window.confirm(`${message}\n\n${detail}`);
};

export const useMemberBalanceTransfer = () => {
  const { t } = useTranslation();
  const [heads, setHeads] = useState<HeadOption[]>([]);
  const [debitHead, setDebitHead] = useState<string | undefined>();
  const [creditHead, setCreditHead] = useState<string | undefined>();
  const [excessHead, setExcessHead] = useState<string | undefined>();
  const [creditLimit, setCreditLimit] = useState('');
  const [balanceAsOn, setBalanceAsOn] = useState('');
  const [workingDate, setWorkingDate] = useState('');
  const [entries, setEntries] = useState<TransferEntry[]>([]);
  const [totals, setTotals] = useState<Totals>(EMPTY_TOTALS);
  const [generating, setGenerating] = useState(false);
  const [posting, setPosting] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [query, setQuery] = useState('');
  // Bumped whenever an input changes, so a list generated under other inputs, or still being generated, can never be posted
  const inputVersion = useRef(0);
  const postingRef = useRef(false);

  const clearList = useCallback(() => { setEntries([]); setTotals(EMPTY_TOTALS); setQuery(''); }, []);

  useEffect(() => { inputVersion.current += 1; clearList(); }, [debitHead, creditHead, excessHead, creditLimit, balanceAsOn, clearList]);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiService.getHeadList();
        if (isFailure(res)) toastError(res, 'load the head list');
        const raw = (res as any)?.data;
        if (res.success && Array.isArray(raw)) setHeads(raw.map((h: any) => ({ code: String(h.code), name: String(h.name ?? h.head_name ?? '') })));
      } catch { /* the boxes stay empty */ }
    })();
    // The transfer is posted on the Day-End working date, and Balance As On starts there too (as the legacy)
    (async () => {
      try {
        const r: any = await apiService.get('/utilities/working-date');
        const d = r?.data?.date ?? r?.data?.data?.date;
        if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) {
          setWorkingDate(d.slice(0, 10));
          setBalanceAsOn(prev => prev || d.slice(0, 10));
        }
      } catch { /* the date can still be chosen by hand */ }
    })();
  }, []);

  const generate = useCallback(async () => {
    const problems = inputProblems({ debitHead, creditHead, excessHead, limitText: creditLimit, asOn: balanceAsOn });
    if (problems.length > 0) { setNotice({ type: 'error', text: problems.map(p => t(p)).join('. ') }); return; }
    const version = inputVersion.current;
    setGenerating(true); setNotice(null);
    try {
      const res = await apiService.post('/transactions/member-balance-transfer/generate', {
        debitHead, creditHead, creditLimit: parseCreditLimit(creditLimit), excessHead: excessHead || '', balanceAsOn,
      });
      if (version !== inputVersion.current) return; // inputs changed while generating: discard
      if (res.success) {
        const r: any = res.data || {};
        const list: TransferEntry[] = Array.isArray(r.entries) ? r.entries : [];
        setEntries(list);
        setTotals({ totalDebit: r.totalDebit || 0, totalCredit: r.totalCredit || 0, excCredit: r.excCredit || 0 });
        setNotice(list.length === 0
          ? { type: 'info', text: t('No member has a balance to transfer in the Debit Head on that date') }
          : { type: 'info', text: t('{{1}} members ready to post', { 1: list.length }) });
      } else {
        setNotice({ type: 'error', text: res.message || t('The list could not be generated') });
      }
    } catch (e: any) {
      if (version === inputVersion.current) setNotice({ type: 'error', text: e?.message || t('The list could not be generated') });
    } finally {
      setGenerating(false);
    }
  }, [debitHead, creditHead, excessHead, creditLimit, balanceAsOn, t]);

  const post = useCallback(async () => {
    if (postingRef.current) return;
    if (entries.length === 0) { setNotice({ type: 'error', text: t('Generate the list first') }); return; }
    if (parseCreditLimit(creditLimit) === null) { setNotice({ type: 'error', text: t('Credit Limit must be a number of 0 or more') }); return; }
    // Taken before the question, so two quick clicks cannot both get as far as asking and posting
    postingRef.current = true;
    const yes = await ask(
      t('Save this transfer for passing?'),
      t('{{1}} members, {{2}} moves out of {{3}}. It is saved as a pending journal voucher dated {{4}}. Nothing moves until it is passed in Pass Transactions, where it can also be reversed or rejected.', {
        1: entries.length, 2: money(totals.totalDebit), 3: debitHead ?? '', 4: workingDate || t('of today'),
      }),
      t('Save'),
    );
    if (!yes) { postingRef.current = false; return; }
    setPosting(true); setNotice(null);
    try {
      const res = await apiService.post('/transactions/member-balance-transfer/post', {
        entries, debitHead, creditHead, excessHead: excessHead || '', creditLimit: parseCreditLimit(creditLimit), balanceAsOn,
      });
      if (res.success) {
        const r: any = res.data || {};
        setNotice({ type: 'success', text: r.message || t('Saved as a pending journal voucher. Pass it in Pass Transactions.') });
        clearList();
      } else {
        setNotice({ type: 'error', text: res.message || t('The transfer could not be saved') });
      }
    } catch (e: any) {
      setNotice({ type: 'error', text: e?.message || t('The transfer could not be saved') });
    } finally {
      postingRef.current = false; setPosting(false);
    }
  }, [entries, totals.totalDebit, debitHead, creditHead, excessHead, creditLimit, balanceAsOn, workingDate, clearList, t]);

  const reset = useCallback(() => {
    setDebitHead(undefined); setCreditHead(undefined); setExcessHead(undefined); setCreditLimit('');
    setBalanceAsOn(workingDate); setNotice(null); clearList();
  }, [workingDate, clearList]);

  const exit = useCallback(() => {
    const w: any = window;
    if (w.electronAPI?.ipcRenderer) w.electronAPI.ipcRenderer.send('window-close');
    else if (w.electron?.ipcRenderer) w.electron.ipcRenderer.send('window-close');
    else window.close();
  }, []);

  return {
    heads, debitHead, setDebitHead, creditHead, setCreditHead, excessHead, setExcessHead,
    creditLimit, setCreditLimit, balanceAsOn, setBalanceAsOn, workingDate,
    entries, totals, generating, posting, notice, dismissNotice: () => setNotice(null), query, setQuery,
    generate, post, reset, exit,
  };
};

export type MemberBalanceTransferHook = ReturnType<typeof useMemberBalanceTransfer>;

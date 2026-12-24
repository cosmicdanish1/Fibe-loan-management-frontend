import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Printer, RotateCcw, Wallet } from 'lucide-react';
import { API_ROUTES, getApiBaseUrl } from '../../../../services/apiVersionConfig';
import { localISODate } from '../../../../utils/dates';
import { useTranslation } from 'react-i18next';
import { showDialog3 as showDialog } from '@/utils/dialog';
import MemberField from '../../../../components/shared/kit/MemberField';
import { fetchWorkingDay, workingDaySync } from '../../../../hooks/useWorkingDay';
import '../../../../components/calc/calcModern.css';
import { DataTable, Facts, Field, Group, Hero, Notice, Status, Waiting } from '../../../../components/calc/CalcKit';
import KovaAsk from '../../KovaAI/components/KovaAsk';

export interface BalanceItem {
  code: string;
  headName: string;
  balance: number;
  type: 'asset' | 'liability';
}

export interface MemberBalanceData {
  memberNo: string;
  memberName: string;
  officeName: string;
  basicPay: string;
  isActive: boolean;
  regularLoanBalance: string;
  emergencyLoanBalance: string;
  totalLoanBalance: string;
  membershipDeposit: string;
  compulsoryDeposit: string;
  shareAmount: string;
  fixedDepositBalance: string;
  recurringDepositBalance: string;
  savingsBankBalance: string;
  suspenseBalance: string;
  totalAssets: string;
  totalLiabilities: string;
  netBalance: string;
  balanceItems?: BalanceItem[];
  balanceDate: string;
}

/** The server answer -> the member's figures and the non-zero balance lines. The shape of the answer is the server's; this only reads it. */
export const readBalance = (result: any): { data: MemberBalanceData; items: BalanceItem[] } => {
  let bd: MemberBalanceData;
  if (result?.success && result.data) {
    const d = result.data;
    bd = {
      memberNo: d.memberInfo.memberNo, memberName: d.memberInfo.memberName, officeName: d.memberInfo.officeName,
      basicPay: d.memberInfo.basicPay?.toString() || '0', isActive: d.memberInfo.isActive,
      membershipDeposit: '0', compulsoryDeposit: '0', shareAmount: '0', fixedDepositBalance: '0',
      recurringDepositBalance: '0', savingsBankBalance: '0', suspenseBalance: '0',
      regularLoanBalance: d.loans?.balances?.RLN?.toString() || '0',
      emergencyLoanBalance: d.loans?.balances?.ELN?.toString() || '0',
      totalLoanBalance: d.loans?.totalBalance?.toString() || '0',
      totalAssets: d.summary?.totalAssets?.toString() || '0',
      totalLiabilities: d.summary?.totalLiabilities?.toString() || '0',
      netBalance: d.summary?.netBalance?.toString() || '0',
      balanceItems: d.balanceItems || [],
      balanceDate: workingDaySync() ?? localISODate(), // ES-1007: As on = the Day-End working date
    };
  } else { bd = result; }

  let items: BalanceItem[] = [];
  if (bd.balanceItems && bd.balanceItems.length > 0) {
    items = bd.balanceItems.filter((i) => i.balance !== 0);
  } else {
    const raw: BalanceItem[] = [
      { code: 'MD', headName: 'Membership deposit', balance: parseFloat(bd.membershipDeposit), type: 'asset' },
      { code: 'CD', headName: 'Compulsory deposit', balance: parseFloat(bd.compulsoryDeposit), type: 'asset' },
      { code: 'SH', headName: 'Share', balance: parseFloat(bd.shareAmount), type: 'asset' },
      { code: 'FD', headName: 'Fixed deposit', balance: parseFloat(bd.fixedDepositBalance), type: 'asset' },
      { code: 'RD', headName: 'Recurring deposit', balance: parseFloat(bd.recurringDepositBalance), type: 'asset' },
      { code: 'SB', headName: 'Savings bank', balance: parseFloat(bd.savingsBankBalance || '0'), type: 'asset' },
      { code: 'RLN', headName: 'Regular loan', balance: -parseFloat(bd.regularLoanBalance), type: 'liability' },
      { code: 'ELN', headName: 'Emergency loan', balance: -parseFloat(bd.emergencyLoanBalance), type: 'liability' },
      { code: 'SUSP', headName: 'Suspense', balance: parseFloat(bd.suspenseBalance), type: 'asset' },
    ];
    items = raw.filter((i) => Number.isFinite(i.balance) && i.balance !== 0);
    if (items.length === 0 && parseFloat(bd.totalLoanBalance) > 0) {
      items.push({ code: 'LOAN', headName: 'Total loans', balance: -parseFloat(bd.totalLoanBalance), type: 'liability' });
    }
  }
  return { data: bd, items };
};

export const inr = (n: number): string => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const MemberBalance: React.FC = () => {
  const { t } = useTranslation();
  useEffect(() => { void fetchWorkingDay(); }, []); // ES-1007: known before the first search
  const [memberNumber, setMemberNumber] = useState('');
  const [memberData, setMemberData] = useState<MemberBalanceData | null>(null);
  const [balances, setBalances] = useState<BalanceItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSearched, setIsSearched] = useState(false);

  const clearSearch = useCallback(() => {
    setMemberNumber(''); setMemberData(null); setBalances([]); setError(null); setIsSearched(false);
  }, []);

  const handleSearch = useCallback(async (searchMemberNo?: string) => {
    const mbNo = (searchMemberNo ?? memberNumber).trim();
    if (!mbNo) { setError(t('Enter a member number')); return; }
    setIsLoading(true); setError(null); setIsSearched(true);
    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`${await getApiBaseUrl()}${API_ROUTES.members.balance(mbNo)}`, {
        headers: { ...(token && { 'Authorization': `Bearer ${token}` }), 'Content-Type': 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      const { data, items } = readBalance(await res.json());
      setMemberData(data);
      setBalances(items);
    } catch (e: any) {
      setError(e.message || t('Could not fetch the balance'));
      setMemberData(null); setBalances([]);
      await showDialog('error', t('Lookup failed'), t('Could not fetch balance for member {{1}}. The member may not exist, or the server is unreachable.', { 1: mbNo }));
    } finally { setIsLoading(false); }
  }, [memberNumber, t]);

  const net = useMemo(() => balances.reduce((s, i) => s + i.balance, 0), [balances]);
  const assets = useMemo(() => balances.filter((i) => i.type === 'asset').reduce((s, i) => s + i.balance, 0), [balances]);
  const liabilities = useMemo(() => Math.abs(balances.filter((i) => i.type === 'liability').reduce((s, i) => s + i.balance, 0)), [balances]);

  return (
    <div className="app-window aw-calm calc-win sc-win">
      <div className="aw-header aw-ambient aw-noprint">
        <div className="min-w-0">
          <h1 className="aw-title">{t('Member Balance')}</h1>
          <p className="aw-desc">{t('What a member holds and owes today')}</p>
        </div>
        <div className="aw-actions">
            <KovaAsk windowKey="WIN_MEMBER_BALANCE" />
          {balances.length > 0 ? (
            <button type="button" onClick={() => window.print()} className="aw-btn aw-btn-secondary aw-btn-sm"><Printer size={14} strokeWidth={1.5} /> {t('Print')}</button>
          ) : null}
          <button type="button" onClick={clearSearch} className="aw-btn aw-btn-ghost aw-btn-sm"><RotateCcw size={14} strokeWidth={1.5} /> {t('Reset')}</button>
        </div>
      </div>

      <div className="cx-body cx-two-col">
        <section className="cx-panel aw-noprint" aria-label={t('Member')}>
          <Group>
            <Field id="mb-member" label={t('Member')}>
              <MemberField id="mb-member" value={memberNumber} digitsOnly shortcuts ariaLabel={t('Member number')}
                onChange={(v) => { setMemberNumber(v); setMemberData(null); setBalances([]); setError(null); setIsSearched(false); }}
                onSelect={(m) => { const no = String(m.memberNo || m.mbno || ''); setMemberNumber(no); handleSearch(no); }}
                onSubmit={(v) => { if (v.trim()) handleSearch(v); }} />
            </Field>
            <button type="button" className="aw-btn aw-btn-primary" onClick={() => handleSearch()} disabled={!memberNumber.trim() || isLoading}>
              <Wallet size={16} strokeWidth={1.5} /> {t('Show balance')}
            </button>
            <Status loading={isLoading} error={error} />
          </Group>

          {memberData ? (
            <Group title={t('Member')}>
              <p className="cx-strong" style={{ margin: 0 }}>{memberData.memberName}</p>
              <span className="cx-meta">{memberData.memberNo} · {memberData.officeName}</span>
              <span className={`cx-state ${memberData.isActive ? 'is-ok' : 'is-bad'}`}>{memberData.isActive ? t('Active') : t('Suspended')}</span>
              <span className="cx-meta">{t('Basic pay')} {inr(parseFloat(memberData.basicPay) || 0)}</span>
            </Group>
          ) : null}
        </section>

        <div className="cx-result">
          {balances.length > 0 && memberData ? (
            <>
              <Hero label={net >= 0 ? t('Net position, surplus') : t('Net position, deficit')} value={inr(Math.abs(net))}
                sub={`${t('As on')} ${memberData.balanceDate}`} />
              <Facts items={[{ label: t('Holds'), value: inr(assets) }, { label: t('Owes'), value: inr(liabilities) }]} />
              <DataTable label={t('Balances')} rows={balances} cols={[
                { key: 'c', label: t('Code'), muted: true },
                { key: 'h', label: t('Account'), strong: true, render: (r) => t(r.headName) },
                { key: 't', label: t('Kind'), render: (r) => (r.type === 'asset' ? t('Holds') : t('Owes')) },
                { key: 'b', label: t('Balance'), num: true, render: (r) => `${inr(Math.abs(r.balance))} ${r.balance < 0 ? 'Dr' : 'Cr'}` },
              ]} foot={['', t('Net'), '', `${inr(Math.abs(net))} ${net < 0 ? 'Dr' : 'Cr'}`]} />
            </>
          ) : isSearched && !isLoading && !error ? (
            <Notice tone="info">{t('Every account of this member is at zero.')}</Notice>
          ) : !error ? (
            <Waiting icon={<Wallet size={24} strokeWidth={1.5} />} text={t('Pick a member to see the balances.')} />
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default MemberBalance;

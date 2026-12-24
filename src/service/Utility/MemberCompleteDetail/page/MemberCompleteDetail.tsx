import React, { useState, useCallback, useMemo } from 'react';
import { Download, Printer, RotateCcw, Search, UserSearch } from 'lucide-react';
import { API_ROUTES, getApiBaseUrl } from '../../../../services/apiVersionConfig';
import { useTranslation } from 'react-i18next';
import DateInput from '../../../../components/shared/kit/DateInput';
import MemberField from '../../../../components/shared/kit/MemberField';
import { DataTable, Explainer, Field, Group, Notice, Reveal, Status, Waiting } from '../../../../components/calc/CalcKit';
import '../../../../components/calc/calc.css';
import KovaAsk from '../../KovaAI/components/KovaAsk';

/**
 * Member Complete Detail (ES-550): read-only 360 degree view of one member.
 * Every column the backend returns is shown, so nothing held for the member is hidden by a hand-written field list.
 */

type Row = Record<string, any>;
type Block = { title: string; kind: 'kv' | 'table'; data: Row | Row[] | null | undefined };
type Section = { id: string; label: string; blocks: (d: any) => Block[] };

const PERSONAL_KEYS = ['mbno', 'prefix', 'f_name', 'm_name', 'l_name', 'full_name', 'fathers_name', 'sex', 'age', 'dob', 'aadharno', 'pan_no', 'phoneno', 'email', 'present_address', 'permanent_address', 'cast_category', 'isactive', 'flg_retire', 'cbsac', 'pfno', 'lfno', 'frs_no', 'hasSignature', 'hasPhoto', 'hasDocFront', 'hasDocBack'];
const NOMINEE_KEYS = ['nominee_name', 'nominee_address', 'nominee_relation'];

const pick = (o: Row | null | undefined, keys: string[]) => {
  const r: Row = {};
  if (!o) return r;
  keys.forEach(k => { if (k in o) r[k] = o[k]; });
  return r;
};
const omit = (o: Row | null | undefined, keys: string[]) => {
  const r: Row = {};
  if (!o) return r;
  Object.keys(o).forEach(k => { if (!keys.includes(k)) r[k] = o[k]; });
  return r;
};

export const SECTIONS: Section[] = [
  { id: 'summary', label: 'Balance Summary', blocks: d => [
    { title: 'Member balances', kind: 'kv', data: d.balances },
    { title: 'Funds (opening and current)', kind: 'kv', data: d.funds },
    { title: 'FRS balance', kind: 'kv', data: d.frs?.balance },
  ] },
  { id: 'personal', label: 'Personal', blocks: d => [
    { title: 'Personal details', kind: 'kv', data: pick(d.personal, PERSONAL_KEYS) },
    { title: 'Category', kind: 'table', data: d.category },
    { title: 'Status history', kind: 'table', data: d.status },
    { title: 'Documents on file', kind: 'table', data: d.documents },
    { title: 'Mobile app account', kind: 'kv', data: d.mobile },
  ] },
  { id: 'service', label: 'Service', blocks: d => [
    { title: 'Service and salary details', kind: 'kv', data: omit(d.personal, [...PERSONAL_KEYS, ...NOMINEE_KEYS]) },
  ] },
  { id: 'nominee', label: 'Nominees', blocks: d => [
    { title: 'Member nominee', kind: 'kv', data: d.nominee?.member },
    { title: 'FD nominees', kind: 'table', data: d.nominee?.fd },
    { title: 'Joint holders', kind: 'table', data: d.nominee?.joint },
  ] },
  { id: 'share', label: 'Share', blocks: d => [
    { title: 'Month-end share snapshots', kind: 'table', data: d.share?.snapshots },
  ] },
  { id: 'cdmd', label: 'CD / MD', blocks: d => [
    { title: 'CD and MD / MD1-MD5 balances', kind: 'kv', data: d.funds },
    { title: 'Monthly demand (last 24)', kind: 'table', data: d.demand },
  ] },
  { id: 'frs', label: 'FRS', blocks: d => [
    { title: 'FRS summary: FRS1 (MD) + FRS2 (MD1)', kind: 'table', data: d.frs?.summary },
    { title: 'FRS monthly demand', kind: 'table', data: d.frs?.demand },
    { title: 'FRS ledger entries (MD and MD1)', kind: 'table', data: d.frs?.ledger },
    { title: 'FRS opening figures (frs table)', kind: 'table', data: d.frs?.rows },
    { title: 'FRS balance (frs_balance table)', kind: 'kv', data: d.frs?.balance },
  ] },
  { id: 'loans', label: 'Loans', blocks: d => [
    { title: 'Loans (loan master)', kind: 'table', data: d.loans?.master },
    { title: 'Applied / pending loans', kind: 'table', data: d.loans?.pending },
    { title: 'Repayment history', kind: 'table', data: d.loans?.repayments },
    { title: 'Surety (given and taken)', kind: 'table', data: d.loans?.surety },
    { title: 'RD lien', kind: 'table', data: d.loans?.rdLien },
    { title: 'Re-agreements', kind: 'table', data: d.loans?.reagreements },
    { title: 'Payment flags', kind: 'table', data: d.loans?.flags },
  ] },
  { id: 'rd', label: 'RD', blocks: d => [
    { title: 'RD accounts', kind: 'table', data: d.rd?.accounts },
    { title: 'Monthly RD amount', kind: 'table', data: d.rd?.config },
    { title: 'RD instalments', kind: 'table', data: d.rd?.instalments },
    { title: 'RD financial-year summary', kind: 'table', data: d.rd?.yearSummary },
  ] },
  { id: 'fd', label: 'FD', blocks: d => [{ title: 'FD accounts', kind: 'table', data: d.fd?.accounts }] },
  { id: 'sb', label: 'Savings (SB)', blocks: d => [{ title: 'Savings account', kind: 'table', data: d.sb }] },
  { id: 'other', label: 'Dividend & Insurance', blocks: d => [
    { title: 'Dividend by year', kind: 'table', data: d.dividend },
    { title: 'Group insurance charges', kind: 'table', data: d.insurance },
  ] },
  { id: 'ledger', label: 'Ledger', blocks: d => [{ title: 'Ledger entries', kind: 'table', data: d.ledger }] },
];

export const prettify = (k: string) => k.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\b\w/g, c => c.toUpperCase());
const MONEY = /(amt|amount|bal|balance|pay|salary|deposit|share|principal|interest|fund|credit|debit|charge|lien|surplus)/i;

export const fmt = (key: string, v: any): string => {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) {
    const dt = new Date(v);
    if (!isNaN(dt.getTime())) {
      const p = (n: number) => String(n).padStart(2, '0');
      const hasTime = !/T00:00:00(\.000)?Z?$/.test(v);
      return `${p(dt.getDate())}/${p(dt.getMonth() + 1)}/${dt.getFullYear()}${hasTime ? ` ${p(dt.getHours())}:${p(dt.getMinutes())}` : ''}`;
    }
  }
  if (typeof v === 'object') return JSON.stringify(v);
  const n = Number(v);
  if (MONEY.test(key) && v !== '' && !isNaN(n) && !/(no|code|rate|pct|id)$/i.test(key)) {
    return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return String(v);
};

const csvCell = (s: string) => `"${s.replace(/"/g, '""')}"`;

const yes = (v: any) => v === true || (typeof v === 'string' && v.trim().toUpperCase() === 'Y');
const isMoney = (k: string, v: any) => MONEY.test(k) && !/(no|code|rate|pct|id)$/i.test(k) && v !== null && v !== '' && v !== undefined && typeof v !== 'boolean' && !isNaN(Number(v));
export const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
export const matches = (q: string, ...cells: any[]) => !q || cells.some((c) => String(c ?? '').toLowerCase().includes(q));

const MemberCompleteDetail: React.FC = () => {
  const { t } = useTranslation();
  const [memberNumber, setMemberNumber] = useState('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState('summary');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [filter, setFilter] = useState('');

  const load = useCallback(async (mbNo?: string) => {
    const no = (mbNo ?? memberNumber).trim();
    if (!no) { setError(t('Enter a member number')); return; }
    setLoading(true); setError(null);
    try {
      const token = localStorage.getItem('accessToken');
      const qs = new URLSearchParams();
      if (fromDate) qs.set('fromDate', fromDate);
      if (toDate) qs.set('toDate', toDate);
      const url = `${await getApiBaseUrl()}${API_ROUTES.members.completeDetail(no)}${qs.toString() ? `?${qs}` : ''}`;
      const res = await fetch(url, { headers: { ...(token && { Authorization: `Bearer ${token}` }), 'Content-Type': 'application/json' } });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.message || `HTTP ${res.status}: ${res.statusText}`);
      let d = body?.data ?? body;
      if (d && d.data && d.memberNo === undefined) d = d.data;
      setData(d); setSection('summary'); setFilter('');
    } catch (e: any) {
      setData(null); setError(e.message || t('Could not load the member'));
    } finally { setLoading(false); }
  }, [memberNumber, fromDate, toDate, t]);

  const reset = () => { setMemberNumber(''); setData(null); setError(null); setSection('summary'); setFromDate(''); setToDate(''); setFilter(''); };

  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0]!;
  const blocks = useMemo(() => (data ? current.blocks(data) : []), [data, current]);
  const count = (s: Section) => (data ? s.blocks(data).reduce((n, b) => n + (Array.isArray(b.data) ? b.data.length : b.data && Object.keys(b.data).length ? 1 : 0), 0) : 0);
  const q = filter.trim().toLowerCase();

  const exportCsv = () => {
    if (!data) return;
    const lines: string[] = [];
    blocks.forEach((b) => {
      lines.push(csvCell(b.title));
      if (b.kind === 'kv' && b.data && !Array.isArray(b.data)) {
        Object.entries(b.data).forEach(([k, v]) => lines.push(`${csvCell(prettify(k))},${csvCell(fmt(k, v))}`));
      } else if (Array.isArray(b.data) && b.data.length) {
        const cols = Object.keys(b.data[0]);
        lines.push(cols.map((c) => csvCell(prettify(c))).join(','));
        b.data.forEach((r) => lines.push(cols.map((c) => csvCell(fmt(c, r[c]))).join(',')));
      }
      lines.push('');
    });
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `member-${data.memberNo}-${current.id}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const isEmptyBlock = (b: Block) => !b.data || (Array.isArray(b.data) ? b.data.length === 0 : Object.keys(b.data).length === 0);

  const renderBlock = (b: Block) => {
    const rows = Array.isArray(b.data) ? b.data : [];
    if (b.kind === 'kv' && b.data && !Array.isArray(b.data)) {
      const entries = Object.entries(b.data as Row).filter(([k, v]) => matches(q, prettify(k), fmt(k, v)));
      if (q && entries.length === 0) return null;
      const tiles = entries.filter(([k, v]) => isMoney(k, v));
      const rest = entries.filter(([k, v]) => !isMoney(k, v));
      return (
        <Reveal key={`${b.title}|${q ? 1 : 0}`} title={t(b.title)} meta={String(entries.length)} defaultOpen>
          {tiles.length > 0 ? (
            <div className="cx-tiles">
              {tiles.map(([k, v]) => (
                <div className="cx-tile" key={k}>
                  <span>{prettify(k)}</span>
                  <b className={Number(v) < 0 ? 'is-bad' : undefined}>{fmt(k, v)}</b>
                </div>
              ))}
            </div>
          ) : null}
          {rest.length > 0 ? (
            <div className="cx-lines cx-lines-2">
              {rest.map(([k, v]) => (
                <div className="cx-line" key={k}><span>{prettify(k)}</span><b>{fmt(k, v)}</b></div>
              ))}
            </div>
          ) : null}
        </Reveal>
      );
    }
    const shown = q ? rows.filter((r) => matches(q, ...Object.entries(r).map(([k, v]) => fmt(k, v)))) : rows;
    if (q && shown.length === 0) return null;
    const cols = Object.keys(rows[0] ?? {});
    return (
      <Reveal key={`${b.title}|${q ? 1 : 0}`} title={t(b.title)} meta={q ? `${shown.length} / ${rows.length}` : String(rows.length)} defaultOpen={!!q || rows.length <= 8}>
        <DataTable label={t(b.title)} rows={shown} cols={cols.map((c) => ({
          key: c, label: prettify(c), num: MONEY.test(c) && !/(no|code|rate|pct|id)$/i.test(c), render: (r: Row) => fmt(c, r[c]),
        }))} />
      </Reveal>
    );
  };

  const p = data?.personal ?? {};
  const name: string = p.full_name || [p.prefix, p.f_name, p.m_name, p.l_name].filter(Boolean).join(' ') || '';
  const active = yes(p.isactive);
  const retired = yes(p.flg_retire);
  const appOn = data?.mobile && Object.keys(data.mobile).length > 0;
  const nonEmpty = blocks.filter((b) => !isEmptyBlock(b));
  const empty = blocks.filter(isEmptyBlock);
  const rendered = nonEmpty.map(renderBlock).filter(Boolean);

  return (
    <div className="app-window aw-calm calc-win">
      <div className="aw-header aw-ambient aw-noprint">
        <div className="min-w-0">
          <h1 className="aw-title">{t('Member Complete Detail')}</h1>
          <p className="aw-desc">{t('Everything held for one member')}</p>
        </div>
        <div className="aw-actions">
            <KovaAsk windowKey="WIN_MEMBER_COMPLETE_DETAIL" />
          {data ? <button type="button" onClick={exportCsv} className="aw-btn aw-btn-secondary aw-btn-sm"><Download size={14} strokeWidth={1.5} /> {t('CSV')}</button> : null}
          {data ? <button type="button" onClick={() => window.print()} className="aw-btn aw-btn-secondary aw-btn-sm"><Printer size={14} strokeWidth={1.5} /> {t('Print')}</button> : null}
          <button type="button" onClick={reset} className="aw-btn aw-btn-ghost aw-btn-sm"><RotateCcw size={14} strokeWidth={1.5} /> {t('Reset')}</button>
        </div>
      </div>

      <div className="cx-body cx-two-col">
        <section className="cx-panel aw-noprint" aria-label={t('Member')}>
          <Group>
            <Field id="mcd-member" label={t('Member')}>
              <MemberField id="mcd-member" value={memberNumber} digitsOnly shortcuts ariaLabel={t('Member number')}
                onChange={(v) => { setMemberNumber(v); setError(null); }}
                onSelect={(m) => { const no = String(m.memberNo || m.mbno || ''); setMemberNumber(no); load(no); }}
                onSubmit={(v) => { if (v.trim()) load(v); }} />
            </Field>
            <Field id="mcd-from" label={t('Ledger from')} explain={t('Narrow the ledger entries to a period. Leave both empty for the latest entries.')}>
              <DateInput id="mcd-from" max={toDate} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            </Field>
            <Field id="mcd-to" label={t('Ledger to')}>
              <DateInput id="mcd-to" min={fromDate} value={toDate} onChange={(e) => setToDate(e.target.value)} />
            </Field>
            <button type="button" onClick={() => load()} disabled={!memberNumber.trim() || loading} className="aw-btn aw-btn-primary">
              <UserSearch size={16} strokeWidth={1.5} /> {t('Load member')}
            </button>
            <Status loading={loading} error={error} />
          </Group>
        </section>

        <div className="cx-result">
          {data ? (
            <>
              <section className="cx-profile" aria-label={t('Member profile')}>
                <span className="cx-avatar" aria-hidden="true">{initialsOf(name || String(data.memberNo))}</span>
                <div className="cx-profile-main">
                  <h2 className="cx-profile-name">{name || String(data.memberNo)}</h2>
                  <p className="cx-profile-sub">
                    {t('Member no.')} <b>{data.memberNo}</b>{p.office_name ? <> · {p.office_name}</> : null}
                    {data.generatedAt ? <> · {t('As of')} {new Date(data.generatedAt).toLocaleString('en-IN')}</> : null}
                  </p>
                  <div className="cx-chips">
                    <span className={`cx-chip ${active ? 'is-ok' : 'is-bad'}`}>{active ? t('Active') : t('Inactive')}</span>
                    {retired ? <span className="cx-chip is-warn">{t('Retired')}</span> : null}
                    <span className={`cx-chip ${appOn ? 'is-ok' : ''}`}>{appOn ? t('On the mobile app') : t('Not on the mobile app')}</span>
                    {p.sex ? <span className="cx-chip">{p.sex === 'F' ? t('Female') : t('Male')}</span> : null}
                    {p.age ? <span className="cx-chip">{t('Age')} {p.age}</span> : null}
                    {p.phoneno ? <span className="cx-chip">{p.phoneno}</span> : null}
                  </div>
                </div>
              </section>

              {data.warnings?.length > 0 ? <Notice tone="error">{t('Some sections could not be read:')} {data.warnings.join(' | ')}</Notice> : null}

              <nav className="cx-strip aw-noprint" role="tablist" aria-label={t('Sections')}>
                {SECTIONS.map((s) => {
                  const n = count(s);
                  return (
                    <button key={s.id} type="button" role="tab" aria-selected={section === s.id} data-empty={s.id !== 'summary' && n === 0 ? 'true' : undefined}
                      onClick={() => { setSection(s.id); setFilter(''); }}>
                      {t(s.label)}{s.id !== 'summary' ? <small>{n}</small> : null}
                    </button>
                  );
                })}
              </nav>

              <div className="cx-searchbar aw-noprint">
                <input className="aw-input" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t('Search inside this section')} aria-label={t('Search inside this section')} />
                <Search size={16} strokeWidth={1.5} aria-hidden="true" />
              </div>

              {section === 'ledger' && data.ledgerLimited ? <Notice>{t('Showing the latest 2000 entries. Use the ledger dates to narrow.')}</Notice> : null}
              {section === 'frs' ? <Explainer label={t('About FRS')}>{t('FRS = FRS1 (MD, head L1002) + FRS2 (MD1, head L1045). "Opening plus ledger net" is a computed figure, shown next to its parts.')}</Explainer> : null}

              {rendered}
              {q && rendered.length === 0 ? <Waiting icon={<Search size={24} strokeWidth={1.5} />} text={t('Nothing in this section matches.')} /> : null}
              {!q && nonEmpty.length === 0 ? <Waiting icon={<UserSearch size={24} strokeWidth={1.5} />} text={t('Nothing on record for this member in this section.')} /> : null}
              {!q && nonEmpty.length > 0 && empty.length > 0 ? (
                <p className="cx-meta">{t('Nothing on record:')} {empty.map((b) => t(b.title)).join(' · ')}</p>
              ) : null}
            </>
          ) : !error ? (
            <Waiting icon={<UserSearch size={24} strokeWidth={1.5} />} text={t('Pick a member and press Load member.')} />
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default MemberCompleteDetail;

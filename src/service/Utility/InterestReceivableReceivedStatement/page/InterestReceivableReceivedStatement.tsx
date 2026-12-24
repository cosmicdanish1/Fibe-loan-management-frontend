import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, FileDown, Printer, RotateCcw, Search, TrendingUp } from 'lucide-react';
import { apiService } from '../../../../services/api';
import dayjs from 'dayjs';
import { localISODate } from '../../../../utils/dates';
import { useTranslation } from 'react-i18next';
import { showDialog3 as showDialog } from '@/utils/dialog';
import { DataTable, Facts, Field, Group, Hero, More, Waiting } from '../../../../components/calc/CalcKit';
import { fetchWorkingDay, workingBaseDate } from '../../../../hooks/useWorkingDay';
import KovaAsk from '../../KovaAI/components/KovaAsk';

export interface StatementData { key: string; demandForMonth: string; balanceForMonth: number; interestReceived: number; interestReceivable: number; amount: number; month: number; year: number }

export const PAGE_SIZE = 30;

export const money = (n: number): string => new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

/** Receivable, received and what is still short (negative) or ahead (positive) over the rows. */
export const totalsOf = (rows: StatementData[]) => {
  const receivable = rows.reduce((a, r) => a + r.interestReceivable, 0);
  const received = rows.reduce((a, r) => a + r.interestReceived, 0);
  return { receivable, received, variance: Math.round((received - receivable) * 100) / 100 };
};

export const csvOf = (rows: StatementData[]): string => {
  const headers = ['Month/Demand Cycle', 'Interest Receivable', 'Interest Received', 'Variance'];
  const body = rows.map((r) => [r.demandForMonth, r.interestReceivable.toFixed(2), r.interestReceived.toFixed(2), (r.interestReceived - r.interestReceivable).toFixed(2)]);
  return [headers, ...body].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
};

// ES-1007: the period opens on the Day-End working date, not the PC clock
const defaultFilters = () => ({
  fromMonth: dayjs(workingBaseDate()).subtract(6, 'month').month() + 1,
  fromYear: dayjs(workingBaseDate()).subtract(6, 'month').year(),
  toMonth: dayjs(workingBaseDate()).month() + 1,
  toYear: dayjs(workingBaseDate()).year(),
  branch: undefined as string | undefined,
  fromMember: '',
  toMember: '',
  wingNo: undefined as string | undefined,
});

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const InterestReceivableReceivedStatement: React.FC = () => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<StatementData[]>([]);
  const [wings, setWings] = useState<any[]>([]);
  const [offices, setOffices] = useState<any[]>([]);
  const [filters, setFilters] = useState(defaultFilters);
  const [page, setPage] = useState(1);

  const years = useMemo(() => Array.from({ length: 11 }, (_, i) => dayjs(workingBaseDate()).year() - 5 + i), []);
  useEffect(() => {
    let alive = true;
    const pc = { m: dayjs().month() + 1, y: dayjs().year() };
    fetchWorkingDay().then((d) => {
      if (!alive || !d) return;
      const w = defaultFilters();
      setFilters((prev) => (prev.toMonth === pc.m && prev.toYear === pc.y
        ? { ...prev, fromMonth: w.fromMonth, fromYear: w.fromYear, toMonth: w.toMonth, toYear: w.toYear } : prev));
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const wingRes = await apiService.getReportWings();
        if (wingRes.success && wingRes.data) setWings(wingRes.data);
      } catch { /* the wing list is optional: the statement works without it */ }
    })();
  }, []);

  const handleWingChange = useCallback(async (value: string) => {
    setFilters((prev) => ({ ...prev, wingNo: value || undefined, branch: undefined }));
    setOffices([]);
    if (value) {
      try {
        const officeRes = await apiService.getReportOffices(value);
        if (officeRes.success && officeRes.data) setOffices(officeRes.data);
      } catch { await showDialog('error', t('Fetch error'), t('Could not fetch the offices.')); }
    }
  }, [t]);

  const handleSearch = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiService.getInterestReceivableReceivedStatement({
        fromMonth: filters.fromMonth, fromYear: filters.fromYear, toMonth: filters.toMonth, toYear: filters.toYear,
        ...(filters.branch !== undefined ? { branch: filters.branch } : {}),
        ...(filters.wingNo !== undefined ? { wingNo: filters.wingNo } : {}),
        fromMember: filters.fromMember, toMember: filters.toMember,
      });
      if (response.success && response.data) {
        setData(response.data); setPage(1);
        if (response.data.length === 0) await showDialog('info', t('No records'), t('No records found. Adjust your criteria.'));
      } else await showDialog('error', t('Fetch failed'), response.message || t('Could not fetch the statement.'));
    } catch { await showDialog('error', t('Connection error'), t('Could not fetch the statement.')); }
    finally { setLoading(false); }
  }, [filters, t]);

  const handleExportCSV = useCallback(async () => {
    if (data.length === 0) { await showDialog('warning', t('No data'), t('There is nothing to export.')); return; }
    const blob = new Blob([csvOf(data)], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = `interest-statement-${localISODate()}.csv`;
    link.click(); URL.revokeObjectURL(url);
  }, [data, t]);

  const totals = useMemo(() => totalsOf(data), [data]);
  const pages = Math.ceil(data.length / PAGE_SIZE);
  const pageRows = useMemo(() => data.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [data, page]);

  const monthSelect = (id: string, label: string, value: number, key: 'fromMonth' | 'toMonth') => (
    <Field id={id} label={label}>
      <select id={id} className="aw-input" value={value} onChange={(e) => setFilters((f) => ({ ...f, [key]: Number(e.target.value) }))}>
        {MONTHS.map((m, i) => <option key={m} value={i + 1}>{t(m)}</option>)}
      </select>
    </Field>
  );
  const yearSelect = (id: string, label: string, value: number, key: 'fromYear' | 'toYear') => (
    <Field id={id} label={label}>
      <select id={id} className="aw-input" value={value} onChange={(e) => setFilters((f) => ({ ...f, [key]: Number(e.target.value) }))}>
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </Field>
  );

  return (
    <div className="app-window aw-calm calc-win">
      <div className="aw-header aw-ambient aw-noprint">
        <div className="min-w-0">
          <h1 className="aw-title">{t('Interest Statement')}</h1>
          <p className="aw-desc">{t('Interest receivable and received, month by month')}</p>
        </div>
        <div className="aw-actions">
            <KovaAsk windowKey="WIN_INTEREST_RECEIVABLE_RECEIVED_STATEMENT" />
          <button type="button" onClick={() => window.print()} disabled={data.length === 0} className="aw-btn aw-btn-secondary aw-btn-sm"><Printer size={14} strokeWidth={1.5} /> {t('Print')}</button>
          <button type="button" onClick={handleExportCSV} disabled={data.length === 0} className="aw-btn aw-btn-secondary aw-btn-sm"><FileDown size={14} strokeWidth={1.5} /> {t('CSV')}</button>
          <button type="button" onClick={() => { setFilters(defaultFilters()); setOffices([]); setData([]); }} className="aw-btn aw-btn-ghost aw-btn-sm"><RotateCcw size={14} strokeWidth={1.5} /> {t('Reset')}</button>
        </div>
      </div>

      <div className="cx-body cx-two-col">
        <section className="cx-panel aw-noprint" aria-label={t('Period')}>
          <Group title={t('From')}>
            <div className="cx-two">{monthSelect('irr-from-month', t('Month'), filters.fromMonth, 'fromMonth')}{yearSelect('irr-from-year', t('Year'), filters.fromYear, 'fromYear')}</div>
          </Group>
          <Group title={t('To')}>
            <div className="cx-two">{monthSelect('irr-to-month', t('Month'), filters.toMonth, 'toMonth')}{yearSelect('irr-to-year', t('Year'), filters.toYear, 'toYear')}</div>
          </Group>
          <More title={t('Narrow down')}>
            <Field id="irr-wing" label={t('Wing')} explain={t('Only members of this wing. Choose an office to narrow further.')}>
              <select id="irr-wing" className="aw-input" value={filters.wingNo ?? ''} onChange={(e) => handleWingChange(e.target.value)}>
                <option value="">{t('All wings')}</option>
                {wings.map((w) => <option key={w.wingNo} value={w.wingNo}>{w.name || w.wingName || w.wingNo}</option>)}
              </select>
            </Field>
            <Field id="irr-office" label={t('Office')}>
              <select id="irr-office" className="aw-input" value={filters.branch ?? ''} disabled={!filters.wingNo}
                onChange={(e) => setFilters((f) => ({ ...f, branch: e.target.value || undefined }))}>
                <option value="">{t('All offices')}</option>
                {offices.map((o) => <option key={o.officeNo} value={o.officeNo}>{o.name || o.officeName}</option>)}
              </select>
            </Field>
            <div className="cx-two">
              <Field id="irr-from-member" label={t('From member')}>
                <input id="irr-from-member" className="aw-input" inputMode="numeric" value={filters.fromMember} onChange={(e) => setFilters((f) => ({ ...f, fromMember: e.target.value.replace(/[^0-9]/g, '') }))} />
              </Field>
              <Field id="irr-to-member" label={t('To member')}>
                <input id="irr-to-member" className="aw-input" inputMode="numeric" value={filters.toMember} onChange={(e) => setFilters((f) => ({ ...f, toMember: e.target.value.replace(/[^0-9]/g, '') }))} />
              </Field>
            </div>
          </More>
          <button type="button" onClick={handleSearch} disabled={loading} className="aw-btn aw-btn-primary">
            <Search size={16} strokeWidth={1.5} /> {loading ? t('Working') : t('Show statement')}
          </button>
        </section>

        <div className="cx-result">
          {data.length > 0 ? (
            <>
              <Hero label={totals.variance >= 0 ? t('Received ahead of receivable') : t('Received short of receivable')} value={`₹${money(Math.abs(totals.variance))}`}
                sub={`${t('{{1}} months', { 1: data.length })} · ${MONTHS[filters.fromMonth - 1]} ${filters.fromYear} – ${MONTHS[filters.toMonth - 1]} ${filters.toYear}`} />
              <Facts items={[{ label: t('Receivable'), value: `₹${money(totals.receivable)}` }, { label: t('Received'), value: `₹${money(totals.received)}` }]} />
              <DataTable label={t('Statement')} rows={pageRows} cols={[
                { key: 'm', label: t('Month'), strong: true, render: (r) => r.demandForMonth },
                { key: 'a', label: t('Receivable'), num: true, render: (r) => `₹${money(r.interestReceivable)}` },
                { key: 'b', label: t('Received'), num: true, render: (r) => `₹${money(r.interestReceived)}` },
                { key: 'v', label: t('Difference'), num: true, render: (r) => { const v = r.interestReceived - r.interestReceivable; return <span className={v >= 0 ? 'is-ok' : 'is-bad'}>{v >= 0 ? '+' : '−'}{money(Math.abs(v))}</span>; } },
              ]} foot={[t('Total'), `₹${money(totals.receivable)}`, `₹${money(totals.received)}`, `${totals.variance >= 0 ? '+' : '−'}${money(Math.abs(totals.variance))}`]} />
              {pages > 1 ? (
                <div className="cx-actions-end aw-noprint">
                  <span className="cx-meta">{t('{{1}}–{{2}} of {{3}}', { 1: (page - 1) * PAGE_SIZE + 1, 2: Math.min(page * PAGE_SIZE, data.length), 3: data.length })}</span>
                  <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" aria-label={t('Previous page')} disabled={page === 1} onClick={() => setPage((p) => Math.max(1, p - 1))}><ChevronLeft size={16} strokeWidth={1.5} /></button>
                  <span className="cx-strong">{page} / {pages}</span>
                  <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" aria-label={t('Next page')} disabled={page === pages} onClick={() => setPage((p) => Math.min(pages, p + 1))}><ChevronRight size={16} strokeWidth={1.5} /></button>
                </div>
              ) : null}
            </>
          ) : (
            <Waiting icon={<TrendingUp size={24} strokeWidth={1.5} />} text={t('Choose the months and press Show statement.')} />
          )}
        </div>
      </div>
    </div>
  );
};

export default InterestReceivableReceivedStatement;

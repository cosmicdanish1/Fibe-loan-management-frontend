import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calculator as CalcIcon, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import './loanCalc.css';
import { apiService } from '../../../../services/api';
import MemberField from '../../../../components/shared/kit/MemberField';
import { showDialog3 as showDialog } from '@/utils/dialog';
import { DataTable, Field, More, Notice, NumberBox, Reveal, TabSeg, Waiting } from '../../../../components/calc/CalcKit';
import {
  MAX_TENURE_MONTHS, calculateLoan, compareLoanTypes, rupees2, type LoanTypeRow,
} from '../lib/emiMath';
import KovaAsk from '../../KovaAI/components/KovaAsk';

interface LoanType extends LoanTypeRow { description: string }

interface MemberData {
  memberNo: string;
  name: string;
  basicPay: number;
  activeLoans: number;
  totalOutstanding: number;
  eligibleAmount: number;
}

const FALLBACK_TYPE: LoanType = { name: 'Regular Loan', code: 'RLN', rate: 12.0, maxAmount: 500000, maxTenure: 60, description: '' };

/** Digits and one decimal point while typing. */
const cleanNumber = (kind: 'int' | 'decimal', v: string): string => {
  if (kind === 'int') return v.replace(/[^0-9]/g, '');
  const x = v.replace(/[^0-9.]/g, '');
  const i = x.indexOf('.');
  return i === -1 ? x : x.slice(0, i + 1) + x.slice(i + 1).replace(/\./g, '');
};

type View = 'schedule' | 'compare';

/** "Regular Loan" -> "Regular", "Loan Against RD" -> "Against RD": the word Loan is already the title of the window. */
export const shortLoanName = (name: string): string => name.replace(/^Loan\s+/i, '').replace(/\s+Loan$/i, '').trim() || name;

const Calculator: React.FC = () => {
  const { t } = useTranslation();
  const [principal, setPrincipal] = useState('500000');
  const [annualRate, setAnnualRate] = useState('12');
  const [tenure, setTenure] = useState('24');
  const [selectedLoanType, setSelectedLoanType] = useState('custom');
  const [loanTypes, setLoanTypes] = useState<LoanType[]>([]);
  const [memberNo, setMemberNo] = useState('');
  const [selectedMember, setSelectedMember] = useState<MemberData | null>(null);
  const [eligibilityUnavailable, setEligibilityUnavailable] = useState(false);
  const [ratesNotice, setRatesNotice] = useState<string | null>(null);
  const [view, setView] = useState<View>('schedule');

  const loadLoanTypes = useCallback(async () => {
    const fallback = () => {
      setRatesNotice(t('Loan rates could not be loaded. Showing a default 12% Regular Loan only; rates may be out of date.'));
      setLoanTypes([{ ...FALLBACK_TYPE, description: t('Standard loan') }]);
    };
    try {
      const response = await apiService.getLoanRates();
      if (response.success && Array.isArray(response.data)) {
        setRatesNotice(null);
        setLoanTypes(response.data.map((loan: any) => ({
          name: loan.name, code: loan.code, rate: parseFloat(loan.rate),
          maxAmount: parseFloat(loan.maxAmount || loan.max_amount || 0),
          maxTenure: parseInt(loan.maxTenure || loan.max_tenure || 60, 10),
          description: loan.description || '',
        })));
      } else fallback();
    } catch { fallback(); }
  }, [t]);

  useEffect(() => { loadLoanTypes(); }, [loadLoanTypes]);

  const selectedType = selectedLoanType !== 'custom' ? loanTypes.find((l) => l.code === selectedLoanType) : undefined;

  const handleLoanTypeChange = useCallback((code: string) => {
    setSelectedLoanType(code);
    if (code === 'custom') return;
    const lt = loanTypes.find((l) => l.code === code);
    if (!lt) return;
    setAnnualRate(String(lt.rate));
    if (lt.maxAmount > 0 && parseFloat(principal) > lt.maxAmount) setPrincipal(String(lt.maxAmount));
    if (lt.maxTenure > 0 && parseInt(tenure, 10) > lt.maxTenure) setTenure(String(lt.maxTenure));
  }, [loanTypes, principal, tenure]);

  const fetchMemberEligibility = useCallback(async (memberNumber: string) => {
    try {
      setEligibilityUnavailable(false);
      const response = await apiService.getMemberEligibility(memberNumber);
      if (!response.success || !response.data) {
        setEligibilityUnavailable(true);
      } else {
        const d = response.data;
        setSelectedMember((prev) => (prev ? { ...prev, basicPay: parseFloat(d.basicPay || 0), activeLoans: parseInt(d.activeLoans || 0, 10), totalOutstanding: parseFloat(d.totalOutstanding || 0), eligibleAmount: parseFloat(d.availableEligibility || 0) } : null));
      }
    } catch {
      setEligibilityUnavailable(true);
      await showDialog('error', t('Eligibility'), t('Could not load eligibility details for this member.'));
    }
  }, [t]);

  const handleMemberSelect = useCallback(async (member: any) => {
    const no = String(member.memberNo || member.mbno || '');
    setSelectedMember({ memberNo: no, name: member.memberName || member.name || '', basicPay: parseFloat(member.basicPay || '0'), activeLoans: 0, totalOutstanding: 0, eligibleAmount: 0 });
    setMemberNo(no);
    await fetchMemberEligibility(no);
  }, [fetchMemberEligibility]);

  const calculation = useMemo(() => calculateLoan(principal, annualRate, tenure), [principal, annualRate, tenure]);
  const comparison = useMemo(() => (view === 'compare' ? compareLoanTypes(principal, tenure, loanTypes) : []), [view, principal, tenure, loanTypes]);

  const resetForm = useCallback(() => {
    setPrincipal('100000'); setAnnualRate('12'); setTenure('24');
    setSelectedLoanType('custom'); setSelectedMember(null); setMemberNo(''); setView('schedule');
  }, []);

  const p = parseFloat(principal);
  const months = parseInt(tenure, 10);
  const tooLong = Number.isFinite(months) && months > MAX_TENURE_MONTHS;
  const limitNote = selectedType
    ? t('Up to {{1}} and {{2}} months.', { 1: rupees2(selectedType.maxAmount), 2: selectedType.maxTenure })
    : undefined;

  const amountMax = Math.max(1500000, Number.isFinite(p) ? Math.ceil(p / 100000) * 100000 : 0);
  const sliderMonths = Math.min(Math.max(Number.isFinite(months) ? months : 1, 1), 120);
  const interestPct = calculation && calculation.totalAmount > 0 ? Math.round((calculation.totalInterest / calculation.totalAmount) * 100) : 0;
  const RING = 2 * Math.PI * 68;
  const ringLen = calculation && calculation.totalAmount > 0 ? RING * (calculation.totalInterest / calculation.totalAmount) : 0;

  return (
    <div className="app-window aw-calm calc-win lc-win">
      <div className="aw-header aw-ambient">
        <div className="min-w-0">
          <h1 className="aw-title">{t('Loan Calculator')}</h1>
          <p className="aw-desc">{t('Slide the amount and months, see the EMI instantly.')}</p>
        </div>
        <div className="aw-actions">
            <KovaAsk windowKey="WIN_CALCULATOR" />
          <button type="button" onClick={resetForm} className="aw-btn aw-btn-secondary aw-btn-sm">
            <RotateCcw size={14} strokeWidth={1.5} /> {t('Reset')}
          </button>
        </div>
      </div>

      <div className="lc-body">
        <div className="lc-top">
          <section className="lc-inputs" aria-label={t('Loan details')}>
            <div className="lc-block">
              <div className="lc-label">{t('Loan type')}</div>
              <div className="lc-chips" role="radiogroup" aria-label={t('Loan type')}>
                {[{ value: 'custom', label: t('Custom'), tip: '' }, ...loanTypes.map((lt) => ({ value: lt.code, label: shortLoanName(lt.name), tip: `${lt.name}, ${lt.rate} %` }))].map((o) => (
                  <button key={o.value} type="button" role="radio" aria-checked={selectedLoanType === o.value} title={o.tip || undefined}
                    className={`lc-chip ${selectedLoanType === o.value ? 'is-on' : ''}`} onClick={() => handleLoanTypeChange(o.value)}>{o.label}</button>
                ))}
              </div>
              {selectedType?.description ? <p className="lc-hint">{selectedType.description}</p> : null}
              {ratesNotice ? <Notice>{ratesNotice}</Notice> : null}
            </div>

            <div className="lc-block">
              <NumberBox id="calc-principal" label={t('Amount')} value={principal} onChange={setPrincipal} prefix="₹" explain={limitNote} clean={cleanNumber} />
              <input type="range" className="lc-range" aria-label={t('Amount')} min={10000} max={amountMax} step={5000}
                value={Number.isFinite(p) ? Math.min(Math.max(p, 10000), amountMax) : 10000} onChange={(e) => setPrincipal(e.target.value)} />
              <div className="lc-range-ends"><span>₹10,000</span><span>{rupees2(amountMax).replace(/\.00$/, '')}</span></div>
            </div>

            <div className="lc-block">
              <NumberBox id="calc-months" label={t('Months')} value={tenure} onChange={setTenure} kind="int" clean={cleanNumber} />
              <input type="range" className="lc-range" aria-label={t('Months')} min={1} max={120} step={1} value={sliderMonths} onChange={(e) => setTenure(e.target.value)} />
              <div className="lc-range-ends"><span>1</span><span>120</span></div>
              {tooLong ? <Notice tone="error">{t('Enter up to {{1}} months.', { 1: MAX_TENURE_MONTHS })}</Notice> : null}
            </div>

            <div className="lc-block">
              <NumberBox id="calc-rate" label={t('Rate per year')} value={annualRate} onChange={setAnnualRate} suffix="%" disabled={selectedLoanType !== 'custom'}
                explain={selectedLoanType !== 'custom' ? t('The rate comes from the loan type. Choose Custom to type another rate.') : undefined} clean={cleanNumber} />
            </div>

            <More title={t('Check a member')}>
              <Field label={t('Member')} explain={t('Shows the member\'s salary and the loan he is still eligible for.')}>
                <MemberField id="calc-member" value={memberNo} onChange={setMemberNo} onSelect={handleMemberSelect} digitsOnly ariaLabel={t('Member number')} />
              </Field>
              {selectedMember ? (
                <div className="cx-member">
                  <strong>{selectedMember.name}</strong>
                  <span>{t('Salary')} {rupees2(selectedMember.basicPay)}</span>
                  <span>{t('Eligible')} {eligibilityUnavailable ? t('Unavailable') : rupees2(selectedMember.eligibleAmount)}</span>
                </div>
              ) : null}
            </More>
          </section>

          <section className="lc-result" aria-live="polite">
            {!calculation ? (
              <Waiting icon={<CalcIcon size={24} strokeWidth={1.5} />} text={t('Enter the amount, rate and months to see the EMI.')} />
            ) : (
              <>
                <div className="lc-hero">
                  <div className="lc-ring">
                    <svg width="170" height="170" viewBox="0 0 170 170" role="img" aria-label={t('Principal versus interest')}>
                      <circle cx="85" cy="85" r="68" className="lc-ring-bg" />
                      <circle cx="85" cy="85" r="68" className="lc-ring-fg" strokeDasharray={`${ringLen} ${RING - ringLen}`} transform="rotate(-90 85 85)" />
                    </svg>
                    <div className="lc-ring-mid"><span>{t('Interest')}</span><b>{interestPct}%</b></div>
                  </div>
                  <div className="lc-emi">
                    <span className="lc-emi-label">{t('Monthly EMI')}</span>
                    <span className="lc-emi-value">{rupees2(calculation.emi)}</span>
                    <span className="lc-emi-sub">{`${months} ${t('months at')} ${annualRate}%`}</span>
                  </div>
                </div>
                <div className="lc-tiles">
                  <div><span>{t('Principal')}</span><b>{rupees2(p)}</b></div>
                  <div><span>{t('Total interest')}</span><b className="is-accent">{rupees2(calculation.totalInterest)}</b></div>
                  <div><span>{t('Total payable')}</span><b>{rupees2(calculation.totalAmount)}</b></div>
                </div>
              </>
            )}
          </section>
        </div>

        {calculation ? (
          <Reveal title={t('Detail')} meta={`${months} ${t('installments')}`}>
            <div className="cx-group">
              <TabSeg<View> label={t('Detail view')} value={view} onChange={setView}
                options={[{ value: 'schedule', label: t('Schedule') }, { value: 'compare', label: t('Compare loan types') }]} />

              {view === 'schedule' && (
                <DataTable label={t('Repayment schedule')} rows={calculation.monthlyBreakdown} cols={[
                  { key: 'month', label: '#', strong: true },
                  { key: 'emi', label: t('Installment'), num: true, render: (x) => rupees2(x.emi) },
                  { key: 'principal', label: t('Principal'), num: true, muted: true, render: (x) => rupees2(x.principal) },
                  { key: 'interest', label: t('Interest'), num: true, render: (x) => rupees2(x.interest) },
                  { key: 'balance', label: t('Balance'), num: true, muted: true, render: (x) => rupees2(x.balance) },
                ]} />
              )}

              {view === 'compare' && (
                comparison.length > 0 ? (
                  <div className="cx-cards">
                    {comparison.map((c) => (
                      <div key={c.loanType} className="cx-card">
                        <div className="cx-card-head"><strong>{c.loanType}</strong><span>{c.rate}%</span></div>
                        <div className="cx-card-figure">{rupees2(c.emi)}</div>
                        <div className="cx-card-line"><span>{t('Amount')}</span><b>{rupees2(c.adjustedAmount)}</b></div>
                        <div className="cx-card-line"><span>{t('Months')}</span><b>{c.adjustedTenure}</b></div>
                        <div className="cx-card-line"><span>{t('Interest')}</span><b>{rupees2(c.totalInterest)}</b></div>
                        <div className="cx-card-line"><span>{t('Total')}</span><b>{rupees2(c.totalAmount)}</b></div>
                      </div>
                    ))}
                  </div>
                ) : <Waiting icon={<CalcIcon size={24} strokeWidth={1.5} />} text={t('No loan types to compare.')} />
              )}
            </div>
          </Reveal>
        ) : null}
      </div>
    </div>
  );
};

export default Calculator;

import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banknote, Check, ClipboardCopy, Printer, RotateCcw } from 'lucide-react';
import { DataTable, Explainer, Facts, Group, Hero, More, Notice, Reveal, Seg, SplitBar, Status, Steps, TabSeg, Waiting } from '../../../../components/calc/CalcKit';
import { DateField, NumField } from '../components/parts';
import { copyText, printText, dateLabel, money, monthLabel, num2, toNum, todayYmd } from '../lib/format';
import { useServerCalc } from '../lib/useServerCalc';
import type { CalculatorRules, LoanEmiResult, LoanTypeCode, RoundingMode } from '../lib/types';

type TypeChoice = LoanTypeCode | 'CUSTOM';
type View = 'member' | 'rb' | 'bank';

export const buildStatement = (r: LoanEmiResult): string => [
  'SOCIETY CALCULATOR - LOAN EMI (society method)',
  `Loan amount        : ${money(r.inputs.loanAmount)}`,
  `Rate / installments: ${r.inputs.annualRate} % / ${r.inputs.installments}`,
  `Applied / paid out : ${dateLabel(r.inputs.applicationDate)} / ${dateLabel(r.inputs.disbursementDate)}`,
  `Slot               : ${r.slot.label} (delay interest ${r.slot.interestDelayMonths} mo, first EMI ${r.slot.firstDueDelayMonths} mo after payout month)`,
  '',
  ...r.steps,
  '',
  `Monthly principal  : ${money(r.monthlyPrincipal)}`,
  `Monthly interest   : ${money(r.monthlyInterest)}  (rounding ${r.inputs.roundingMode})`,
  `MONTHLY EMI        : ${money(r.emi)}`,
  `Total payable      : ${money(r.totalPayable)}   (interest ${money(r.totalInterestPaid)})`,
  `First / last due   : ${monthLabel(r.firstDueMonth)} / ${monthLabel(r.lastDueMonth)}`,
  `Bank-style EMI     : ${money(r.bankStyle.emi)} (for comparison only, not charged)`,
].join('\n');

const LoanEmiTab: React.FC<{ rules: CalculatorRules | null }> = ({ rules }) => {
  const { t } = useTranslation();
  const [type, setType] = useState<TypeChoice>('CUSTOM');
  const [amount, setAmount] = useState('300000');
  const [rate, setRate] = useState('12');
  const [months, setMonths] = useState('40');
  const [appDate, setAppDate] = useState(todayYmd());
  const [disbDate, setDisbDate] = useState('');
  const [rounding, setRounding] = useState<'LIVE' | RoundingMode>('LIVE');
  const [carried, setCarried] = useState('');
  const [view, setView] = useState<View>('member');
  const [copied, setCopied] = useState(false);

  // choosing a loan type loads its live Business Rules rate
  useEffect(() => {
    if (type !== 'CUSTOM' && rules) setRate(String(rules.loanTypes[type].rate));
  }, [type, rules]);

  const typeRules = type !== 'CUSTOM' ? rules?.loanTypes[type] : undefined;
  const graceDay = (typeRules ?? rules?.loanTypes.RLN)?.graceDays || 0;

  const a = toNum(amount), r = toNum(rate), n = toNum(months);
  const body = useMemo(() => {
    if (!(a > 0) || !Number.isFinite(r) || !(n >= 1) || !Number.isInteger(n)) return null;
    const b: Record<string, unknown> = {
      loanAmount: a, annualRate: r, installments: n, applicationDate: appDate, disbursementDate: disbDate || appDate,
    };
    if (rounding !== 'LIVE') b.roundingMode = rounding;
    const c = toNum(carried);
    if (c > 0) b.carriedInterest = c;
    if (graceDay > 0) b.graceDay = graceDay;
    return b;
  }, [a, r, n, appDate, disbDate, rounding, carried, graceDay]);

  const { data, error, fieldErrors, loading } = useServerCalc<LoanEmiResult>('loan-emi', body);

  const limitWarning = useMemo(() => {
    if (!typeRules) return null;
    const w: string[] = [];
    if (a > typeRules.maxAmount) w.push(t('Amount is above the {{1}} limit of {{2}}.', { 1: typeRules.name, 2: money(typeRules.maxAmount) }));
    if (n > typeRules.maxInstallments) w.push(t('Installments are above the {{1}} limit of {{2}}.', { 1: typeRules.name, 2: typeRules.maxInstallments }));
    return w.length ? w.join(' ') : null;
  }, [typeRules, a, n, t]);

  const reset = () => {
    setType('CUSTOM'); setAmount('300000'); setRate('12'); setMonths('40'); setAppDate(todayYmd()); setDisbDate('');
    setRounding('LIVE'); setCarried(''); setView('member');
  };
  const copy = async () => {
    if (!data) return;
    if (await copyText(buildStatement(data))) { setCopied(true); setTimeout(() => setCopied(false), 1800); }
  };

  const liveRounding = rules?.roundingMode ?? 'NEAREST';

  return (
    <>
      <section className="cx-panel" aria-label={t('Loan details')}>
        <Group>
          <Seg<TypeChoice>
            label={t('Loan type')} value={type} onChange={setType}
            options={[
              { value: 'CUSTOM', label: t('Custom') },
              { value: 'RLN', label: t('Regular'), tip: rules ? `${rules.loanTypes.RLN.rate} %` : undefined },
              { value: 'ALN', label: t('Emergency'), tip: rules ? `${rules.loanTypes.ALN.rate} %` : undefined },
              { value: 'ELN', label: t('Against RD'), tip: rules ? `${rules.loanTypes.ELN.rate} %` : undefined },
            ]}
          />
          <NumField id="sc-amt" label={t('Amount')} value={amount} onChange={setAmount} prefix="₹"
            hint={typeRules ? t('Limit {{1}}', { 1: money(typeRules.maxAmount) }) : undefined} />
          <NumField id="sc-rate" label={t('Rate per year')} value={rate} onChange={setRate} suffix="%"
            hint={typeRules ? t('From Business Rules. Edit to try another rate.') : undefined} />
          <NumField id="sc-n" label={t('Installments')} value={months} onChange={setMonths} kind="int" suffix={t('months')}
            hint={typeRules ? t('Limit {{1}}', { 1: typeRules.maxInstallments }) : undefined} />
          {limitWarning ? <Notice>{limitWarning}</Notice> : null}
        </Group>

        <Group title={t('Dates')}>
          <DateField id="sc-app" label={t('Applied on')} value={appDate} onChange={setAppDate}
            hint={t('The day of the month decides Slot 1 or Slot 2.')} />
          <DateField id="sc-disb" label={t('Paid out on')} value={disbDate || appDate} onChange={setDisbDate}
            hint={t('Decides the month of installment 1.')} />
        </Group>

        <More title={t('More options')}>
          <Seg<'LIVE' | RoundingMode>
            label={t('Rounding')} value={rounding} onChange={setRounding}
            explain={t('How the monthly interest is rounded. Live uses the rule set in Business Rules.')}
            options={[
              { value: 'LIVE', label: `${t('Live')} (${liveRounding})` },
              { value: 'NEAREST', label: t('Nearest') }, { value: 'UP', label: t('Up') },
              { value: 'DOWN', label: t('Down') }, { value: 'NONE', label: t('Paise') },
            ]}
          />
          <NumField id="sc-carried" label={t('Carried interest')} value={carried} onChange={setCarried} prefix="₹" placeholder="0"
            hint={t('Interest carried into a re-agreed loan. Leave empty for a new loan.')} />
        </More>
      </section>

      <div className="cx-result">
        <div className="cx-result-head">
          <h2 className="cx-result-title">{t('Monthly EMI')}</h2>
          <div className="cx-btns">
            <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" onClick={copy} disabled={!data}>
              {copied ? <Check size={14} strokeWidth={1.5} /> : <ClipboardCopy size={14} strokeWidth={1.5} />} {copied ? t('Copied') : t('Copy')}
            </button>
            <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" onClick={() => { if (data) printText('Loan EMI', buildStatement(data)); }} disabled={!data}><Printer size={14} strokeWidth={1.5} /> {t('Print')}</button>
            <button type="button" className="aw-btn aw-btn-ghost aw-btn-sm" onClick={reset}><RotateCcw size={14} strokeWidth={1.5} /> {t('Reset')}</button>
          </div>
        </div>

        <Status loading={loading} error={error} fieldErrors={fieldErrors} />

        {!data ? (
          error ? null : <Waiting icon={<Banknote size={24} strokeWidth={1.5} />} text={t('Enter the amount, rate and months to see the EMI.')} />
        ) : (
          <>
            <Hero label={t('Monthly EMI')} value={money(data.emi)} pending={loading}
              sub={`${money(data.monthlyPrincipal)} ${t('principal')} + ${money(data.monthlyInterest)} ${t('interest')}`} />

            <Facts items={[
              { label: t('Total payable'), value: money(data.totalPayable), sub: `${data.inputs.installments} × ${money(data.emi)}` },
              { label: t('Total interest'), value: money(data.totalInterestPaid) },
              { label: t('First installment'), value: monthLabel(data.firstDueMonth) },
              { label: t('Last installment'), value: monthLabel(data.lastDueMonth) },
            ]} />

            <SplitBar ariaLabel={t('Principal versus interest')}
              a={{ label: t('Principal'), value: data.inputs.loanAmount, text: money(data.inputs.loanAmount) }}
              b={{ label: t('Interest'), value: data.totalInterestPaid, text: money(data.totalInterestPaid) }} />

            <Reveal title={t('How this EMI is built')} meta={data.slot.label}>
              <div className="cx-group">
                <Steps steps={data.steps} />
                <Facts items={[
                  { label: t('Delay interest'), value: money(data.delayInterest) },
                  { label: t('True RB interest'), value: money(data.totalRbInterest) },
                  { label: t('Interest before rounding'), value: num2(data.monthlyInterestUnrounded) },
                ]} />
              </div>
            </Reveal>

            <Reveal title={t('Schedules')} meta={`${data.inputs.installments} ${t('installments')}`}>
              <div className="cx-group">
                <TabSeg<View> label={t('Schedule view')} value={view} onChange={setView}
                  options={[{ value: 'member', label: t('Member pays') }, { value: 'rb', label: t('Reducing balance') }, { value: 'bank', label: t('Bank style') }]} />

                {view === 'member' && (
                  <DataTable label={t('Member installment schedule')} rows={data.schedule} cols={[
                    { key: 'no', label: '#', strong: true },
                    { key: 'due', label: t('Due'), render: (x) => (x.dueDate ? dateLabel(x.dueDate) : monthLabel(x.dueMonth)) },
                    { key: 'open', label: t('Opening'), num: true, muted: true, render: (x) => money(x.openingBalance) },
                    { key: 'p', label: t('Principal'), num: true, render: (x) => money(x.principal) },
                    { key: 'i', label: t('Interest'), num: true, render: (x) => money(x.interest) },
                    { key: 'e', label: t('Installment'), num: true, strong: true, render: (x) => money(x.installment) },
                    { key: 'c', label: t('Balance'), num: true, muted: true, render: (x) => money(x.closingBalance) },
                  ]} />
                )}

                {view === 'rb' && (
                  <>
                    <Explainer label={t('True reducing balance')}>
                      {t('The loan\'s true economics: equal principal, interest on the falling balance. The member never pays this table. It sizes the EMI above and is used when a loan is closed early.')}
                    </Explainer>
                    <DataTable label={t('Reducing-balance schedule')} rows={data.rbSchedule} cols={[
                      { key: 'no', label: '#', strong: true },
                      { key: 'open', label: t('Opening'), num: true, muted: true, render: (x) => money(x.openingBalance) },
                      { key: 'i', label: t('RB interest'), num: true, render: (x) => money(x.rbInterest) },
                      { key: 'p', label: t('Principal'), num: true, render: (x) => money(x.principal) },
                      { key: 'c', label: t('Closing'), num: true, muted: true, render: (x) => money(x.closingBalance) },
                    ]} />
                  </>
                )}

                {view === 'bank' && (
                  <div className="cx-two">
                    <div className="cx-lines">
                      <p className="cx-lines-title">{t('Society method (charged)')}</p>
                      <div className="cx-line"><span>{t('EMI')}</span><b>{money(data.emi)}</b></div>
                      <div className="cx-line"><span>{t('Total payable')}</span><b>{money(data.totalPayable)}</b></div>
                      <div className="cx-line"><span>{t('Total interest')}</span><b>{money(data.totalInterestPaid)}</b></div>
                    </div>
                    <div className="cx-lines">
                      <p className="cx-lines-title">{t('Bank style (not charged)')}</p>
                      <div className="cx-line"><span>{t('EMI')}</span><b>{money(data.bankStyle.emi)}</b></div>
                      <div className="cx-line"><span>{t('Total payable')}</span><b>{money(data.bankStyle.totalPayable)}</b></div>
                      <div className="cx-line"><span>{t('Total interest')}</span><b>{money(data.bankStyle.totalInterest)}</b></div>
                      <div className="cx-line is-total">
                        <span>{data.bankStyle.emiDifference >= 0 ? t('Society EMI is higher by') : t('Society EMI is lower by')}</span>
                        <b>{money(Math.abs(data.bankStyle.emiDifference))}</b>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </Reveal>
          </>
        )}
      </div>
    </>
  );
};

export default LoanEmiTab;

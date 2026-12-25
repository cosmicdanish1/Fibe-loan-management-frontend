import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ClipboardCopy, Printer, RotateCcw, Wallet } from 'lucide-react';
import { DataTable, Explainer, Facts, Group, Hero, More, Notice, Reveal, Seg, Status, Steps, Waiting } from '../../../../components/calc/CalcKit';
import { DateField, NumField } from '../components/parts';
import { copyText, printText, dateLabel, money, monthLabel, toNum, todayYmd } from '../lib/format';
import { useServerCalc } from '../lib/useServerCalc';
import type { CalculatorRules, ClosureResult, LoanTypeCode, RoundingMode } from '../lib/types';

type TypeChoice = LoanTypeCode | 'CUSTOM';
interface Override { p: string; i: string }

export const closureStatement = (r: ClosureResult): string => [
  'SOCIETY CALCULATOR - LOAN EARLY CLOSURE (Method B, average principal)',
  `Loan ${money(r.inputs.loanAmount)} at ${r.inputs.annualRate} % for ${r.inputs.installments} installments; EMI ${money(r.emi.installment)} (${money(r.emi.monthlyPrincipal)} + ${money(r.emi.monthlyInterest)})`,
  `Closure date: ${dateLabel(r.inputs.closureDate)}`,
  '',
  ...r.steps.map((s, i) => `${i + 1}. ${s}`),
  '',
  ...(r.register.length ? ['Month | Unpaid principal | Interest | Penalty | Total', ...r.register.map((x) => `${monthLabel(x.month)} | ${money(x.unpaidPrincipal)} | ${money(x.interestDue)} | ${money(x.penalty)} | ${money(x.monthTotal)}`), ''] : []),
  `Outstanding principal : ${money(r.outstandingPrincipal)}`,
  `NR interest           : ${money(r.nrInterest)}`,
  `AP interest           : ${money(r.apInterest)}`,
  `Closure interest      : ${money(r.closureInterest)}`,
  `Penalty               : ${money(r.penalInterest)}`,
  ...(r.adjustment ? [`Adjustment            : ${money(r.adjustment)}`] : []),
  ...(r.principalAdjustment + r.interestAdjustment ? [`Less deductions       : ${money(r.principalAdjustment + r.interestAdjustment)}`] : []),
  `FINAL CLOSURE AMOUNT  : ${money(r.finalClosureAmount)}`,
  `Remaining EMIs would cost ${money(r.remainingEmiTotal)}; interest saved ${money(r.interestSaved)}`,
  ...(r.rdShare.appliedFromRdShare > 0 ? [`From RD ${money(r.rdShare.fromRd)} + Share ${money(r.rdShare.fromShare)}; payable by member ${money(r.rdShare.payableByMember)}`] : []),
].join('\n');

const ClosureTab: React.FC<{ rules: CalculatorRules | null }> = ({ rules }) => {
  const { t } = useTranslation();
  const [type, setType] = useState<TypeChoice>('RLN');
  const [amount, setAmount] = useState('300000');
  const [rate, setRate] = useState('12');
  const [mp, setMp] = useState('');
  const [n, setN] = useState('40');
  const [slot, setSlot] = useState<'1' | '2'>('2');
  const [outstanding, setOutstanding] = useState('277500');
  const [closureDate, setClosureDate] = useState(todayYmd());
  const [hasNr, setHasNr] = useState(false);
  const [nrFrom, setNrFrom] = useState(todayYmd());
  const [ov, setOv] = useState<Record<string, Override>>({});
  const [pAdj, setPAdj] = useState('');
  const [iAdj, setIAdj] = useState('');
  const [rd, setRd] = useState('');
  const [share, setShare] = useState('');
  const [rounding, setRounding] = useState<'LIVE' | RoundingMode>('LIVE');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (type !== 'CUSTOM' && rules) setRate(String(rules.loanTypes[type].rate));
  }, [type, rules]);

  const a = toNum(amount), r = toNum(rate), o = toNum(outstanding);
  const body = useMemo(() => {
    const mpN = toNum(mp), nN = toNum(n);
    if (!(a > 0) || !Number.isFinite(r) || !Number.isFinite(o)) return null;
    if (!(mpN > 0) && !(nN >= 1)) return null;
    const b: Record<string, unknown> = {
      loanAmount: a, annualRate: r, outstandingPrincipal: o, slot: Number(slot), closureDate, loanType: type === 'CUSTOM' ? 'RLN' : type,
    };
    if (mpN > 0) b.monthlyPrincipal = mpN; else b.installments = nN;
    if (rounding !== 'LIVE') b.roundingMode = rounding;
    if (hasNr) {
      b.nrFromDate = nrFrom;
      b.nrOverrides = Object.entries(ov).map(([month, v]) => ({ month, ...(v.p.trim() !== '' ? { paidPrincipal: Number(v.p) } : {}), ...(v.i.trim() !== '' ? { paidInterest: Number(v.i) } : {}) }));
    }
    const pa = toNum(pAdj), ia = toNum(iAdj), rdN = toNum(rd), shN = toNum(share);
    if (pa > 0) b.principalAdjustment = pa;
    if (ia > 0) b.interestAdjustment = ia;
    if (rdN > 0) b.rdBalance = rdN;
    if (shN > 0) b.shareBalance = shN;
    return b;
  }, [a, r, o, mp, n, slot, closureDate, type, rounding, hasNr, nrFrom, ov, pAdj, iAdj, rd, share]);

  const { data, error, fieldErrors, loading } = useServerCalc<ClosureResult>('closure', body);

  const setOverride = (month: string, key: 'p' | 'i', v: string) =>
    setOv((p) => ({ ...p, [month]: { p: p[month]?.p ?? '', i: p[month]?.i ?? '', [key]: v.replace(/[^0-9.]/g, '') } }));

  const reset = () => {
    setType('RLN'); setAmount('300000'); setRate('12'); setMp(''); setN('40'); setSlot('2'); setOutstanding('277500'); setClosureDate(todayYmd());
    setHasNr(false); setOv({}); setPAdj(''); setIAdj(''); setRd(''); setShare(''); setRounding('LIVE');
  };
  const copy = async () => { if (data && (await copyText(closureStatement(data)))) { setCopied(true); setTimeout(() => setCopied(false), 1800); } };
  const tierLabel = (x: number) => (x === 2 ? t('Tier 2') : x === 1 ? t('Tier 1') : t('Tier 0'));

  const deductions = data ? data.principalAdjustment + data.interestAdjustment : 0;
  const fromRdShare = data ? data.rdShare.appliedFromRdShare > 0 : false;

  return (
    <>
      <section className="cx-panel" aria-label={t('Loan details')}>
        <Group>
          <Seg<TypeChoice> label={t('Loan type')} value={type} onChange={setType}
            options={[{ value: 'CUSTOM', label: t('Custom') }, { value: 'RLN', label: t('Regular') }, { value: 'ALN', label: t('Emergency') }, { value: 'ELN', label: t('Against RD') }]} />
          <NumField id="cl-amt" label={t('Loan amount')} value={amount} onChange={setAmount} prefix="₹" />
          <NumField id="cl-rate" label={t('Rate per year')} value={rate} onChange={setRate} suffix="%" />
          <NumField id="cl-mp" label={t('Monthly principal')} value={mp} onChange={setMp} prefix="₹" hint={t('Gives the number of installments. Leave empty to type the installments.')} />
          <NumField id="cl-n" label={t('Installments')} value={n} onChange={setN} kind="int" suffix={t('months')} disabled={toNum(mp) > 0} />
          <Seg<'1' | '2'> label={t('Slot')} value={slot} onChange={setSlot}
            explain={t('The slot the loan was given in. Slot 1 is the {{1}}th to {{2}}th of the month, Slot 2 is every other day.', { 1: rules?.slot.startDay ?? '', 2: rules?.slot.endDay ?? '' })}
            options={[{ value: '1', label: t('Slot 1') }, { value: '2', label: t('Slot 2') }]} />
        </Group>

        <Group title={t('Closure')}>
          <NumField id="cl-out" label={t('Outstanding principal')} value={outstanding} onChange={setOutstanding} prefix="₹" hint={t('The latest figure from the loan ledger.')} />
          <DateField id="cl-date" label={t('Closing on')} value={closureDate} onChange={setClosureDate} />
          <div className="cx-switch-row">
            <label className="cx-label" htmlFor="cl-nr">{t('Some installments are unpaid')}</label>
            <input id="cl-nr" type="checkbox" className="aw-switch" checked={hasNr} onChange={(e) => setHasNr(e.target.checked)} />
          </div>
          {hasNr ? <DateField id="cl-nrfrom" label={t('Unpaid since')} value={nrFrom} onChange={setNrFrom} hint={t('The first unpaid month. Every month up to the closure month is listed; edit what was paid.')} /> : null}
        </Group>

        <More title={t('Deductions and RD')}>
          <NumField id="cl-padj" label={t('Principal deduction')} value={pAdj} onChange={setPAdj} prefix="₹" />
          <NumField id="cl-iadj" label={t('Interest deduction')} value={iAdj} onChange={setIAdj} prefix="₹" />
          <NumField id="cl-rd" label={t('Member RD balance')} value={rd} onChange={setRd} prefix="₹" hint={t('To see how much can be adjusted from RD and Share.')} />
          <NumField id="cl-sh" label={t('Member share value')} value={share} onChange={setShare} prefix="₹" />
          <Seg<'LIVE' | RoundingMode> label={t('Rounding')} value={rounding} onChange={setRounding}
            options={[{ value: 'LIVE', label: `${t('Live')} (${rules?.roundingMode ?? 'NEAREST'})` }, { value: 'NEAREST', label: t('Nearest') }, { value: 'UP', label: t('Up') }, { value: 'DOWN', label: t('Down') }, { value: 'NONE', label: t('Paise') }]} />
        </More>
      </section>

      <div className="cx-result">
        <div className="cx-result-head">
          <h2 className="cx-result-title">{t('Early closure')}</h2>
          <div className="cx-btns">
            <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" onClick={copy} disabled={!data}>
              {copied ? <Check size={14} strokeWidth={1.5} /> : <ClipboardCopy size={14} strokeWidth={1.5} />} {copied ? t('Copied') : t('Copy')}
            </button>
            <button type="button" className="aw-btn aw-btn-secondary aw-btn-sm" onClick={() => { if (data) printText('Early closure', closureStatement(data)); }} disabled={!data}><Printer size={14} strokeWidth={1.5} /> {t('Print')}</button>
            <button type="button" className="aw-btn aw-btn-ghost aw-btn-sm" onClick={reset}><RotateCcw size={14} strokeWidth={1.5} /> {t('Reset')}</button>
          </div>
        </div>

        <Status loading={loading} error={error} fieldErrors={fieldErrors} />

        {!data ? (
          error ? null : <Waiting icon={<Wallet size={24} strokeWidth={1.5} />} text={t('Enter the loan, the outstanding principal and the closing date.')} />
        ) : (
          <>
            <Hero label={fromRdShare ? t('Payable by member') : t('Closure amount')} pending={loading}
              value={money(fromRdShare ? data.rdShare.payableByMember : data.finalClosureAmount)}
              sub={fromRdShare ? `${t('Closure amount')} ${money(data.finalClosureAmount)}` : t('To be paid by the member')} />

            <Facts items={[
              { label: t('Outstanding principal'), value: money(data.outstandingPrincipal), sub: `${data.paidInstallments} ${t('paid')}, ${data.futureInstallments} ${t('future')}` },
              { label: t('Interest and penalty'), value: money(data.closureInterest + data.penalInterest), sub: `NR ${money(data.nrInterest)} + AP ${money(data.apInterest)}` },
              { label: t('Interest saved'), value: money(data.interestSaved), sub: `${t('Remaining EMIs')} ${money(data.remainingEmiTotal)}` },
            ]} />

            {data.notes.map((x, i) => <Notice key={i}>{x}</Notice>)}

            <div className="cx-lines">
              <p className="cx-lines-title">{t('Settlement')}</p>
              <div className="cx-line"><span>{t('Outstanding principal')}</span><b>{money(data.outstandingPrincipal)}</b></div>
              <div className="cx-line"><span>{t('Closure interest')}</span><b>{money(data.closureInterest)}</b></div>
              <div className="cx-line"><span>{t('Penalty')}</span><b>{money(data.penalInterest)}</b></div>
              {deductions > 0 ? <div className="cx-line"><span>{t('Less deductions')}</span><b>− {money(deductions)}</b></div> : null}
              {fromRdShare ? <div className="cx-line"><span>{t('From RD / Share')}</span><b>− {money(data.rdShare.fromRd)} / {money(data.rdShare.fromShare)}</b></div> : null}
              <div className="cx-line is-total"><span>{fromRdShare ? t('Payable by member') : t('Closure amount')}</span><b>{money(fromRdShare ? data.rdShare.payableByMember : data.finalClosureAmount)}</b></div>
            </div>

            {hasNr ? (
              <Reveal title={t('Unpaid months')} meta={`${data.nrCount} ${t('unpaid')}`} defaultOpen>
                <div className="cx-group">
                  {data.graceInstallment ? (
                    <Explainer label={t('Grace period')}>{t('{{1}} is still inside its grace period: it counts as a future installment, with no flat interest or penalty.', { 1: monthLabel(data.graceInstallment) })}</Explainer>
                  ) : null}
                  <DataTable label={t('Month-by-month register')} rows={data.register} cols={[
                    { key: 'm', label: t('Month'), strong: true, render: (x) => <>{monthLabel(x.month)} <span className="is-muted">{dateLabel(x.dueDate)}</span></> },
                    { key: 'dp', label: t('Due principal'), num: true, muted: true, render: (x) => money(x.duePrincipal) },
                    { key: 'pp', label: t('Paid principal'), num: true, render: (x) => (
                      <input className="aw-input cx-cell-input" inputMode="decimal" aria-label={`${t('Paid principal')} ${x.month}`} value={ov[x.month]?.p ?? ''} placeholder="0" onChange={(e) => setOverride(x.month, 'p', e.target.value)} />
                    ) },
                    { key: 'up', label: t('Unpaid principal'), num: true, render: (x) => money(x.unpaidPrincipal) },
                    { key: 'pi', label: t('Paid interest'), num: true, render: (x) => (
                      <input className="aw-input cx-cell-input" inputMode="decimal" aria-label={`${t('Paid interest')} ${x.month}`} value={ov[x.month]?.i ?? ''} placeholder="0" onChange={(e) => setOverride(x.month, 'i', e.target.value)} />
                    ) },
                    { key: 'id', label: t('Interest due'), num: true, render: (x) => money(x.interestDue) },
                    { key: 'tier', label: t('Penalty tier'), render: (x) => `${tierLabel(x.tier)}${x.monthsOverdue > 0 ? ` · ${x.monthsOverdue} ${t('mo')}` : ''}` },
                    { key: 'pen', label: t('Penalty'), num: true, render: (x) => money(x.penalty) },
                    { key: 'tot', label: t('Month total'), num: true, strong: true, render: (x) => money(x.monthTotal) },
                  ]} foot={[t('Total'), money(data.registerTotals.duePrincipal), money(data.registerTotals.paidPrincipal), money(data.registerTotals.unpaidPrincipal), '', money(data.registerTotals.interestDue), '', money(data.registerTotals.penalty), money(data.registerTotals.monthTotal)]} />
                </div>
              </Reveal>
            ) : null}

            <Reveal title={t('Interest details')}>
              <div className="cx-lines">
                <div className="cx-line"><span>{t('EMI (principal + interest)')}</span><b>{money(data.emi.installment)}</b></div>
                <div className="cx-line"><span>{t('Monthly interest')}</span><b>{money(data.emi.monthlyInterest)}</b></div>
                <div className="cx-line"><span>{t('Average remaining principal')}</span><b>{money(data.averageRemainingPrincipal)}</b></div>
                <div className="cx-line"><span>{t('Average RB interest')}</span><b>{money(data.averageRbInterest)}</b></div>
                <div className="cx-line"><span>{t('NR interest')}</span><b>{money(data.nrInterest)}</b></div>
                <div className="cx-line"><span>{t('AP interest')}</span><b>{money(data.apInterest)}</b></div>
                <div className="cx-line"><span>{t('Penalty')}</span><b>{money(data.penalInterest)}</b></div>
              </div>
            </Reveal>

            <Reveal title={t('How this is worked out')}>
              <Steps steps={data.steps} />
            </Reveal>
          </>
        )}
      </div>
    </>
  );
};

export default ClosureTab;

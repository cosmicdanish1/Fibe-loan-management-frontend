import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banknote, Calculator as CalcIcon, Gavel, Landmark, PiggyBank, RefreshCw, ShieldCheck, TrendingDown, Users } from 'lucide-react';
import '../../../../components/calc/calcModern.css';
import { apiService } from '../../../../services/api';
import { fetchWorkingDay } from '../../../../hooks/useWorkingDay';
import { EyeButton, Notice } from '../../../../components/calc/CalcKit';
import LoanEmiTab from '../tabs/LoanEmiTab';
import ClosureTab from '../tabs/ClosureTab';
import ScratchPadTab from '../tabs/ScratchPadTab';
import { DepositsTab, FundsTab, MemberMoneyTab, PenaltyTab } from '../tabs/FormTabs';
import { dateLabel } from '../lib/format';
import type { CalculatorRules } from '../lib/types';
import KovaAsk from '../../KovaAI/components/KovaAsk';

/**
 * Society Calculator (ES-525). One window for every what-if figure staff need. Nothing is saved or posted and no member is
 * needed. All maths runs on the server with the same functions the real screens use; this window only collects inputs and
 * shows results next to the live Business Rules they were worked out with.
 *
 * To add a calculator: write the tab component, add one line to TABS (in its group).
 */
interface TabDef {
  id: string;
  group: string;
  label: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
  Component: React.ComponentType<{ rules: CalculatorRules | null }>;
}

export const TABS: TabDef[] = [
  { id: 'loan-emi', group: 'Loans', label: 'Loan EMI', icon: Banknote, Component: LoanEmiTab },
  { id: 'closure', group: 'Loans', label: 'Early closure', icon: TrendingDown, Component: ClosureTab },
  { id: 'penalty', group: 'Loans', label: 'Penalty', icon: Gavel, Component: PenaltyTab },
  { id: 'deposits', group: 'Deposits', label: 'Deposit interest', icon: Landmark, Component: DepositsTab },
  { id: 'member', group: 'Members', label: 'Eligibility and payout', icon: Users, Component: MemberMoneyTab },
  { id: 'funds', group: 'Members', label: 'Dividend and score', icon: PiggyBank, Component: FundsTab },
  { id: 'scratch', group: 'Tools', label: 'Scratch-pad', icon: CalcIcon, Component: ScratchPadTab },
];

/** The live rules as short label / value pairs, shown behind the eye. */
export const rulesFacts = (rules: CalculatorRules, t: (s: string) => string): Array<{ label: string; value: string }> => [
  { label: t('Regular loan'), value: `${rules.loanTypes.RLN.rate}%` },
  { label: t('Emergency loan'), value: `${rules.loanTypes.ALN.rate}%` },
  { label: t('Loan against RD'), value: `${rules.loanTypes.ELN.rate}%` },
  { label: t('Slot 1'), value: `${rules.slot.startDay}th to ${rules.slot.endDay}th` },
  { label: t('Grace day'), value: String(rules.loanTypes.RLN.graceDays) },
  { label: t('Penalty'), value: rules.penaltyEnabled ? `${rules.loanTypes.RLN.penalRate}% a year` : t('Off') },
  { label: t('Rounding'), value: rules.roundingMode },
];

const SocietyCalculator: React.FC = () => {
  const { t } = useTranslation();
  const [active, setActive] = useState(TABS[0]!.id);
  // ES-1007: the calculators default their dates to the Day-End working date, so wait (one cached request) until it is known
  const [dayReady, setDayReady] = useState(false);
  useEffect(() => { let alive = true; fetchWorkingDay().finally(() => { if (alive) setDayReady(true); }); return () => { alive = false; }; }, []);
  const [rules, setRules] = useState<CalculatorRules | null>(null);
  const [rulesError, setRulesError] = useState<string | null>(null);
  const [loadingRules, setLoadingRules] = useState(false);
  const [showRules, setShowRules] = useState(false);

  const loadRules = useCallback(async () => {
    setLoadingRules(true);
    const res: any = await apiService.getSocietyCalculatorRules();
    if (res?.success && res.data) { setRules(res.data as CalculatorRules); setRulesError(null); }
    else setRulesError(res?.error || res?.message || t('Could not load the live Business Rules.'));
    setLoadingRules(false);
  }, [t]);

  useEffect(() => { loadRules(); }, [loadRules]);

  const Tab = TABS.find((x) => x.id === active) ?? TABS[0]!;
  const groups = Array.from(new Set(TABS.map((x) => x.group)));

  return (
    <div className="app-window aw-calm calc-win cx-with-rail sc-win">
      <div className="aw-header aw-ambient">
        <div className="min-w-0">
          <h1 className="aw-title">{t('Society Calculator')}</h1>
          <p className="aw-desc">{t('What-if figures with the society\'s own rules. Nothing is saved.')}</p>
        </div>
        <div className="aw-actions">
            <KovaAsk windowKey="WIN_SOCIETY_CALCULATOR" />
          <button type="button" onClick={loadRules} className="aw-btn aw-btn-secondary aw-btn-sm" disabled={loadingRules} data-tip={t('Read the Business Rules again')}>
            <RefreshCw size={14} strokeWidth={1.5} className={loadingRules ? 'aw-spin' : undefined} /> {t('Refresh rules')}
          </button>
        </div>
      </div>

      <div className="cx-rules">
        <div className="cx-rules-line">
          <ShieldCheck size={16} strokeWidth={1.5} />
          <span>{rules ? `${t('Live rules')} · ${dateLabel(rules.asOf)}` : t('Live rules')}</span>
          {rules ? <EyeButton open={showRules} onToggle={() => setShowRules((o) => !o)} label="live rules" /> : null}
        </div>
        {rules && showRules ? (
          <dl className="cx-rules-grid">
            {rulesFacts(rules, t).map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
          </dl>
        ) : null}
        {!rules && rulesError ? <Notice>{rulesError} {t('Figures use the built-in defaults until the rules load.')}</Notice> : null}
      </div>

      <div className="cx-body">
        <nav className="cx-rail" role="tablist" aria-label={t('Calculators')} aria-orientation="vertical">
          {groups.map((g) => (
            <React.Fragment key={g}>
              <p className="cx-rail-group">{t(g)}</p>
              {TABS.filter((x) => x.group === g).map((tab) => (
                <button key={tab.id} type="button" role="tab" aria-selected={active === tab.id} className="cx-rail-item" onClick={() => setActive(tab.id)}>
                  <tab.icon size={16} strokeWidth={1.5} />{t(tab.label)}
                </button>
              ))}
            </React.Fragment>
          ))}
        </nav>
        {dayReady ? <Tab.Component key={Tab.id} rules={rules} /> : null}
      </div>
    </div>
  );
};

export default SocietyCalculator;

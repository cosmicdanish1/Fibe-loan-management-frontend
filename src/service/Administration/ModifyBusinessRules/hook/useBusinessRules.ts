import { useState, useEffect, useRef } from 'react';
import apiService from '../../../../services/api';
import { useTranslation } from 'react-i18next';

export interface LoanType {
  maxAmount: number;
  rate: number;
  numberOfInstallments: number;
  numberOfGuarantors: number;
  penalRate?: number;
  /** Day of the month (within an installment's own due month) through which no
   *  penal accrues. Waives penal only — the installment's own flat monthly
   *  interest is always charged in full once its due month begins. */
  graceDays?: number;
  /** Same-month-late flat fee, charged once grace expires but the payment is
   *  still within the installment's own due month: (sameMonthPenalPercent% ×
   *  unpaid principal) ÷ sameMonthPenalDivisor. Replaced entirely (not
   *  stacked) by the normal penalRate once a full month has elapsed. */
  sameMonthPenalPercent?: number;
  sameMonthPenalDivisor?: number;
}

export interface LoanAgainstDeposits {
  shareValue: number;
  fdPercentage: number;
  overallLimit: number;
  basicPay: number;
}

export interface GeneralSettings {
  dataEntryMode: boolean;
  printDemandFormatHorizontal: boolean;
  considerIntBefore10th: boolean;
  calculateInterestUsingReducingBalance: boolean;
  minBalanceForSavingAc: number;
  showConsolidateIntAmountInDemand: boolean;
  getWorkingCharges: boolean;
  workingChargesAmount: number;
  workingChargesHead: string;
  averageInterestCalculationSlot: number;
  profitHead: string;
  autoDayEndCloseEnabled: boolean;
  /** Global on/off control for tiered penalties across all active loans. */
  tieredLoanPenaltiesEnabled: boolean;
  /** ES-591: Import Demand List. STRICT = any problem in the file and nothing is saved; STANDARD = bad rows are skipped. */
  demandImportStrictness: 'STRICT' | 'STANDARD';
  /** ES-823: BLOCK = the user who created a voucher cannot pass or reverse it; ALLOW = they can (each case is audit-logged). */
  passSelfApproval: 'BLOCK' | 'ALLOW';
}

/**
 * Regular Loan (RLN) eligibility rules. Unlike the rest of this screen — which
 * writes the legacy `busrules` table — these are persisted to `system_configs`,
 * because that is where the loan services actually read them from at
 * application and disbursement time.
 */
export interface RegularLoanEligibility {
  /** Maximum total regular-loan exposure a member may carry. */
  maxLimit: number;
  /** RD required, as a % of total exposure after the new loan. */
  rdPercent: number;
  /** Share Value required, as a % of total exposure after the new loan. */
  sharePercent: number;
  /** DEDUCT (withhold from disbursement) | BLOCK (refuse) | IGNORE. */
  shortfallMode: 'DEDUCT' | 'BLOCK' | 'IGNORE';
  /** OUTSTANDING_PLUS_NEW (existing + new) | NEW_ONLY. */
  limitCalc: 'OUTSTANDING_PLUS_NEW' | 'NEW_ONLY';
  /** GL head the RD shortfall is credited to at disbursement. */
  rdHeadCode: string;
  /** GL head the Share shortfall is credited to at disbursement. */
  shareHeadCode: string;
  /** Per-loan-type on/off — same 5%/5% rule, independently switchable per
   *  type. All default to true (applies everywhere) until switched off. */
  applyToRegularLoan: boolean;
  applyToAdditionalLoan: boolean;
  applyToEmergencyLoan: boolean;
}

/**
 * BUG FIX: the loan cards on this screen were named for one product and wired
 * to another. `loanAgainstR` edited the rln* (REGULAR loan) columns under the
 * label "Loan Against R" and had no penal-rate field at all, while
 * `longTermLoan` edited the aln* (ADDITIONAL loan) columns under the label
 * "Regular Loan" — so typing a regular-loan penal rate into the card marked
 * "Regular Loan" actually repriced additional loans. A third card,
 * `additionalLoan`, had no backing columns in either direction and could only
 * ever display zeros.
 *
 * The column prefixes are the authority here, because that is what prices a
 * real loan at disbursement (voucher.service.ts: isRLN → rln*, isALN → aln*,
 * ELN → eln*). Names below now follow them:
 *   regularLoan    → rln*  (RULE_LOAN_R_*, plus RULE_PENAL_RATE → rlnpenalrate)
 *   additionalLoan → aln*  (RULE_LOAN_ADD_*)
 *   emergencyLoan  → eln*  (RULE_LOAN_EMG_*)
 *   mediumTermLoan → mln*  ("Grain Loan" — read by nothing at disbursement)
 *   loanOnDeposit  → edl*  (read by nothing at disbursement)
 * No stored value moves between columns; only the labels and the field they
 * are attached to change.
 */
/**
 * Loan Early Closure screen protections. Each is independently switchable —
 * requireTypeConfirm is the only one built so far (type the loan case number
 * to enable the irreversible "Close Loan" button). Password re-entry and a
 * minimum-role gate are deliberately deferred for later; this interface is
 * shaped to have them added the same way when that's picked back up.
 */
export interface EarlyClosureProtection {
  requireTypeConfirm: boolean;
  /** ES-556: ON = an early closure waiting in Past Transaction is passed automatically when the awaited EMI is received
   *  (OFF = the employee is only notified and passes it by hand). */
  autoPass: boolean;
  /** ES-555: OFF (default) = no grace period in a loan closure; ON = the closure month's EMI keeps the grace-day behaviour. */
  graceEnabled: boolean;
  /** ON (default) = allowed, the earlier NR is still settled. OFF = "Close on next month's outstanding" is blocked for a member who has NR; ON = allowed, the earlier NR is still settled. */
  nextMonthAllowNr: boolean;
}

/**
 * The two loan slots (loan-rb-schedule.util.ts). There are always exactly two
 * — that structure is the society's source of truth and is not configurable —
 * but both what decides a slot and what it costs are:
 *
 *  - slot1StartDay/slot1EndDay: which application days land in Slot 1
 *    (inclusive). The window may wrap the month boundary, which the society's
 *    original 25th–5th window does. Slot 2 is every OTHER day by definition,
 *    so it is never configured separately and the two can never overlap or
 *    leave a gap.
 *  - slot1DelayMonths/slot2DelayMonths: how many months of delay each slot
 *    carries — driving both the EMI's delay-interest sizing AND the
 *    installment due-date schedule itself.
 *
 * All four are resolved at disbursement and frozen onto the loan, so editing
 * them never reprices a loan that has already gone out.
 */
/** Optional guard-rails for loan re-agreements (restructures). 0 / off = no limit; every default is permissive. */
export interface LoanReagreementRules {
  minInstallmentsPaid: number;
  minOutstanding: number;
  maxTenure: number;
  minRate: number;
  maxRate: number;
  allowRateIncrease: boolean;
  maxPerLoan: number;
  allowBackdate: boolean;
}

export interface LoanSlotDelay {
  slot1DelayMonths: number;
  slot2DelayMonths: number;
  slot1StartDay: number;
  slot1EndDay: number;
}

/**
 * How loan money is rounded — the constant monthly interest when an EMI is
 * sized, and every early-closure line item. The society's manual worksheets
 * work in whole rupees (a constant monthly interest of 1687.50 is written as
 * 1688 and multiplied through every later step), so NEAREST (half-up:
 * .00–.49 down, .50–.99 up) reproduces the manual closure figure; NONE keeps
 * full paisa precision.
 *
 * The EMI side is applied once at disbursement and frozen into the loan's
 * stored instal_amt, so changing this never repricings an existing loan — but
 * the closure side is applied live, so it does change what an existing loan
 * quotes at closure.
 */
export interface LoanRounding {
  mode: 'NONE' | 'NEAREST' | 'UP' | 'DOWN';
}

/**
 * "Close to the old EMI" range, in rupees. After a consolidation, payroll keeps deducting the old
 * loan's EMI for a month or two. A payment / demand-file amount within this range of the old EMI
 * (but not equal) gets a "check this" flag. Equal amounts are always matched within ₹1.
 */
export interface OldEmiFlag {
  tolerance: number;
}

/**
 * Member Master rules, checked on the server when a member is saved. A limit of 0 means "no limit".
 * The legacy keeps the deposit range in Modify Business Rules too (Min / Max CD Amt) and refuses a deposit outside it.
 */
export interface MemberRules {
  /** Minimum age in whole years on the membership date (checked when the birth date or membership date is entered). */
  minAgeAtJoining: number;
  /** Compulsory Deposit range (rupees). */
  cdMin: number;
  cdMax: number;
  /** Monthly Contribution range (rupees); a contribution of 0 is always accepted. */
  mdMin: number;
  mdMax: number;
}

/**
 * RD (Recurring Deposit) system rules — built from scratch, distinct from
 * the old fdmaster-based RD account system removed earlier (zero real
 * production data). RD and CD share the same GL head and collection
 * pipeline (per the user's explicit decision); these are purely the
 * policy thresholds that drive the payment-pattern eligibility engine, the
 * opening-balance interest rate, and the minimum RD amount/balance —
 * persisted to system_configs, same as the loan eligibility rule above.
 */
export interface RdSystemRules {
  /** Minimum monthly RD amount a member may select. */
  minMonthlyAmount: number;
  /** Annual opening-balance interest rate (%), frozen per financial year
   *  at closing time so a later change never alters a closed year. */
  openingBalanceRate: number;
  /** Minimum balance a member must retain after any withdrawal. */
  minBalanceAfterWithdrawal: number;
  /** Minimum consecutive on-time installments for a "regular" record. */
  minConsecutiveInstallments: number;
  /** Longest single run of consecutively missed months still tolerated. */
  maxPaymentGapMonths: number;
  /** Total missed installments across the year still tolerated. */
  maxMissedInstallments: number;
  /** Consecutive regular payments required after a gap before "back to
   *  regular". */
  minRegularAfterRecovery: number;
  /** Whether a gap at the START of the financial year can be recovered. */
  allowInitialMissRecovery: boolean;
  /** Whether a gap LATER in the financial year can be recovered. */
  allowLaterMissRecovery: boolean;
  /** Maximum months allowed to fully clear an arrear for it to still
   *  count as "recovered". */
  maxArrearsClearanceMonths: number;
  /** Whether more than one separate gap in the same year can still
   *  qualify for automatic full interest. */
  allowMultipleGaps: boolean;
  /** ES-629: automatic pattern posting at year end (off = every undecided member is denied) */
  autoPatternPosting: boolean;
  countSkippedMonthsAsMissed: boolean;
}

export interface BusinessRulesData {
  regularLoanEligibility: RegularLoanEligibility;
  regularLoan: LoanType;
  additionalLoan: LoanType;
  mediumTermLoan: LoanType;
  emergencyLoan: LoanType;
  loanOnDeposit: LoanType;
  loanAgainstDeposits: LoanAgainstDeposits;
  others: {
    minMembership: number;
    minShareAmt: number;
    maxShareAmt: number;
    // minCDAmt/maxCDAmt removed — dead legacy fields, never enforced by any
    // real validation (confirmed by search). CD and RD are the same
    // product here; the real, enforced minimum is rdSystem.minMonthlyAmount.
    securityDep: number;
  };
  generalSettings: GeneralSettings;
  fundManagement: FundManagement;
  earlyClosureProtection: EarlyClosureProtection;
  loanSlotDelay: LoanSlotDelay;
  loanReagreement: LoanReagreementRules;
  loanRounding: LoanRounding;
  oldEmiFlag: OldEmiFlag;
  memberRules: MemberRules;
  rdSystem: RdSystemRules;
}

export interface FundManagement {
  fundInterestRate: number;
  dividendPercent: number;
  // Dividend rate rules (ES-476): each one counts only while its checkbox is on
  dividendFixedActive: boolean; dividendFixedPercent: number;
  dividendMinActive: boolean; dividendMinPercent: number;
  dividendMaxActive: boolean; dividendMaxPercent: number;
  groupInsuranceAmount: number;
  interestChart: Array<{ monthlyContribution: number; yearlyInterest: number }>;
}

export const initialData: BusinessRulesData = {
  // Regular Loan eligibility — mirrors REGULAR_LOAN_RULE_DEFAULTS on the backend
  regularLoanEligibility: {
    maxLimit: 1000000,
    rdPercent: 5,
    sharePercent: 5,
    shortfallMode: 'DEDUCT',
    limitCalc: 'OUTSTANDING_PLUS_NEW',
    rdHeadCode: 'L1004', // Compulsory Deposit head — RD has no head of its own; same code used everywhere else RD posts to the ledger
    shareHeadCode: 'L1001',
    applyToRegularLoan: true,
    applyToAdditionalLoan: true,
    applyToEmergencyLoan: true,
  },
  // Regular Loan → rln*  (legacy: 1,000,000 / 7% / 120 install / 0 gr / 15% penal)
  regularLoan: { maxAmount: 1000000, rate: 7, numberOfInstallments: 120, numberOfGuarantors: 0, penalRate: 15, graceDays: 0, sameMonthPenalPercent: 1, sameMonthPenalDivisor: 4 },
  // Additional Loan → aln*  (legacy: 1,000,000 / 12% / 50 / 2 gr / 2% penal)
  additionalLoan: { maxAmount: 1000000, rate: 12, numberOfInstallments: 50, numberOfGuarantors: 2, penalRate: 2, graceDays: 0, sameMonthPenalPercent: 1, sameMonthPenalDivisor: 4 },
  // Grain Loan mapped as Medium Term  (legacy: 25,000 / 13% / 10 / 0 gr)
  mediumTermLoan: { maxAmount: 25000, rate: 13, numberOfInstallments: 10, numberOfGuarantors: 0 },
  // Emergency Loan  (legacy: 300,000 / 12% / 80 / 0 gr)
  emergencyLoan: { maxAmount: 300000, rate: 9, numberOfInstallments: 80, numberOfGuarantors: 0, penalRate: 2, graceDays: 0, sameMonthPenalPercent: 1, sameMonthPenalDivisor: 4 },
  // Loan On Deposit  (legacy: 500,000 / 2% / 50 / 0 gr)
  loanOnDeposit: { maxAmount: 500000, rate: 2, numberOfInstallments: 50, numberOfGuarantors: 0 },
  // Loan Against Deposits  (legacy: shareValue=0, FD=90%, overallLimit=500000, basicPay=0)
  loanAgainstDeposits: { shareValue: 0, fdPercentage: 90, overallLimit: 500000, basicPay: 0 },
  // Others  (legacy: minMembership=25 months)
  others: { minMembership: 25, minShareAmt: 0, maxShareAmt: 0, securityDep: 0 },
  generalSettings: {
    dataEntryMode: false,
    printDemandFormatHorizontal: true,   // legacy: checked
    considerIntBefore10th: false,
    calculateInterestUsingReducingBalance: true,  // legacy: checked
    minBalanceForSavingAc: 0,
    showConsolidateIntAmountInDemand: false,
    getWorkingCharges: false,
    workingChargesAmount: 0,
    workingChargesHead: '',
    averageInterestCalculationSlot: 0,
    profitHead: '',
    // OFF by default — matches legacy's fully-manual Day-End close; staff can
    // keep a heavy-volume business day open across multiple real days until
    // they've finished entering that day's vouchers. Admin-only toggle.
    autoDayEndCloseEnabled: false,
    tieredLoanPenaltiesEnabled: false,
    // when the rule is missing the backend also uses STRICT: when in doubt nothing is saved
    demandImportStrictness: 'STRICT',
    // when the rule is missing the backend also BLOCKS self-approval
    passSelfApproval: 'BLOCK',
  },
  fundManagement: {
    fundInterestRate: 0,
    dividendPercent: 0,
    dividendFixedActive: false, dividendFixedPercent: 0,
    dividendMinActive: false, dividendMinPercent: 0,
    dividendMaxActive: false, dividendMaxPercent: 0,
    groupInsuranceAmount: 0,
    interestChart: []
  },
  earlyClosureProtection: {
    requireTypeConfirm: true,
    autoPass: false,
    graceEnabled: false,
    nextMonthAllowNr: true,
  },
  // Society's original hardcoded values (loan-rb-schedule.util.ts).
  loanSlotDelay: {
    slot1DelayMonths: 1,
    slot2DelayMonths: 2,
    slot1StartDay: 25,
    slot1EndDay: 5,
  },
  // Re-agreement limits — all permissive by default (the sanctioning authority decides).
  loanReagreement: {
    minInstallmentsPaid: 0,
    minOutstanding: 0,
    maxTenure: 0,
    minRate: 0,
    maxRate: 0,
    allowRateIncrease: true,
    maxPerLoan: 0,
    allowBackdate: false,
  },
  // Whole-rupee half-up, matching the society's manual/legacy closure worksheets.
  loanRounding: {
    mode: 'NEAREST',
  },
  oldEmiFlag: {
    tolerance: 10,
  },
  // minimum age 18 at joining; the deposit ranges start switched off (0 = no limit) until the society sets them
  memberRules: { minAgeAtJoining: 18, cdMin: 0, cdMax: 0, mdMin: 0, mdMax: 0 },
  // Placeholder thresholds pending the society's final policy numbers — not
  // authoritative, just defaults so the screen has something sensible to
  // show until they're set for real.
  rdSystem: {
    minMonthlyAmount: 200,
    openingBalanceRate: 7,
    minBalanceAfterWithdrawal: 1000,
    minConsecutiveInstallments: 4,
    maxPaymentGapMonths: 3,
    maxMissedInstallments: 3,
    minRegularAfterRecovery: 3,
    allowInitialMissRecovery: true,
    allowLaterMissRecovery: true,
    maxArrearsClearanceMonths: 3,
    allowMultipleGaps: false,
    autoPatternPosting: true,
    countSkippedMonthsAsMissed: true,
  },
};

export const useBusinessRules = () => {
  const { t } = useTranslation();
  const [businessRules, setBusinessRules] = useState<BusinessRulesData>(initialData);
  const [loading, setLoading] = useState(true);
  // loaded = live rules were fetched successfully at least once; loadError = last load attempt failed.
  // Until loaded, businessRules only holds the hardcoded defaults and must never be saved.
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchBusinessRules = async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const response = await apiService.getBusinessRules();
      if (response.success && response.data) {
        const d = response.data;

        // Parse interest chart safely
        let parsedInterestChart: any[] = [];
        try {
          if (typeof d.RULE_CD_INTEREST_CHART === 'string') {
            parsedInterestChart = JSON.parse(d.RULE_CD_INTEREST_CHART);
          } else if (Array.isArray(d.RULE_CD_INTEREST_CHART)) {
            parsedInterestChart = d.RULE_CD_INTEREST_CHART;
          }
        } catch (e) {
          console.warn('Failed to parse interest chart', e);
        }

        const def = initialData;

        // BUG FIX: these fallbacks were all `d.X || def.y`, which conflates a
        // configured 0 with a missing value. Postgres hands numerics back as
        // strings, so a stored 0 arrived as "0.00" — truthy — and pinned the
        // field at 0 with no way to fall back or to see the real default. The
        // save path then re-wrote those zeros as a new policy row, so once one
        // zero row existed the screen could never recover on its own.
        // A nullish check keeps "the society really did configure 0" working
        // while still letting a genuinely absent value show the default.
        const num = (v: any, fallback: number): number =>
          v === undefined || v === null || v === '' || isNaN(Number(v)) ? fallback : Number(v);
        const bool = (v: any, fallback: boolean): boolean =>
          v === undefined || v === null ? fallback : Boolean(v);
        const str = (v: any, fallback: string): string =>
          v === undefined || v === null || v === '' ? fallback : String(v);

        setBusinessRules({
          regularLoanEligibility: {
            maxLimit: num(d.RULE_LOAN_R_MAX_LIMIT, def.regularLoanEligibility.maxLimit),
            rdPercent: num(d.RULE_LOAN_R_RD_PCT, def.regularLoanEligibility.rdPercent),
            sharePercent: num(d.RULE_LOAN_R_SHARE_PCT, def.regularLoanEligibility.sharePercent),
            shortfallMode: str(d.RULE_LOAN_R_SHORTFALL_MODE, def.regularLoanEligibility.shortfallMode) as RegularLoanEligibility['shortfallMode'],
            limitCalc: str(d.RULE_LOAN_R_LIMIT_CALC, def.regularLoanEligibility.limitCalc) as RegularLoanEligibility['limitCalc'],
            rdHeadCode: str(d.RULE_LOAN_R_RD_HEAD_CODE, def.regularLoanEligibility.rdHeadCode),
            shareHeadCode: str(d.RULE_LOAN_R_SHARE_HEAD_CODE, def.regularLoanEligibility.shareHeadCode),
            // Per-loan-type on/off — keyed by the loan's real type code
            // (RLN/ALN/ELN), not the card label: additionalLoan's card is aln*
            // (real Emergency Loan), emergencyLoan's card is eln* (real Loan
            // Against Recovery) — see the aln*/eln* mapping note above.
            applyToRegularLoan: bool(d.RULE_LOAN_ELIGIBILITY_APPLY_RLN, def.regularLoanEligibility.applyToRegularLoan),
            applyToAdditionalLoan: bool(d.RULE_LOAN_ELIGIBILITY_APPLY_ALN, def.regularLoanEligibility.applyToAdditionalLoan),
            applyToEmergencyLoan: bool(d.RULE_LOAN_ELIGIBILITY_APPLY_ELN, def.regularLoanEligibility.applyToEmergencyLoan),
          },
          regularLoan: {
            maxAmount: num(d.RULE_LOAN_R_MAX_AMT, def.regularLoan.maxAmount),
            rate: num(d.RULE_LOAN_R_RATE, def.regularLoan.rate),
            numberOfInstallments: num(d.RULE_LOAN_R_INSTALLMENTS, def.regularLoan.numberOfInstallments),
            numberOfGuarantors: num(d.RULE_LOAN_R_GUARANTORS, def.regularLoan.numberOfGuarantors),
            // rlnpenalrate — previously only reachable from the generic "Penal
            // Rate" box on the General Setting tab, which gave no hint that it
            // priced regular loans specifically.
            penalRate: num(d.RULE_PENAL_RATE, def.regularLoan.penalRate ?? 0),
            graceDays: num(d.RULE_LOAN_R_GRACE_DAYS, def.regularLoan.graceDays ?? 0),
            sameMonthPenalPercent: num(d.RULE_LOAN_R_SM_PCT, def.regularLoan.sameMonthPenalPercent ?? 1),
            sameMonthPenalDivisor: num(d.RULE_LOAN_R_SM_DIV, def.regularLoan.sameMonthPenalDivisor ?? 4),
          },
          mediumTermLoan: {
            maxAmount: num(d.RULE_LOAN_MT_MAX_AMT, def.mediumTermLoan.maxAmount),
            rate: num(d.RULE_LOAN_MT_RATE, def.mediumTermLoan.rate),
            numberOfInstallments: num(d.RULE_LOAN_MT_INSTALLMENTS, def.mediumTermLoan.numberOfInstallments),
            numberOfGuarantors: num(d.RULE_LOAN_MT_GUARANTORS, def.mediumTermLoan.numberOfGuarantors),
          },
          emergencyLoan: {
            maxAmount: num(d.RULE_LOAN_EMG_MAX_AMT, def.emergencyLoan.maxAmount),
            rate: num(d.RULE_LOAN_EMG_RATE, def.emergencyLoan.rate),
            numberOfInstallments: num(d.RULE_LOAN_EMG_INSTALLMENTS, def.emergencyLoan.numberOfInstallments),
            numberOfGuarantors: num(d.RULE_LOAN_EMG_GUARANTORS, def.emergencyLoan.numberOfGuarantors),
            penalRate: num(d.RULE_LOAN_EMG_PENAL_RATE, def.emergencyLoan.penalRate ?? 0),
            graceDays: num(d.RULE_LOAN_EMG_GRACE_DAYS, def.emergencyLoan.graceDays ?? 0),
            sameMonthPenalPercent: num(d.RULE_LOAN_EMG_SM_PCT, def.emergencyLoan.sameMonthPenalPercent ?? 1),
            sameMonthPenalDivisor: num(d.RULE_LOAN_EMG_SM_DIV, def.emergencyLoan.sameMonthPenalDivisor ?? 4),
          },
          additionalLoan: {
            maxAmount: num(d.RULE_LOAN_ADD_MAX_AMT, def.additionalLoan.maxAmount),
            rate: num(d.RULE_LOAN_ADD_RATE, def.additionalLoan.rate),
            numberOfInstallments: num(d.RULE_LOAN_ADD_INSTALLMENTS, def.additionalLoan.numberOfInstallments),
            numberOfGuarantors: num(d.RULE_LOAN_ADD_GUARANTORS, def.additionalLoan.numberOfGuarantors),
            penalRate: num(d.RULE_LOAN_ADD_PENAL_RATE, def.additionalLoan.penalRate ?? 0),
            graceDays: num(d.RULE_LOAN_ADD_GRACE_DAYS, def.additionalLoan.graceDays ?? 0),
            sameMonthPenalPercent: num(d.RULE_LOAN_ADD_SM_PCT, def.additionalLoan.sameMonthPenalPercent ?? 1),
            sameMonthPenalDivisor: num(d.RULE_LOAN_ADD_SM_DIV, def.additionalLoan.sameMonthPenalDivisor ?? 4),
          },
          loanOnDeposit: {
            maxAmount: num(d.RULE_LOAN_DEP_MAX_AMT, def.loanOnDeposit.maxAmount),
            rate: num(d.RULE_LOAN_DEP_RATE, def.loanOnDeposit.rate),
            numberOfInstallments: num(d.RULE_LOAN_DEP_INSTALLMENTS, def.loanOnDeposit.numberOfInstallments),
            numberOfGuarantors: num(d.RULE_LOAN_DEP_GUARANTORS, def.loanOnDeposit.numberOfGuarantors),
          },
          loanAgainstDeposits: {
            shareValue: num(d.RULE_LOAN_DEP_SHARE_VAL_PCT, def.loanAgainstDeposits.shareValue),
            fdPercentage: num(d.RULE_LOAN_DEP_FD_PCT, def.loanAgainstDeposits.fdPercentage),
            overallLimit: num(d.RULE_LOAN_DEP_OVERALL_LIMIT, def.loanAgainstDeposits.overallLimit),
            basicPay: num(d.RULE_LOAN_DEP_BASIC_PAY, def.loanAgainstDeposits.basicPay),
          },
          others: {
            minMembership: num(d.RULE_MEMBER_MIN_TENURE_MONTHS, def.others.minMembership),
            minShareAmt: num(d.RULE_SHARE_MIN_AMT, def.others.minShareAmt),
            maxShareAmt: num(d.RULE_SHARE_MAX_AMT, def.others.maxShareAmt),
            securityDep: num(d.RULE_SECURITY_DEP_AMT, def.others.securityDep),
          },
          generalSettings: {
            dataEntryMode: bool(d.SYS_DATA_ENTRY_MODE, def.generalSettings.dataEntryMode),
            printDemandFormatHorizontal: bool(d.SYS_PRINT_DEMAND_HORIZONTAL, def.generalSettings.printDemandFormatHorizontal),
            considerIntBefore10th: bool(d.SYS_CONSIDER_INT_BEFORE_10TH, def.generalSettings.considerIntBefore10th),
            calculateInterestUsingReducingBalance: bool(d.SYS_USE_REDUCING_BALANCE, def.generalSettings.calculateInterestUsingReducingBalance),
            minBalanceForSavingAc: num(d.SYS_MIN_SAVINGS_BALANCE, def.generalSettings.minBalanceForSavingAc),
            showConsolidateIntAmountInDemand: bool(d.SYS_SHOW_CONSOLIDATED_INT_IN_DEMAND, def.generalSettings.showConsolidateIntAmountInDemand),
            getWorkingCharges: bool(d.SYS_GET_WORKING_CHARGES, def.generalSettings.getWorkingCharges),
            workingChargesAmount: num(d.SYS_WORKING_CHARGES_AMT, def.generalSettings.workingChargesAmount),
            workingChargesHead: str(d.SYS_WORKING_CHARGES_HEAD, def.generalSettings.workingChargesHead),
            averageInterestCalculationSlot: num(d.SYS_AVG_INT_CALC_SLOT, def.generalSettings.averageInterestCalculationSlot),
            profitHead: str(d.SYS_PROFIT_HEAD, def.generalSettings.profitHead),
            autoDayEndCloseEnabled: bool(d.SYS_DAYEND_AUTO_CLOSE, def.generalSettings.autoDayEndCloseEnabled),
            tieredLoanPenaltiesEnabled: bool(d.RULE_TIERED_LOAN_PENALTY_ENABLED, def.generalSettings.tieredLoanPenaltiesEnabled),
            demandImportStrictness: String(d.RULE_DEMAND_IMPORT_STRICTNESS ?? '').trim().toUpperCase() === 'STANDARD' ? 'STANDARD' : 'STRICT',
            passSelfApproval: String(d.RULE_PASS_SELF_APPROVAL ?? '').trim().toUpperCase() === 'ALLOW' ? 'ALLOW' : 'BLOCK',
          },
          fundManagement: {
            fundInterestRate: num(d.RULE_FUND_INT_RATE, def.fundManagement.fundInterestRate),
            dividendPercent: num(d.RULE_DIVIDEND_PCT, def.fundManagement.dividendPercent),
            dividendFixedActive: bool(d.RULE_DIVIDEND_FIXED_ACTIVE, def.fundManagement.dividendFixedActive),
            dividendFixedPercent: num(d.RULE_DIVIDEND_FIXED_PCT, def.fundManagement.dividendFixedPercent),
            dividendMinActive: bool(d.RULE_DIVIDEND_MIN_ACTIVE, def.fundManagement.dividendMinActive),
            dividendMinPercent: num(d.RULE_DIVIDEND_MIN_PCT, def.fundManagement.dividendMinPercent),
            dividendMaxActive: bool(d.RULE_DIVIDEND_MAX_ACTIVE, def.fundManagement.dividendMaxActive),
            dividendMaxPercent: num(d.RULE_DIVIDEND_MAX_PCT, def.fundManagement.dividendMaxPercent),
            groupInsuranceAmount: num(d.RULE_GRP_INSURANCE_AMT, def.fundManagement.groupInsuranceAmount),
            interestChart: parsedInterestChart
          },
          earlyClosureProtection: {
            requireTypeConfirm: bool(d.RULE_EARLY_CLOSURE_REQUIRE_TYPE_CONFIRM, def.earlyClosureProtection.requireTypeConfirm),
            autoPass: bool(d.RULE_EARLY_CLOSURE_AUTO_PASS, def.earlyClosureProtection.autoPass),
            graceEnabled: bool(d.RULE_LOAN_CLOSURE_GRACE_ENABLED, def.earlyClosureProtection.graceEnabled),
            nextMonthAllowNr: bool(d.RULE_LOAN_NEXT_MONTH_ALLOW_NR, def.earlyClosureProtection.nextMonthAllowNr),
          },
          loanSlotDelay: {
            slot1DelayMonths: num(d.RULE_LOAN_SLOT1_DELAY_MONTHS, def.loanSlotDelay.slot1DelayMonths),
            slot2DelayMonths: num(d.RULE_LOAN_SLOT2_DELAY_MONTHS, def.loanSlotDelay.slot2DelayMonths),
            slot1StartDay: num(d.RULE_LOAN_SLOT1_START_DAY, def.loanSlotDelay.slot1StartDay),
            slot1EndDay: num(d.RULE_LOAN_SLOT1_END_DAY, def.loanSlotDelay.slot1EndDay),
          },
          loanReagreement: {
            minInstallmentsPaid: num(d.RULE_REAGREEMENT_MIN_INSTALLMENTS_PAID, def.loanReagreement.minInstallmentsPaid),
            minOutstanding: num(d.RULE_REAGREEMENT_MIN_OUTSTANDING, def.loanReagreement.minOutstanding),
            maxTenure: num(d.RULE_REAGREEMENT_MAX_TENURE, def.loanReagreement.maxTenure),
            minRate: num(d.RULE_REAGREEMENT_MIN_RATE, def.loanReagreement.minRate),
            maxRate: num(d.RULE_REAGREEMENT_MAX_RATE, def.loanReagreement.maxRate),
            allowRateIncrease: bool(d.RULE_REAGREEMENT_ALLOW_RATE_INCREASE, def.loanReagreement.allowRateIncrease),
            maxPerLoan: num(d.RULE_REAGREEMENT_MAX_PER_LOAN, def.loanReagreement.maxPerLoan),
            allowBackdate: bool(d.RULE_REAGREEMENT_ALLOW_BACKDATE, def.loanReagreement.allowBackdate),
          },
          loanRounding: {
            mode: str(d.RULE_LOAN_ROUNDING_MODE, def.loanRounding.mode) as LoanRounding['mode'],
          },
          oldEmiFlag: {
            tolerance: num(d.RULE_LOAN_OLD_EMI_FLAG_TOLERANCE, def.oldEmiFlag.tolerance),
          },
          memberRules: {
            minAgeAtJoining: num(d.RULE_MEMBER_MIN_AGE, def.memberRules.minAgeAtJoining),
            cdMin: num(d.RULE_MEMBER_CD_MIN, def.memberRules.cdMin),
            cdMax: num(d.RULE_MEMBER_CD_MAX, def.memberRules.cdMax),
            mdMin: num(d.RULE_MEMBER_MD_MIN, def.memberRules.mdMin),
            mdMax: num(d.RULE_MEMBER_MD_MAX, def.memberRules.mdMax),
          },
          rdSystem: {
            minMonthlyAmount: num(d.RULE_RD_MIN_MONTHLY_AMOUNT, def.rdSystem.minMonthlyAmount),
            openingBalanceRate: num(d.RULE_RD_OPENING_BALANCE_RATE, def.rdSystem.openingBalanceRate),
            minBalanceAfterWithdrawal: num(d.RULE_RD_MIN_BALANCE_AFTER_WITHDRAWAL, def.rdSystem.minBalanceAfterWithdrawal),
            minConsecutiveInstallments: num(d.RULE_RD_MIN_CONSECUTIVE_INSTALLMENTS, def.rdSystem.minConsecutiveInstallments),
            maxPaymentGapMonths: num(d.RULE_RD_MAX_PAYMENT_GAP_MONTHS, def.rdSystem.maxPaymentGapMonths),
            maxMissedInstallments: num(d.RULE_RD_MAX_MISSED_INSTALLMENTS, def.rdSystem.maxMissedInstallments),
            minRegularAfterRecovery: num(d.RULE_RD_MIN_REGULAR_AFTER_RECOVERY, def.rdSystem.minRegularAfterRecovery),
            allowInitialMissRecovery: bool(d.RULE_RD_ALLOW_INITIAL_MISS_RECOVERY, def.rdSystem.allowInitialMissRecovery),
            allowLaterMissRecovery: bool(d.RULE_RD_ALLOW_LATER_MISS_RECOVERY, def.rdSystem.allowLaterMissRecovery),
            maxArrearsClearanceMonths: num(d.RULE_RD_MAX_ARREARS_CLEARANCE_MONTHS, def.rdSystem.maxArrearsClearanceMonths),
            allowMultipleGaps: bool(d.RULE_RD_ALLOW_MULTIPLE_GAPS, def.rdSystem.allowMultipleGaps),
            autoPatternPosting: bool(d.RULE_RD_AUTO_PATTERN_POSTING, def.rdSystem.autoPatternPosting),
            countSkippedMonthsAsMissed: bool(d.RULE_RD_COUNT_SKIPPED_MONTHS_AS_MISSED, def.rdSystem.countSkippedMonthsAsMissed),
          },
        });
        setLoaded(true);
      } else {
        setLoaded(false);
        setLoadError(response.message || response.error || t('Could not load the business rules from the server.'));
      }
    } catch (error) {
      console.error('Error fetching business rules:', error);
      setLoaded(false);
      setLoadError(error instanceof Error ? error.message : t('Could not load the business rules from the server.'));
    } finally {
      setLoading(false);
    }
  };

  // what the server said when the last save failed, so the screen can explain it in plain words (ES-467)
  const saveFailureRef = useRef<any>(null);

  const saveBusinessRules = async (currentData: BusinessRulesData) => {
    // Refuse to overwrite live rules with the hardcoded defaults after a failed load
    if (!loaded) return false;
    saveFailureRef.current = null;
    try {
      const flatRules: Record<string, any> = {
        // Regular Loan eligibility (persisted to system_configs, where the
        // loan services read them — see updateBusinessRules on the backend)
        RULE_LOAN_R_MAX_LIMIT: currentData.regularLoanEligibility.maxLimit,
        RULE_LOAN_R_RD_PCT: currentData.regularLoanEligibility.rdPercent,
        RULE_LOAN_R_SHARE_PCT: currentData.regularLoanEligibility.sharePercent,
        RULE_LOAN_R_SHORTFALL_MODE: currentData.regularLoanEligibility.shortfallMode,
        RULE_LOAN_R_LIMIT_CALC: currentData.regularLoanEligibility.limitCalc,
        RULE_LOAN_R_RD_HEAD_CODE: currentData.regularLoanEligibility.rdHeadCode,
        RULE_LOAN_R_SHARE_HEAD_CODE: currentData.regularLoanEligibility.shareHeadCode,
        RULE_LOAN_ELIGIBILITY_APPLY_RLN: currentData.regularLoanEligibility.applyToRegularLoan,
        RULE_LOAN_ELIGIBILITY_APPLY_ALN: currentData.regularLoanEligibility.applyToAdditionalLoan,
        RULE_LOAN_ELIGIBILITY_APPLY_ELN: currentData.regularLoanEligibility.applyToEmergencyLoan,

        // Regular Loan → rln* (RULE_PENAL_RATE is rlnpenalrate)
        RULE_LOAN_R_MAX_AMT: currentData.regularLoan.maxAmount,
        RULE_LOAN_R_RATE: currentData.regularLoan.rate,
        RULE_LOAN_R_INSTALLMENTS: currentData.regularLoan.numberOfInstallments,
        RULE_LOAN_R_GUARANTORS: currentData.regularLoan.numberOfGuarantors,
        RULE_PENAL_RATE: currentData.regularLoan.penalRate,
        RULE_LOAN_R_GRACE_DAYS: currentData.regularLoan.graceDays,
        RULE_LOAN_R_SM_PCT: currentData.regularLoan.sameMonthPenalPercent,
        RULE_LOAN_R_SM_DIV: currentData.regularLoan.sameMonthPenalDivisor,

        // Additional Loan → aln*
        RULE_LOAN_ADD_MAX_AMT: currentData.additionalLoan.maxAmount,
        RULE_LOAN_ADD_RATE: currentData.additionalLoan.rate,
        RULE_LOAN_ADD_INSTALLMENTS: currentData.additionalLoan.numberOfInstallments,
        RULE_LOAN_ADD_GUARANTORS: currentData.additionalLoan.numberOfGuarantors,
        RULE_LOAN_ADD_PENAL_RATE: currentData.additionalLoan.penalRate,
        RULE_LOAN_ADD_GRACE_DAYS: currentData.additionalLoan.graceDays,
        RULE_LOAN_ADD_SM_PCT: currentData.additionalLoan.sameMonthPenalPercent,
        RULE_LOAN_ADD_SM_DIV: currentData.additionalLoan.sameMonthPenalDivisor,

        // Medium Term Loan
        RULE_LOAN_MT_MAX_AMT: currentData.mediumTermLoan.maxAmount,
        RULE_LOAN_MT_RATE: currentData.mediumTermLoan.rate,
        RULE_LOAN_MT_INSTALLMENTS: currentData.mediumTermLoan.numberOfInstallments,
        RULE_LOAN_MT_GUARANTORS: currentData.mediumTermLoan.numberOfGuarantors,

        // Emergency Loan
        RULE_LOAN_EMG_MAX_AMT: currentData.emergencyLoan.maxAmount,
        RULE_LOAN_EMG_RATE: currentData.emergencyLoan.rate,
        RULE_LOAN_EMG_INSTALLMENTS: currentData.emergencyLoan.numberOfInstallments,
        RULE_LOAN_EMG_GUARANTORS: currentData.emergencyLoan.numberOfGuarantors,
        RULE_LOAN_EMG_PENAL_RATE: currentData.emergencyLoan.penalRate,
        RULE_LOAN_EMG_GRACE_DAYS: currentData.emergencyLoan.graceDays,
        RULE_LOAN_EMG_SM_PCT: currentData.emergencyLoan.sameMonthPenalPercent,
        RULE_LOAN_EMG_SM_DIV: currentData.emergencyLoan.sameMonthPenalDivisor,

        // Loan on Deposit
        RULE_LOAN_DEP_MAX_AMT: currentData.loanOnDeposit.maxAmount,
        RULE_LOAN_DEP_RATE: currentData.loanOnDeposit.rate,
        RULE_LOAN_DEP_INSTALLMENTS: currentData.loanOnDeposit.numberOfInstallments,
        RULE_LOAN_DEP_GUARANTORS: currentData.loanOnDeposit.numberOfGuarantors,

        // Loan Against Deposits
        RULE_LOAN_DEP_SHARE_VAL_PCT: currentData.loanAgainstDeposits.shareValue,
        RULE_LOAN_DEP_FD_PCT: currentData.loanAgainstDeposits.fdPercentage,
        RULE_LOAN_DEP_OVERALL_LIMIT: currentData.loanAgainstDeposits.overallLimit,
        RULE_LOAN_DEP_BASIC_PAY: currentData.loanAgainstDeposits.basicPay,

        // Others
        RULE_MEMBER_MIN_TENURE_MONTHS: currentData.others.minMembership,
        RULE_SHARE_MIN_AMT: currentData.others.minShareAmt,
        RULE_SHARE_MAX_AMT: currentData.others.maxShareAmt,
        RULE_SECURITY_DEP_AMT: currentData.others.securityDep,

        // General Settings
        SYS_DATA_ENTRY_MODE: currentData.generalSettings.dataEntryMode,
        SYS_PRINT_DEMAND_HORIZONTAL: currentData.generalSettings.printDemandFormatHorizontal,
        SYS_CONSIDER_INT_BEFORE_10TH: currentData.generalSettings.considerIntBefore10th,
        SYS_USE_REDUCING_BALANCE: currentData.generalSettings.calculateInterestUsingReducingBalance,
        SYS_MIN_SAVINGS_BALANCE: currentData.generalSettings.minBalanceForSavingAc,
        SYS_SHOW_CONSOLIDATED_INT_IN_DEMAND: currentData.generalSettings.showConsolidateIntAmountInDemand,
        SYS_GET_WORKING_CHARGES: currentData.generalSettings.getWorkingCharges,
        SYS_WORKING_CHARGES_AMT: currentData.generalSettings.workingChargesAmount,
        SYS_WORKING_CHARGES_HEAD: currentData.generalSettings.workingChargesHead,
        SYS_AVG_INT_CALC_SLOT: currentData.generalSettings.averageInterestCalculationSlot,
        SYS_PROFIT_HEAD: currentData.generalSettings.profitHead,
        SYS_DAYEND_AUTO_CLOSE: currentData.generalSettings.autoDayEndCloseEnabled,
        RULE_TIERED_LOAN_PENALTY_ENABLED: currentData.generalSettings.tieredLoanPenaltiesEnabled,
        RULE_DEMAND_IMPORT_STRICTNESS: currentData.generalSettings.demandImportStrictness,
        RULE_PASS_SELF_APPROVAL: currentData.generalSettings.passSelfApproval,
        // Reducing balance is the single supported loan-interest method.
        RULE_LOAN_INTEREST_METHOD: 'REDUCING_BALANCE',

        // Fund Management — these were missing and never persisted
        RULE_FUND_INT_RATE: currentData.fundManagement.fundInterestRate,
        RULE_DIVIDEND_PCT: currentData.fundManagement.dividendPercent,
        RULE_DIVIDEND_FIXED_ACTIVE: currentData.fundManagement.dividendFixedActive,
        RULE_DIVIDEND_FIXED_PCT: currentData.fundManagement.dividendFixedPercent,
        RULE_DIVIDEND_MIN_ACTIVE: currentData.fundManagement.dividendMinActive,
        RULE_DIVIDEND_MIN_PCT: currentData.fundManagement.dividendMinPercent,
        RULE_DIVIDEND_MAX_ACTIVE: currentData.fundManagement.dividendMaxActive,
        RULE_DIVIDEND_MAX_PCT: currentData.fundManagement.dividendMaxPercent,
        RULE_GRP_INSURANCE_AMT: currentData.fundManagement.groupInsuranceAmount,
        RULE_CD_INTEREST_CHART: JSON.stringify(currentData.fundManagement.interestChart),

        // Loan Early Closure protection
        RULE_EARLY_CLOSURE_REQUIRE_TYPE_CONFIRM: currentData.earlyClosureProtection.requireTypeConfirm,
        RULE_EARLY_CLOSURE_AUTO_PASS: currentData.earlyClosureProtection.autoPass,
        RULE_LOAN_CLOSURE_GRACE_ENABLED: currentData.earlyClosureProtection.graceEnabled,
        RULE_LOAN_NEXT_MONTH_ALLOW_NR: currentData.earlyClosureProtection.nextMonthAllowNr,

        // Loan Slot delay months
        RULE_LOAN_SLOT1_DELAY_MONTHS: currentData.loanSlotDelay.slot1DelayMonths,
        RULE_LOAN_SLOT2_DELAY_MONTHS: currentData.loanSlotDelay.slot2DelayMonths,
        RULE_LOAN_SLOT1_START_DAY: currentData.loanSlotDelay.slot1StartDay,
        RULE_LOAN_SLOT1_END_DAY: currentData.loanSlotDelay.slot1EndDay,
        RULE_REAGREEMENT_MIN_INSTALLMENTS_PAID: currentData.loanReagreement.minInstallmentsPaid,
        RULE_REAGREEMENT_MIN_OUTSTANDING: currentData.loanReagreement.minOutstanding,
        RULE_REAGREEMENT_MAX_TENURE: currentData.loanReagreement.maxTenure,
        RULE_REAGREEMENT_MIN_RATE: currentData.loanReagreement.minRate,
        RULE_REAGREEMENT_MAX_RATE: currentData.loanReagreement.maxRate,
        RULE_REAGREEMENT_ALLOW_RATE_INCREASE: currentData.loanReagreement.allowRateIncrease,
        RULE_REAGREEMENT_MAX_PER_LOAN: currentData.loanReagreement.maxPerLoan,
        RULE_REAGREEMENT_ALLOW_BACKDATE: currentData.loanReagreement.allowBackdate,
        RULE_LOAN_ROUNDING_MODE: currentData.loanRounding.mode,
        RULE_LOAN_OLD_EMI_FLAG_TOLERANCE: currentData.oldEmiFlag.tolerance,

        // Member Master rules (checked by the server when a member is saved)
        RULE_MEMBER_MIN_AGE: currentData.memberRules.minAgeAtJoining,
        RULE_MEMBER_CD_MIN: currentData.memberRules.cdMin,
        RULE_MEMBER_CD_MAX: currentData.memberRules.cdMax,
        RULE_MEMBER_MD_MIN: currentData.memberRules.mdMin,
        RULE_MEMBER_MD_MAX: currentData.memberRules.mdMax,

        // RD system — built from scratch, own tab
        RULE_RD_MIN_MONTHLY_AMOUNT: currentData.rdSystem.minMonthlyAmount,
        RULE_RD_OPENING_BALANCE_RATE: currentData.rdSystem.openingBalanceRate,
        RULE_RD_MIN_BALANCE_AFTER_WITHDRAWAL: currentData.rdSystem.minBalanceAfterWithdrawal,
        RULE_RD_MIN_CONSECUTIVE_INSTALLMENTS: currentData.rdSystem.minConsecutiveInstallments,
        RULE_RD_MAX_PAYMENT_GAP_MONTHS: currentData.rdSystem.maxPaymentGapMonths,
        RULE_RD_MAX_MISSED_INSTALLMENTS: currentData.rdSystem.maxMissedInstallments,
        RULE_RD_MIN_REGULAR_AFTER_RECOVERY: currentData.rdSystem.minRegularAfterRecovery,
        RULE_RD_ALLOW_INITIAL_MISS_RECOVERY: currentData.rdSystem.allowInitialMissRecovery,
        RULE_RD_ALLOW_LATER_MISS_RECOVERY: currentData.rdSystem.allowLaterMissRecovery,
        RULE_RD_MAX_ARREARS_CLEARANCE_MONTHS: currentData.rdSystem.maxArrearsClearanceMonths,
        RULE_RD_ALLOW_MULTIPLE_GAPS: currentData.rdSystem.allowMultipleGaps,
        RULE_RD_AUTO_PATTERN_POSTING: currentData.rdSystem.autoPatternPosting,
        RULE_RD_COUNT_SKIPPED_MONTHS_AS_MISSED: currentData.rdSystem.countSkippedMonthsAsMissed,
      };

      const response = await apiService.updateBusinessRules(flatRules);
      if (!response.success) saveFailureRef.current = response;
      return response.success;
    } catch (error) {
      console.error('Error saving business rules:', error);
      saveFailureRef.current = { error: error instanceof Error ? error.message : undefined };
      return false;
    }
  };

  useEffect(() => {
    fetchBusinessRules();
  }, []);

  return {
    businessRules,
    setBusinessRules,
    loading,
    loaded,
    loadError,
    saveBusinessRules,
    getSaveFailure: () => saveFailureRef.current,
    refresh: fetchBusinessRules
  };
};

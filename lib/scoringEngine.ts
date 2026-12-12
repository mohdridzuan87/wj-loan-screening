/**
 * Deterministic Malaysian car-loan pre-qualification engine.
 * Every number shown in the UI is derived here — no AI involvement in scoring.
 */
import type {
  ExtractedFinancialData,
  SelfEmployedIncome,
  Scenario,
  Tenure,
} from '@/types/financial';

/** Adjustable assumptions (edited in Settings, shared by every copy of the app). */
export interface EngineConfig {
  bankDsrLimit: number; // % — marker line on the DSR chart
  ezBeliReduction: number; // fraction — EZ Beli Tier 1 initial instalment cut (Years 1–3)
  selfEmployedRecognition: number; // fraction of average monthly inflows
  variableIncomeRecognition: number; // fraction of OT / commission / bonus recognised
}

export const DEFAULT_ENGINE: EngineConfig = {
  bankDsrLimit: 60,
  ezBeliReduction: 0.22,
  selfEmployedRecognition: 0.2,
  variableIncomeRecognition: 0.5,
};

export type Tier = 'High' | 'Moderate' | 'Borderline' | 'High Risk';

export interface TrackResult {
  probability: number; // 0–100, rounded
  tier: Tier;
  reason: string;
  dsr: number; // DSR used for this track
  installment: number; // Instalment used for this track
}

export interface Pillars {
  dsrHealth: number;
  creditConduct: number;
  ndiBuffer: number;
  employmentStability: number;
}

export interface ScoreResult {
  recognizedIncome: number;
  existingCommitments: number; // deduplicated
  commitmentSources: { ccris: number; payslip: number; bankDebits: number };
  standardInstallment: number; // at chosen tenure
  ezBeliInstallment: number | null; // initial (Years 1–3) when EZ Beli is on
  totalCommitments: number; // existing + standard instalment
  dsr: number;
  ndi: number;
  knockout: string[];
  redFlags: string[];
  bank: TrackResult;
  toyota: TrackResult;
  pillars: Pillars;
  creditStatus: 'Clean' | 'Thin File' | 'Minor Arrears' | 'Adverse';
}

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const round = (v: number, dp = 0) => {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
};

/* ---------------- Income ---------------- */

export function recognizedNetIncome(
  d: ExtractedFinancialData,
  se?: SelfEmployedIncome,
  cfg: EngineConfig = DEFAULT_ENGINE,
): number {
  if (d.applicant.employmentType === 'self_employed') {
    if (se?.declaredNetIncomeMonthly && se.declaredNetIncomeMonthly > 0) {
      return se.declaredNetIncomeMonthly;
    }
    return (se?.averageMonthlyInflows ?? 0) * cfg.selfEmployedRecognition;
  }
  const i = d.income;
  const gross =
    i.basicSalaryMonthly + i.fixedAllowancesMonthly + i.variableIncome3MonthAvg * cfg.variableIncomeRecognition;
  return Math.max(0, gross - i.statutoryDeductionsMonthly);
}

/* ---------------- Commitments ---------------- */

/**
 * Deduplication rule: CCRIS/CTOS is the bureau view of all credit facilities.
 * Payslip deductions (Angkasa, PTPTN, koperasi) plus unlisted bank debits are the
 * "cash-flow view" of the same obligations. A facility usually shows up in both, so
 * we take the larger of the two views instead of adding them.
 */
export function dedupedCommitments(d: ExtractedFinancialData): number {
  const bureau = d.creditReport.existingMonthlyCommitments;
  const cashflow =
    d.income.payslipLoanDeductionsMonthly + d.bankStatement.unlistedRecurringDebitsMonthly;
  return Math.max(bureau, cashflow);
}

/* ---------------- Hire purchase maths ---------------- */

/** Standard Malaysian HP (flat rate). */
export function hpMonthly(principal: number, ratePct: number, years: number): number {
  if (principal <= 0) return 0;
  const totalInterest = principal * (ratePct / 100) * years;
  return (principal + totalInterest) / (years * 12);
}

/** Inverse of hpMonthly: principal that produces a given monthly instalment. */
export function principalForMonthly(monthly: number, ratePct: number, years: number): number {
  if (monthly <= 0) return 0;
  return (monthly * years * 12) / (1 + (ratePct / 100) * years);
}

/** Toyota EZ Beli Tier 1 estimate: 22% off the standard 9-year instalment. */
export function ezBeliInitialMonthly(principal: number, ratePct: number, cfg: EngineConfig = DEFAULT_ENGINE): number {
  return hpMonthly(principal, ratePct, 9) * (1 - cfg.ezBeliReduction);
}

/* ---------------- Probability tracks ---------------- */

function knockoutReasons(d: ExtractedFinancialData): string[] {
  const r: string[] = [];
  if (d.creditReport.hasSpecialAttentionAccount) r.push('Special Attention Account / AKPK / legal record');
  if (d.creditReport.maxArrearsInLast12Months >= 2) r.push(`${d.creditReport.maxArrearsInLast12Months}+ months arrears in last 12 months`);
  if (d.bankStatement.redFlags.hasReturnedCheques) r.push('Returned (bounced) cheques');
  if (d.bankStatement.redFlags.hasGamblingOrUnlicensedLenderTx) r.push('Gambling / unlicensed lender transactions');
  return r;
}

function knockoutProb(dsr: number): number {
  // 5%–15%: a clean DSR still leaves a little room for a manual appeal.
  return round(5 + 10 * clamp((80 - dsr) / 40));
}

function tierFor(p: number, knockout: boolean): Tier {
  if (knockout || p <= 15) return 'High Risk';
  if (p >= 80) return 'High';
  if (p >= 55) return 'Moderate';
  return 'Borderline';
}

function bankTrack(
  d: ExtractedFinancialData,
  dsr: number,
  ndi: number,
  installment: number,
  knockout: string[],
): TrackResult {
  const cr = d.creditReport;
  const ap = d.applicant;
  let p: number;
  let reason: string;

  if (knockout.length) {
    p = knockoutProb(dsr);
    reason = 'High Risk – Manual Appeal / Guarantor Required';
  } else {
    const thinFile = !cr.hasCcrisHistory;
    const unconfirmedGrad = ap.employmentType === 'fresh_grad' && !ap.isConfirmedStaff;
    const high =
      dsr <= 55 && ndi >= 1500 && cr.maxArrearsInLast12Months === 0 && ap.isConfirmedStaff && cr.hasCcrisHistory;
    const moderate =
      dsr <= 65 && ndi >= 1200 && cr.maxArrearsInLast12Months <= 1 && !thinFile && !unconfirmedGrad;

    if (high) {
      // 80% at DSR 55 → 95% at DSR 30, small bonus for a large NDI buffer
      p = 80 + 12 * clamp((55 - dsr) / 25) + 3 * clamp((ndi - 1500) / 3000);
      reason = 'Within bank DSR comfort zone with clean conduct';
    } else if (moderate) {
      p = 55 + 24 * clamp((65 - dsr) / 10);
      if (!ap.isConfirmedStaff) p -= 6;
      if (cr.maxArrearsInLast12Months === 1) p -= 5;
      reason =
        dsr > 55
          ? 'DSR above 55% — approval depends on bank appetite'
          : 'Conduct or employment status prevents top tier';
    } else {
      // Low (<55%)
      const dsrPenalty = clamp((dsr - 65) / 25); // 0 at 65%, 1 at 90%
      p = 54 - 34 * dsrPenalty;
      if (thinFile) p = Math.min(p, 45);
      if (unconfirmedGrad) p = Math.min(p, 40);
      if (ndi < 1200) p = Math.min(p, 45 - 20 * clamp((1200 - ndi) / 1200));
      const bits: string[] = [];
      if (dsr > 65) bits.push('DSR above 65%');
      if (ndi < 1200) bits.push('NDI below RM1,200');
      if (thinFile) bits.push('thin CCRIS file');
      if (unconfirmedGrad) bits.push('unconfirmed fresh grad');
      if (cr.maxArrearsInLast12Months === 1 && dsr > 55) bits.push('1 month arrears');
      reason = bits.length ? `Low: ${bits.join(', ')}` : 'Low bank appetite';
    }
    p = clamp(p, 16, 95);
  }
  const prob = round(p);
  return { probability: prob, tier: tierFor(prob, knockout.length > 0), reason, dsr, installment };
}

function toyotaTrack(
  d: ExtractedFinancialData,
  existing: number,
  income: number,
  standardInstallment: number,
  ezInstallment: number | null,
  knockout: string[],
): TrackResult {
  const cr = d.creditReport;
  const useEz = ezInstallment !== null;
  const installment = useEz ? ezInstallment : standardInstallment;
  const dsr = income > 0 ? ((existing + installment) / income) * 100 : 999;
  const ndi = income - existing - installment;
  const stdDsr = income > 0 ? ((existing + standardInstallment) / income) * 100 : 999;
  let p: number;
  let reason: string;

  if (knockout.length) {
    p = knockoutProb(dsr);
    reason = 'High Risk – Manual Appeal / Guarantor Required';
  } else {
    // Fresh grads with a clean (even empty) record count as clean for Toyota Capital.
    const clean = cr.maxArrearsInLast12Months === 0;
    const dsrOk = stdDsr <= 65 || (useEz && dsr <= 60);
    const effectiveDsr = useEz ? Math.min(stdDsr, dsr + 5) : stdDsr; // EZ Beli threshold is 5pts tighter
    const strongBalance =
      d.bankStatement.averageEndMonthBalance >= 3 * installment ||
      d.bankStatement.averageEndMonthBalance >= 5000;

    if (dsrOk && ndi >= 1000 && clean) {
      p = 80 + 12 * clamp((65 - effectiveDsr) / 30) + 3 * clamp((ndi - 1000) / 3000);
      reason = useEz
        ? 'Qualifies on EZ Beli initial instalment with clean conduct'
        : 'Within Toyota Capital DSR band with clean conduct';
    } else if (effectiveDsr <= 72 && ndi >= 700 && cr.maxArrearsInLast12Months <= 1) {
      p = 60 + 19 * clamp((72 - effectiveDsr) / 7);
      if (!strongBalance) p -= 6;
      if (!clean) p -= 5;
      reason = strongBalance
        ? 'DSR 66–72% supported by strong bank balance'
        : 'DSR 66–72% — needs guarantor or stronger balance';
    } else {
      p = 59 - 39 * clamp((effectiveDsr - 72) / 20);
      if (ndi < 1000) p = Math.min(p, 50 - 20 * clamp((1000 - ndi) / 1000));
      reason = effectiveDsr > 72 ? 'Low: DSR above 72%' : 'Low: thin NDI buffer';
    }
    p = clamp(p, 16, 95);
  }
  const prob = round(p);
  return { probability: prob, tier: tierFor(prob, knockout.length > 0), reason, dsr, installment };
}

/* ---------------- Pillars ---------------- */

function pillars(d: ExtractedFinancialData, dsr: number, ndi: number): Pillars {
  const cr = d.creditReport;
  const rf = d.bankStatement.redFlags;

  const dsrHealth = 100 * clamp((80 - dsr) / 40); // 100 at ≤40%, 0 at ≥80%

  let conduct = 100;
  if (cr.maxArrearsInLast12Months === 1) conduct = 60;
  else if (cr.maxArrearsInLast12Months === 2) conduct = 25;
  else if (cr.maxArrearsInLast12Months >= 3) conduct = 10;
  if (!cr.hasCcrisHistory) conduct = Math.min(conduct, 65);
  if (cr.ctosScore !== null) {
    const ctosPart = 100 * clamp((cr.ctosScore - 500) / 250); // 500 → 0, 750 → 100
    conduct = conduct * 0.7 + ctosPart * 0.3;
  }
  if (rf.hasReturnedCheques) conduct -= 35;
  if (rf.hasGamblingOrUnlicensedLenderTx) conduct -= 40;
  if (rf.frequentOverdraftOrNearZeroBalance) conduct -= 10;
  if (cr.hasSpecialAttentionAccount) conduct = 0;

  const ndiBuffer = 100 * clamp(ndi / 2500);

  const ap = d.applicant;
  let emp: number;
  if (ap.employmentType === 'self_employed') emp = 40 + 50 * clamp(ap.tenureMonths / 36);
  else if (ap.employmentType === 'fresh_grad') emp = (ap.isConfirmedStaff ? 55 : 35) + 20 * clamp(ap.tenureMonths / 12);
  else emp = (ap.isConfirmedStaff ? 60 : 35) + 40 * clamp(ap.tenureMonths / 24);
  if (!d.bankStatement.salaryCreditedMatchesPayslip && ap.employmentType !== 'self_employed') emp -= 15;

  return {
    dsrHealth: round(clamp(dsrHealth, 0, 100)),
    creditConduct: round(clamp(conduct, 0, 100)),
    ndiBuffer: round(clamp(ndiBuffer, 0, 100)),
    employmentStability: round(clamp(emp, 0, 100)),
  };
}

/* ---------------- Main entry ---------------- */

export function scoreApplication(
  d: ExtractedFinancialData,
  se: SelfEmployedIncome | undefined,
  vehiclePrice: number,
  ratePct: number,
  scenario: Scenario,
  cfg: EngineConfig = DEFAULT_ENGINE,
): ScoreResult {
  const income = recognizedNetIncome(d, se, cfg);
  const existing = dedupedCommitments(d);
  const principal = Math.max(0, vehiclePrice - scenario.downPayment);
  const standardInstallment = hpMonthly(principal, ratePct, scenario.tenureYears);
  const ezInstallment = scenario.useEzBeli ? ezBeliInitialMonthly(principal, ratePct, cfg) : null;

  const totalCommitments = existing + standardInstallment;
  const dsr = income > 0 ? (totalCommitments / income) * 100 : 999;
  const ndi = income - totalCommitments;
  const knockout = knockoutReasons(d);

  const redFlags: string[] = [];
  const rf = d.bankStatement.redFlags;
  if (rf.hasReturnedCheques) redFlags.push('Returned cheques detected');
  if (rf.hasGamblingOrUnlicensedLenderTx) redFlags.push('Gambling / unlicensed lender (Ah Long) transactions');
  if (rf.frequentOverdraftOrNearZeroBalance) redFlags.push('Frequent overdraft or near-zero balance');
  if (!d.bankStatement.salaryCreditedMatchesPayslip && d.applicant.employmentType !== 'self_employed')
    redFlags.push('Salary credited does not match payslip net pay');

  const cr = d.creditReport;
  const creditStatus: ScoreResult['creditStatus'] =
    cr.hasSpecialAttentionAccount || cr.maxArrearsInLast12Months >= 2
      ? 'Adverse'
      : cr.maxArrearsInLast12Months === 1
        ? 'Minor Arrears'
        : !cr.hasCcrisHistory
          ? 'Thin File'
          : 'Clean';

  return {
    recognizedIncome: income,
    existingCommitments: existing,
    commitmentSources: {
      ccris: cr.existingMonthlyCommitments,
      payslip: d.income.payslipLoanDeductionsMonthly,
      bankDebits: d.bankStatement.unlistedRecurringDebitsMonthly,
    },
    standardInstallment,
    ezBeliInstallment: ezInstallment,
    totalCommitments,
    dsr,
    ndi,
    knockout,
    redFlags,
    bank: bankTrack(d, dsr, ndi, standardInstallment, knockout),
    toyota: toyotaTrack(d, existing, income, standardInstallment, ezInstallment, knockout),
    pillars: pillars(d, dsr, ndi),
    creditStatus,
  };
}

/* ---------------- Recommended actions ---------------- */

export interface Action {
  id: string;
  title: string;
  detail: string;
  impact: 'high' | 'medium' | 'low';
  /** Scenario patch the UI can apply with one tap, when applicable. */
  apply?: Partial<Scenario>;
}

const rm = (v: number) => `RM${Math.round(v).toLocaleString('en-MY')}`;
const roundUp100 = (v: number) => Math.ceil(v / 100) * 100;

/**
 * Math-backed suggestions that would lift the applicant to >80% on at least one track.
 */
export function recommendActions(
  d: ExtractedFinancialData,
  se: SelfEmployedIncome | undefined,
  vehiclePrice: number,
  ratePct: number,
  scenario: Scenario,
  cfg: EngineConfig = DEFAULT_ENGINE,
): Action[] {
  const res = scoreApplication(d, se, vehiclePrice, ratePct, scenario, cfg);
  const actions: Action[] = [];
  const income = res.recognizedIncome;
  const existing = res.existingCommitments;
  const years = scenario.tenureYears;

  if (res.knockout.length) {
    actions.push({
      id: 'guarantor',
      title: 'Add a joint-income guarantor',
      detail: `Adverse record (${res.knockout.join('; ')}) caps approval at ≤15%. A guarantor with clean CCRIS plus a manual appeal is the realistic route.`,
      impact: 'high',
    });
    if (d.creditReport.maxArrearsInLast12Months >= 1 || d.creditReport.hasSpecialAttentionAccount) {
      actions.push({
        id: 'regularise',
        title: 'Regularise arrears, then re-apply',
        detail: 'Clear all overdue instalments and keep 6–12 months of clean CCRIS conduct before submitting again.',
        impact: 'medium',
      });
    }
    return actions;
  }

  const bankHigh = res.bank.probability > 80;
  const toyotaHigh = res.toyota.probability > 80;

  // 1. Down payment needed to bring bank DSR to ≤54% and NDI ≥ RM1,500
  if (!bankHigh) {
    const maxInst = Math.min(0.54 * income, income - 1500) - existing;
    if (maxInst > 0) {
      const maxPrincipal = principalForMonthly(maxInst, ratePct, years);
      const neededDown = roundUp100(vehiclePrice - maxPrincipal);
      const extra = neededDown - scenario.downPayment;
      if (extra > 0 && neededDown < vehiclePrice * 0.6) {
        actions.push({
          id: 'down-bank',
          title: `Increase down payment by ${rm(extra)}`,
          detail: `Total down payment ${rm(neededDown)} lowers the instalment to ${rm(hpMonthly(vehiclePrice - neededDown, ratePct, years))}/mo and brings bank DSR down to 54% (from ${res.dsr.toFixed(0)}%).`,
          impact: extra < vehiclePrice * 0.1 ? 'high' : 'medium',
          apply: { downPayment: neededDown },
        });
      }
    }
  }

  // 2. Toyota EZ Beli
  if (!scenario.useEzBeli) {
    const principal = vehiclePrice - scenario.downPayment;
    const ez = ezBeliInitialMonthly(principal, ratePct, cfg);
    const saving = res.standardInstallment - ez;
    if (saving > 0) {
      const ezDsr = ((existing + ez) / income) * 100;
      actions.push({
        id: 'ez-beli',
        title: `Switch to Toyota EZ Beli to cut the initial instalment by ${rm(saving)}/mo`,
        detail: `Years 1–3 instalment ≈ ${rm(ez)}/mo (vs ${rm(res.standardInstallment)} on ${years} years). Toyota Capital DSR drops to ${ezDsr.toFixed(0)}%.`,
        impact: toyotaHigh ? 'low' : 'high',
        apply: { useEzBeli: true, tenureYears: 9 },
      });
    }
  }

  // 3. Longer tenure
  if (years < 9 && !bankHigh) {
    const principal = vehiclePrice - scenario.downPayment;
    const inst9 = hpMonthly(principal, ratePct, 9);
    const dsr9 = ((existing + inst9) / income) * 100;
    actions.push({
      id: 'tenure',
      title: `Extend tenure to 9 years`,
      detail: `Instalment falls to ${rm(inst9)}/mo (−${rm(res.standardInstallment - inst9)}) and DSR to ${dsr9.toFixed(0)}%. Total interest is higher, so weigh it against a bigger down payment.`,
      impact: dsr9 <= 55 ? 'high' : 'medium',
      apply: { tenureYears: 9 },
    });
  }

  // 4. Settle existing commitments
  if (!bankHigh && existing > 0) {
    const maxExisting = Math.min(0.54 * income, income - 1500) - res.standardInstallment;
    const cut = existing - maxExisting;
    if (cut > 0 && cut <= existing) {
      actions.push({
        id: 'settle',
        title: `Reduce existing commitments by ${rm(cut)}/mo`,
        detail: `Settling a personal loan or credit card balance worth ${rm(cut)}/mo in repayments brings bank DSR to 54% without changing the car or down payment.`,
        impact: 'medium',
      });
    }
  }

  // 5. Guarantor when the gap is large
  if (!bankHigh && !toyotaHigh && res.dsr > 72) {
    actions.push({
      id: 'guarantor',
      title: 'Add a joint-income guarantor',
      detail: `DSR of ${res.dsr.toFixed(0)}% is well above the ${cfg.bankDsrLimit}% bank limit. Combining incomes with a spouse or parent is often the fastest fix.`,
      impact: 'high',
    });
  }

  if (!d.creditReport.hasCcrisHistory) {
    actions.push({
      id: 'thin-file',
      title: 'Build a CCRIS record or apply via Toyota Capital',
      detail: 'Banks penalise a thin file. Toyota Capital accepts clean fresh grads; a small credit card used and paid in full for 6 months also helps.',
      impact: 'medium',
    });
  }

  if (!actions.length) {
    actions.push({
      id: 'ready',
      title: 'Profile is strong — submit with complete documents',
      detail: 'Both tracks are above 80%. Submit 3 months payslips, bank statements and EA form together to avoid back-and-forth.',
      impact: 'low',
    });
  }

  const order = { high: 0, medium: 1, low: 2 };
  return actions.sort((a, b) => order[a.impact] - order[b.impact]);
}

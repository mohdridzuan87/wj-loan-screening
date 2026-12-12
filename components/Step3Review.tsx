'use client';
import { AlertTriangle, ClipboardCheck, Info, ShieldAlert } from 'lucide-react';
import type { AnalyzeResponse, ExtractedFinancialData } from '@/types/financial';
import { dedupedCommitments, recognizedNetIncome, type EngineConfig } from '@/lib/scoringEngine';
import { rm } from '@/lib/format';
import { Card, MoneyInput, Segmented, Toggle } from './ui';

export function Step3Review({
  analysis,
  cfg,
  onChange,
  onBack,
  onNext,
}: {
  analysis: AnalyzeResponse;
  cfg: EngineConfig;
  onChange: (a: AnalyzeResponse) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const d = analysis.data;
  const isSE = d.applicant.employmentType === 'self_employed';
  const update = (fn: (draft: ExtractedFinancialData) => void) => {
    const next = structuredClone(analysis);
    fn(next.data);
    onChange(next);
  };
  const income = recognizedNetIncome(d, analysis.selfEmployed, cfg);
  const existing = dedupedCommitments(d);
  const rf = d.bankStatement.redFlags;
  const flags = [
    rf.hasReturnedCheques && 'Returned / dishonoured cheques',
    rf.hasGamblingOrUnlicensedLenderTx && 'Gambling or unlicensed lender (Ah Long) transactions',
    rf.frequentOverdraftOrNearZeroBalance && 'Frequent overdraft / near-zero balance',
    !d.bankStatement.salaryCreditedMatchesPayslip && !isSE && 'Salary credited does not match payslip',
  ].filter(Boolean) as string[];

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900 ring-1 ring-sky-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        Trust checkpoint: verify every AI-extracted figure against the documents before scoring. Edits update the result instantly.
      </div>

      {flags.length > 0 && (
        <div className="rounded-2xl bg-red-50 p-4 ring-2 ring-red-300">
          <p className="mb-2 flex items-center gap-2 font-semibold text-red-800">
            <ShieldAlert className="h-5 w-5" /> Bank Statement Red Flags
          </p>
          <ul className="list-inside list-disc space-y-1 text-sm text-red-800">
            {flags.map((f) => <li key={f}>{f}</li>)}
          </ul>
        </div>
      )}

      <Card title="Income" icon={<ClipboardCheck className="h-5 w-5 text-brand-600" />}>
        <div className="mb-3 rounded-xl bg-emerald-50 p-3">
          <p className="text-xs text-emerald-800">Recognized Net Monthly Income</p>
          <p className="text-2xl font-bold text-emerald-900">{rm(income)}</p>
          <p className="text-xs text-emerald-700">
            {isSE
              ? analysis.selfEmployed.declaredNetIncomeMonthly
                ? 'Declared net income from tax documents'
                : `${Math.round(cfg.selfEmployedRecognition * 100)}% of average monthly bank inflows`
              : `Basic + fixed allowances + ${Math.round(cfg.variableIncomeRecognition * 100)}% of variable income − statutory deductions`}
          </p>
        </div>
        {isSE ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <MoneyInput
              label="Avg Monthly Bank Inflows"
              value={analysis.selfEmployed.averageMonthlyInflows}
              onChange={(v) => onChange({ ...analysis, selfEmployed: { ...analysis.selfEmployed, averageMonthlyInflows: v } })}
            />
            <MoneyInput
              label="Declared Net Income (tax docs, /mo)"
              value={analysis.selfEmployed.declaredNetIncomeMonthly ?? 0}
              hint="Leave 0 to use 20% of inflows"
              onChange={(v) => onChange({ ...analysis, selfEmployed: { ...analysis.selfEmployed, declaredNetIncomeMonthly: v > 0 ? v : null } })}
            />
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <MoneyInput label="Basic Salary" value={d.income.basicSalaryMonthly} onChange={(v) => update((x) => { x.income.basicSalaryMonthly = v; })} />
            <MoneyInput label="Fixed Allowances" value={d.income.fixedAllowancesMonthly} onChange={(v) => update((x) => { x.income.fixedAllowancesMonthly = v; })} />
            <MoneyInput label="Variable Income (3-mo avg)" hint={`OT, commission, bonus — ${Math.round(cfg.variableIncomeRecognition * 100)}% recognized`} value={d.income.variableIncome3MonthAvg} onChange={(v) => update((x) => { x.income.variableIncome3MonthAvg = v; })} />
            <MoneyInput label="Statutory Deductions" hint="EPF, SOCSO, EIS, PCB" value={d.income.statutoryDeductionsMonthly} onChange={(v) => update((x) => { x.income.statutoryDeductionsMonthly = v; })} />
          </div>
        )}
      </Card>

      <Card title="Existing Monthly Commitments">
        <div className="grid gap-3 sm:grid-cols-2">
          <MoneyInput label="CCRIS / CTOS Commitments" hint="Includes 5% of credit card outstanding" value={d.creditReport.existingMonthlyCommitments} onChange={(v) => update((x) => { x.creditReport.existingMonthlyCommitments = v; })} />
          <MoneyInput label="Payslip Loan Deductions" hint="Angkasa, PTPTN, koperasi" value={d.income.payslipLoanDeductionsMonthly} onChange={(v) => update((x) => { x.income.payslipLoanDeductionsMonthly = v; })} />
          <MoneyInput label="Unlisted Recurring Bank Debits" hint="Repayments not on payslip" value={d.bankStatement.unlistedRecurringDebitsMonthly} onChange={(v) => update((x) => { x.bankStatement.unlistedRecurringDebitsMonthly = v; })} />
          <MoneyInput label="Avg End-Month Balance" value={d.bankStatement.averageEndMonthBalance} onChange={(v) => update((x) => { x.bankStatement.averageEndMonthBalance = v; })} />
        </div>
        <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm">
          Deduplicated total: <strong>{rm(existing)}</strong>
          <span className="block text-xs text-slate-500">
            The larger of the bureau view (CCRIS {rm(d.creditReport.existingMonthlyCommitments)}) and the cash-flow view (payslip + bank debits{' '}
            {rm(d.income.payslipLoanDeductionsMonthly + d.bankStatement.unlistedRecurringDebitsMonthly)}), so the same loan isn&apos;t counted twice.
          </span>
        </p>
      </Card>

      <Card title="Credit Conduct">
        <div className="space-y-3">
          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">CCRIS Max Arrears in Last 12 Months</span>
            <Segmented<number>
              value={Math.min(3, d.creditReport.maxArrearsInLast12Months)}
              onChange={(v) => update((x) => { x.creditReport.maxArrearsInLast12Months = v; })}
              options={[{ value: 0, label: '0' }, { value: 1, label: '1' }, { value: 2, label: '2' }, { value: 3, label: '3+' }]}
            />
          </div>
          <Toggle checked={d.creditReport.hasSpecialAttentionAccount} onChange={(v) => update((x) => { x.creditReport.hasSpecialAttentionAccount = v; })} label="Special Attention Account / AKPK flag" sub="SAA, AKPK, legal action, Trade Referee" />
          <Toggle checked={d.creditReport.hasCcrisHistory} onChange={(v) => update((x) => { x.creditReport.hasCcrisHistory = v; })} label="Has CCRIS credit history" sub="Off = thin file (common for fresh grads)" />
          <MoneyInput label="CTOS Score" prefix="" step={1} value={d.creditReport.ctosScore ?? 0} hint="300–850. Leave 0 if unknown." onChange={(v) => update((x) => { x.creditReport.ctosScore = v >= 300 ? Math.min(850, v) : null; })} />
        </div>
      </Card>

      <Card title="Employment">
        <div className="space-y-3">
          <MoneyInput label="Months with Current Employer / Business" prefix="" step={1} value={d.applicant.tenureMonths} onChange={(v) => update((x) => { x.applicant.tenureMonths = Math.round(v); })} />
          {!isSE && <Toggle checked={d.applicant.isConfirmedStaff} onChange={(v) => update((x) => { x.applicant.isConfirmedStaff = v; })} label="Confirmed (permanent) staff" sub="Off = probation or contract" />}
          <p className="text-xs font-medium text-slate-600">Toggle red flags if the AI missed something:</p>
          <Toggle checked={rf.hasReturnedCheques} onChange={(v) => update((x) => { x.bankStatement.redFlags.hasReturnedCheques = v; })} label="Returned cheques" />
          <Toggle checked={rf.hasGamblingOrUnlicensedLenderTx} onChange={(v) => update((x) => { x.bankStatement.redFlags.hasGamblingOrUnlicensedLenderTx = v; })} label="Gambling / unlicensed lender transactions" />
          <Toggle checked={rf.frequentOverdraftOrNearZeroBalance} onChange={(v) => update((x) => { x.bankStatement.redFlags.frequentOverdraftOrNearZeroBalance = v; })} label="Frequent overdraft / near-zero balance" />
          {!isSE && <Toggle checked={d.bankStatement.salaryCreditedMatchesPayslip} onChange={(v) => update((x) => { x.bankStatement.salaryCreditedMatchesPayslip = v; })} label="Salary credit matches payslip" />}
        </div>
      </Card>

      {analysis.notes.length > 0 && (
        <Card title="AI Notes" icon={<AlertTriangle className="h-5 w-5 text-amber-500" />}>
          <ul className="list-inside list-disc space-y-1 text-sm text-slate-600">
            {analysis.notes.map((n, i) => <li key={i}>{n}</li>)}
          </ul>
        </Card>
      )}

      <div className="flex gap-3">
        <button type="button" onClick={onBack} className="rounded-2xl bg-white px-5 py-3.5 font-semibold text-slate-700 ring-1 ring-slate-300">Back</button>
        <button type="button" onClick={onNext} disabled={income <= 0} className="flex-1 rounded-2xl bg-brand-600 px-4 py-3.5 font-semibold text-white disabled:bg-slate-300">
          Confirm & See Results
        </button>
      </div>
    </div>
  );
}

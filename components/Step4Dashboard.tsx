'use client';
import { useMemo, useState } from 'react';
import { BarChart3, Gauge, Lightbulb, RotateCcw, SlidersHorizontal, TriangleAlert } from 'lucide-react';
import type { AnalyzeResponse, LoanSetup, Scenario, Tenure } from '@/types/financial';
import { recommendActions, scoreApplication, type ScoreResult, type TrackResult } from '@/lib/scoringEngine';
import { engineConfig, type AppSettings } from '@/lib/settings';
import { pct, rm } from '@/lib/format';
import { Card, ScoreBar, Segmented, TierBadge, Toggle, tierStyle } from './ui';
import { ApprovalPoster } from './ApprovalPoster';

function ProbabilityChart({ bank, toyota }: { bank: TrackResult; toyota: TrackResult }) {
  const cols = [
    { name: 'Traditional Banks', t: bank },
    { name: 'Toyota Capital Malaysia', t: toyota },
  ];
  return (
    <div>
      <div className="relative flex h-52 items-end justify-around gap-6 border-b border-slate-200 px-4">
        {/* 80% target line */}
        <div className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-emerald-400" style={{ bottom: '64%' }}>
          <span className="absolute -top-5 right-0 text-[10px] font-semibold text-emerald-600">80% target</span>
        </div>
        {cols.map(({ name, t }) => (
          <div key={name} className="flex h-full w-24 flex-col items-center justify-end">
            <span className="mb-1 text-2xl font-bold tabular-nums text-slate-900">{t.probability}%</span>
            <div
              className={`w-full rounded-t-xl transition-all duration-500 ${tierStyle[t.tier].bar}`}
              style={{ height: `${Math.max(2, t.probability) * 0.8}%` }}
              role="img"
              aria-label={`${name}: ${t.probability}% approval probability`}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-3">
        {cols.map(({ name, t }) => (
          <div key={name} className="text-center">
            <p className="text-sm font-semibold text-slate-800">{name}</p>
            <TierBadge tier={t.tier} />
            <p className="mt-1 text-xs text-slate-500">{t.reason}</p>
            <p className="text-xs text-slate-500">DSR {pct(t.dsr)} · {rm(t.installment)}/mo</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function DsrStackedBar({ r, limit }: { r: ScoreResult; limit: number }) {
  const income = Math.max(1, r.recognizedIncome);
  const total = r.existingCommitments + r.standardInstallment;
  const scaleMax = Math.max(100, (total / income) * 100); // widen axis if over 100%
  const w = (v: number) => `${((v / income) * 100 * 100) / scaleMax}%`;
  const ndi = Math.max(0, r.ndi);
  const limitPos = `${(limit * 100) / scaleMax}%`;
  return (
    <div>
      <div className="relative pt-6">
        <div className="absolute top-0 -translate-x-1/2 text-[10px] font-semibold text-red-600" style={{ left: limitPos }}>
          {limit}% bank limit
        </div>
        <div className="flex h-10 overflow-hidden rounded-xl bg-slate-100">
          <div className="bg-slate-500 transition-all duration-500" style={{ width: w(r.existingCommitments) }} title="Existing debt" />
          <div className="bg-brand-600 transition-all duration-500" style={{ width: w(r.standardInstallment) }} title="New car instalment" />
          <div className="bg-emerald-400 transition-all duration-500" style={{ width: w(ndi) }} title="Remaining NDI" />
        </div>
        <div className="absolute bottom-0 top-5 w-0.5 bg-red-600" style={{ left: limitPos }} />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <Legend color="bg-slate-500" label="Existing debt" value={rm(r.existingCommitments)} />
        <Legend color="bg-brand-600" label="New car instalment" value={rm(r.standardInstallment)} />
        <Legend color="bg-emerald-400" label="Remaining NDI" value={rm(r.ndi)} />
      </div>
      <p className="mt-3 text-sm text-slate-700">
        Bank DSR <strong className={r.dsr > limit ? 'text-red-600' : 'text-emerald-700'}>{pct(r.dsr, 1)}</strong> of recognized income {rm(r.recognizedIncome)}.
      </p>
    </div>
  );
}

function Legend({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div>
      <span className="flex items-center gap-1 text-slate-600"><span className={`h-2.5 w-2.5 rounded-sm ${color}`} />{label}</span>
      <span className="font-semibold text-slate-900">{value}</span>
    </div>
  );
}

export function Step4Dashboard({
  setup,
  analysis,
  settings,
  onBack,
  onRestart,
}: {
  setup: LoanSetup;
  analysis: AnalyzeResponse;
  settings: AppSettings;
  onBack: () => void;
  onRestart: () => void;
}) {
  const initial: Scenario = { downPayment: setup.downPayment, tenureYears: setup.tenureYears, useEzBeli: false };
  const [scenario, setScenario] = useState<Scenario>(initial);
  const cfg = useMemo(() => engineConfig(settings), [settings]);
  const result = useMemo(
    () => scoreApplication(analysis.data, analysis.selfEmployed, setup.vehiclePrice, setup.interestRate, scenario, cfg),
    [analysis, setup, scenario, cfg],
  );
  const actions = useMemo(
    () => recommendActions(analysis.data, analysis.selfEmployed, setup.vehiclePrice, setup.interestRate, scenario, cfg),
    [analysis, setup, scenario, cfg],
  );
  const maxDown = Math.round(setup.vehiclePrice * 0.6);
  const changed = JSON.stringify(scenario) !== JSON.stringify(initial);

  return (
    <div className="space-y-4">
      {result.knockout.length > 0 && (
        <div className="flex gap-2 rounded-2xl bg-red-50 p-3 text-sm text-red-800 ring-2 ring-red-300">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">High Risk – Manual Appeal / Guarantor Required</p>
            <p>{result.knockout.join(' · ')}</p>
          </div>
        </div>
      )}

      <Card title="Approval Probability" icon={<BarChart3 className="h-5 w-5 text-brand-600" />}>
        <ProbabilityChart bank={result.bank} toyota={result.toyota} />
      </Card>

      <Card title="DSR & Income Breakdown" icon={<Gauge className="h-5 w-5 text-brand-600" />}>
        <DsrStackedBar r={result} limit={settings.bankDsrLimit} />
      </Card>

      <Card title="4 Pillar Sub-Scores">
        <div className="space-y-4">
          <ScoreBar label="DSR Health" value={result.pillars.dsrHealth} hint={`DSR ${pct(result.dsr, 1)} — 100 at ≤40%, 0 at ≥80%`} />
          <ScoreBar label="Credit Conduct (CCRIS/CTOS)" value={result.pillars.creditConduct} hint={`Status: ${result.creditStatus}${analysis.data.creditReport.ctosScore ? ` · CTOS ${analysis.data.creditReport.ctosScore}` : ''}`} />
          <ScoreBar label="Net Disposable Income Buffer" value={result.pillars.ndiBuffer} hint={`NDI ${rm(result.ndi)} — full marks at RM2,500`} />
          <ScoreBar label="Employment Stability" value={result.pillars.employmentStability} hint={`${analysis.data.applicant.tenureMonths} months · ${analysis.data.applicant.isConfirmedStaff ? 'confirmed' : 'not confirmed'}`} />
        </div>
      </Card>

      <Card title="What-If Simulator" icon={<SlidersHorizontal className="h-5 w-5 text-brand-600" />}>
        <div className="space-y-4">
          <div>
            <div className="mb-1 flex justify-between text-sm">
              <span className="font-medium text-slate-700">Down Payment</span>
              <span className="font-semibold tabular-nums">{rm(scenario.downPayment)} <span className="text-xs text-slate-500">({((scenario.downPayment / setup.vehiclePrice) * 100).toFixed(0)}%)</span></span>
            </div>
            <input
              type="range"
              className="w-full"
              min={0}
              max={maxDown}
              step={500}
              value={Math.min(scenario.downPayment, maxDown)}
              onChange={(e) => setScenario({ ...scenario, downPayment: Number(e.target.value) })}
              aria-label="Down payment"
            />
          </div>
          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">Tenure</span>
            <Segmented<Tenure>
              value={scenario.tenureYears}
              onChange={(v) => setScenario({ ...scenario, tenureYears: v, useEzBeli: v === 9 ? scenario.useEzBeli : false })}
              options={[{ value: 5, label: '5 yrs' }, { value: 7, label: '7 yrs' }, { value: 9, label: '9 yrs' }]}
            />
          </div>
          <Toggle
            checked={scenario.useEzBeli}
            onChange={(v) => setScenario({ ...scenario, useEzBeli: v, tenureYears: v ? 9 : scenario.tenureYears })}
            label="Toyota EZ Beli Stepped Plan"
            sub={`~${settings.ezBeliReductionPct}% lower initial instalment in Years 1–3 (9-year plan)`}
          />
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-sm">
            <span className="text-slate-600">Standard instalment</span>
            <span className="text-right font-semibold">{rm(result.standardInstallment)}/mo</span>
            {result.ezBeliInstallment !== null && (
              <>
                <span className="text-slate-600">EZ Beli (Yr 1–3)</span>
                <span className="text-right font-semibold text-brand-700">{rm(result.ezBeliInstallment)}/mo</span>
              </>
            )}
          </div>
          {changed && (
            <button type="button" onClick={() => setScenario(initial)} className="flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-slate-900">
              <RotateCcw className="h-4 w-4" /> Reset to original
            </button>
          )}
        </div>
      </Card>

      <Card title="Recommended Actions to Get Approved" icon={<Lightbulb className="h-5 w-5 text-amber-500" />}>
        <div className="space-y-3">
          {actions.map((a) => (
            <div key={a.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-slate-900">{a.title}</p>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    a.impact === 'high' ? 'bg-emerald-100 text-emerald-800' : a.impact === 'medium' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {a.impact} impact
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-600">{a.detail}</p>
              {a.apply && (
                <button
                  type="button"
                  onClick={() => setScenario({ ...scenario, ...a.apply })}
                  className="mt-2 rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100"
                >
                  Try this in simulator
                </button>
              )}
            </div>
          ))}
        </div>
      </Card>

      <ApprovalPoster setup={setup} scenario={scenario} result={result} actions={actions} settings={settings} />

      <div className="flex gap-3">
        <button type="button" onClick={onBack} className="rounded-2xl bg-white px-5 py-3.5 font-semibold text-slate-700 ring-1 ring-slate-300">Back</button>
        <button type="button" onClick={onRestart} className="flex-1 rounded-2xl bg-slate-800 px-4 py-3.5 font-semibold text-white">New Applicant</button>
      </div>
    </div>
  );
}

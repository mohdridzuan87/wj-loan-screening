'use client';
import { Car, ShieldCheck, Sparkles } from 'lucide-react';
import type { EmploymentType, LoanSetup, Tenure } from '@/types/financial';
import { hpMonthly } from '@/lib/scoringEngine';
import { groupModels, modelOf, type PriceList } from '@/lib/vehicleModels';
import { rm } from '@/lib/format';
import { Card, MoneyInput, Segmented } from './ui';

export function Step1Setup({
  setup,
  onChange,
  defaultDownPct,
  prices,
  onLoadSample,
  onNext,
}: {
  setup: LoanSetup;
  defaultDownPct: number;
  prices: PriceList;
  onChange: (s: LoanSetup) => void;
  onLoadSample: () => void;
  onNext: () => void;
}) {
  const set = <K extends keyof LoanSetup>(k: K, v: LoanSetup[K]) => onChange({ ...setup, [k]: v });
  const groups = groupModels(prices.byGrade);
  const model = setup.vehicleName ? modelOf(setup.vehicleName) : '';
  const variants = groups.find((g) => g.model === model)?.variants ?? [];
  const pickVariant = (name: string) => {
    const price = prices.byGrade[name];
    if (!price) return onChange({ ...setup, vehicleName: undefined });
    const prevAuto = Math.round((setup.vehiclePrice * defaultDownPct) / 100);
    const keepAuto = setup.downPayment === 0 || setup.downPayment === prevAuto;
    onChange({
      ...setup,
      vehicleName: name,
      vehiclePrice: price,
      downPayment: keepAuto ? Math.round((price * defaultDownPct) / 100) : setup.downPayment,
    });
  };
  const principal = Math.max(0, setup.vehiclePrice - setup.downPayment);
  const monthly = hpMonthly(principal, setup.interestRate, setup.tenureYears);
  const valid =
    setup.vehiclePrice > 0 && setup.downPayment >= 0 && setup.downPayment < setup.vehiclePrice && setup.interestRate > 0 && setup.pdpaConsent;

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onLoadSample}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand-600/40 bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-700 hover:bg-brand-100"
      >
        <Sparkles className="h-4 w-4" /> Load Sample Malaysian Applicant
      </button>

      <Card title="Car & Loan Setup" icon={<Car className="h-5 w-5 text-brand-600" />}>
        <div className="space-y-4">
          <div className="space-y-2">
            <span className="block text-sm font-medium text-slate-700">Toyota Model</span>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Model"
                value={model}
                onChange={(e) => {
                  const g = groups.find((x) => x.model === e.target.value);
                  if (g) pickVariant(g.variants[0].name);
                  else onChange({ ...setup, vehicleName: undefined });
                }}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              >
                <option value="">Select model...</option>
                {groups.map((g) => (
                  <option key={g.model} value={g.model}>{g.model}</option>
                ))}
              </select>
              <select
                aria-label="Variant"
                value={setup.vehicleName ?? ''}
                disabled={!variants.length}
                onChange={(e) => pickVariant(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm disabled:bg-slate-100"
              >
                <option value="">{variants.length ? 'Select variant...' : 'Variant'}</option>
                {variants.map((v) => (
                  <option key={v.name} value={v.name}>{v.name.slice(model.length).trim() || v.name} - {rm(v.price)}</option>
                ))}
              </select>
            </div>
            <p className="text-xs text-slate-500">
              OTR price list from the Toyota loan calculator ({prices.source === 'live' ? 'live' : prices.source === 'cache' ? 'saved copy' : 'built-in copy'}
              {prices.updatedAt ? `, updated ${prices.updatedAt}` : ''}). You can still type any price below.
            </p>
          </div>
          <MoneyInput label="Vehicle Price" value={setup.vehiclePrice} step={1000} onChange={(v) => onChange({ ...setup, vehiclePrice: v, vehicleName: v === (prices.byGrade[setup.vehicleName ?? ''] ?? -1) ? setup.vehicleName : undefined })} />
          <div>
            <MoneyInput
              label="Down Payment"
              value={setup.downPayment}
              step={500}
              onChange={(v) => set('downPayment', v)}
              hint={setup.vehiclePrice > 0 ? `${((setup.downPayment / setup.vehiclePrice) * 100).toFixed(1)}% of vehicle price` : undefined}
            />
            <button
              type="button"
              onClick={() => set('downPayment', Math.round((setup.vehiclePrice * defaultDownPct) / 100))}
              className="mt-2 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
            >
              Set {defaultDownPct}% ({rm((setup.vehiclePrice * defaultDownPct) / 100)})
            </button>
          </div>
          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">Loan Tenure</span>
            <Segmented<Tenure>
              value={setup.tenureYears}
              onChange={(v) => set('tenureYears', v)}
              options={[
                { value: 5, label: '5 years' },
                { value: 7, label: '7 years' },
                { value: 9, label: '9 years' },
              ]}
            />
          </div>
          <MoneyInput label="Interest Rate (flat, % p.a.)" prefix="%" step={0.05} value={setup.interestRate} onChange={(v) => set('interestRate', v)} />
          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">Applicant Type</span>
            <Segmented<EmploymentType>
              value={setup.applicantType}
              onChange={(v) => set('applicantType', v)}
              options={[
                { value: 'salaried', label: 'Salaried' },
                { value: 'fresh_grad', label: 'Fresh Grad' },
                { value: 'self_employed', label: 'Self-Employed' },
              ]}
            />
          </div>
          <div className="rounded-xl bg-slate-50 p-3 text-sm">
            <div className="flex justify-between"><span className="text-slate-600">Loan amount</span><span className="font-semibold">{rm(principal)}</span></div>
            <div className="flex justify-between"><span className="text-slate-600">Est. monthly instalment</span><span className="font-semibold text-brand-700">{rm(monthly)}</span></div>
          </div>
        </div>
      </Card>

      <Card>
        <label className="flex cursor-pointer gap-3">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0 accent-brand-600"
            checked={setup.pdpaConsent}
            onChange={(e) => set('pdpaConsent', e.target.checked)}
          />
          <span className="text-sm text-slate-700">
            <span className="flex items-center gap-1 font-semibold text-slate-900"><ShieldCheck className="h-4 w-4 text-emerald-600" /> PDPA Consent (required)</span>
            I consent to my payslips, bank statements and credit report being processed to estimate my loan eligibility, under the Personal Data Protection Act 2010.
            Documents are processed <strong>in memory only and never stored</strong> on any server.
          </span>
        </label>
      </Card>

      <button
        type="button"
        disabled={!valid}
        onClick={onNext}
        className="w-full rounded-2xl bg-brand-600 px-4 py-3.5 text-base font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:bg-slate-300"
      >
        Continue to Documents
      </button>
      {!setup.pdpaConsent && <p className="text-center text-xs text-slate-500">Tick PDPA consent to continue.</p>}
    </div>
  );
}

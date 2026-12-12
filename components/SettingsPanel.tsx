'use client';
import { RefreshCw, Settings, X } from 'lucide-react';
import type { Tenure } from '@/types/financial';
import type { AppSettings } from '@/lib/settings';
import { MoneyInput, Segmented } from './ui';
import { GoogleSyncCard } from './GoogleSyncCard';

export function SettingsPanel({
  settings,
  onChange,
  onReset,
  onClose,
}: {
  settings: AppSettings;
  onChange: (patch: Partial<AppSettings>) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Settings"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold"><Settings className="h-5 w-5 text-brand-600" /> Settings</h2>
          <button type="button" onClick={onClose} aria-label="Close settings" className="rounded-full p-1 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        <p className="mb-4 rounded-xl bg-sky-50 p-3 text-xs text-sky-900">
          Shared by WJ Loan Screening and the SA Hub copy on this device. A change here updates the other app instantly.
        </p>

        <div className="space-y-4">
          <GoogleSyncCard settings={settings} onChange={onChange} />
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">New applicant defaults</p>
          <MoneyInput label="Default Interest Rate (flat % p.a.)" prefix="%" step={0.05} value={settings.defaultInterestRate} onChange={(v) => onChange({ defaultInterestRate: v })} />
          <MoneyInput label="Default Down Payment (% of price)" prefix="%" step={1} value={settings.defaultDownPct} onChange={(v) => onChange({ defaultDownPct: Math.min(90, v) })} />
          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">Default Tenure</span>
            <Segmented<Tenure> value={settings.defaultTenure} onChange={(v) => onChange({ defaultTenure: v })} options={[{ value: 5, label: '5 yrs' }, { value: 7, label: '7 yrs' }, { value: 9, label: '9 yrs' }]} />
          </div>

          <p className="pt-2 text-xs font-bold uppercase tracking-wide text-slate-500">Scoring assumptions</p>
          <MoneyInput label="Bank DSR Limit (chart marker)" prefix="%" step={1} value={settings.bankDsrLimit} onChange={(v) => onChange({ bankDsrLimit: v })} />
          <MoneyInput label="EZ Beli Initial Instalment Reduction" prefix="%" step={1} value={settings.ezBeliReductionPct} onChange={(v) => onChange({ ezBeliReductionPct: Math.min(50, v) })} />
          <MoneyInput label="Variable Income Recognised" prefix="%" step={5} value={settings.variableIncomeRecognitionPct} onChange={(v) => onChange({ variableIncomeRecognitionPct: Math.min(100, v) })} hint="OT, commission, bonus" />
          <MoneyInput label="Self-Employed Inflow Recognised" prefix="%" step={1} value={settings.selfEmployedRecognitionPct} onChange={(v) => onChange({ selfEmployedRecognitionPct: Math.min(100, v) })} />

          <p className="pt-2 text-xs font-bold uppercase tracking-wide text-slate-500">Poster</p>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">Sales Advisor Name</span>
            <input className="w-full rounded-xl border border-slate-300 px-3 py-2.5" value={settings.advisorName} onChange={(e) => onChange({ advisorName: e.target.value.slice(0, 60) })} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">Advisor Phone</span>
            <input className="w-full rounded-xl border border-slate-300 px-3 py-2.5" inputMode="tel" value={settings.advisorPhone} onChange={(e) => onChange({ advisorPhone: e.target.value.slice(0, 20) })} />
          </label>

          <p className="pt-2 text-xs font-bold uppercase tracking-wide text-slate-500">AI document reading</p>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">Analyzer URL</span>
            <input className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" value={settings.analyzeUrl} onChange={(e) => onChange({ analyzeUrl: e.target.value.trim() })} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">Access Code</span>
            <input type="password" autoComplete="off" className="w-full rounded-xl border border-slate-300 px-3 py-2.5" value={settings.accessCode} onChange={(e) => onChange({ accessCode: e.target.value.trim() })} />
            <span className="mt-1 block text-xs text-slate-500">The code set on the analyzer Worker. Stored only on this device.</span>
          </label>

          <button type="button" onClick={onReset} className="flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
            <RefreshCw className="h-4 w-4" /> Reset to defaults (keeps access code)
          </button>
        </div>
      </div>
    </div>
  );
}

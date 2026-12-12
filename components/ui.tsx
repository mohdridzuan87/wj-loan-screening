'use client';
import type { ReactNode } from 'react';
import type { Tier } from '@/lib/scoringEngine';

export function Card({ title, icon, children, className = '' }: { title?: string; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5 ${className}`}>
      {title && (
        <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-800">
          {icon}
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}

export function MoneyInput({
  label,
  value,
  onChange,
  hint,
  prefix = 'RM',
  step = 100,
  min = 0,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  hint?: string;
  prefix?: string;
  step?: number;
  min?: number;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      <div className="flex items-center rounded-xl border border-slate-300 bg-white focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-100">
        {prefix && <span className="pl-3 text-sm text-slate-500">{prefix}</span>}
        <input
          type="number"
          inputMode="decimal"
          className="w-full rounded-xl bg-transparent px-3 py-2.5 text-base outline-none"
          value={Number.isFinite(value) ? value : 0}
          min={min}
          step={step}
          onChange={(e) => onChange(e.target.value === '' ? 0 : Math.max(min, Number(e.target.value)))}
        />
      </div>
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex rounded-xl bg-slate-100 p-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-lg px-2 py-2 text-sm font-medium transition ${
            value === o.value ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, sub }: { checked: boolean; onChange: (v: boolean) => void; label: string; sub?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left"
    >
      <span>
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        {sub && <span className="block text-xs text-slate-500">{sub}</span>}
      </span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-brand-600' : 'bg-slate-300'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${checked ? 'left-5.5' : 'left-0.5'}`} />
      </span>
    </button>
  );
}

export const tierStyle: Record<Tier, { badge: string; bar: string }> = {
  High: { badge: 'bg-emerald-100 text-emerald-800', bar: 'bg-emerald-500' },
  Moderate: { badge: 'bg-amber-100 text-amber-800', bar: 'bg-amber-500' },
  Borderline: { badge: 'bg-orange-100 text-orange-800', bar: 'bg-orange-500' },
  'High Risk': { badge: 'bg-red-100 text-red-800', bar: 'bg-red-600' },
};

export function TierBadge({ tier }: { tier: Tier }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tierStyle[tier].badge}`}>{tier}</span>;
}

export function ScoreBar({ label, value, hint }: { label: string; value: number; hint?: string }) {
  const color = value >= 75 ? 'bg-emerald-500' : value >= 50 ? 'bg-amber-500' : value >= 25 ? 'bg-orange-500' : 'bg-red-500';
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="tabular-nums font-semibold text-slate-900">{value}/100</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full transition-all duration-500 ${color}`} style={{ width: `${value}%` }} />
      </div>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

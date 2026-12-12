'use client';
import { useEffect, useRef, useState } from 'react';
import { toBlob, toPng } from 'html-to-image';
import { Download, Loader2, Share2 } from 'lucide-react';
import type { LoanSetup, Scenario } from '@/types/financial';
import type { Action, ScoreResult } from '@/lib/scoringEngine';
import { pct, rm } from '@/lib/format';
import { tierStyle } from './ui';
import type { AppSettings } from '@/lib/settings';

const W = 1080;
const H = 1350;
const FILE_NAME = 'Loan-PreQualification-Summary.png';
const DISCLAIMER = 'Pre-qualification estimate only. Subject to official credit assessment.';

export function buildShareText(setup: LoanSetup, scenario: Scenario, r: ScoreResult, actions: Action[], s?: AppSettings): string {
  const inst = r.ezBeliInstallment ?? r.standardInstallment;
  const lines = [
    '*Car Loan Pre-Qualification Summary*',
    `Vehicle: ${rm(setup.vehiclePrice)} | Down: ${rm(scenario.downPayment)} | ${scenario.tenureYears} yrs${scenario.useEzBeli ? ' (EZ Beli)' : ''}`,
    `Est. instalment: ${rm(inst)}/mo`,
    '',
    `Approval odds — Banks: ${r.bank.probability}% (${r.bank.tier}) | Toyota Capital: ${r.toyota.probability}% (${r.toyota.tier})`,
    `DSR: ${pct(r.dsr, 1)} | NDI: ${rm(r.ndi)} | Credit: ${r.creditStatus}`,
    '',
    '*Action plan:*',
    ...actions.slice(0, 3).map((a, i) => `${i + 1}. ${a.title}`),
    ...(s?.advisorName ? ['', `Sales Advisor: ${s.advisorName}${s.advisorPhone ? ` (${s.advisorPhone})` : ''}`] : []),
    '',
    `_${DISCLAIMER}_`,
  ];
  return lines.join('\n');
}

export function ApprovalPoster({
  setup,
  scenario,
  result: r,
  actions,
  settings,
}: {
  setup: LoanSetup;
  scenario: Scenario;
  result: ScoreResult;
  actions: Action[];
  settings: AppSettings;
}) {
  const posterRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);
  const [busy, setBusy] = useState<'png' | 'share' | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(Math.min(1, e.contentRect.width / W)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const date = new Date().toLocaleDateString('en-MY', { day: 'numeric', month: 'long', year: 'numeric' });
  const inst = r.ezBeliInstallment ?? r.standardInstallment;
  const opts = { width: W, height: H, pixelRatio: 1, cacheBust: true, backgroundColor: '#ffffff' };

  async function download() {
    if (!posterRef.current) return;
    setBusy('png');
    setMsg(null);
    try {
      const dataUrl = await toPng(posterRef.current, opts);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = FILE_NAME;
      a.click();
    } catch {
      setMsg('Could not render the poster. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  async function share() {
    const text = buildShareText(setup, scenario, r, actions, settings);
    setBusy('share');
    setMsg(null);
    try {
      if (posterRef.current && typeof navigator.share === 'function') {
        const blob = await toBlob(posterRef.current, opts);
        if (blob) {
          const file = new File([blob], FILE_NAME, { type: 'image/png' });
          if (navigator.canShare?.({ files: [file] })) {
            await navigator.share({ files: [file], text, title: 'Car Loan Pre-Qualification Summary' });
            return;
          }
        }
      }
      // Desktop fallback: WhatsApp Web / app with the summary text prefilled.
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
      }
    } finally {
      setBusy(null);
    }
  }

  const tracks = [
    { name: 'Traditional Banks', t: r.bank },
    { name: 'Toyota Capital Malaysia', t: r.toyota },
  ];

  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
      <h2 className="mb-3 text-base font-semibold text-slate-800">WhatsApp Summary Poster</h2>

      {/* Scaled preview of the real 1080×1350 poster */}
      <div ref={wrapRef} className="w-full">
        <div className="overflow-hidden rounded-xl ring-1 ring-slate-200" style={{ height: H * scale }}>
          <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: W, height: H }}>
            <div ref={posterRef} style={{ width: W, height: H }} className="flex flex-col bg-white font-sans text-slate-900">
              {/* Header */}
              <div className="bg-brand-600 px-16 pb-12 pt-14 text-white">
                <p className="text-[28px] font-semibold uppercase tracking-[0.2em] text-white/80">WJ Loan Screening</p>
                <p className="mt-3 text-[58px] font-extrabold leading-tight">Car Loan Pre-Qualification Summary</p>
                <p className="mt-3 text-[30px] text-white/90">{date}</p>
              </div>

              <div className="flex flex-1 flex-col gap-10 px-16 py-12">
                {/* Loan facts */}
                <div className="grid grid-cols-2 gap-x-10 gap-y-6 text-[30px]">
                  <Fact label={setup.vehicleName ?? "Vehicle Price"} value={rm(setup.vehiclePrice)} />
                  <Fact label="Down Payment" value={rm(scenario.downPayment)} />
                  <Fact label="Tenure" value={`${scenario.tenureYears} years${scenario.useEzBeli ? ' · EZ Beli' : ''}`} />
                  <Fact label={scenario.useEzBeli ? 'Est. Instalment (Yr 1–3)' : 'Est. Monthly Instalment'} value={`${rm(inst)}/mo`} accent />
                </div>

                {/* Probability bars */}
                <div className="rounded-3xl bg-slate-50 px-10 py-9">
                  <p className="mb-6 text-[30px] font-bold">Approval Probability</p>
                  <div className="space-y-7">
                    {tracks.map(({ name, t }) => (
                      <div key={name}>
                        <div className="mb-2 flex items-center justify-between text-[28px]">
                          <span className="font-semibold">{name}</span>
                          <span className="flex items-center gap-4">
                            <span className={`rounded-full px-4 py-1 text-[22px] font-bold ${tierStyle[t.tier].badge}`}>{t.tier}</span>
                            <span className="text-[40px] font-extrabold tabular-nums">{t.probability}%</span>
                          </span>
                        </div>
                        <div className="h-8 overflow-hidden rounded-full bg-slate-200">
                          <div className={`h-full rounded-full ${tierStyle[t.tier].bar}`} style={{ width: `${t.probability}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Badges */}
                <div className="grid grid-cols-3 gap-6">
                  <Badge label="DSR" value={pct(r.dsr, 1)} tone={r.dsr <= 60 ? 'good' : 'bad'} />
                  <Badge label="Net Disposable Income" value={rm(r.ndi)} tone={r.ndi >= 1200 ? 'good' : 'bad'} />
                  <Badge label="Credit Status" value={r.creditStatus} tone={r.creditStatus === 'Clean' ? 'good' : r.creditStatus === 'Adverse' ? 'bad' : 'mid'} />
                </div>

                {/* Top 2 actions */}
                <div>
                  <p className="mb-4 text-[30px] font-bold">Top Recommended Actions</p>
                  <ol className="space-y-4">
                    {actions.slice(0, 2).map((a, i) => (
                      <li key={a.id} className="flex gap-5 text-[27px] leading-snug">
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[24px] font-bold text-white">{i + 1}</span>
                        <span className="pt-1.5 font-medium">{a.title}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="border-t border-slate-200 px-16 py-7 text-center text-[22px] text-slate-500">
                {settings.advisorName && (
                  <p className="mb-2 text-[26px] font-semibold text-slate-800">
                    {settings.advisorName}{settings.advisorPhone ? ` · ${settings.advisorPhone}` : ''}
                  </p>
                )}
                {DISCLAIMER}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button type="button" onClick={download} disabled={busy !== null} className="flex items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 py-3.5 font-semibold text-white disabled:opacity-60">
          {busy === 'png' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download Poster (PNG)
        </button>
        <button type="button" onClick={share} disabled={busy !== null} className="flex items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-4 py-3.5 font-semibold text-white disabled:opacity-60">
          {busy === 'share' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />} Share via WhatsApp
        </button>
      </div>
      {msg && <p className="mt-2 text-sm text-red-600">{msg}</p>}
    </section>
  );
}

function Fact({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div>
      <p className="text-[24px] text-slate-500">{label}</p>
      <p className={`text-[40px] font-extrabold ${accent ? 'text-brand-700' : ''}`}>{value}</p>
    </div>
  );
}

function Badge({ label, value, tone }: { label: string; value: string; tone: 'good' | 'mid' | 'bad' }) {
  const c = tone === 'good' ? 'bg-emerald-50 text-emerald-900 ring-emerald-200' : tone === 'bad' ? 'bg-red-50 text-red-900 ring-red-200' : 'bg-amber-50 text-amber-900 ring-amber-200';
  return (
    <div className={`rounded-3xl px-6 py-6 text-center ring-2 ${c}`}>
      <p className="text-[22px] font-medium opacity-80">{label}</p>
      <p className="mt-1 text-[38px] font-extrabold">{value}</p>
    </div>
  );
}

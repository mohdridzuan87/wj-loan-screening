'use client';
import { useEffect, useMemo, useState } from 'react';
import { Lock, Settings } from 'lucide-react';
import type { AnalyzeResponse, LoanSetup } from '@/types/financial';
import { SAMPLE_SETUP } from '@/lib/sampleData';
import { engineConfig, useSettings, type AppSettings } from '@/lib/settings';
import { Step1Setup } from '@/components/Step1Setup';
import { Step2Upload, type UploadState } from '@/components/Step2Upload';
import { Step3Review } from '@/components/Step3Review';
import { Step4Dashboard } from '@/components/Step4Dashboard';
import { usePriceList } from '@/lib/vehicleModels';
import { SettingsPanel } from '@/components/SettingsPanel';

const STEPS = ['Car & Loan', 'Documents', 'Review', 'Results'];
const HUB_URL = 'https://mohdridzuan87.github.io/sa-hub/';

const setupFrom = (s: AppSettings): LoanSetup => ({
  vehiclePrice: 100000,
  downPayment: Math.round((100000 * s.defaultDownPct) / 100),
  tenureYears: s.defaultTenure,
  interestRate: s.defaultInterestRate,
  applicantType: 'salaried',
  pdpaConsent: false,
});

const EMPTY_UPLOAD: UploadState = { mode: 'single', combined: [], payslips: [], bankStatements: [], ctos: null, noCtos: false, manualCommitments: 0 };

export default function Home() {
  const [settings, updateSettings, resetSettings] = useSettings();
  const [showSettings, setShowSettings] = useState(false);
  const [step, setStep] = useState(0);
  const [setup, setSetup] = useState<LoanSetup>(() => setupFrom(settings));
  const [touched, setTouched] = useState(false);
  const [upload, setUpload] = useState<UploadState>(EMPTY_UPLOAD);
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [sampleMode, setSampleMode] = useState(false);
  const [inHub, setInHub] = useState(false);
  const prices = usePriceList();
  const cfg = useMemo(() => engineConfig(settings), [settings]);

  // Show the back link only when opened directly (inside the SA Hub iframe the hub has its own).
  useEffect(() => setInHub(window.location.pathname.includes('/sa-hub/') && window.self === window.top), []);

  // An untouched form follows the shared defaults (also when they change in the other app).
  useEffect(() => {
    if (!touched) setSetup(setupFrom(settings));
  }, [settings, touched]);

  const go = (s: number) => {
    setStep(s);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const restart = () => {
    setSetup(setupFrom(settings));
    setTouched(false);
    setUpload(EMPTY_UPLOAD);
    setAnalysis(null);
    setSampleMode(false);
    go(0);
  };

  return (
    <main className="mx-auto min-h-dvh max-w-2xl px-4 pb-16">
      <header className="sticky top-0 z-10 -mx-4 bg-slate-50/95 px-4 pb-3 pt-4 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {inHub && (
              <a href={HUB_URL} className="rounded-lg bg-white px-2 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">
                ← SA Hub
              </a>
            )}
            <h1 className="text-lg font-extrabold tracking-tight">
              <span className="text-brand-600">WJ</span> Loan Screening
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1 text-[11px] text-slate-500 sm:flex">
              <Lock className="h-3 w-3" /> In-memory only
            </span>
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              aria-label="Settings"
              className="rounded-full bg-white p-2 text-slate-600 ring-1 ring-slate-200 hover:text-brand-700"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1.5" role="progressbar" aria-valuenow={step + 1} aria-valuemin={1} aria-valuemax={4}>
          {STEPS.map((s, i) => (
            <div key={s}>
              <div className={`h-1.5 rounded-full transition-colors ${i <= step ? 'bg-brand-600' : 'bg-slate-200'}`} />
              <p className={`mt-1 text-[11px] font-medium ${i === step ? 'text-brand-700' : 'text-slate-400'}`}>
                {i + 1}. {s}
              </p>
            </div>
          ))}
        </div>
      </header>

      <div className="mt-2">
        {step === 0 && (
          <Step1Setup
            setup={setup}
            defaultDownPct={settings.defaultDownPct}
            onChange={(s) => {
              setTouched(true);
              setSetup(s);
            }}
            prices={prices}
            onLoadSample={() => {
              setSetup(SAMPLE_SETUP);
              setTouched(true);
              setUpload(EMPTY_UPLOAD);
              setSampleMode(true);
              go(1);
            }}
            onNext={() => go(1)}
          />
        )}
        {step === 1 && (
          <Step2Upload
            applicantType={setup.applicantType}
            upload={upload}
            onUploadChange={setUpload}
            sampleMode={sampleMode}
            analyzeUrl={settings.analyzeUrl}
            accessCode={settings.accessCode}
            onOpenSettings={() => setShowSettings(true)}
            onResult={(r) => {
              setAnalysis(r);
              go(2);
            }}
            onBack={() => go(0)}
          />
        )}
        {step === 2 && analysis && (
          <Step3Review analysis={analysis} cfg={cfg} onChange={setAnalysis} onBack={() => go(1)} onNext={() => go(3)} />
        )}
        {step === 3 && analysis && (
          <Step4Dashboard setup={setup} analysis={analysis} settings={settings} onBack={() => go(2)} onRestart={restart} />
        )}
      </div>

      <footer className="mt-10 text-center text-[11px] leading-relaxed text-slate-400">
        Pre-qualification estimate only. Subject to official credit assessment by the bank or Toyota Capital Malaysia.
        <br />
        Documents are processed in memory and never stored (PDPA 2010).
      </footer>

      {showSettings && (
        <SettingsPanel settings={settings} onChange={updateSettings} onReset={resetSettings} onClose={() => setShowSettings(false)} />
      )}
    </main>
  );
}

'use client';
import { useState } from 'react';
import { CheckCircle2, FileText, Loader2, Upload, X, Zap } from 'lucide-react';
import type { AnalyzeResponse, EmploymentType } from '@/types/financial';
import { optimizeDocuments, payloadSizeKb, type OptimizedDoc } from '@/lib/pdfOptimizer';
import { SAMPLE_ANALYSIS } from '@/lib/sampleData';
import { Card, MoneyInput, Segmented, Toggle } from './ui';

export interface UploadState {
  mode: 'single' | 'separate'; // single = one combined PDF
  combined: File[];
  payslips: File[];
  bankStatements: File[];
  ctos: File | null;
  noCtos: boolean;
  manualCommitments: number;
}

const ACCEPT = 'application/pdf,image/jpeg,image/png';

function FileSlot({
  title,
  sub,
  files,
  multiple,
  onAdd,
  onRemove,
}: {
  title: string;
  sub: string;
  files: File[];
  multiple: boolean;
  onAdd: (f: File[]) => void;
  onRemove: (i: number) => void;
}) {
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="mb-2">
        <p className="text-sm font-semibold text-slate-800">{title}</p>
        <p className="text-xs text-slate-500">{sub}</p>
      </div>
      <ul className="mb-2 space-y-1">
        {files.map((f, i) => (
          <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-xs">
            <span className="flex min-w-0 items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span className="truncate">{f.name}</span>
              <span className="shrink-0 text-slate-400">{Math.round(f.size / 1024)} KB</span>
            </span>
            <button type="button" onClick={() => onRemove(i)} aria-label={`Remove ${f.name}`} className="text-slate-400 hover:text-red-600">
              <X className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 py-2.5 text-sm font-medium text-slate-600 hover:border-brand-600 hover:text-brand-700">
        <Upload className="h-4 w-4" /> {files.length ? 'Add more' : 'Upload PDF / photo'}
        <input
          type="file"
          accept={ACCEPT}
          multiple={multiple}
          className="sr-only"
          onChange={(e) => {
            onAdd(Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
        />
      </label>
    </div>
  );
}

export function Step2Upload({
  applicantType,
  upload,
  onUploadChange,
  sampleMode,
  analyzeUrl,
  accessCode,
  onOpenSettings,
  onResult,
  onBack,
}: {
  applicantType: EmploymentType;
  analyzeUrl: string;
  accessCode: string;
  onOpenSettings: () => void;
  upload: UploadState;
  onUploadChange: (u: UploadState) => void;
  sampleMode: boolean;
  onResult: (r: AnalyzeResponse) => void;
  onBack: () => void;
}) {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [optimized, setOptimized] = useState<OptimizedDoc[] | null>(null);
  const months = applicantType === 'self_employed' ? 6 : 3;
  const set = <K extends keyof UploadState>(k: K, v: UploadState[K]) => {
    setOptimized(null);
    onUploadChange({ ...upload, [k]: v });
  };

  const single = upload.mode === 'single';
  const hasDocs = single ? upload.combined.length > 0 : upload.payslips.length > 0 || upload.bankStatements.length > 0;
  const ctosOk = single || upload.noCtos || upload.ctos !== null;
  const canAnalyze = sampleMode || (hasDocs && ctosOk);

  async function analyze() {
    setError(null);
    setBusy(true);
    try {
      if (sampleMode && !hasDocs) {
        setStatus('Optimizing documents…');
        await new Promise((r) => setTimeout(r, 700));
        setStatus('Ready for AI Analysis — reading sample documents…');
        await new Promise((r) => setTimeout(r, 900));
        const sample = structuredClone(SAMPLE_ANALYSIS);
        if (upload.noCtos) sample.data.creditReport.existingMonthlyCommitments = upload.manualCommitments;
        onResult(sample);
        return;
      }
      const docs = await optimizeDocuments(
        single
          ? { combined: upload.combined, payslips: [], bankStatements: [], ctos: null }
          : { payslips: upload.payslips, bankStatements: upload.bankStatements, ctos: upload.noCtos ? null : upload.ctos },
        setStatus,
      );
      setOptimized(docs);
      setStatus(`Ready for AI Analysis — sending ${docs.length} document(s), ${payloadSizeKb(docs)} KB…`);
      if (!analyzeUrl || !accessCode) {
        throw new Error('AI reading is not set up on this device. Open Settings and enter the Access Code.');
      }
      const res = await fetch(analyzeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Access-Code': accessCode },
        body: JSON.stringify({
          applicantType,
          pdpaConsent: true,
          manualCommitments: !single && upload.noCtos ? upload.manualCommitments : null,
          documents: docs.map(({ kind, mediaType, data, label }) => ({ kind, mediaType, data, label })),
        }),
      });
      const json = await res.json().catch(() => ({ error: `Analyzer returned ${res.status}` }));
      if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
      onResult(json as AnalyzeResponse);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {sampleMode && (
        <div className="flex items-start gap-2 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          Sample applicant loaded — no uploads needed. Tap “Analyze” to continue, or upload real files to replace the sample.
        </div>
      )}

      <Card title="Upload Documents" icon={<Upload className="h-5 w-5 text-brand-600" />}>
        <div className="space-y-3">
          <Segmented<'single' | 'separate'>
            value={upload.mode}
            onChange={(v) => set('mode', v)}
            options={[
              { value: 'single', label: 'One PDF (all-in-one)' },
              { value: 'separate', label: 'Separate files' },
            ]}
          />
          {single && (
            <>
              <FileSlot
                title="All documents in one PDF"
                sub="Payslips + bank statements + CTOS / CCRIS together, in any order. Up to 30 pages are read (if longer, the first and last 15)."
                files={upload.combined}
                multiple
                onAdd={(f) => set('combined', [...upload.combined, ...f])}
                onRemove={(i) => set('combined', upload.combined.filter((_, j) => j !== i))}
              />
              <p className="text-xs text-slate-500">No CTOS in the file? The AI will treat commitments as unknown; switch to Separate files to enter them manually.</p>
            </>
          )}
          {!single && <>
          <FileSlot
            title="1. Payslips — latest 3 months"
            sub="PDF or clear JPG/PNG photos"
            files={upload.payslips}
            multiple
            onAdd={(f) => set('payslips', [...upload.payslips, ...f])}
            onRemove={(i) => set('payslips', upload.payslips.filter((_, j) => j !== i))}
          />
          <FileSlot
            title={`2. Bank Statements — latest ${months} months`}
            sub={applicantType === 'self_employed' ? 'Self-employed: 6 months required. Only key pages are sent.' : 'Only the first 2 and last page of each are sent (max 12 pages).'}
            files={upload.bankStatements}
            multiple
            onAdd={(f) => set('bankStatements', [...upload.bankStatements, ...f])}
            onRemove={(i) => set('bankStatements', upload.bankStatements.filter((_, j) => j !== i))}
          />
          {!upload.noCtos && (
            <FileSlot
              title="3. CTOS / MyCTOS Credit Report"
              sub="PDF from ctoscredit.com.my"
              files={upload.ctos ? [upload.ctos] : []}
              multiple={false}
              onAdd={(f) => set('ctos', f[0] ?? null)}
              onRemove={() => set('ctos', null)}
            />
          )}
          <Toggle
            checked={upload.noCtos}
            onChange={(v) => set('noCtos', v)}
            label="I don't have my CTOS report"
            sub="Enter your existing monthly commitments instead"
          />
          {upload.noCtos && (
            <MoneyInput
              label="Existing Monthly Commitments"
              value={upload.manualCommitments}
              onChange={(v) => set('manualCommitments', v)}
              hint="Housing, car, personal loans, PTPTN + 5% of credit card outstanding"
            />
          )}
          </>}
        </div>
      </Card>

      {(status || optimized) && (
        <div className="flex items-center gap-2 rounded-2xl bg-white p-3 text-sm text-slate-700 ring-1 ring-slate-200">
          {busy ? <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> : <Zap className="h-4 w-4 text-emerald-600" />}
          <span>{status}</span>
        </div>
      )}
      {optimized && (
        <ul className="space-y-1 text-xs text-slate-500">
          {optimized.map((d, i) => (
            <li key={i}>✓ {d.label}{d.pages ? ` — ${d.pages} page(s)` : ''}</li>
          ))}
        </ul>
      )}
      {error && (
        <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">
          {error}
          <button type="button" onClick={onOpenSettings} className="mt-1 block font-semibold underline">Open Settings</button>
        </div>
      )}

      <div className="flex gap-3">
        <button type="button" onClick={onBack} className="rounded-2xl bg-white px-5 py-3.5 font-semibold text-slate-700 ring-1 ring-slate-300">
          Back
        </button>
        <button
          type="button"
          disabled={!canAnalyze || busy}
          onClick={analyze}
          className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-600 px-4 py-3.5 font-semibold text-white disabled:bg-slate-300"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {busy ? 'Analyzing…' : 'Optimize & Analyze'}
        </button>
      </div>
      {!canAnalyze && <p className="text-center text-xs text-slate-500">Upload your PDF (or payslips / bank statements and a CTOS report, or tick the toggle).</p>}
    </div>
  );
}

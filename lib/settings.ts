'use client';
/**
 * Shared settings for every copy of WJ Loan Screening.
 *
 * The standalone app (mohdridzuan87.github.io/wj-loan-screening/) and the SA Hub copy
 * (mohdridzuan87.github.io/sa-hub/loan-screening/) are served from the same origin, so
 * they read and write the same localStorage key. A change in one is picked up by the other
 * instantly (the `storage` event fires in every other open tab/app on that device).
 */
import { useCallback, useEffect, useState } from 'react';
import type { Tenure } from '@/types/financial';
import { DEFAULT_ENGINE, type EngineConfig } from './scoringEngine';

export const SETTINGS_KEY = 'wj-loan-screening:settings';

export interface AppSettings {
  defaultInterestRate: number; // flat % p.a.
  defaultTenure: Tenure;
  defaultDownPct: number; // % of vehicle price
  bankDsrLimit: number; // %
  ezBeliReductionPct: number; // %
  selfEmployedRecognitionPct: number; // %
  variableIncomeRecognitionPct: number; // %
  analyzeUrl: string; // Cloudflare Worker endpoint for AI document reading
  accessCode: string; // Shared code the Worker checks before calling Claude
  advisorName: string; // Shown on the poster
  advisorPhone: string;
  updatedAt: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  defaultInterestRate: 2.5,
  defaultTenure: 9,
  defaultDownPct: 10,
  bankDsrLimit: DEFAULT_ENGINE.bankDsrLimit,
  ezBeliReductionPct: DEFAULT_ENGINE.ezBeliReduction * 100,
  selfEmployedRecognitionPct: DEFAULT_ENGINE.selfEmployedRecognition * 100,
  variableIncomeRecognitionPct: DEFAULT_ENGINE.variableIncomeRecognition * 100,
  analyzeUrl:
    process.env.NEXT_PUBLIC_ANALYZE_URL || 'https://wj-loan-screening.mohdridzuanjasni.workers.dev/analyze',
  accessCode: '',
  advisorName: '',
  advisorPhone: '',
  updatedAt: 0,
};

export function readSettings(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function engineConfig(s: AppSettings): EngineConfig {
  return {
    bankDsrLimit: s.bankDsrLimit,
    ezBeliReduction: s.ezBeliReductionPct / 100,
    selfEmployedRecognition: s.selfEmployedRecognitionPct / 100,
    variableIncomeRecognition: s.variableIncomeRecognitionPct / 100,
  };
}

/** React hook: settings + setter, kept in sync across tabs and app copies. */
export function useSettings(): [AppSettings, (patch: Partial<AppSettings>) => void, () => void] {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    setSettings(readSettings());
    const onStorage = (e: StorageEvent) => {
      if (e.key === SETTINGS_KEY) setSettings(readSettings());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const update = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch, updatedAt: patch.updatedAt ?? Date.now() };
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    const next = { ...DEFAULT_SETTINGS, accessCode: readSettings().accessCode, updatedAt: Date.now() };
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    setSettings(next);
  }, []);

  return [settings, update, reset];
}

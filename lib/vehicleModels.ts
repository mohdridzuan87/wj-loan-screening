'use client';
/**
 * Toyota model / variant list for the vehicle picker.
 *
 * Source of truth is the Toyota Loan Calculator's prices.json on GitHub Pages
 * (updated automatically from toyota.com.my). The app fetches it live on every open, caches the last good copy
 * in localStorage, and falls back to the bundled snapshot below when offline.
 * OTR price incl. SST, excl. insurance, Individual Private, Peninsular Malaysia.
 */
import { useEffect, useState } from 'react';

export const PRICES_URL = 'https://mohdridzuan87.github.io/toyota-loan-calculator/prices.json';
const CACHE_KEY = 'wj-loan-screening:prices';

export interface Variant {
  name: string; // full grade name, e.g. "Corolla Cross HEV"
  price: number;
}
export interface ModelGroup {
  model: string; // e.g. "Corolla Cross"
  variants: Variant[];
}
export interface PriceList {
  byGrade: Record<string, number>;
  updatedAt: string;
  source: 'live' | 'cache' | 'bundled';
}

/** Snapshot taken 2026-12-12 from the loan calculator. Used only when live data and cache are both unavailable. */
const BUNDLED: Record<string, number> = {
  'Vios 1.5E AT': 90600, 'Vios 1.5G AT': 96600, 'Vios 1.5 HEV AT': 103900, 'Vios 1.5 HEV GR Sport': 109900,
  'Yaris 1.5E AT': 90400, 'Yaris 1.5G AT': 96400,
  'Yaris Cross 1.5S': 99900, 'Yaris Cross 1.5S HEV': 109900,
  'Corolla 1.8G': 144800, 'Corolla GR Sport': 149800,
  'Corolla Cross 1.8V AT': 133800, 'Corolla Cross HEV': 140800, 'Corolla Cross HEV GR Sport': 148800,
  'Camry 2.5V AT': 221800, 'Camry 2.5 HEV': 248800,
  'Harrier 2.5 HEV': 289000,
  'Veloz 1.5 AT': 95000,
  'Innova Zenix 2.0V': 165000, 'Innova Zenix 2.0 HEV': 202000,
  'Fortuner 2.4 AT 4WD': 195880, 'Fortuner 2.7 SRZ AT 4WD': 202880, 'Fortuner 2.8 VRZ AT 4WD': 241880,
  'Hilux Single Cab 2.4 MT 4WD': 104880, 'Hilux Double Cab 2.4E MT 4WD': 117880, 'Hilux Double Cab 2.4E AT 4WD': 119880,
  'Hilux Double Cab 2.4V AT 4WD': 149580, 'Hilux Double Cab 2.8 Rogue AT 4WD': 163080, 'Hilux GR Sport 2.8 AT 4WD': 173280,
  'Alphard 2.4T Executive Lounge': 548000, 'Vellfire 2.5': 448000, 'Vellfire 2.5 HEV Executive Lounge': 549900,
  'Hiace Panel Van 3.0 Turbo Diesel': 127800, 'Hiace SLWB 2.8 Turbo Diesel': 172000,
};

// Longest first so "Corolla Cross" wins over "Corolla".
const MODEL_PREFIXES = ['Corolla Cross', 'Yaris Cross', 'Innova Zenix', 'Corolla', 'Yaris', 'Vios', 'Camry', 'Harrier', 'Fortuner', 'Hilux', 'Veloz', 'Vellfire', 'Alphard', 'Hiace'];

export function modelOf(grade: string): string {
  return MODEL_PREFIXES.find((p) => grade === p || grade.startsWith(p + ' ')) ?? grade.split(' ')[0];
}

export function groupModels(byGrade: Record<string, number>): ModelGroup[] {
  const map = new Map<string, Variant[]>();
  for (const [name, price] of Object.entries(byGrade)) {
    if (!(price > 0)) continue;
    const m = modelOf(name);
    map.set(m, [...(map.get(m) ?? []), { name, price }]);
  }
  const order = (m: string) => {
    const i = MODEL_PREFIXES.indexOf(m);
    return i < 0 ? 99 : i;
  };
  return [...map.entries()]
    .map(([model, variants]) => ({ model, variants: variants.sort((a, b) => a.price - b.price) }))
    .sort((a, b) => a.variants[0].price - b.variants[0].price || order(a.model) - order(b.model));
}

function readCache(): PriceList | null {
  try {
    const c = JSON.parse(window.localStorage.getItem(CACHE_KEY) ?? 'null');
    return c?.byGrade ? { byGrade: c.byGrade, updatedAt: c.updatedAt ?? '', source: 'cache' } : null;
  } catch {
    return null;
  }
}

/** Loads the price list: bundled/cache immediately, then upgrades to live data when it arrives. */
export function usePriceList(): PriceList {
  const [list, setList] = useState<PriceList>({ byGrade: BUNDLED, updatedAt: '2026-12-12', source: 'bundled' });

  useEffect(() => {
    const cached = readCache();
    if (cached) setList(cached);
    let alive = true;
    fetch(PRICES_URL, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => {
        if (!alive || !j?.byGrade || !Object.keys(j.byGrade).length) return;
        const next: PriceList = { byGrade: j.byGrade, updatedAt: j.updatedAt ?? '', source: 'live' };
        setList(next);
        try {
          window.localStorage.setItem(CACHE_KEY, JSON.stringify({ byGrade: j.byGrade, updatedAt: j.updatedAt }));
        } catch {
          /* storage full: ignore */
        }
      })
      .catch(() => {
        /* offline: keep cache/bundled */
      });
    return () => {
      alive = false;
    };
  }, []);

  return list;
}

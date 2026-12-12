'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Cloud, CloudOff, Loader2 } from 'lucide-react';
import type { AppSettings } from '@/lib/settings';
import { connectedEmail, knownEmail, signOutGoogle, syncSettings, type SyncedSettings } from '@/lib/googleSync';

/** Google Drive sync of the shared settings. Auto-syncs while the Google sign-in (1 hour) is still valid. */
export function GoogleSyncCard({
  settings,
  onChange,
}: {
  settings: AppSettings;
  onChange: (patch: Partial<AppSettings>) => void;
}) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const syncedAt = useRef(0); // updatedAt value known to match Drive

  const run = useCallback(
    async (interactive: boolean) => {
      setBusy(true);
      setErr(null);
      try {
        const r = await syncSettings(
          settingsRef.current,
          (remote: SyncedSettings) => {
            syncedAt.current = remote.updatedAt;
            onChange({ ...remote, updatedAt: remote.updatedAt });
          },
          interactive,
        );
        if (r === 'pushed') syncedAt.current = settingsRef.current.updatedAt;
        setEmail(connectedEmail());
        setMsg(r === 'pulled' ? 'Settings updated from Google.' : r === 'pushed' ? 'Settings saved to Google.' : 'Already up to date.');
      } catch (e) {
        const m = e instanceof Error ? e.message : 'Sync failed';
        if (m === 'SIGN_IN_NEEDED') setMsg(knownEmail() ? 'Google sign-in expired. Tap Sync now.' : null);
        else setErr(m);
        setEmail(connectedEmail());
      } finally {
        setBusy(false);
      }
    },
    [onChange],
  );

  // Open: if the sign-in is still valid, sync silently.
  useEffect(() => {
    setEmail(connectedEmail());
    if (connectedEmail()) void run(false);
  }, [run]);

  // Edit while connected: push after a short pause.
  useEffect(() => {
    if (!email || settings.updatedAt <= syncedAt.current) return;
    const t = setTimeout(() => void run(false), 1500);
    return () => clearTimeout(t);
  }, [settings.updatedAt, email, run]);

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 p-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
        {email ? <Cloud className="h-4 w-4 text-emerald-600" /> : <CloudOff className="h-4 w-4 text-slate-400" />}
        Google sync
      </p>
      <p className="text-xs text-slate-500">
        Saves these settings (not the access code, never customer documents) to your Google Drive so every phone and laptop uses the same ones.
      </p>
      {email && <p className="text-xs text-emerald-700">Connected as {email}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(true)}
          className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white disabled:bg-slate-300"
        >
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {email ? 'Sync now' : 'Connect Google'}
        </button>
        {email && (
          <button
            type="button"
            onClick={() => {
              signOutGoogle();
              setEmail('');
              setMsg('Disconnected on this device.');
            }}
            className="rounded-lg bg-white px-3 py-2 text-xs font-semibold text-slate-700 ring-1 ring-slate-300"
          >
            Disconnect
          </button>
        )}
      </div>
      {msg && <p className="text-xs text-slate-600">{msg}</p>}
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  );
}

'use client';
/**
 * Google sync for the shared settings (same Google client and "SA Hub Data" Drive folder as SA Hub).
 *
 * Scope is drive.file: the app only sees files it created itself. One small JSON file,
 * "WJ Loan Screening Settings", holds the defaults, thresholds and advisor profile so they follow Wan to any
 * phone or laptop. The Worker access code stays on the device. Customer documents and results are never synced.
 *
 * Newest change wins (settings.updatedAt). The sign-in token lasts one hour; after that tap "Sync now" again.
 */
import type { AppSettings } from './settings';

const CLIENT_ID = '257910466877-hrdm7uu70uskqnamkk3232gbefpvi92m.apps.googleusercontent.com'; // public, same as SA Hub
const SCOPE = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email';
const FILE_NAME = 'WJ Loan Screening Settings';
const FOLDER_NAME = 'SA Hub Data';
// sha256("sa-hub:" + email in lower case), same allow-list as SA Hub (owner first).
const ALLOWED = ['54d70a69b774ce2d5252a1048a0d2402bf5aa69823a179bb36f8946c0d7dded5'];
const API = 'https://www.googleapis.com/drive/v3/files';
const UP = 'https://www.googleapis.com/upload/drive/v3/files';
const TK = 'wj-loan-screening:google';

export type SyncedSettings = Omit<AppSettings, 'accessCode'>;
export type SyncResult = 'pulled' | 'pushed' | 'same';

interface Stored {
  token: string;
  expiry: number;
  email: string;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (c: {
            client_id: string;
            scope: string;
            callback: (r: { access_token?: string; expires_in?: number; error?: string }) => void;
            error_callback?: (e: { type?: string }) => void;
          }) => { requestAccessToken: (o?: { prompt?: string; hint?: string }) => void };
        };
      };
    };
  }
}

function stored(): Stored | null {
  try {
    const s = JSON.parse(window.localStorage.getItem(TK) ?? 'null') as Stored | null;
    return s?.token ? s : null;
  } catch {
    return null;
  }
}
const save = (s: Stored | null) => {
  if (s) window.localStorage.setItem(TK, JSON.stringify(s));
  else window.localStorage.removeItem(TK);
};

export const connectedEmail = (): string => {
  const s = stored();
  return s && Date.now() < s.expiry - 60_000 ? s.email : '';
};
export const knownEmail = (): string => stored()?.email ?? '';
export const signOutGoogle = () => save(null);

function loadGis(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve();
    const existing = document.querySelector('script[data-gis]');
    const s = existing ?? Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', async: true });
    if (!existing) {
      s.setAttribute('data-gis', '1');
      document.head.appendChild(s);
    }
    s.addEventListener('load', () => resolve());
    s.addEventListener('error', () => reject(new Error('Google sign-in could not load (offline?)')));
    let n = 0;
    const t = setInterval(() => {
      if (window.google?.accounts?.oauth2) {
        clearInterval(t);
        resolve();
      } else if (++n > 100) {
        clearInterval(t);
        reject(new Error('Google sign-in could not load'));
      }
    }, 100);
  });
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Returns a valid access token, opening the Google window only when `interactive` is true. */
async function getToken(interactive: boolean): Promise<string> {
  const cur = stored();
  if (cur && Date.now() < cur.expiry - 60_000) return cur.token;
  if (!interactive) throw new Error('SIGN_IN_NEEDED');
  await loadGis();
  const token = await new Promise<{ token: string; expiry: number }>((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error(r.error ?? 'Google sign-in failed'));
        resolve({ token: r.access_token, expiry: Date.now() + (r.expires_in ?? 3600) * 1000 });
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'Sign-in window closed' : e.type ?? 'Sign-in failed')),
    });
    client.requestAccessToken(cur?.email ? { prompt: '', hint: cur.email } : { prompt: 'select_account' });
  });
  const me = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${token.token}` } })
    .then((r) => r.json())
    .catch(() => ({}));
  const email = String(me.email ?? '').toLowerCase();
  if (!email || !ALLOWED.includes(await sha256Hex(`sa-hub:${email}`))) {
    save(null);
    throw new Error('This Google account is not allowed to use WJ Loan Screening sync.');
  }
  save({ ...token, email });
  return token.token;
}

async function api(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  if (r.status === 401) {
    save(null);
    throw new Error('SIGN_IN_NEEDED');
  }
  if (!r.ok) throw new Error(`Google Drive error ${r.status}`);
  return r;
}

const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

async function folderId(token: string): Promise<string | undefined> {
  const qs = encodeURIComponent(`name='${q(FOLDER_NAME)}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const j = await api(`${API}?q=${qs}&spaces=drive&fields=files(id)&orderBy=createdTime&pageSize=5`, token).then((r) => r.json());
  if (j.files?.[0]) return j.files[0].id as string;
  const f = await api(`${API}?fields=id`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
  }).then((r) => r.json());
  return f.id as string;
}

async function findFile(token: string): Promise<string | null> {
  const qs = encodeURIComponent(`name='${q(FILE_NAME)}' and trashed=false`);
  const j = await api(`${API}?q=${qs}&spaces=drive&fields=files(id)&orderBy=modifiedTime desc&pageSize=1`, token).then((r) => r.json());
  return j.files?.[0]?.id ?? null;
}

async function createFile(token: string, data: unknown): Promise<void> {
  const parents = await folderId(token).then((f) => (f ? [f] : undefined), () => undefined);
  const meta = { name: FILE_NAME, mimeType: 'application/json', description: 'WJ Loan Screening shared settings', parents };
  const b = `wjls${Math.random().toString(36).slice(2)}`;
  const body =
    `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${b}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(data)}\r\n--${b}--`;
  await api(`${UP}?uploadType=multipart&fields=id`, token, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body });
}

const strip = (s: AppSettings): SyncedSettings => {
  const { accessCode: _omit, ...rest } = s;
  void _omit;
  return rest;
};

/**
 * Two-way sync of the settings file. `interactive` = the user tapped a button (may open the Google window).
 * `apply` is called with the remote settings when Drive has a newer copy.
 */
export async function syncSettings(
  local: AppSettings,
  apply: (remote: SyncedSettings) => void,
  interactive: boolean,
): Promise<SyncResult> {
  const token = await getToken(interactive);
  const id = await findFile(token);
  if (!id) {
    await createFile(token, strip(local));
    return 'pushed';
  }
  const remote = (await api(`${API}/${id}?alt=media`, token).then((r) => r.json()).catch(() => null)) as SyncedSettings | null;
  const rAt = remote?.updatedAt ?? 0;
  if (remote && rAt > local.updatedAt) {
    apply(remote);
    return 'pulled';
  }
  if (local.updatedAt > rAt) {
    await api(`${UP}/${id}?uploadType=media&fields=id`, token, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(strip(local)),
    });
    return 'pushed';
  }
  return 'same';
}

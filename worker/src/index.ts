import { handleAnalyze, type Env } from './analyze';

/** Constant-time string compare so the access code can't be guessed by timing. */
function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function cors(origin: string | null, env: Env): Record<string, string> {
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim());
  const ok = origin && allowed.includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : allowed[0] ?? '',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Access-Code',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('Origin');
    const headers = cors(origin, env);
    const url = new URL(req.url);

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (url.pathname === '/health') return Response.json({ ok: true, configured: Boolean(env.ANTHROPIC_API_KEY && env.APP_ACCESS_CODE) }, { headers });
    if (url.pathname !== '/analyze' || req.method !== 'POST') return new Response('Not found', { status: 404, headers });

    if (!env.APP_ACCESS_CODE || !env.ANTHROPIC_API_KEY) {
      return Response.json({ error: 'Analyzer is not configured yet (missing secrets).' }, { status: 503, headers });
    }
    if (!safeEqual(req.headers.get('X-Access-Code') ?? '', env.APP_ACCESS_CODE)) {
      return Response.json({ error: 'Wrong access code. Check Settings.' }, { status: 401, headers });
    }

    const res = await handleAnalyze(req, env);
    const out = new Headers(res.headers);
    for (const [k, v] of Object.entries(headers)) out.set(k, v);
    return new Response(res.body, { status: res.status, headers: out });
  },
};

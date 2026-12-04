import { seal, unseal } from './auth.mjs';
import { AUDREY_LOGO_DATA_URI } from './logo-data.mjs';

const guid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const headers = {
  'Cache-Control': 'no-store',
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; frame-ancestors 'none'",
  'Referrer-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff'
};
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function supabaseAuthConfig(env = process.env) {
  const url = (env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = env.SUPABASE_AUTH_KEY || '';
  const secret = env.AUTH_SESSION_SECRET || '';
  const origin = env.AUTH_ORIGIN || '';
  const loginMethod = env.AUTH_LOGIN_METHOD || 'otp';
  const allowed = (env.AUTH_ALLOWED_USER_IDS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  const admins = (env.AUTH_ADMIN_USER_IDS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  let parsedOrigin;
  try { parsedOrigin = new URL(origin); } catch { throw Error('AUTH_NOT_CONFIGURED'); }
  if (!/^https:\/\/[^/]+$/.test(url) || !key || key === env.SUPABASE_SERVICE_ROLE_KEY || key.startsWith('sb_secret_') || secret.length < 43 || !['otp','password'].includes(loginMethod) ||
      parsedOrigin.pathname !== '/' || parsedOrigin.search || parsedOrigin.hash || parsedOrigin.username || parsedOrigin.password ||
      !(parsedOrigin.protocol === 'https:' || (parsedOrigin.protocol === 'http:' && ['localhost','127.0.0.1'].includes(parsedOrigin.hostname) && env.VERCEL !== '1')) ||
      !allowed.length || allowed.some(id => !guid.test(id)) || admins.some(id => !guid.test(id) || !allowed.includes(id)) ||
      new Set(allowed).size !== allowed.length || new Set(admins).size !== admins.length) throw Error('AUTH_NOT_CONFIGURED');
  return { url, key, secret, origin: parsedOrigin.origin, secure: parsedOrigin.protocol === 'https:', allowed, admins, loginMethod };
}

function cookie(value, config, age) {
  return `omniknow_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${config.secure ? '; Secure' : ''}`;
}

export function supabaseSession(request, config) {
  const matches = (request.headers.get('cookie') || '').split(';').map(x => x.trim()).filter(x => x.startsWith('omniknow_session='));
  if (matches.length !== 1) return null;
  const value = unseal(matches[0].slice('omniknow_session='.length), config);
  if (value?.type !== 'supabase' || !config.allowed.includes(value.uid)) return null;
  return { userId: value.uid, role: config.admins.includes(value.uid) ? 'admin' : 'user' };
}

export function supabaseLoginPage(message = '', config = {loginMethod:'otp'}) {
  const form = config.loginMethod === 'password'
    ? '<form method="post" action="/auth/password"><label for="email">Email terdaftar</label><input id="email" name="email" type="email" autocomplete="email" required maxlength="254"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="256"><button type="submit">Masuk</button></form>'
    : '<form method="post" action="/auth/request"><label for="email">Email yang sudah diundang</label><input id="email" name="email" type="email" autocomplete="email" required maxlength="254"><button type="submit">Kirim kode login</button></form><form method="post" action="/auth/verify"><label for="verify-email">Email</label><input id="verify-email" name="email" type="email" autocomplete="email" required maxlength="254"><label for="token">Kode dari email</label><input id="token" name="token" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,8}" required maxlength="8"><button type="submit">Masuk</button></form>';
  return `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="icon" type="image/png" href="${AUDREY_LOGO_DATA_URI}"><title>AUDREY · Login</title><style>body{font:16px system-ui;background:#fff5f7;color:#252b3b;min-height:95vh;display:grid;place-items:center;margin:0}main{background:white;border:1px solid #f5dce3;border-top:5px solid #ed1639;border-radius:18px;padding:32px;max-width:430px;margin:20px;box-sizing:border-box;width:100%}.brand{display:flex;align-items:center;gap:12px;margin-bottom:8px}.brand img{width:46px;height:46px;object-fit:contain}h1{color:#9e0b28;margin:0;font-size:26px;letter-spacing:-.01em}h2{margin:10px 0 6px;font-size:18px}p{line-height:1.6}label{display:block;margin:14px 0 6px;font-weight:600}input,button{font:inherit;box-sizing:border-box;width:100%;padding:12px;border-radius:8px}input{border:1px solid #aab0ba}button{margin-top:14px;background:#e90032;color:white;border:0;cursor:pointer}.note{background:#f9edf0;padding:10px;border-radius:8px}small{display:block;margin-top:18px;color:#677085}</style><main><div class="brand"><img src="${AUDREY_LOGO_DATA_URI}" alt=""><div><h1>AUDREY</h1><div style="font-size:12px;color:#677085;font-weight:600">Training Intelligence</div></div></div><h2>Masuk dengan email</h2>${message ? `<p class="note" role="status">${escapeHtml(message)}</p>` : ''}${form}<small>Hanya akun yang diizinkan pengelola yang dapat masuk.</small></main></html>`;
}

export async function supabaseAuthRoute(request, path, config, fetcher = fetch) {
  const requestOrigin = new URL(request.url).origin;
  if (path === '/auth/login' && request.method === 'GET') return new Response(supabaseLoginPage('', config), { headers });
  if (path === '/auth/session' && request.method === 'GET') {
    const current = supabaseSession(request, config);
    return Response.json({ authenticated: Boolean(current), role: current?.role || null }, { headers: { 'Cache-Control': 'no-store' } });
  }
  if (path === '/auth/logout' && request.method === 'POST') {
    if (request.headers.get('origin') !== requestOrigin) return new Response('Forbidden', { status: 403, headers });
    return new Response(null, { status: 303, headers: { ...headers, Location: '/auth/login', 'Set-Cookie': cookie('', config, 0) } });
  }
  if (!['/auth/request', '/auth/verify', '/auth/password'].includes(path) || request.method !== 'POST') return null;
  if ((config.loginMethod === 'password') !== (path === '/auth/password')) return new Response('Not found', { status: 404, headers });
  if (request.headers.get('origin') !== requestOrigin) return new Response('Forbidden', { status: 403, headers });
  let email, token, password;
  try {
    const data = await request.formData();
    email = String(data.get('email') || '').trim().toLowerCase();
    token = String(data.get('token') || '').trim();
    password = String(data.get('password') || '');
  } catch { return new Response(supabaseLoginPage('Formulir tidak valid.', config), { status: 400, headers }); }
  if (email.length > 254 || !emailPattern.test(email)) return new Response(supabaseLoginPage('Alamat email tidak valid.', config), { status: 400, headers });
  const apiHeaders = { apikey: config.key, 'Content-Type': 'application/json' };
  if (path === '/auth/password' && (!password || password.length > 256)) return new Response(supabaseLoginPage('Password tidak valid.', config), { status: 400, headers });
  if (path === '/auth/request') {
    try {
      await fetcher(config.url + '/auth/v1/otp', { method: 'POST', headers: apiHeaders, body: JSON.stringify({ email, create_user: false }), signal: AbortSignal.timeout(10000) });
    } catch { /* Keep the response identical for unknown and unavailable accounts. */ }
    return new Response(supabaseLoginPage('Jika email sudah diizinkan, kode login akan dikirim. Periksa kotak masuk Anda.', config), { headers });
  }
  if (path === '/auth/verify' && !/^\d{6,8}$/.test(token)) return new Response(supabaseLoginPage('Kode login tidak valid.', config), { status: 400, headers });
  try {
    const endpoint = path === '/auth/password' ? '/auth/v1/token?grant_type=password' : '/auth/v1/verify';
    const payload = path === '/auth/password' ? {email, password} : {email, token, type:'email'};
    const response = await fetcher(config.url + endpoint, { method: 'POST', headers: apiHeaders, body: JSON.stringify(payload), signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw Error('LOGIN_FAILED');
    const data = await response.json();
    const uid = String(data.user?.id || '').toLowerCase();
    if (!guid.test(uid) || !config.allowed.includes(uid) || String(data.user?.email || '').toLowerCase() !== email) throw Error('ACCESS_DENIED');
    const expires = Math.floor(Date.now() / 1000) + 3600;
    return new Response(null, { status: 303, headers: { ...headers, Location: '/', 'Set-Cookie': cookie(seal({ type: 'supabase', uid, exp: expires }, config), config, 3600) } });
  } catch {
    return new Response(supabaseLoginPage(config.loginMethod === 'password' ? 'Email atau password salah, atau akun belum memiliki akses.' : 'Kode salah, kedaluwarsa, atau akun belum memiliki akses.', config), { status: 403, headers });
  }
}

import { seal, unseal } from './auth.mjs';
import { LUNA_LOGO_DATA_URI } from './logo-data.mjs';
import { LOGIN_STYLE } from './login-style.mjs';

const guid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const headers = {
  'Cache-Control': 'no-store',
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data: 'self'; form-action 'self'; frame-ancestors 'none'",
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
  const userAccess = env.AUTH_USER_ACCESS || 'allowlist';
  const allowed = (env.AUTH_ALLOWED_USER_IDS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  const admins = (env.AUTH_ADMIN_USER_IDS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  let parsedOrigin;
  try { parsedOrigin = new URL(origin); } catch { throw Error('AUTH_NOT_CONFIGURED'); }
  if (!/^https:\/\/[^/]+$/.test(url) || !key || key === env.SUPABASE_SERVICE_ROLE_KEY || key.startsWith('sb_secret_') || secret.length < 43 || !['otp','password'].includes(loginMethod) ||
      parsedOrigin.pathname !== '/' || parsedOrigin.search || parsedOrigin.hash || parsedOrigin.username || parsedOrigin.password ||
      !(parsedOrigin.protocol === 'https:' || (parsedOrigin.protocol === 'http:' && ['localhost','127.0.0.1'].includes(parsedOrigin.hostname) && env.VERCEL !== '1')) ||
      !['allowlist','all_authenticated'].includes(userAccess) || (userAccess === 'allowlist' && !allowed.length) ||
      allowed.some(id => !guid.test(id)) || admins.some(id => !guid.test(id) || (userAccess === 'allowlist' && !allowed.includes(id))) ||
      new Set(allowed).size !== allowed.length || new Set(admins).size !== admins.length) throw Error('AUTH_NOT_CONFIGURED');
  return { url, key, secret, origin: parsedOrigin.origin, secure: parsedOrigin.protocol === 'https:', allowed, admins, loginMethod, userAccess };
}

function userAllowed(uid, config) {
  return config.userAccess === 'all_authenticated' || config.allowed.includes(uid);
}

function cookie(value, config, age) {
  return `omniknow_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${config.secure ? '; Secure' : ''}`;
}

export function supabaseSession(request, config) {
  const matches = (request.headers.get('cookie') || '').split(';').map(x => x.trim()).filter(x => x.startsWith('omniknow_session='));
  if (matches.length !== 1) return null;
  const value = unseal(matches[0].slice('omniknow_session='.length), config);
  if (value?.type !== 'supabase' || !userAllowed(value.uid, config)) return null;
  return { userId: value.uid, role: config.admins.includes(value.uid) ? 'admin' : 'user' };
}

export function supabaseLoginPage(message = '', config = {loginMethod:'otp'}) {
  const form = config.loginMethod === 'password'
    ? '<form method="post" action="/auth/password"><label for="email">Email terdaftar</label><input id="email" name="email" type="email" autocomplete="email" required maxlength="254"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="256"><button type="submit">Masuk</button></form>'
    : '<form method="post" action="/auth/request"><label for="email">Email yang sudah diundang</label><input id="email" name="email" type="email" autocomplete="email" required maxlength="254"><button type="submit">Kirim kode login</button></form><form method="post" action="/auth/verify"><label for="verify-email">Email</label><input id="verify-email" name="email" type="email" autocomplete="email" required maxlength="254"><label for="token">Kode dari email</label><input id="token" name="token" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,8}" required maxlength="8"><button type="submit">Masuk</button></form>';
  return `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="icon" type="image/png" href="${LUNA_LOGO_DATA_URI}"><title>LUNA · Login</title><style>${LOGIN_STYLE}</style><main><div class="brand"><img src="${LUNA_LOGO_DATA_URI}" alt=""><div><h1>LUNA</h1><div style="font-size:12px;color:#677085;font-weight:600">Training Intelligence</div></div></div><h2>Masuk dengan email</h2>${message ? `<p class="note" role="status">${escapeHtml(message)}</p>` : ''}${form}<small>Hanya akun yang diizinkan pengelola yang dapat masuk.</small></main></html>`;
}

function accountPage(title, form, message = '') {
  return `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="icon" type="image/png" href="${LUNA_LOGO_DATA_URI}"><title>LUNA · ${escapeHtml(title)}</title><style>${LOGIN_STYLE}</style><main><div class="brand"><img src="${LUNA_LOGO_DATA_URI}" alt=""><div><h1>LUNA</h1><div style="font-size:12px;color:#677085;font-weight:600">Training Intelligence</div></div></div><h2>${escapeHtml(title)}</h2>${message ? `<p class="note" role="status">${escapeHtml(message)}</p>` : ''}${form}<p><a href="/auth/login">Kembali ke login</a></p></main></html>`;
}

const changeForm = '<form method="post" action="/auth/change-password"><label for="email">Email akun</label><input id="email" name="email" type="email" autocomplete="email" required maxlength="254"><label for="current">Password sekarang</label><input id="current" name="current" type="password" autocomplete="current-password" required maxlength="256"><label for="next">Password baru (minimal 12 karakter)</label><input id="next" name="next" type="password" autocomplete="new-password" required minlength="12" maxlength="256"><label for="confirm">Ulangi password baru</label><input id="confirm" name="confirm" type="password" autocomplete="new-password" required minlength="12" maxlength="256"><button type="submit">Simpan password baru</button></form>';

function validNewPassword(next, confirm) {
  return next.length >= 12 && next.length <= 256 && next === confirm;
}

export async function supabaseAuthRoute(request, path, config, fetcher = fetch) {
  const requestOrigin = new URL(request.url).origin;
  if (path === '/auth/login' && request.method === 'GET') return new Response(supabaseLoginPage('', config), { headers });
  if (config.loginMethod === 'password' && request.method === 'GET') {
    if (path === '/auth/change-password') return supabaseSession(request, config)
      ? new Response(accountPage('Ganti password', changeForm), { headers })
      : new Response(null, { status: 303, headers: { ...headers, Location: '/auth/login' } });
  }
  if (path === '/auth/session' && request.method === 'GET') {
    const current = supabaseSession(request, config);
    return Response.json({ authenticated: Boolean(current), role: current?.role || null }, { headers: { 'Cache-Control': 'no-store' } });
  }
  if (path === '/auth/logout' && request.method === 'POST') {
    if (request.headers.get('origin') !== requestOrigin) return new Response('Forbidden', { status: 403, headers });
    return new Response(null, { status: 303, headers: { ...headers, Location: '/auth/login', 'Set-Cookie': cookie('', config, 0) } });
  }
  if (config.loginMethod === 'password' && path === '/auth/change-password' && request.method === 'POST') {
    if (request.headers.get('origin') !== requestOrigin) return new Response('Forbidden', { status: 403, headers });
    const currentSession = supabaseSession(request, config);
    if (!currentSession) return new Response(null, { status: 303, headers: { ...headers, Location: '/auth/login' } });
    const page = message => new Response(accountPage('Ganti password', changeForm, message), { status: 400, headers });
    let data;
    try { data = await request.formData(); } catch { return page('Formulir tidak valid.'); }
    const email = String(data.get('email') || '').trim().toLowerCase();
    if (email.length > 254 || !emailPattern.test(email)) return page('Alamat email tidak valid.');
    const apiHeaders = { apikey: config.key, 'Content-Type': 'application/json' };
    const next = String(data.get('next') || '');
    const confirm = String(data.get('confirm') || '');
    if (!validNewPassword(next, confirm)) return page('Password baru harus sama, minimal 12 dan maksimal 256 karakter.');
    const current = String(data.get('current') || '');
    if (!current || current.length > 256 || current === next) return page('Password sekarang tidak valid atau sama dengan password baru.');
    try {
      const verified = await fetcher(config.url + '/auth/v1/token?grant_type=password', { method: 'POST', headers: apiHeaders, body: JSON.stringify({ email, password: current }), signal: AbortSignal.timeout(10000) });
      if (!verified.ok) throw Error('VERIFY_FAILED');
      const verifiedData = await verified.json();
      const uid = String(verifiedData.user?.id || '').toLowerCase();
      const accessToken = verifiedData.access_token;
      if (!guid.test(uid) || !userAllowed(uid, config) || uid !== currentSession.userId || String(verifiedData.user?.email || '').toLowerCase() !== email || typeof accessToken !== 'string' || !accessToken) throw Error('ACCESS_DENIED');
      const updated = await fetcher(config.url + '/auth/v1/user', { method: 'PUT', headers: { ...apiHeaders, Authorization: `Bearer ${accessToken}` }, body: JSON.stringify({ password: next }), signal: AbortSignal.timeout(10000) });
      if (!updated.ok) throw Error('UPDATE_FAILED');
      return new Response(accountPage('Password diperbarui', '<p>Password berhasil diperbarui. Silakan masuk kembali dengan password baru.</p>'), { headers: { ...headers, 'Set-Cookie': cookie('', config, 0) } });
    } catch {
      return new Response(accountPage('Ganti password', changeForm, 'Gagal mengganti password. Periksa password sekarang dan aturan password baru.'), { status: 403, headers });
    }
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
    if (!guid.test(uid) || !userAllowed(uid, config) || String(data.user?.email || '').toLowerCase() !== email) throw Error('ACCESS_DENIED');
    const expires = Math.floor(Date.now() / 1000) + 3600;
    return new Response(null, { status: 303, headers: { ...headers, Location: '/', 'Set-Cookie': cookie(seal({ type: 'supabase', uid, exp: expires }, config), config, 3600) } });
  } catch {
    return new Response(supabaseLoginPage(config.loginMethod === 'password' ? 'Email atau password salah, atau akun belum memiliki akses.' : 'Kode salah, kedaluwarsa, atau akun belum memiliki akses.', config), { status: 403, headers });
  }
}

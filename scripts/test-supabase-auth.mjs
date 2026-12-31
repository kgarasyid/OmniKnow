import assert from 'node:assert/strict';
import { gateway } from '../server/gateway.mjs';
import { supabaseAuthConfig, supabaseSession } from '../server/supabase-auth.mjs';
import { seal } from '../server/auth.mjs';
import { gatewayOrigin } from '../api/gateway.js';

const previous = { ...process.env };
const origin = 'https://preview.example.test';
const user = '11111111-1111-4111-8111-111111111111';
const admin = '22222222-2222-4222-8222-222222222222';
const outsider = '33333333-3333-4333-8333-333333333333';
const env = {
  AUTH_MODE: 'supabase', AUTH_ORIGIN: origin,
  SUPABASE_URL: 'https://fictional.supabase.test', SUPABASE_AUTH_KEY: 'sb_publishable_fictional',
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fictional', AUTH_SESSION_SECRET: 'fictional-session-secret-'.repeat(3),
  AUTH_ALLOWED_USER_IDS: `${user},${admin}`, AUTH_ADMIN_USER_IDS: admin
};
const request = (path, { method = 'GET', cookie = '', body = null, urlOrigin = origin, requestOrigin = urlOrigin } = {}) =>
  new Request(urlOrigin + path, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { Origin: requestOrigin, 'Content-Type': 'application/x-www-form-urlencoded' } : {}) }, ...(body ? { body: new URLSearchParams(body) } : {}) });

try {
  Object.assign(process.env, env);
  assert.throws(() => supabaseAuthConfig({ ...env, AUTH_ADMIN_USER_IDS: outsider }));
  assert.throws(() => supabaseAuthConfig({ ...env, SUPABASE_AUTH_KEY: env.SUPABASE_SERVICE_ROLE_KEY }));
  assert.throws(() => supabaseAuthConfig({ ...env, AUTH_SESSION_SECRET: 'short' }));
  assert.throws(() => supabaseAuthConfig({ ...env, AUTH_LOGIN_METHOD: 'unknown' }));
  assert.throws(() => supabaseAuthConfig({ ...env, AUTH_USER_ACCESS: 'unknown' }));
  assert.throws(() => supabaseAuthConfig({ ...env, AUTH_ALLOWED_USER_IDS: '' }));
  const automaticConfig = supabaseAuthConfig({ ...env, AUTH_USER_ACCESS: 'all_authenticated', AUTH_ALLOWED_USER_IDS: '' });
  assert.equal(automaticConfig.userAccess, 'all_authenticated');
  const userOnlyConfig = supabaseAuthConfig({ ...env, AUTH_ADMIN_USER_IDS: '' });
  assert.deepEqual(userOnlyConfig.admins, []);

  for (const path of ['/', '/dashboard-insights.js', '/api/local-ask-summary', '/cms', '/api/cms/status']) {
    const result = await gateway(request(path), { fetcher: () => { throw Error('Anonymous request reached data'); } });
    assert.equal(result.status, 401, path);
  }
  const anonMap = await gateway(request('/local-grapari-map?view=national&month=2026-10'));
  assert.equal(anonMap.status, 401);
  assert.equal(anonMap.headers.get('x-frame-options'), 'DENY');
  assert.match(anonMap.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
  const login = await gateway(request('/auth/login'));
  assert.equal(login.status, 200);
  assert.equal(login.headers.get('referrer-policy'), 'same-origin');
  assert.match(await login.text(), /Kirim kode login/);
  assert.equal((await gateway(request('/'))).headers.get('referrer-policy'), 'same-origin');

  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    if (url.endsWith('/otp')) return Response.json({});
    if (url.endsWith('/verify')) return Response.json({ user: { id: user, email: 'user@example.test' } });
    throw Error('Unexpected request');
  };
  const sent = await gateway(request('/auth/request', { method: 'POST', body: { email: 'user@example.test' } }), { fetcher });
  assert.equal(sent.status, 200);
  assert.deepEqual(calls[0].body, { email: 'user@example.test', create_user: false });
  assert.equal((await gateway(request('/auth/request', { method: 'POST', body: { email: 'user@example.test' }, requestOrigin: 'https://other.example.test' }), { fetcher })).status, 403);

  const verified = await gateway(request('/auth/verify', { method: 'POST', body: { email: 'user@example.test', token: '123456' } }), { fetcher });
  assert.equal(verified.status, 303);
  assert.deepEqual(calls[1].body, { email: 'user@example.test', token: '123456', type: 'email' });
  const setCookie = verified.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly; SameSite=Lax/);
  assert.match(setCookie, /; Secure/);
  const userCookie = setCookie.split(';')[0];
  assert.equal(supabaseSession(request('/', { cookie: userCookie }), supabaseAuthConfig()).role, 'user');
  assert.equal(supabaseSession(request('/', { cookie: userCookie }), supabaseAuthConfig()).email, 'user@example.test');
  assert.equal(supabaseSession(request('/', { cookie: userCookie }), userOnlyConfig).role, 'user');
  const authedRoot = await gateway(request('/', { cookie: userCookie }), { root: new URL('../', import.meta.url) });
  assert.equal(authedRoot.status, 200);
  assert.equal(authedRoot.headers.get('referrer-policy'), 'same-origin');
  const authedRootHtml = await authedRoot.text();
  assert.match(authedRootHtml, /<meta name="audrey-auth" content="1">/);
  assert.doesNotMatch(authedRootHtml, /bottom:12px;right:14px/);
  const authedMap = await gateway(request('/local-grapari-map?view=national&month=2026-10', { cookie: userCookie }), { root: new URL('../', import.meta.url) });
  assert.equal(authedMap.status, 200);
  assert.doesNotMatch(await authedMap.text(), /Keluar akun/);
  for (const path of ['/cms', '/cms.html', '/api/cms/status', '/api/cms/rows?table=ask_employees']) {
    assert.equal((await gateway(request(path, { cookie: userCookie }), { fetcher: () => { throw Error('User reached CMS'); } })).status, 403, path);
  }
  assert.equal((await gateway(request('/auth/logout', { method: 'POST', cookie: userCookie, body: {}, requestOrigin: 'https://other.example.test' }))).status, 403);
  const loggedOut = await gateway(request('/auth/logout', { method: 'POST', cookie: userCookie, body: {} }));
  assert.equal(loggedOut.status, 303);
  assert.match(loggedOut.headers.get('set-cookie'), /Max-Age=0/);

  const adminFetcher = async url => url.endsWith('/verify') ? Response.json({ user: { id: admin, email: 'admin@example.test' } }) : Response.json({});
  const adminVerified = await gateway(request('/auth/verify', { method: 'POST', body: { email: 'admin@example.test', token: '654321' } }), { fetcher: adminFetcher });
  const adminCookie = adminVerified.headers.get('set-cookie').split(';')[0];
  assert.equal(supabaseSession(request('/', { cookie: adminCookie }), supabaseAuthConfig()).role, 'admin');
  assert.equal((await gateway(request('/cms', { cookie: adminCookie }), { root: new URL('../', import.meta.url) })).status, 200);
  assert.equal((await (await gateway(request('/auth/session', { cookie: adminCookie }))).json()).role, 'admin');

  const deniedFetcher = async url => url.endsWith('/verify') ? Response.json({ user: { id: outsider, email: 'outsider@example.test' } }) : Response.json({});
  const denied = await gateway(request('/auth/verify', { method: 'POST', body: { email: 'outsider@example.test', token: '123456' } }), { fetcher: deniedFetcher });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('set-cookie'), null);
  process.env.AUTH_USER_ACCESS = 'all_authenticated';
  process.env.AUTH_ALLOWED_USER_IDS = '';
  assert.equal((await gateway(request('/'))).status, 401);
  const automatic = await gateway(request('/auth/verify', { method: 'POST', body: { email: 'outsider@example.test', token: '123456' } }), { fetcher: deniedFetcher });
  assert.equal(automatic.status, 303);
  const automaticCookie = automatic.headers.get('set-cookie').split(';')[0];
  assert.equal(supabaseSession(request('/', { cookie: automaticCookie }), supabaseAuthConfig()).role, 'user');
  assert.equal(supabaseSession(request('/', { cookie: automaticCookie }), automaticConfig).role, 'user');
  assert.equal((await gateway(request('/cms', { cookie: automaticCookie }))).status, 403);
  delete process.env.AUTH_USER_ACCESS;
  process.env.AUTH_ALLOWED_USER_IDS = env.AUTH_ALLOWED_USER_IDS;
  process.env.AUTH_ADMIN_USER_IDS = user;
  assert.equal(supabaseSession(request('/', { cookie: userCookie }), supabaseAuthConfig()).role, 'admin');
  process.env.AUTH_ADMIN_USER_IDS = admin;
  process.env.AUTH_ALLOWED_USER_IDS = admin;
  assert.equal(supabaseSession(request('/', { cookie: userCookie }), supabaseAuthConfig()), null);
  process.env.AUTH_ALLOWED_USER_IDS = env.AUTH_ALLOWED_USER_IDS;
  process.env.AUTH_LOGIN_METHOD = 'password';
  process.env.VERCEL = '1';
  assert.equal(gatewayOrigin({host:'omniknow-new-preview.vercel.app',origin}, origin), origin);
  assert.equal(gatewayOrigin({host:'omniknow-new-preview.vercel.app',origin:'https://omniknow-new-preview.vercel.app'}, origin), 'https://omniknow-new-preview.vercel.app');
  assert.equal(gatewayOrigin({host:'omniknow-new-preview.vercel.app',origin:'https://other.example.test'}, origin), origin);
  delete process.env.VERCEL;
  const passwordLogin = await gateway(request('/auth/login'));
  assert.doesNotMatch(await passwordLogin.text(), /Lupa password\?/);
  assert.equal((await gateway(request('/auth/forgot'))).status, 404);
  assert.equal((await gateway(request('/auth/reset-password'))).status, 404);
  assert.equal((await gateway(request('/auth/forgot', {method:'POST',body:{email:'user@example.test'}}))).status, 405);
  assert.equal((await gateway(request('/auth/change-password'))).status, 303);
  const legacyCookie = `omniknow_session=${seal({type:'supabase',uid:user,exp:Math.floor(Date.now()/1000)+3600},supabaseAuthConfig())}`;
  assert.equal((await gateway(request('/auth/change-password', {cookie:legacyCookie}))).status, 303);
  const changePage = await gateway(request('/auth/change-password', {cookie:userCookie}));
  assert.equal(changePage.status, 200);
  const changeHtml = await changePage.text();
  assert.match(changeHtml, /Password sekarang/);
  assert.doesNotMatch(changeHtml, /Email akun|name="email"/);
  assert.match(await (await gateway(request('/', {cookie:userCookie}), {root:new URL('../',import.meta.url)})).text(), /audrey-password-auth/);
  const changeBody = {current:'fictional-old-password',next:'fictional-new-password',confirm:'fictional-new-password'};
  let updateCalls = [];
  const updateFetcher = async (url, options) => {
    updateCalls.push({url,method:options.method,body:JSON.parse(options.body),authorization:options.headers.Authorization});
    return url.endsWith('/user') ? Response.json({}) : Response.json({user:{id:user,email:'user@example.test'},access_token:'fictional-access-token'});
  };
  assert.equal((await gateway(request('/auth/change-password',{method:'POST',body:changeBody}),{fetcher:updateFetcher})).status,303);
  assert.equal((await gateway(request('/auth/change-password',{method:'POST',body:changeBody,cookie:userCookie,requestOrigin:'https://other.example.test'}),{fetcher:updateFetcher})).status,403);
  assert.equal((await gateway(request('/auth/change-password',{method:'POST',body:{...changeBody,confirm:'mismatch'},cookie:userCookie}),{fetcher:updateFetcher})).status,400);
  assert.equal(updateCalls.length,0);
  const changed = await gateway(request('/auth/change-password',{method:'POST',body:{...changeBody,email:'outsider@example.test'},cookie:userCookie}),{fetcher:updateFetcher});
  assert.equal(changed.status,200);
  assert.match(changed.headers.get('set-cookie'),/Max-Age=0/);
  assert.deepEqual(updateCalls.map(x=>x.method),['POST','PUT']);
  assert.match(updateCalls[0].url,/\/auth\/v1\/token\?grant_type=password$/);
  assert.deepEqual(updateCalls[0].body,{email:'user@example.test',password:changeBody.current});
  assert.equal(updateCalls[1].authorization,'Bearer fictional-access-token');
  assert.deepEqual(updateCalls[1].body,{password:changeBody.next});
  updateCalls=[];
  assert.equal((await gateway(request('/auth/change-password',{method:'POST',body:changeBody,cookie:userCookie}),{fetcher:async (url,options)=>url.endsWith('/user')?Response.json({}):Response.json({user:{id:admin,email:'user@example.test'},access_token:'other'})})).status,403);
  assert.equal((await gateway(request('/auth/request', { method: 'POST', body: { email: 'user@example.test' } }))).status, 404);
  let passwordCall;
  const passwordFetcher = async (url, options) => {
    passwordCall = {url, body: JSON.parse(options.body)};
    return Response.json({user:{id:user,email:'user@example.test'}});
  };
  const passwordResult = await gateway(request('/auth/password', {method:'POST',body:{email:'user@example.test',password:'fictional-test-password'}}), {fetcher:passwordFetcher});
  assert.equal(passwordResult.status, 303);
  assert.match(passwordCall.url, /\/auth\/v1\/token\?grant_type=password$/);
  assert.deepEqual(passwordCall.body, {email:'user@example.test',password:'fictional-test-password'});
  assert.equal(supabaseSession(request('/', {cookie:passwordResult.headers.get('set-cookie').split(';')[0]}), supabaseAuthConfig()).role, 'user');
  assert.equal((await gateway(request('/auth/password', {method:'POST',body:{email:'user@example.test',password:'fictional-test-password'},requestOrigin:'null'}), {fetcher:passwordFetcher})).status, 403);
  const deploymentOrigin = 'https://omniknow-new-preview.vercel.app';
  const deploymentLogin = await gateway(request('/auth/password', {method:'POST',urlOrigin:deploymentOrigin,body:{email:'user@example.test',password:'fictional-test-password'}}), {fetcher:passwordFetcher});
  assert.equal(deploymentLogin.status, 303);
  assert.equal((await gateway(request('/auth/password', {method:'POST',urlOrigin:deploymentOrigin,requestOrigin:origin,body:{email:'user@example.test',password:'fictional-test-password'}}), {fetcher:passwordFetcher})).status, 403);
  assert.equal((await gateway(request('/auth/password', {method:'POST',body:{email:'user@example.test',password:'fictional-test-password'},requestOrigin:'https://other.example.test'}), {fetcher:passwordFetcher})).status, 403);
  const badPassword = await gateway(request('/auth/password', {method:'POST',body:{email:'user@example.test',password:'wrong-password'}}), {fetcher:async()=>new Response(null,{status:400})});
  assert.equal(badPassword.status, 403);
  assert.equal(badPassword.headers.get('set-cookie'), null);
  const outsiderPassword = await gateway(request('/auth/password', {method:'POST',body:{email:'outsider@example.test',password:'fictional-test-password'}}), {fetcher:async()=>Response.json({user:{id:outsider,email:'outsider@example.test'}})});
  assert.equal(outsiderPassword.status, 403);
  process.env.AUTH_USER_ACCESS = 'all_authenticated';
  process.env.AUTH_ALLOWED_USER_IDS = '';
  const automaticPassword = await gateway(request('/auth/password', {method:'POST',body:{email:'outsider@example.test',password:'fictional-test-password'}}), {fetcher:async()=>Response.json({user:{id:outsider,email:'outsider@example.test'}})});
  assert.equal(automaticPassword.status, 303);
  assert.equal(supabaseSession(request('/', {cookie:automaticPassword.headers.get('set-cookie').split(';')[0]}), supabaseAuthConfig()).role, 'user');
  assert.equal((await gateway(request('/auth/password', {method:'POST',body:{email:'outsider@example.test',password:'wrong-password'}}), {fetcher:async()=>new Response(null,{status:400})})).status, 403);
  process.env.SUPABASE_AUTH_KEY = '';
  assert.equal((await gateway(request('/'))).status, 503);
} finally {
  for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key];
  Object.assign(process.env, previous);
}

console.log('PASS: Supabase email OTP and password login, CSRF, session cookie, user/admin roles and CMS/API access checks.');

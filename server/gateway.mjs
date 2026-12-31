import {readFile} from 'node:fs/promises';
import {createHash,timingSafeEqual} from 'node:crypto';
import {authConfig,authRoute,session,loginPage} from './auth.mjs';
import {supabaseAuthConfig,supabaseAuthRoute,supabaseSession,supabaseLoginPage} from './supabase-auth.mjs';
import {reportData} from './report-data.mjs';
import {handleSurveyRequest} from '../api/survey-feed.js';
import {trainingResults} from './training-results.mjs';
import {handleCmsRequest} from './cms.mjs';
import {askMonthlyConfirmationRoute} from './ask-confirmations.mjs';
import {askAuditHistoryRoute} from './ask-review-context.mjs';
import {askWebCaseDecisionRoute,askWebTransferRecordsRoute,askWebLocationCasesRoute,askWebExcelSyncExportRoute} from './ask-web-decisions.mjs';
const assets={'/local-grapari-map':'grapari-map.html','/cms':'cms.html','/':'index.html','/index.html':'index.html',...Object.fromEntries(['logo/luna-logo.png','logo/luna-avatar-chatbot.png','logo/luna-wordmark.svg','logo/luna-wordmark-light.svg','training-results.html','cms.html','cms.js','cms.css','help.html','help.js','dashboard-hard-skill.js','dashboard-workspace.js','dashboard-workspace.css','dashboard-insights.js','dashboard-period.js','dashboard-downloads.js','survey-monitor.js','survey-feed-template.gs','manrope.woff2','manrope-OFL.txt'].map(f=>['/'+f,f]))};
function cmsBasicAuthorized(request,password){
 const header=request.headers.get('authorization')||'';
 if(!header.startsWith('Basic ')||header.length>512)return false;
 let credentials;
 try{credentials=Buffer.from(header.slice(6),'base64').toString('utf8')}catch{return false}
 const split=credentials.indexOf(':');
 if(split<0||credentials.slice(0,split)!=='admin')return false;
 const actual=createHash('sha256').update(credentials.slice(split+1)).digest();
 const expected=createHash('sha256').update(password).digest();
 return timingSafeEqual(actual,expected);
}
export async function gateway(request,{root=new URL('../dist/',import.meta.url),fetcher=fetch}={}){
 const path=new URL(request.url).pathname,base={'Cache-Control':'no-store','Referrer-Policy':process.env.AUTH_MODE==='supabase'?'same-origin':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':path==='/local-grapari-map'||path==='/help.html'?'SAMEORIGIN':'DENY'};
 const loginHeaders={...base,'Content-Type':'text/html; charset=utf-8','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src data: 'self'; form-action 'self'; frame-ancestors 'none'"};
 const requireMicrosoft=process.env.AUTH_MODE==='microsoft';
 const requireSupabase=process.env.AUTH_MODE==='supabase';
 if(process.env.AUTH_MODE&&!requireMicrosoft&&!requireSupabase)return new Response('Authentication mode is invalid',{status:503,headers:base});
 if(path==='/login-illustration.jpg'||path==='/login-illustration-hd.png'){
  if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers:base});
  try{const image=await readFile(new URL(path.slice(1),root));return new Response(request.method==='HEAD'?null:image,{headers:{...base,'Content-Type':path.endsWith('.png')?'image/png':'image/jpeg','Cache-Control':'public, max-age=3600'}})}
  catch{return new Response('Application unavailable',{status:503,headers:base})}
 }
 let c;if(requireMicrosoft){try{c=authConfig()}catch{return new Response(loginPage('Login belum dikonfigurasi. Pengelola perlu menyiapkan Microsoft Entra dan dua Object ID pengguna sebelum aplikasi dapat dibuka.'),{status:503,headers:loginHeaders})}}
 if(requireSupabase){try{c=supabaseAuthConfig()}catch{return new Response(supabaseLoginPage('Login belum dikonfigurasi.'),{status:503,headers:loginHeaders})}}
 if(!['GET','HEAD'].includes(request.method)&&path!=='/auth/logout'&&!(requireSupabase&&['/auth/request','/auth/verify','/auth/password','/auth/change-password'].includes(path))&&path!=='/api/survey-feed'&&!path.startsWith('/api/cms/')&&!['/api/local-ask-monthly-decisions','/api/local-ask-transfer-confirmations','/api/local-ask-location-confirmations'].includes(path))return new Response('Method not allowed',{status:405,headers:base});
 if(!requireMicrosoft&&!requireSupabase&&path.startsWith('/auth/'))return new Response(null,{status:302,headers:{...base,Location:'/'}});
 if(requireMicrosoft&&path.startsWith('/auth/')){if(path!=='/auth/logout'&&!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});const r=await authRoute(request,path,c,fetcher);if(r)return r}
 if(requireSupabase&&path.startsWith('/auth/')){const r=await supabaseAuthRoute(request,path,c,fetcher);if(r)return r;return new Response('Not found',{status:404,headers:base})}
 const microsoftSession=requireMicrosoft?session(request,c):null;
 if(requireMicrosoft&&!microsoftSession)return path.startsWith('/api/')?Response.json({error:'Authentication required'},{status:401,headers:base}):new Response(loginPage(),{status:401,headers:loginHeaders});
 const sbSession=requireSupabase?supabaseSession(request,c):null;
 if(requireSupabase&&!sbSession)return path.startsWith('/api/')?Response.json({error:'Authentication required'},{status:401,headers:base}):new Response(supabaseLoginPage('',c),{status:401,headers:loginHeaders});
 const cmsRoute=path==='/cms'||path==='/cms.html'||path.startsWith('/api/cms/');
 if(cmsRoute&&requireSupabase&&sbSession.role!=='admin')return new Response('Admin access required',{status:403,headers:base});
 if(cmsRoute&&!requireMicrosoft&&!requireSupabase&&path!=='/api/cms/status'){
  const password=process.env.CMS_ADMIN_PASSWORD||'';
  if(password.length<24)return new Response('CMS access is not configured',{status:503,headers:base});
  if(!cmsBasicAuthorized(request,password))return new Response('CMS authentication required',{status:401,headers:{...base,'WWW-Authenticate':'Basic realm="LUNA CMS", charset="UTF-8"'}});
 }
 if(path.startsWith('/api/cms/')&&!['GET','HEAD'].includes(request.method)){
  if(request.headers.get('x-omniknow-cms')!=='1')return new Response('CMS request header required',{status:403,headers:base});
  const origin=request.headers.get('origin');
  if(origin&&origin!==new URL(request.url).origin)return new Response('Cross-origin CMS request denied',{status:403,headers:base});
 }
 if(path==='/api/training-results')return trainingResults(request,{fetcher});
 if(path==='/api/local-ask-monthly-decisions')return askMonthlyConfirmationRoute(request,{session:microsoftSession||sbSession,fetcher});
 if(path==='/api/local-ask-job-audit')return askAuditHistoryRoute(request,{session:microsoftSession||sbSession,fetcher});
 if(path==='/api/local-ask-transfer-confirmations')return request.method==='POST'
  ?askWebCaseDecisionRoute(request,'job',{session:microsoftSession||sbSession,fetcher})
  :askWebTransferRecordsRoute(request,{session:microsoftSession||sbSession,fetcher});
 if(path==='/api/local-ask-location-confirmations')return askWebCaseDecisionRoute(request,'location',{session:microsoftSession||sbSession,fetcher});
 if(path==='/api/local-ask-review-cases')return askWebLocationCasesRoute(request,{session:microsoftSession||sbSession,fetcher});
 if(path==='/api/local-ask-excel-sync-export')return askWebExcelSyncExportRoute(request,{session:microsoftSession||sbSession,fetcher});
 if(path.startsWith('/api/cms/'))return handleCmsRequest(request,{fetcher});
 const report=await reportData(request);if(report)return report;
 if(path==='/api/survey-feed')return request.method==='POST'?handleSurveyRequest(request,fetcher):new Response('Method not allowed',{status:405});
 if(!assets[path])return new Response('Not found',{status:404,headers:base});
 if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
 try{let body=await readFile(new URL(assets[path],root));const type=path.endsWith('.woff2')?'font/woff2':path.endsWith('.png')?'image/png':path.endsWith('.svg')?'image/svg+xml':path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':/\.(gs|txt)$/.test(path)?'text/plain':'text/html';
 if((requireMicrosoft||requireSupabase)&&type==='text/html'){let html=body.toString().replaceAll('Demo Admin',requireSupabase?(sbSession.role==='admin'?'Admin':'User'):'Pengguna terautentikasi');if(path==='/'||path==='/index.html')html=html.replace('</head>',`<meta name="audrey-auth" content="1">${requireSupabase&&c.loginMethod==='password'?'<meta name="audrey-password-auth" content="1">':''}</head>`);else if(path!=='/local-grapari-map')html=html.replace('<body>',`<body><div style="position:fixed;top:12px;right:16px;z-index:9999;display:flex;gap:8px">${requireSupabase&&c.loginMethod==='password'?'<a href="/auth/change-password" style="padding:7px 12px;background:white;color:#c90032;border:1px solid #dfcbd1;border-radius:8px;font-weight:600">Ganti password</a>':''}<form method="post" action="/auth/logout"><button style="padding:7px 12px;background:white;color:#c90032;border:1px solid #dfcbd1;border-radius:8px;font-weight:600;cursor:pointer">Keluar akun</button></form></div>`);body=Buffer.from(html)}
 const staticAsset=/\.(?:js|css|svg|png|woff2)$/.test(path);
 return new Response(request.method==='HEAD'?null:body,{headers:{...base,'Cache-Control':staticAsset?'private, max-age=300':base['Cache-Control'],'Content-Type':(type==='font/woff2'||type==='image/png')?type:type+'; charset=utf-8'}})
 }catch{return new Response('Application unavailable',{status:503,headers:base})}
}

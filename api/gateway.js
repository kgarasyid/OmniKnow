import {gateway} from '../server/gateway.mjs';
export function gatewayOrigin(headers, configuredOrigin=process.env.AUTH_ORIGIN||'http://127.0.0.1:5173'){
 const configured=new URL(configuredOrigin);
 const submitted=String(headers.origin||'');
 if(submitted===configured.origin)return configured.origin;
 if(process.env.AUTH_MODE==='supabase'&&process.env.VERCEL==='1'){
  try{
   const candidate=new URL(submitted);
   const hosts=[headers.host,headers['x-forwarded-host'],process.env.VERCEL_URL].map(x=>String(x||'').toLowerCase());
   if(candidate.protocol==='https:'&&candidate.origin===submitted&&/^[a-z0-9-]+\.vercel\.app$/.test(candidate.hostname)&&hosts.includes(candidate.host))return candidate.origin;
  }catch{ /* Reject unrecognized origins in the route handler. */ }
 }
 return configured.origin;
}
export default async function handler(req,res){
 const url=new URL(req.url,'http://internal'),route=typeof req.query?.route==='string'?req.query.route:'';
 const target=new URL('/'+route.replace(/^\/+/,''),gatewayOrigin(req.headers));for(const [k,v] of url.searchParams)if(k!=='route')target.searchParams.append(k,v);
 let body='';if(!['GET','HEAD'].includes(req.method)){for await(const chunk of req){body+=chunk;if(body.length>4096){res.statusCode=413;return res.end('Too large')}}}
 const request=new Request(target,{method:req.method,headers:req.headers,...(body?{body}:{})}),response=await gateway(request);
 if(route==='auth/password'&&req.method==='POST'&&process.env.AUTH_MODE==='supabase'){
  const submitted=String(req.headers.origin||'');
  let submittedHost='[missing]';
  try{submittedHost=new URL(submitted).origin===submitted?new URL(submitted).host:'[invalid]'}catch{if(submitted)submittedHost='[invalid]'}
  const safeHost=value=>/^[a-z0-9.-]+(?::[0-9]+)?$/i.test(String(value||''))?String(value).slice(0,128):'[missing-or-invalid]';
  console.info('AUTH_PASSWORD_DIAG',JSON.stringify({status:response.status,originMatches:submitted===target.origin,submittedHost,targetHost:target.host,host:safeHost(req.headers.host),forwardedHost:safeHost(req.headers['x-forwarded-host'])}));
 }
 res.statusCode=response.status;for(const [k,v] of response.headers)if(k!=='set-cookie')res.setHeader(k,v);const cookies=response.headers.getSetCookie();if(cookies.length)res.setHeader('Set-Cookie',cookies);res.end(Buffer.from(await response.arrayBuffer()));
}

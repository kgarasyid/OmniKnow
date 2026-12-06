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
 const maxBytes=route.replace(/^\/+/,'').startsWith('api/cms/')?4*1024*1024:4096;
 const chunks=[];let total=0;if(!['GET','HEAD'].includes(req.method)){for await(const chunk of req){total+=chunk.length;if(total>maxBytes){res.statusCode=413;return res.end('Too large')}chunks.push(chunk)}}
 const body=chunks.length?Buffer.concat(chunks):undefined;
 const request=new Request(target,{method:req.method,headers:req.headers,...(body?{body}:{})}),response=await gateway(request);
 res.statusCode=response.status;for(const [k,v] of response.headers)if(k!=='set-cookie')res.setHeader(k,v);const cookies=response.headers.getSetCookie();if(cookies.length)res.setHeader('Set-Cookie',cookies);res.end(Buffer.from(await response.arrayBuffer()));
}

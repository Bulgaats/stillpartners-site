import {createHmac,timingSafeEqual} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';

export const HQ_WEBHOOK_HEADER='X-Stillpartners-HQ-Signature';

export function signHqWebhook(secret:string,body:string,unix=Math.floor(Date.now()/1000)){
 const v1=createHmac('sha256',secret).update(`${unix}.${body}`).digest('hex');
 return {header:`t=${unix},v1=${v1}`,unix,v1};
}

export function verifyHqWebhook(secret:string,body:string,header:string,now=Math.floor(Date.now()/1000),skew=300){
 const parts=Object.fromEntries(header.split(',').map(item=>{
  const [key,...rest]=item.split('=');
  return [key,rest.join('=')];
 }));
 const unix=Number(parts.t);
 const given=String(parts.v1??'');
 if(!Number.isInteger(unix)||Math.abs(now-unix)>skew||!/^[a-f0-9]{64}$/.test(given))return false;
 const expected=createHmac('sha256',secret).update(`${unix}.${body}`).digest('hex');
 const a=Buffer.from(given,'utf8');
 const b=Buffer.from(expected,'utf8');
 return a.length===b.length&&timingSafeEqual(a,b);
}

function ipv4Private(ip:string){
 const parts=ip.split('.').map(Number);
 if(parts.length!==4||parts.some(n=>!Number.isInteger(n)))return true;
 const [a,b]=parts;
 return a===0||a===10||a===127||a>=224||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&b===168)||(a===100&&b>=64&&b<=127);
}

function ipv6Private(ip:string){
 const value=ip.toLowerCase();
 return value==='::1'||value==='::'||value.startsWith('fc')||value.startsWith('fd')||value.startsWith('fe80')||value.startsWith('::ffff:127.')||value.startsWith('::ffff:10.')||value.startsWith('::ffff:192.168.');
}

export function addressIsPublic(ip:string){
 const kind=isIP(ip);
 if(kind===4)return !ipv4Private(ip);
 if(kind===6)return !ipv6Private(ip);
 return false;
}

export async function assertSafeHqWebhookUrl(raw:string){
 let url:URL;
 try{url=new URL(raw);}
 catch{throw new Error('Webhook URL is invalid.');}
 if(url.protocol!=='https:')throw new Error('Webhook URL must use https.');
 if(url.username||url.password)throw new Error('Webhook URL must not include credentials.');
 if(url.port&&url.port!=='443')throw new Error('Webhook URL must use the default https port.');
 const host=url.hostname.replace(/^\[|\]$/g,'');
 if(!host||host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local'))throw new Error('Webhook URL host is not allowed.');
 if(isIP(host)){
  if(!addressIsPublic(host))throw new Error('Webhook URL host is not allowed.');
  return url;
 }
 const resolved=await lookup(host,{all:true});
 if(!resolved.length||resolved.some(item=>!addressIsPublic(item.address)))throw new Error('Webhook URL host is not allowed.');
 return url;
}

export async function postHqWebhook(url:string,secret:string,event:{type:string;id:string}){
 const safe=await assertSafeHqWebhookUrl(url);
 const body=JSON.stringify({type:event.type,id:event.id});
 const signed=signHqWebhook(secret,body);
 const response=await fetch(safe,{
  method:'POST',
  headers:{'content-type':'application/json',[HQ_WEBHOOK_HEADER]:signed.header},
  body,
  redirect:'manual',
  signal:AbortSignal.timeout(5000)
 });
 if(response.status>=300&&response.status<400)throw new Error('Webhook redirect refused.');
 if(!response.ok)throw new Error('Webhook delivery failed.');
}

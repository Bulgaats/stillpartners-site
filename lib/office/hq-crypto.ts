import {createCipheriv,createDecipheriv,hkdfSync,randomBytes} from 'node:crypto';

const LABEL='stillpartners-hq-webhook-v1';

function hqKey(){
 const secret=process.env.SUPABASE_SERVICE_ROLE_KEY??'';
 if(secret.length<16)throw new Error('HQ webhook encryption needs the existing server credential.');
 return Buffer.from(hkdfSync('sha256',secret,'stillpartners-hq',LABEL,32));
}

export function sealHqSecret(value:string){
 const iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',hqKey(),iv);
 cipher.setAAD(Buffer.from('hq-webhook'));
 const bytes=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
 return [iv,cipher.getAuthTag(),bytes].map(part=>part.toString('base64url')).join('.');
}

export function unsealHqSecret(value:string){
 const [iv,tag,data]=value.split('.').map(part=>Buffer.from(part,'base64url'));
 const cipher=createDecipheriv('aes-256-gcm',hqKey(),iv);
 cipher.setAAD(Buffer.from('hq-webhook'));
 cipher.setAuthTag(tag);
 return Buffer.concat([cipher.update(data),cipher.final()]).toString('utf8');
}

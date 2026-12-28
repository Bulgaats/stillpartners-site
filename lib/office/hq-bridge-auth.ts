import {createHash,timingSafeEqual} from 'node:crypto';

export const HQ_PAIR_HASH=/^[a-f0-9]{64}$/;

export function hashHqToken(token:string){
 return createHash('sha256').update(token,'utf8').digest('hex');
}

export function hashesMatch(left:string,right:string){
 const a=Buffer.from(left,'utf8');
 const b=Buffer.from(right,'utf8');
 return a.length===b.length&&timingSafeEqual(a,b);
}

export function bearerToken(header:string|null){
 if(!header)return null;
 const match=header.match(/^Bearer\s+(\S+)$/i);
 return match?.[1]??null;
}

export function tokenMatchesHash(token:string,storedHash:string){
 if(!HQ_PAIR_HASH.test(storedHash))return false;
 return hashesMatch(hashHqToken(token),storedHash);
}

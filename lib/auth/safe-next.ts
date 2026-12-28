export function safeInternalPath(value:string|null|undefined,fallback:string){
 if(!value)return fallback;
 const trimmed=value.trim();
 if(!trimmed.startsWith('/')||trimmed.startsWith('//')||trimmed.includes('\\')||trimmed.includes('://'))return fallback;
 try{
  const url=new URL(trimmed,'https://stillpartners.invalid');
  if(url.origin!=='https://stillpartners.invalid')return fallback;
  if(!url.pathname.startsWith('/')||url.pathname.startsWith('//'))return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
 }catch{
  return fallback;
 }
}

export type HqStoredObject={path:string;body:string};
export type HqListedObject={path:string;updatedAt:string};

export class HqStorageError extends Error{
 constructor(message:string){
  super(message);
  this.name='HqStorageError';
 }
}

export type HqObjectStore={
 get(path:string):Promise<string|null>;
 put(path:string,body:string):Promise<void>;
 list(prefix:string):Promise<string[]>;
 listMeta(prefix:string):Promise<HqListedObject[]>;
};

export function createMemoryHqStore(initial:Record<string,string>={},failReads=false):HqObjectStore&{data:Map<string,string>;failReads:boolean}{
 const data=new Map(Object.entries(initial));
 const stamps=new Map<string,string>();
 let clock=Date.now();
 for(const path of data.keys())stamps.set(path,new Date(++clock).toISOString());
 const store={
  data,
  failReads,
  async get(path:string){
   if(store.failReads)throw new HqStorageError('HQ board could not be read.');
   return data.has(path)?data.get(path)!:null;
  },
  async put(path:string,body:string){
   data.set(path,body);
   clock=Math.max(clock+1,Date.now());
   stamps.set(path,new Date(clock).toISOString());
  },
  async list(prefix:string){
   return (await store.listMeta(prefix)).map(item=>item.path);
  },
  async listMeta(prefix:string){
   if(store.failReads)throw new HqStorageError('HQ board could not be read.');
   return [...data.keys()].filter(path=>path.startsWith(prefix)).map(path=>({path,updatedAt:stamps.get(path)??''}));
  }
 };
 return store;
}

export async function readJson<T>(store:HqObjectStore,path:string):Promise<T|null>{
 const raw=await store.get(path);
 if(raw==null)return null;
 try{return JSON.parse(raw) as T;}
 catch{throw new HqStorageError('HQ board file is unreadable.');}
}

export async function writeJson(store:HqObjectStore,path:string,value:unknown){
 await store.put(path,JSON.stringify(value));
}

function wait(ms:number){
 return new Promise(resolve=>setTimeout(resolve,ms));
}

export async function readJsonFresh<T>(store:HqObjectStore,path:string,expectedBody?:string,attempts=6):Promise<T|null>{
 let last:T|null=null;
 for(let i=0;i<attempts;i++){
  if(i)await wait(40*i);
  const raw=await store.get(path);
  if(raw==null){
   if(!expectedBody)return null;
   continue;
  }
  if(expectedBody&&raw===expectedBody)return JSON.parse(raw) as T;
  try{last=JSON.parse(raw) as T;}
  catch{
   if(i===attempts-1)throw new HqStorageError('HQ board file is unreadable.');
   continue;
  }
  if(!expectedBody)return last;
 }
 return last;
}

export async function updateJson<T extends {version:number}>(store:HqObjectStore,path:string,mutate:(current:T|null)=>T,attempts=4):Promise<T>{
 let lastBody='';
 for(let i=0;i<attempts;i++){
  const current=await readJsonFresh<T>(store,path);
  const next=mutate(current);
  const body=JSON.stringify(next);
  lastBody=body;
  await store.put(path,body);
  for(let read=0;read<6;read++){
   if(read)await wait(40*read);
   const raw=await store.get(path);
   if(raw===body)return next;
   if(!raw)continue;
   try{
    const saved=JSON.parse(raw) as T;
    if(saved.version>next.version)break;
    if(saved.version===next.version&&raw===body)return next;
    if(saved.version===next.version&&JSON.stringify(saved)===body)return saved;
    /* Older versions are treated as stale reads, not as a lost write. */
   }catch{/* retry a stale or partial read */}
  }
 }
 const confirmed=await store.get(path);
 if(confirmed===lastBody)return JSON.parse(confirmed) as T;
 throw new HqStorageError('HQ board update conflicted. Retry.');
}

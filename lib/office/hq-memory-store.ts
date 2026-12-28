export type HqStoredObject={path:string;body:string};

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
};

export function createMemoryHqStore(initial:Record<string,string>={},failReads=false):HqObjectStore&{data:Map<string,string>;failReads:boolean}{
 const data=new Map(Object.entries(initial));
 const store={
  data,
  failReads,
  async get(path:string){
   if(store.failReads)throw new HqStorageError('HQ board could not be read.');
   return data.has(path)?data.get(path)!:null;
  },
  async put(path:string,body:string){
   data.set(path,body);
  },
  async list(prefix:string){
   if(store.failReads)throw new HqStorageError('HQ board could not be read.');
   return [...data.keys()].filter(path=>path.startsWith(prefix));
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

export async function updateJson<T extends {version:number}>(store:HqObjectStore,path:string,mutate:(current:T|null)=>T,attempts=4):Promise<T>{
 for(let i=0;i<attempts;i++){
  const current=await readJson<T>(store,path);
  const next=mutate(current);
  const body=JSON.stringify(next);
  await store.put(path,body);
  for(let read=0;read<3;read++){
   const raw=await store.get(path);
   if(raw===body)return next;
   if(raw){
    try{
     const saved=JSON.parse(raw) as T;
     if(saved.version===next.version)return saved;
     if(saved.version>next.version)break;
    }catch{/* retry a stale or partial read */}
   }
  }
 }
 throw new HqStorageError('HQ board update conflicted. Retry.');
}

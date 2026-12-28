import 'server-only';
import {createServiceRoleSupabaseClient} from '@/lib/supabase/server';
import {emptyHqBoard,type HqAuditFinding,type HqBoard,type HqCommEntry,type HqHandoffRecord,type HqOwnerDecision,type HqOwnerTask,type HqPublishedWork} from './hq-board';
import {hqCapability} from './hq-capability';
import {emptyHqCostUsage,type HqCostUsage} from './hq-cost';
import {getPerthIsoDate} from '@/lib/operations/dates';
import {HqStorageError,createMemoryHqStore,readJson,updateJson,type HqObjectStore} from './hq-memory-store';
import {sealHqSecret,unsealHqSecret} from './hq-crypto';

const BUCKET='invoices';
const LIVE='office-internal/hq/live';
const LIMITS={tasks:80,work:80,decisions:40,comms:30,audit:40,handoffs:40} as const;

export type HqMeta={
 version:number;
 updatedAt:string;
 tokenHash:string|null;
 pairedAt:string|null;
 pairedBy:string|null;
 webhookUrl:string|null;
 webhookSecretSealed:string|null;
 usage:HqCostUsage;
};

type Versioned={version:number};

let testStore:HqObjectStore|null=null;

export function setHqStoreForTests(store:HqObjectStore|null){
 testStore=store;
}

function missingObject(message:string){
 return /not found|does not exist|No such file|404/i.test(message);
}

function supabaseStore():HqObjectStore{
 const db=createServiceRoleSupabaseClient();
 if(!db)throw new HqStorageError('HQ board storage needs the existing server credential.');
 return {
  async get(path){
   const {data,error}=await db.storage.from(BUCKET).download(path);
   if(error){
    if(missingObject(error.message))return null;
    throw new HqStorageError('HQ board could not be read.');
   }
   if(!data)return null;
   return await data.text();
  },
  async put(path,body){
   const {error}=await db.storage.from(BUCKET).upload(path,new Blob([body],{type:'application/json'}),{contentType:'application/json',upsert:true,cacheControl:'0'});
   if(error)throw new HqStorageError('HQ board could not be saved.');
  },
  async list(prefix){
   const folder=prefix.replace(/\/$/,'');
   const paths:string[]=[];
   for(let offset=0;offset<5000;offset+=1000){
    const {data,error}=await db.storage.from(BUCKET).list(folder,{limit:1000,offset,sortBy:{column:'updated_at',order:'desc'}});
    if(error){
     if(missingObject(error.message))return paths;
     throw new HqStorageError('HQ board could not be read.');
    }
    const page=(data??[]).filter(item=>item.name&&!item.name.endsWith('/')).map(item=>`${folder}/${item.name}`);
    paths.push(...page);
    if((data??[]).length<1000)break;
   }
   return paths;
  }
 };
}

export function hqObjectStore():HqObjectStore{
 if(testStore)return testStore;
 return supabaseStore();
}

function emptyMeta(now=new Date().toISOString()):HqMeta{
 return {version:1,updatedAt:now,tokenHash:null,pairedAt:null,pairedBy:null,webhookUrl:null,webhookSecretSealed:null,usage:emptyHqCostUsage(getPerthIsoDate())};
}

async function loadCollection<T extends Versioned&{id:string}>(store:HqObjectStore,folder:keyof typeof LIMITS):Promise<T[]>{
 const paths=(await store.list(`${LIVE}/${folder}`)).slice(0,LIMITS[folder]);
 const rows=await Promise.all(paths.map(path=>readJson<T>(store,path)));
 return rows.filter((row):row is NonNullable<typeof row>=>Boolean(row?.id)) as T[];
}

export async function loadHqMeta(store=hqObjectStore()):Promise<HqMeta>{
 return await readJson<HqMeta>(store,`${LIVE}/meta.json`)??emptyMeta();
}

export async function saveHqMeta(mutate:(current:HqMeta)=>HqMeta,store=hqObjectStore()){
 return updateJson<HqMeta>(store,`${LIVE}/meta.json`,current=>mutate(current??emptyMeta()));
}

export async function loadHqBoard():Promise<{board:HqBoard;storage:'stored'|'empty';note?:string}>{
 const store=hqObjectStore();
 const capability=hqCapability();
 const meta=await loadHqMeta(store);
 const usage=meta.usage?.day===getPerthIsoDate()?meta.usage:emptyHqCostUsage(getPerthIsoDate());
 const board=emptyHqBoard({...capability,usage});
 board.paired=Boolean(meta.tokenHash);
 const [tasks,work,decisions,comms,audit,handoffs]=await Promise.all([
  loadCollection<HqOwnerTask&Versioned>(store,'tasks'),
  loadCollection<HqPublishedWork&Versioned>(store,'work'),
  loadCollection<HqOwnerDecision&Versioned>(store,'decisions'),
  loadCollection<HqCommEntry&Versioned>(store,'comms'),
  loadCollection<HqAuditFinding&Versioned>(store,'audit'),
  loadCollection<HqHandoffRecord&Versioned>(store,'handoffs')
 ]);
 board.tasks=tasks.map(row=>{const {version, ...task}=row; void version; return {...task,ownerReply:task.ownerReply??null,requestId:task.requestId??null};}).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 board.work=work.map(row=>{const {version, ...item}=row; void version; return item;}).sort((a,b)=>b.at.localeCompare(a.at));
 board.decisions=decisions.map(row=>{const {version, ...item}=row; void version; return item;}).sort((a,b)=>b.requestedAt.localeCompare(a.requestedAt));
 board.comms=comms.map(row=>{const {version, ...item}=row; void version; return item;}).sort((a,b)=>b.at.localeCompare(a.at));
 board.audit=audit.map(row=>{const {version, ...item}=row; void version; return {...item,resolved:Boolean(item.resolved)};}).sort((a,b)=>b.at.localeCompare(a.at));
 board.handoffs=handoffs.map(row=>{const {version, ...item}=row; void version; return item;}).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 board.approvals=board.decisions;
 board.updatedAt=meta.updatedAt;
 const empty=!board.tasks.length&&!board.work.length&&!board.decisions.length&&!board.comms.length&&!board.audit.length;
 return {board,storage:empty?'empty':'stored'};
}

export async function saveHqItem<T extends {id:string}>(folder:string,item:T,store=hqObjectStore()){
 const path=`${LIVE}/${folder}/${item.id}.json`;
 return updateJson<T&Versioned>(store,path,current=>({...item,version:(current?.version??0)+1}));
}

export async function readHqItem<T>(folder:string,id:string,store=hqObjectStore()){
 return readJson<T&Versioned>(store,`${LIVE}/${folder}/${id}.json`);
}

export function webhookSecretFromMeta(meta:HqMeta){
 if(!meta.webhookSecretSealed)return null;
 try{return unsealHqSecret(meta.webhookSecretSealed);}
 catch{return null;}
}

export function sealWebhookSecret(secret:string){
 return sealHqSecret(secret);
}

export function hqSyntheticAllowed(env:NodeJS.ProcessEnv=process.env){
 return env.VERCEL_ENV!=='production'&&env.NODE_ENV!=='production';
}

export {createMemoryHqStore,HqStorageError};

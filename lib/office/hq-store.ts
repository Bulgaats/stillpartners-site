import 'server-only';
import {createServiceRoleSupabaseClient} from '@/lib/supabase/server';
import {emptyHqBoard,liveBoardFromLegacy,type HqAuditFinding,type HqBoard,type HqCommEntry,type HqHandoffRecord,type HqLegacyBoard,type HqOwnerDecision,type HqOwnerTask,type HqPublishedWork} from './hq-board';
import {hqCapability} from './hq-capability';
import {emptyHqCostUsage,type HqCostUsage} from './hq-cost';
import {getPerthIsoDate} from '@/lib/operations/dates';
import {HqStorageError,createMemoryHqStore,readJson,updateJson,writeJson,type HqObjectStore} from './hq-memory-store';
import {seal,unseal} from './cloud/crypto';

const BUCKET='invoices';
const LIVE='office-internal/hq/live';
const LEGACY='office-internal/hq/board.json';

export type HqMeta={
 version:number;
 updatedAt:string;
 tokenHash:string|null;
 pairedAt:string|null;
 pairedBy:string|null;
 webhookUrl:string|null;
 webhookSecretSealed:string|null;
 usage:HqCostUsage;
 migratedLegacy:boolean;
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
   const {error}=await db.storage.from(BUCKET).upload(path,new Blob([body],{type:'application/json'}),{contentType:'application/json',upsert:true});
   if(error)throw new HqStorageError('HQ board could not be saved.');
  },
  async list(prefix){
   const folder=prefix.replace(/\/$/,'');
   const {data,error}=await db.storage.from(BUCKET).list(folder,{limit:1000});
   if(error){
    if(missingObject(error.message))return [];
    throw new HqStorageError('HQ board could not be read.');
   }
   return (data??[]).filter(item=>item.name&&!item.name.endsWith('/')).map(item=>`${folder}/${item.name}`);
  }
 };
}

export function hqObjectStore():HqObjectStore{
 if(testStore)return testStore;
 return supabaseStore();
}

function emptyMeta(now=new Date().toISOString()):HqMeta{
 return {version:1,updatedAt:now,tokenHash:null,pairedAt:null,pairedBy:null,webhookUrl:null,webhookSecretSealed:null,usage:emptyHqCostUsage(getPerthIsoDate()),migratedLegacy:false};
}

async function loadCollection<T extends Versioned&{id:string}>(store:HqObjectStore,folder:string):Promise<T[]>{
 const paths=await store.list(`${LIVE}/${folder}`);
 const rows:T[]=[];
 for(const path of paths){
  const row=await readJson<T>(store,path);
  if(row?.id)rows.push(row);
 }
 return rows;
}

async function migrateLegacy(store:HqObjectStore,meta:HqMeta){
 if(meta.migratedLegacy)return meta;
 const legacy=await readJson<HqLegacyBoard>(store,LEGACY);
 const board=liveBoardFromLegacy(legacy,hqCapability());
 for(const task of board.tasks)await writeJson(store,`${LIVE}/tasks/${task.id}.json`,{...task,version:1});
 for(const decision of board.decisions)await writeJson(store,`${LIVE}/decisions/${decision.id}.json`,{...decision,version:1});
 return updateJson<HqMeta>(store,`${LIVE}/meta.json`,current=>({...(current??meta),version:(current?.version??meta.version)+1,updatedAt:new Date().toISOString(),migratedLegacy:true}));
}

export async function loadHqMeta(store=hqObjectStore()):Promise<HqMeta>{
 const existing=await readJson<HqMeta>(store,`${LIVE}/meta.json`);
 const meta=existing??emptyMeta();
 if(!existing)await writeJson(store,`${LIVE}/meta.json`,meta);
 return migrateLegacy(store,meta);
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
 board.tasks=(await loadCollection<HqOwnerTask&Versioned>(store,'tasks')).map(row=>{const {version, ...task}=row; void version; return task;}).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 board.work=(await loadCollection<HqPublishedWork&Versioned>(store,'work')).map(row=>{const {version, ...item}=row; void version; return item;}).sort((a,b)=>b.at.localeCompare(a.at));
 board.decisions=(await loadCollection<HqOwnerDecision&Versioned>(store,'decisions')).map(row=>{const {version, ...item}=row; void version; return item;}).sort((a,b)=>b.requestedAt.localeCompare(a.requestedAt));
 board.comms=(await loadCollection<HqCommEntry&Versioned>(store,'comms')).map(row=>{const {version, ...item}=row; void version; return item;}).sort((a,b)=>b.at.localeCompare(a.at));
 board.audit=(await loadCollection<HqAuditFinding&Versioned>(store,'audit')).map(row=>{const {version, ...item}=row; void version; return item;}).sort((a,b)=>b.at.localeCompare(a.at));
 board.handoffs=(await loadCollection<HqHandoffRecord&Versioned>(store,'handoffs')).map(row=>{const {version, ...item}=row; void version; return item;}).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 board.approvals=board.decisions;
 board.updatedAt=meta.updatedAt;
 const empty=!board.tasks.length&&!board.work.length&&!board.decisions.length&&!board.comms.length&&!board.audit.length;
 return {board,storage:empty?'empty':'stored'};
}

export async function saveHqItem<T extends {id:string}>(folder:string,item:T,store=hqObjectStore()){
 const path=`${LIVE}/${folder}/${item.id}.json`;
 const saved=await updateJson<T&Versioned>(store,path,current=>({...item,version:(current?.version??0)+1}));
 await saveHqMeta(meta=>({...meta,version:meta.version+1,updatedAt:new Date().toISOString()}),store);
 return saved;
}

export async function readHqItem<T>(folder:string,id:string,store=hqObjectStore()){
 return readJson<T&Versioned>(store,`${LIVE}/${folder}/${id}.json`);
}

export function webhookSecretFromMeta(meta:HqMeta){
 if(!meta.webhookSecretSealed)return null;
 try{return String(unseal(meta.webhookSecretSealed,'hq-webhook'));}
 catch{return null;}
}

export function sealWebhookSecret(secret:string){
 return seal(secret,'hq-webhook');
}

export function hqSyntheticAllowed(env:NodeJS.ProcessEnv=process.env){
 return env.VERCEL_ENV!=='production'&&env.NODE_ENV!=='production';
}

export {createMemoryHqStore,HqStorageError};

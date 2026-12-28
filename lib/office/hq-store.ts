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
const FOLDERS=['tasks','work','decisions','comms','audit','handoffs'] as const;
const HISTORY={tasks:24,work:16,decisions:16,comms:30,audit:16,handoffs:40} as const;

export type HqFolder=typeof FOLDERS[number];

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
type IndexedItem=Versioned&{id:string;updatedAt?:string;createdAt?:string;at?:string;requestedAt?:string;status?:string;resolved?:boolean};
type HqIndex={version:number;nonce:string;updatedAt:string;items:IndexedItem[]};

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

function indexPath(folder:HqFolder){
 return `${LIVE}/indexes/${folder}.json`;
}

function itemStamp(folder:HqFolder,item:IndexedItem){
 if(folder==='tasks'||folder==='handoffs')return item.createdAt??item.updatedAt??'';
 if(folder==='decisions')return item.requestedAt??item.updatedAt??'';
 return item.at??item.updatedAt??'';
}

function itemIsOpen(folder:HqFolder,item:IndexedItem){
 if(folder==='tasks'||folder==='work')return item.status!=='done';
 if(folder==='decisions')return item.status==='pending';
 if(folder==='audit')return !item.resolved;
 return false;
}

export function selectVisibleHqItems<T extends IndexedItem>(folder:HqFolder,items:T[]):T[]{
 const open=items.filter(item=>itemIsOpen(folder,item));
 const closed=items.filter(item=>!itemIsOpen(folder,item)).sort((a,b)=>itemStamp(folder,b).localeCompare(itemStamp(folder,a))).slice(0,HISTORY[folder]);
 return [...open,...closed];
}

async function readCollectionItems<T extends IndexedItem>(store:HqObjectStore,folder:HqFolder):Promise<T[]>{
 const paths=(await store.list(`${LIVE}/${folder}`)).filter(path=>path.endsWith('.json'));
 const rows=await Promise.all(paths.map(path=>readJson<T>(store,path)));
 return rows.filter((row):row is NonNullable<typeof row>=>Boolean(row?.id)) as T[];
}

async function writeIndex(store:HqObjectStore,folder:HqFolder,items:IndexedItem[],current:HqIndex|null){
 const next:HqIndex={version:(current?.version??0)+1,nonce:crypto.randomUUID(),updatedAt:new Date().toISOString(),items:selectVisibleHqItems(folder,items)};
 await store.put(indexPath(folder),JSON.stringify(next));
 return next;
}

async function rebuildIndex(store:HqObjectStore,folder:HqFolder):Promise<HqIndex>{
 const items=await readCollectionItems(store,folder);
 const current=await readJson<HqIndex>(store,indexPath(folder));
 return writeIndex(store,folder,items,current);
}

async function loadIndex(store:HqObjectStore,folder:HqFolder):Promise<HqIndex>{
 const current=await readJson<HqIndex>(store,indexPath(folder));
 if(current?.items)return current;
 return rebuildIndex(store,folder);
}

async function upsertIndex(store:HqObjectStore,folder:HqFolder,item:IndexedItem){
 for(let attempt=0;attempt<6;attempt++){
  const current=await readJson<HqIndex>(store,indexPath(folder));
  if(!current?.items){
   await rebuildIndex(store,folder);
   const rebuilt=await readJson<HqIndex>(store,indexPath(folder));
   if(rebuilt&&indexKeepsItem(folder,rebuilt,item))return;
   continue;
  }
  const items=[item,...current.items.filter(row=>row.id!==item.id)];
  const next=await writeIndex(store,folder,items,current);
  const saved=await readJson<HqIndex>(store,indexPath(folder));
  if(saved?.nonce===next.nonce&&indexKeepsItem(folder,saved,item))return;
 }
 await rebuildIndex(store,folder);
 const saved=await readJson<HqIndex>(store,indexPath(folder));
 if(!saved||!indexKeepsItem(folder,saved,item))throw new HqStorageError('HQ board update conflicted. Retry.');
}

function indexKeepsItem(folder:HqFolder,index:HqIndex,item:IndexedItem){
 if(index.items.some(row=>row.id===item.id&&row.version===item.version))return true;
 if(itemIsOpen(folder,item))return false;
 const visible=selectVisibleHqItems(folder,[item,...index.items.filter(row=>row.id!==item.id)]);
 return !visible.some(row=>row.id===item.id);
}

function isHqFolder(folder:string):folder is HqFolder{
 return (FOLDERS as readonly string[]).includes(folder);
}

export async function loadHqMeta(store=hqObjectStore()):Promise<HqMeta>{
 return await readJson<HqMeta>(store,`${LIVE}/meta.json`)??emptyMeta();
}

export async function saveHqMeta(mutate:(current:HqMeta)=>HqMeta,store=hqObjectStore()){
 return updateJson<HqMeta>(store,`${LIVE}/meta.json`,current=>mutate(current??emptyMeta()));
}

function stripVersion<T extends Versioned>(row:T){
 const {version, ...item}=row;
 void version;
 return item;
}

export async function loadHqBoard():Promise<{board:HqBoard;storage:'stored'|'empty';note?:string}>{
 const store=hqObjectStore();
 const capability=hqCapability();
 const meta=await loadHqMeta(store);
 const usage=meta.usage?.day===getPerthIsoDate()?meta.usage:emptyHqCostUsage(getPerthIsoDate());
 const board=emptyHqBoard({...capability,usage});
 board.paired=Boolean(meta.tokenHash);
 const [tasks,work,decisions,comms,audit,handoffs]=await Promise.all([
  loadIndex(store,'tasks'),
  loadIndex(store,'work'),
  loadIndex(store,'decisions'),
  loadIndex(store,'comms'),
  loadIndex(store,'audit'),
  loadIndex(store,'handoffs')
 ]);
 board.tasks=(tasks.items as Array<HqOwnerTask&Versioned>).map(row=>{
  const task=stripVersion(row);
  return {...task,ownerReply:task.ownerReply??null,requestId:task.requestId??null};
 }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 board.work=(work.items as Array<HqPublishedWork&Versioned>).map(stripVersion).sort((a,b)=>b.at.localeCompare(a.at));
 board.decisions=(decisions.items as Array<HqOwnerDecision&Versioned>).map(stripVersion).sort((a,b)=>b.requestedAt.localeCompare(a.requestedAt));
 board.comms=(comms.items as Array<HqCommEntry&Versioned>).map(stripVersion).sort((a,b)=>b.at.localeCompare(a.at));
 board.audit=(audit.items as Array<HqAuditFinding&Versioned>).map(row=>{
  const item=stripVersion(row);
  return {...item,resolved:Boolean(item.resolved)};
 }).sort((a,b)=>b.at.localeCompare(a.at));
 board.handoffs=(handoffs.items as Array<HqHandoffRecord&Versioned>).map(stripVersion).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 board.approvals=board.decisions;
 board.updatedAt=meta.updatedAt;
 const empty=!board.tasks.length&&!board.work.length&&!board.decisions.length&&!board.comms.length&&!board.audit.length;
 return {board,storage:empty?'empty':'stored'};
}

export async function saveHqItem<T extends {id:string}>(folder:string,item:T,store=hqObjectStore()){
 if(!isHqFolder(folder))throw new HqStorageError('HQ board collection is invalid.');
 const path=`${LIVE}/${folder}/${item.id}.json`;
 const saved=await updateJson<T&Versioned>(store,path,current=>({...item,version:(current?.version??0)+1}));
 await upsertIndex(store,folder,saved as IndexedItem);
 return saved;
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

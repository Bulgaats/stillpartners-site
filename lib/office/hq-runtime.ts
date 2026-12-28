import 'server-only';
import {loadHqSummary} from './hq-summary';
import {createServiceRoleSupabaseClient} from '@/lib/supabase/server';
import {hqCapability} from './hq-capability';
import {loadHqBoard,loadHqMeta,readHqItem,saveHqItem,saveHqMeta,webhookSecretFromMeta,HqStorageError} from './hq-store';
import {decideOwnerDecision,emptyHqBoard,findDecision,isHqTimestamp,type HqAuditFinding,type HqBoard,type HqCommEntry,type HqHandoffRecord,type HqOwnerDecision,type HqOwnerTask,type HqPublishedWork,type HqTaskStatus} from './hq-board';
import {isProtectedAction,type HqProtectedAction} from './hq-rules';
import {postHqWebhook} from './hq-webhook';
import {getPerthIsoDate} from '@/lib/operations/dates';

function now(){return new Date().toISOString();}

async function notify(type:'task'|'decision',id:string){
 try{
  const meta=await loadHqMeta();
  const secret=webhookSecretFromMeta(meta);
  if(!meta.webhookUrl||!secret)return;
  await postHqWebhook(meta.webhookUrl,secret,{type,id});
 }catch{
  /* Pull remains available if the webhook cannot be delivered. */
 }
}

function mergePublished(summary:Awaited<ReturnType<typeof loadHqSummary>>,board:HqBoard){
 for(const item of board.work){
  const room=summary.rooms[item.department];
  if(!room||item.status==='done')continue;
  room.records=[{id:item.id,title:item.title,detail:item.detail,at:item.at,href:undefined},...room.records];
  room.count=room.records.length;
  room.warn=true;
 }
 for(const finding of board.audit.filter(item=>!item.resolved)){
  summary.rooms.audit.records=[{id:finding.id,title:finding.title,detail:finding.detail,at:finding.at},...summary.rooms.audit.records];
 }
 summary.rooms.audit.count=summary.rooms.audit.records.length;
 summary.rooms.ceo.count=board.tasks.filter(item=>item.status!=='done').length+board.decisions.filter(item=>item.status==='pending').length+board.work.filter(item=>item.status!=='done').length;
 summary.rooms.ceo.warn=summary.rooms.ceo.count>0;
 return summary;
}

export async function readHqOffice(){
 const [summary,loaded]=await Promise.all([loadHqSummary(),loadHqBoard()]);
 const board={...loaded.board,capability:hqCapability(process.env,loaded.board.capability.usage)};
 return {summary:mergePublished(summary,board),board,storage:loaded.storage,note:'Шууд бүртгэл. Туршилтын өгөгдөл энд хадгалагдахгүй.'};
}

export async function readHqBoardOnly(){
 const loaded=await loadHqBoard();
 return {board:{...loaded.board,capability:hqCapability(process.env,loaded.board.capability.usage)},storage:loaded.storage};
}

export async function loadHqBridgeSummary(){
 const db=createServiceRoleSupabaseClient();
 if(!db)throw new HqStorageError('HQ summary needs the existing server credential.');
 return loadHqSummary(db as unknown as Awaited<ReturnType<typeof import('@/lib/supabase/server').createServerSupabaseClient>>,{deriveLocations:true});
}

export async function submitOwnerTask(text:string,options?:{urgency?:'normal'|'urgent';department?:'all'|'finance'|'ops'|'hr'|'sales';requestId?:string}){
 const objective=text.trim();
 if(objective.length<3||objective.length>2000)throw new Error('Даалгавар 3–2000 тэмдэгт байна.');
 const requestId=options?.requestId&&/^[0-9a-f-]{36}$/i.test(options.requestId)?options.requestId:crypto.randomUUID();
 const existing=await readHqItem<HqOwnerTask>('tasks',requestId);
 if(existing)return readHqOffice();
 const createdAt=now();
 const task:HqOwnerTask={
  id:requestId,
  text:objective,
  urgency:options?.urgency??'normal',
  department:options?.department??'all',
  status:'queued',
  result:null,
  ownerReply:null,
  requestId,
  createdAt,
  updatedAt:createdAt,
  claimedAt:null
 };
 await saveHqItem('tasks',task);
 await notify('task',task.id);
 return readHqOffice();
}

export async function replyOwnerTask(id:string,reply:string){
 const text=reply.trim();
 if(text.length<1||text.length>2000)throw new Error('Хариу 1–2000 тэмдэгт байна.');
 const current=await readHqItem<HqOwnerTask>('tasks',id);
 if(!current)throw new Error('Даалгавар олдсонгүй.');
 if(current.status!=='needs_owner')throw new Error('Энэ даалгавар хариу хүлээхгүй байна.');
 const next:HqOwnerTask={...current,ownerReply:text,status:'queued',updatedAt:now(),claimedAt:null};
 await saveHqItem('tasks',next);
 await notify('task',id);
 return readHqOffice();
}

export async function decideHqApproval(id:string,decision:'approved'|'rejected',ownerId:string){
 const current=await readHqItem<HqOwnerDecision>('decisions',id);
 if(!current)throw new Error('Шийдвэр олдсонгүй.');
 if(current.status!=='pending')return readHqOffice();
 const next=decideOwnerDecision({...emptyHqBoard(hqCapability()),decisions:[current],approvals:[current]},id,decision,ownerId).decisions[0];
 await saveHqItem('decisions',next);
 await notify('decision',id);
 return readHqOffice();
}

export async function claimHqTask(id:string){
 const current=await readHqItem<HqOwnerTask>('tasks',id);
 if(!current)throw new Error('Task not found.');
 if(current.status==='in_progress'||current.status==='needs_owner'||current.status==='done'||current.status==='failed')return current;
 const claimed:HqOwnerTask={...current,status:'in_progress',claimedAt:now(),updatedAt:now()};
 await saveHqItem('tasks',claimed);
 return claimed;
}

export async function updateHqTask(id:string,status:HqTaskStatus,result:string|null){
 const current=await readHqItem<HqOwnerTask>('tasks',id);
 if(!current)throw new Error('Task not found.');
 if(!['queued','in_progress','needs_owner','done','failed'].includes(status))throw new Error('Invalid task status.');
 const next:HqOwnerTask={...current,status,result:result==null?current.result:result.slice(0,4000),updatedAt:now()};
 await saveHqItem('tasks',next);
 return next;
}

export async function publishHqWork(item:HqPublishedWork){
 if(!isHqTimestamp(item.at))throw new Error('Timestamp is invalid.');
 const existing=await readHqItem<HqPublishedWork>('work',item.id);
 if(existing){
  const updated={...item,updatedAt:now()};
  await saveHqItem('work',updated);
  return updated;
 }
 const created={...item,updatedAt:item.updatedAt||now()};
 await saveHqItem('work',created);
 return created;
}

export async function publishHqDecision(item:HqOwnerDecision){
 const existing=await readHqItem<HqOwnerDecision>('decisions',item.id);
 if(existing){
  const {version, ...row}=existing as HqOwnerDecision&{version:number};
  void version;
  return row;
 }
 if(item.action!=='review'&&!isProtectedAction(item.action))throw new Error('Decision action is not allowed.');
 const created:HqOwnerDecision={...item,status:'pending',decidedAt:null,decidedBy:null,requestedAt:item.requestedAt||now()};
 await saveHqItem('decisions',created);
 return created;
}

export async function withdrawHqDecision(id:string){
 const current=await readHqItem<HqOwnerDecision>('decisions',id);
 if(!current)throw new Error('Decision not found.');
 if(current.status!=='pending')return current;
 const next:HqOwnerDecision={...current,status:'withdrawn',decidedAt:now(),decidedBy:null};
 await saveHqItem('decisions',next);
 return next;
}

export async function publishHqComm(item:HqCommEntry){
 if(!isHqTimestamp(item.at))throw new Error('Timestamp is invalid.');
 const existing=await readHqItem<HqCommEntry>('comms',item.id);
 if(existing){
  const {version, ...row}=existing as HqCommEntry&{version:number};
  void version;
  return row;
 }
 await saveHqItem('comms',item);
 return item;
}

export async function publishHqAudit(item:HqAuditFinding){
 if(!isHqTimestamp(item.at))throw new Error('Timestamp is invalid.');
 const existing=await readHqItem<HqAuditFinding>('audit',item.id);
 const next={...item,resolved:Boolean(item.resolved||existing?.resolved)};
 await saveHqItem('audit',next);
 return next;
}

export async function resolveHqAudit(id:string){
 const current=await readHqItem<HqAuditFinding>('audit',id);
 if(!current)throw new Error('Audit finding not found.');
 const next:HqAuditFinding={...current,resolved:true};
 await saveHqItem('audit',next);
 return next;
}

export async function publishHqHandoff(item:HqHandoffRecord){
 if(!isHqTimestamp(item.createdAt))throw new Error('Timestamp is invalid.');
 const existing=await readHqItem<HqHandoffRecord>('handoffs',item.id);
 if(existing){
  const {version, ...row}=existing as HqHandoffRecord&{version:number};
  void version;
  return row;
 }
 await saveHqItem('handoffs',item);
 return item;
}

export async function listHqDecisions(){
 const loaded=await loadHqBoard();
 return loaded.board.decisions;
}

export async function listBridgeTasks(){
 const loaded=await loadHqBoard();
 return loaded.board.tasks.filter(item=>item.status==='queued'||item.status==='in_progress'||item.status==='needs_owner');
}

export async function readBridgeBoard(){
 const loaded=await loadHqBoard();
 return {work:loaded.board.work,audit:loaded.board.audit,comms:loaded.board.comms.slice(0,30),handoffs:loaded.board.handoffs,tasks:loaded.board.tasks,decisions:loaded.board.decisions};
}

export async function pairHqBridge(tokenHash:string,ownerId:string){
 if(!/^[a-f0-9]{64}$/.test(tokenHash))throw new Error('Холболтын түлхүүр буруу байна.');
 await saveHqMeta(meta=>({...meta,version:meta.version+1,updatedAt:now(),tokenHash,pairedAt:now(),pairedBy:ownerId,webhookUrl:null,webhookSecretSealed:null}));
 return {paired:true};
}

export async function revokeHqBridge(){
 await saveHqMeta(meta=>({...meta,version:meta.version+1,updatedAt:now(),tokenHash:null,pairedAt:null,pairedBy:null,webhookUrl:null,webhookSecretSealed:null}));
 return {paired:false};
}

export async function registerHqWebhook(url:string,secret:string,sealSecret:(value:string)=>string){
 if(secret.length<16||secret.length>200)throw new Error('Webhook secret is invalid.');
 await saveHqMeta(meta=>({...meta,version:meta.version+1,updatedAt:now(),webhookUrl:url,webhookSecretSealed:sealSecret(secret)}));
 return {registered:true};
}

export async function clearHqWebhook(){
 await saveHqMeta(meta=>({...meta,version:meta.version+1,updatedAt:now(),webhookUrl:null,webhookSecretSealed:null}));
 return {registered:false};
}

export async function requirePairedToken(token:string|null,matches:(token:string,hash:string)=>boolean){
 if(!token||token.length<16||token.length>200)throw new Error('Bridge authentication required.');
 const meta=await loadHqMeta();
 if(!meta.tokenHash||!matches(token,meta.tokenHash))throw new Error('Bridge authentication required.');
 return meta;
}

export function hqToday(){return getPerthIsoDate();}

export {findDecision,HqStorageError};
export type {HqBoard,HqProtectedAction};

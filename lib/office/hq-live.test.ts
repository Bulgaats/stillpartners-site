import {beforeEach,describe,expect,it,vi} from 'vitest';
vi.mock('server-only',()=>({}));
vi.mock('@/lib/supabase/server',()=>({createServerSupabaseClient:async()=>{throw new Error('no db');},createServiceRoleSupabaseClient:()=>null}));
vi.mock('./hq-summary',()=>({loadHqSummary:async()=>({generatedAt:'2026-12-28T00:00:00.000Z',today:'2026-12-28',source:'live',unavailable:[],handoffs:[],rooms:Object.fromEntries(['owner','ceo','hr','ops','finance','sales','archive','audit'].map(id=>[id,{id,label:id,short:id,count:0,warn:false,summary:'',metrics:[],records:[],links:[],notes:[]}]))})}));

import {createMemoryHqStore,HqStorageError,updateJson} from './hq-memory-store';
import {loadHqBoard,saveHqItem,setHqStoreForTests,loadHqMeta} from './hq-store';
import {claimHqTask,decideHqApproval,pairHqBridge,publishHqAudit,publishHqDecision,publishHqWork,replyOwnerTask,requirePairedToken,revokeHqBridge,submitOwnerTask,updateHqTask} from './hq-runtime';
import {mergeHqPublished} from './hq-merge';
import {hqCeoListedItems} from './hq-board';
import {locationsFromJobs} from './hq-locations';
import {sealHqSecret,unsealHqSecret} from './hq-crypto';
import {isHqTimestamp} from './hq-board';
import {hashHqToken,tokenMatchesHash,hashesMatch} from './hq-bridge-auth';
import {signHqWebhook,verifyHqWebhook,addressIsPublic} from './hq-webhook';
import {liveBoardFromLegacy} from './hq-board';
import {hqCapability} from './hq-capability';
import {hqSyntheticAllowed} from './hq-store';

describe('HQ live board',()=>{
 beforeEach(()=>{
  setHqStoreForTests(createMemoryHqStore());
 });

 it('keeps synthetic fixtures out of live storage and production',()=>{
  expect(hqSyntheticAllowed({NODE_ENV:'production',VERCEL_ENV:'production'})).toBe(false);
  expect(hqSyntheticAllowed({NODE_ENV:'test'})).toBe(true);
  const live=liveBoardFromLegacy({synthetic:true,objectives:[{id:'1',text:'demo',createdAt:'2026-12-28T00:00:00.000Z'}]},hqCapability({NODE_ENV:'test'}));
  expect(live.tasks).toHaveLength(0);
 });

 it('fails closed when the board cannot be read',async()=>{
  const store=createMemoryHqStore();
  store.failReads=true;
  setHqStoreForTests(store);
  await expect(loadHqBoard()).rejects.toBeInstanceOf(HqStorageError);
  expect(store.data.size).toBe(0);
 });

 it('saves an owner task as queued and records the assistant result',async()=>{
  const saved=await submitOwnerTask('Өнөөдрийн төлбөрийн нэгтгэл бэлдэх',{urgency:'urgent',department:'finance'});
  expect(saved.board.tasks).toHaveLength(1);
  expect(saved.board.tasks[0].status).toBe('queued');
  expect(saved.board.tasks[0].urgency).toBe('urgent');
  const claimed=await claimHqTask(saved.board.tasks[0].id);
  expect(claimed.status).toBe('in_progress');
  const again=await claimHqTask(saved.board.tasks[0].id);
  expect(again.status).toBe('in_progress');
  const done=await updateHqTask(saved.board.tasks[0].id,'done','Нэгтгэл бэлэн. Төлбөр хийгээгүй.');
  expect(done.status).toBe('done');
  expect(done.result).toContain('Төлбөр хийгээгүй');
 });

 it('pairs by hash, compares in constant time, and revokes',async()=>{
  const token='assistant-token-value';
  const hash=hashHqToken(token);
  expect(tokenMatchesHash(token,hash)).toBe(true);
  expect(tokenMatchesHash('other-token-value',hash)).toBe(false);
  expect(hashesMatch(hash,hash)).toBe(true);
  await pairHqBridge(hash,'admin-1');
  expect((await loadHqMeta()).tokenHash).toBe(hash);
  await pairHqBridge(hashHqToken('rotated-token-value'),'admin-1');
  expect((await loadHqMeta()).tokenHash).toBe(hashHqToken('rotated-token-value'));
  await revokeHqBridge();
  expect((await loadHqMeta()).tokenHash).toBeNull();
 });

 it('records an owner decision without executing payment or mail',async()=>{
  const id='33333333-3333-4333-8333-333333333333';
  await publishHqDecision({id,title:'Имэйл ноорог',detail:'Илгээхгүй',action:'external_email',target:'mail-2',status:'pending',requestedAt:'2026-12-28T00:00:00.000Z',decidedAt:null,decidedBy:null});
  const decided=await decideHqApproval(id,'approved','owner-1');
  expect(decided.board.decisions[0].status).toBe('approved');
  expect(decided.board.decisions[0].decidedBy).toBe('owner-1');
  expect(decided.board.decisions[0].decidedAt).toBeTruthy();
 });

 it('signs webhook events Stripe-style and rejects private hosts',()=>{
  const body=JSON.stringify({type:'task',id:'abc'});
  const signed=signHqWebhook('webhook-secret',body,1_700_000_000);
  expect(signed.header).toMatch(/^t=1700000000,v1=[a-f0-9]{64}$/);
  expect(verifyHqWebhook('webhook-secret',body,signed.header,1_700_000_000)).toBe(true);
  expect(verifyHqWebhook('other-secret',body,signed.header,1_700_000_000)).toBe(false);
  expect(addressIsPublic('127.0.0.1')).toBe(false);
  expect(addressIsPublic('10.0.0.8')).toBe(false);
  expect(addressIsPublic('8.8.8.8')).toBe(true);
 });

 it('does not treat a missing object as a wiped board after a read error path',async()=>{
  await saveHqItem('tasks',{id:'44444444-4444-4444-8444-444444444444',text:'Хадгалсан',urgency:'normal',department:'all',status:'queued',result:null,ownerReply:null,requestId:null,createdAt:'2026-12-28T00:00:00.000Z',updatedAt:'2026-12-28T00:00:00.000Z',claimedAt:null});
  const loaded=await loadHqBoard();
  expect(loaded.board.tasks[0].text).toBe('Хадгалсан');
 });

 it('derives bridge locations from jobs and clients without office_locations',()=>{
  const rows=locationsFromJobs(
   [{id:'job-1',client_id:'client-1',site_name:'Harbour Deck',status:'active',project_status:'active'}],
   [{id:'client-1',name:'Harbour Deck Client',is_active:true}]
  );
  expect(rows).toEqual([{id:'job-1',client_id:'client-1',client_name:'Harbour Deck Client',client_active:true,site_name:'Harbour Deck',project_active:true}]);
 });

 it('does not create board files when a bridge token is missing',async()=>{
  const store=createMemoryHqStore();
  setHqStoreForTests(store);
  await expect(requirePairedToken(null,tokenMatchesHash)).rejects.toThrow(/authentication/i);
  expect(store.data.size).toBe(0);
 });

 it('reuses the same owner task for a repeated request id and stores an owner reply',async()=>{
  const requestId='55555555-5555-4555-8555-555555555555';
  const first=await submitOwnerTask('Өнөөдрийн ажил шалгах',{requestId});
  const second=await submitOwnerTask('Өнөөдрийн ажил шалгах',{requestId});
  expect(first.board.tasks).toHaveLength(1);
  expect(second.board.tasks).toHaveLength(1);
  await updateHqTask(requestId,'needs_owner','Эзэмшигчээс асуух зүйл байна.');
  const replied=await replyOwnerTask(requestId,'Үргэлжлүүл. Төлбөр хийхгүй.');
  expect(replied.board.tasks[0].status).toBe('queued');
  expect(replied.board.tasks[0].ownerReply).toContain('Төлбөр хийхгүй');
 });

 it('keeps every open item visible and reads the board from collection indexes',async()=>{
  const store=createMemoryHqStore();
  setHqStoreForTests(store);
  await saveHqItem('tasks',{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',text:'Хуучин нээлттэй ажил',urgency:'normal',department:'all',status:'queued',result:null,ownerReply:null,requestId:null,createdAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-01-01T00:00:00.000Z',claimedAt:null});
  for(let i=0;i<30;i++){
   const id=`bbbbbbbb-bbbb-4bbb-8bbb-${String(i).padStart(12,'0')}`;
   await saveHqItem('tasks',{id,text:`Дууссан ${i}`,urgency:'normal',department:'all',status:'done',result:'Болсон',ownerReply:null,requestId:null,createdAt:`2026-12-${String((i%28)+1).padStart(2,'0')}T00:00:00.000Z`,updatedAt:`2026-12-${String((i%28)+1).padStart(2,'0')}T00:00:00.000Z`,claimedAt:null});
  }
  await saveHqItem('work',{id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',department:'finance',title:'Хуучин нээлттэй ажил',detail:'Хүлээгдэж байна',status:'open',sourceRef:'fin-1',at:'2026-01-02T00:00:00.000Z',updatedAt:'2026-01-02T00:00:00.000Z'});
  await saveHqItem('decisions',{id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',title:'Хуучин шийдвэр',detail:'Хүлээнэ',action:'review',target:'',status:'pending',requestedAt:'2026-01-03T00:00:00.000Z',decidedAt:null,decidedBy:null});
  await saveHqItem('audit',{id:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',title:'Хуучин дүгнэлт',detail:'Шалгах',severity:'gap',at:'2026-01-04T00:00:00.000Z',resolved:false});
  let reads=0;
  const counted={
   data:store.data,
   failReads:false,
   get:async(path:string)=>{reads+=1;return store.get(path);},
   put:store.put.bind(store),
   list:store.list.bind(store),
   listMeta:store.listMeta.bind(store)
  };
  setHqStoreForTests(counted);
  const loaded=await loadHqBoard();
  expect(loaded.board.tasks.some(item=>item.id==='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'&&item.status==='queued')).toBe(true);
  expect(loaded.board.tasks.filter(item=>item.status==='done').length).toBeLessThanOrEqual(24);
  expect(loaded.board.work.some(item=>item.id==='cccccccc-cccc-4ccc-8ccc-cccccccccccc')).toBe(true);
  expect(loaded.board.decisions.some(item=>item.id==='dddddddd-dddd-4ddd-8ddd-dddddddddddd'&&item.status==='pending')).toBe(true);
  expect(loaded.board.audit.some(item=>item.id==='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'&&!item.resolved)).toBe(true);
  expect(reads).toBeLessThan(20);
 });

 it('repairs an index after a concurrent writer drops another item',async()=>{
  const store=createMemoryHqStore();
  setHqStoreForTests(store);
  const first={id:'11111111-1111-4111-8111-111111111111',text:'Эхний',urgency:'normal' as const,department:'all' as const,status:'queued' as const,result:null,ownerReply:null,requestId:null,createdAt:'2026-12-28T00:00:00.000Z',updatedAt:'2026-12-28T00:00:00.000Z',claimedAt:null};
  const second={id:'22222222-2222-4222-8222-222222222222',text:'Хоёр дахь',urgency:'urgent' as const,department:'finance' as const,status:'queued' as const,result:null,ownerReply:null,requestId:null,createdAt:'2026-12-28T00:00:01.000Z',updatedAt:'2026-12-28T00:00:01.000Z',claimedAt:null};
  await saveHqItem('tasks',first);
  const indexPath='office-internal/hq/live/indexes/tasks.json';
  const stale=JSON.parse(store.data.get(indexPath)!) as {version:number;nonce:string;updatedAt:string;items:Array<{id:string}>;seen:Record<string,string>};
  await saveHqItem('tasks',second);
  const secondStamp=(await store.listMeta('office-internal/hq/live/tasks')).find(item=>item.path.endsWith(`${second.id}.json`))?.updatedAt??'';
  const lost={...stale,version:stale.version+1,nonce:'writer-b',items:[{...second,version:1}],seen:{[second.id]:secondStamp}};
  store.data.set(indexPath,JSON.stringify(lost));
  expect(JSON.parse(store.data.get(indexPath)!).items.map((item:{id:string})=>item.id)).toEqual([second.id]);
  const loaded=await loadHqBoard();
  expect(loaded.board.tasks.map(item=>item.id).sort()).toEqual([first.id,second.id].sort());
  const repaired=JSON.parse(store.data.get(indexPath)!) as {items:Array<{id:string}>;seen:Record<string,string>};
  expect(repaired.items.map(item=>item.id).sort()).toEqual([first.id,second.id].sort());
  expect(repaired.seen[first.id]).toBeTruthy();
 });

 it('keeps concurrent collection writes on the board',async()=>{
  await Promise.all([
   saveHqItem('tasks',{id:'11111111-1111-4111-8111-111111111111',text:'Нэг',urgency:'normal',department:'all',status:'queued',result:null,ownerReply:null,requestId:null,createdAt:'2026-12-28T00:00:00.000Z',updatedAt:'2026-12-28T00:00:00.000Z',claimedAt:null}),
   saveHqItem('tasks',{id:'22222222-2222-4222-8222-222222222222',text:'Хоёр',urgency:'urgent',department:'finance',status:'queued',result:null,ownerReply:null,requestId:null,createdAt:'2026-12-28T00:00:01.000Z',updatedAt:'2026-12-28T00:00:01.000Z',claimedAt:null})
  ]);
  const loaded=await loadHqBoard();
  expect(loaded.board.tasks.map(item=>item.id).sort()).toEqual(['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222']);
 });

 it('clears an old owner reply when the assistant asks again',async()=>{
  const requestId='66666666-6666-4666-8666-666666666666';
  await submitOwnerTask('Тайлан бэлдэх',{requestId});
  await updateHqTask(requestId,'needs_owner','Эхний асуулт');
  await replyOwnerTask(requestId,'Үргэлжлүүл.');
  const asked=await updateHqTask(requestId,'needs_owner','Дараагийн асуулт');
  expect(asked.ownerReply).toBeNull();
  expect(asked.result).toBe('Дараагийн асуулт');
  const listed=hqCeoListedItems((await loadHqBoard()).board);
  expect(listed.pending.some(item=>item.id===requestId&&item.detail==='Дараагийн асуулт')).toBe(true);
 });

 it('shows the assistant result on an active task and keeps the owner reply separate',async()=>{
  const requestId='77777777-7777-4777-8777-777777777777';
  await submitOwnerTask('Нэгтгэл бэлдэх',{requestId});
  await updateHqTask(requestId,'needs_owner','Асуулт байна');
  await replyOwnerTask(requestId,'Үргэлжлүүл. Төлбөр хийхгүй.');
  await updateHqTask(requestId,'in_progress','Нэгтгэл хийгдэж байна.');
  const listed=hqCeoListedItems((await loadHqBoard()).board);
  const active=listed.active.find(item=>item.id===requestId);
  expect(active?.detail).toBe('Нэгтгэл хийгдэж байна.');
  expect(active&&'ownerReply' in active?active.ownerReply:null).toContain('Төлбөр хийхгүй');
 });

 it('re-merges published work into rooms without duplicating records',async()=>{
  await publishHqWork({id:'88888888-8888-4888-8888-888888888888',department:'finance',title:'Нэхэмжлэх шалгах',detail:'Илгээгээгүй',status:'open',sourceRef:'inv-1',at:'2026-12-28T00:00:00.000Z',updatedAt:'2026-12-28T00:00:00.000Z'});
  await publishHqAudit({id:'99999999-9999-4999-8999-999999999999',title:'Зөрүү',detail:'Шалгах',severity:'gap',at:'2026-12-28T00:00:00.000Z',resolved:false});
  const live={generatedAt:'2026-12-28T00:00:00.000Z',today:'2026-12-28',source:'live' as const,unavailable:[],handoffs:[],rooms:Object.fromEntries(['owner','ceo','hr','ops','finance','sales','archive','audit'].map(id=>[id,{id,label:id,short:id,count:0,warn:false,summary:'',metrics:[],records:[],links:[],notes:[]}]))} as unknown as import('./hq-types').HqSummary;
  const board=(await loadHqBoard()).board;
  const once=mergeHqPublished(live,board);
  const twice=mergeHqPublished(live,board);
  expect(once.rooms.finance.records.filter(item=>item.id==='88888888-8888-4888-8888-888888888888')).toHaveLength(1);
  expect(twice.rooms.finance.records.filter(item=>item.id==='88888888-8888-4888-8888-888888888888')).toHaveLength(1);
  expect(once.rooms.audit.records.filter(item=>item.id==='99999999-9999-4999-8999-999999999999')).toHaveLength(1);
  expect(once.rooms.ceo.count).toBeGreaterThan(0);
 });

 it('confirms a write even when the next downloads still return the previous object',async()=>{
  const inner=createMemoryHqStore();
  let staleGets=0;
  const store={
   data:inner.data,
   failReads:false,
   async get(path:string){
    if(staleGets>0&&path.endsWith('meta.json')){
     staleGets-=1;
     return JSON.stringify({version:1,updatedAt:'2026-12-28T00:00:00.000Z',tokenHash:null,pairedAt:null,pairedBy:null,webhookUrl:null,webhookSecretSealed:null,usage:{day:'2026-12-28',calls:0,tokens:0}});
    }
    return inner.get(path);
   },
   async put(path:string,body:string){
    await inner.put(path,body);
    if(path.endsWith('meta.json'))staleGets=3;
   },
   list:inner.list.bind(inner),
   listMeta:inner.listMeta.bind(inner)
  };
  setHqStoreForTests(store);
  await updateJson(store,'office-internal/hq/live/meta.json',current=>({version:((current as {version?:number}|null)?.version??0)+1,updatedAt:'2026-12-28T00:00:00.000Z',tokenHash:'abc',pairedAt:null,pairedBy:null,webhookUrl:null,webhookSecretSealed:null,usage:{day:'2026-12-28',calls:0,tokens:0}}));
  expect(JSON.parse(inner.data.get('office-internal/hq/live/meta.json')!).tokenHash).toBe('abc');
  const paired=await pairHqBridge('a'.repeat(64),'admin-1');
  expect(paired.paired).toBe(true);
  expect((await loadHqMeta()).tokenHash).toBe('a'.repeat(64));
 });

 it('seals webhook secrets with a key derived from the existing server credential',()=>{
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','service-role-test-key-value');
  const sealed=sealHqSecret('webhook-secret-value');
  expect(sealed).not.toContain('webhook-secret-value');
  expect(unsealHqSecret(sealed)).toBe('webhook-secret-value');
  expect(isHqTimestamp('2026-12-28T00:00:00.000Z')).toBe(true);
  expect(isHqTimestamp('not-a-time')).toBe(false);
 });
});

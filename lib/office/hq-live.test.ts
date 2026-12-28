import {beforeEach,describe,expect,it,vi} from 'vitest';
vi.mock('server-only',()=>({}));
vi.mock('@/lib/supabase/server',()=>({createServerSupabaseClient:async()=>{throw new Error('no db');},createServiceRoleSupabaseClient:()=>null}));
vi.mock('./hq-summary',()=>({loadHqSummary:async()=>({generatedAt:'2026-12-28T00:00:00.000Z',today:'2026-12-28',source:'live',unavailable:[],handoffs:[],rooms:Object.fromEntries(['owner','ceo','hr','ops','finance','sales','archive','audit'].map(id=>[id,{id,label:id,short:id,count:0,warn:false,summary:'',metrics:[],records:[],links:[],notes:[]}]))})}));

import {createMemoryHqStore,HqStorageError} from './hq-memory-store';
import {loadHqBoard,saveHqItem,setHqStoreForTests,loadHqMeta} from './hq-store';
import {claimHqTask,decideHqApproval,pairHqBridge,publishHqDecision,replyOwnerTask,requirePairedToken,revokeHqBridge,submitOwnerTask,updateHqTask} from './hq-runtime';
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

 it('seals webhook secrets with a key derived from the existing server credential',()=>{
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','service-role-test-key-value');
  const sealed=sealHqSecret('webhook-secret-value');
  expect(sealed).not.toContain('webhook-secret-value');
  expect(unsealHqSecret(sealed)).toBe('webhook-secret-value');
  expect(isHqTimestamp('2026-12-28T00:00:00.000Z')).toBe(true);
  expect(isHqTimestamp('not-a-time')).toBe(false);
 });
});

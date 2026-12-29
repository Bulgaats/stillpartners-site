'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {formatPerth,type HqRoomId,type HqSummary} from '@/lib/office/hq-types';
import {agentsFor} from '@/lib/office/hq-org';
import {hqCeoListedItems,taskStatusLabel,type HqBoard,type HqCommandTarget,type HqCommandUrgency} from '@/lib/office/hq-board';
import {mergeHqPublished} from '@/lib/office/hq-merge';
import {rankedSalesTenders,unrankedSalesRecords} from '@/lib/office/hq-tenders';
import {legacyOfficeTarget,workspaceHref,type HqRoomLocation,type HqWorkspaceTarget} from '@/lib/office/hq-workspace';
import {HqDecisionActions} from './hq-decision-actions';
import {HqDepartmentWork} from './hq-department-work';
import {HqScene} from './hq-scene';

type OfficeState={summary:HqSummary;liveSummary?:HqSummary;board:HqBoard;storage:string;note?:string};
type PanelMode='closed'|'all'|HqRoomId;

const PRESETS=[
 {label:'Баримтын багц бэлдэх',text:'Баримтын багц бэлдэх: нийцэл болон ажилтны багц',department:'hr' as const},
 {label:'Өнөөдрийн төлбөрийн нэгтгэл',text:'Өнөөдрийн төлбөрийн нэгтгэл бэлдэх. Төлбөр хийхгүй.',department:'finance' as const},
 {label:'Клиентэд имэйл ноорог',text:'Клиентэд имэйл ноорог бэлдэх. Илгээхгүй.',department:'sales' as const},
 {label:'Шинэ ажил / тендер шалгах',text:'Шинэ ажил / тендер шалгах',department:'sales' as const}
];

export function HqCommandCenter({initial,pairHash='',harness,initialLocation=null}:{initial:HqSummary;pairHash?:string;harness?:{summary:HqSummary;board:HqBoard;openSalesBrief?:boolean};initialLocation?:HqRoomLocation|null}){
 const canvasRef=useRef<HTMLCanvasElement>(null);
 const labelsRef=useRef<HTMLDivElement>(null);
 const sceneRef=useRef<HqScene|null>(null);
 const summaryRef=useRef(initial);
 const [summary,setSummary]=useState(initial);
 summaryRef.current=summary;
 const [board,setBoard]=useState<HqBoard|null>(harness?.board??null);
 const startingRoom=harness?.openSalesBrief?'sales':initialLocation?.room??null;
 const [panel,setPanel]=useState<PanelMode>(startingRoom??'closed');
 const [workspace,setWorkspace]=useState<HqWorkspaceTarget|null>(harness?.openSalesBrief?{room:'sales',view:'tenders'}:initialLocation?.workspace??null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [fallback,setFallback]=useState(false);
 const [objective,setObjective]=useState('');
 const [urgency,setUrgency]=useState<HqCommandUrgency>('normal');
 const [department,setDepartment]=useState<HqCommandTarget>('all');
 const [submitted,setSubmitted]=useState(false);
 const [commsDept,setCommsDept]=useState('all');
 const [pairState,setPairState]=useState<'idle'|'saving'|'done'|'error'>('idle');
 const [pairNotice,setPairNotice]=useState(false);
 const [replyDraft,setReplyDraft]=useState<Record<string,string>>({});
 const [revokeAsk,setRevokeAsk]=useState(false);
 const requestIdRef=useRef<string|null>(null);
 const submittedTextRef=useRef('');
 const refreshLock=useRef(false);
 const lastSummaryAt=useRef(0);
 const liveSummaryRef=useRef(initial);
 const workspaceRef=useRef(workspace);
 workspaceRef.current=workspace;
 const pairStateRef=useRef(pairState);
 pairStateRef.current=pairState;
 const initialRoomRef=useRef<HqRoomId|null>(startingRoom);

 const room=panel!=='closed'&&panel!=='all'?panel:null;
 const panelOpen=panel!=='closed';
 const workspaceOpen=workspace!==null;

 const writeOfficeUrl=useCallback((next:HqWorkspaceTarget|null,roomId:string|null)=>{
  const params=new URLSearchParams();
  if(next)new URL(workspaceHref(next),'https://stillpartners.local').searchParams.forEach((value,key)=>params.set(key,value));
  else if(roomId&&roomId!=='owner'&&roomId!=='all')params.set('room',roomId);
  if(pairHash&&pairStateRef.current!=='done')params.set('pair',pairHash);
  const query=params.toString();
  window.history.replaceState({},'',query?`/office/hq?${query}`:'/office/hq');
 },[pairHash]);

 const openRoom=useCallback((id:HqRoomId)=>{
  if(id==='owner')return;
  setPanel(id);
  setWorkspace(null);
  sceneRef.current?.enter(id);
  requestAnimationFrame(()=>sceneRef.current?.resize());
  writeOfficeUrl(null,id);
 },[writeOfficeUrl]);

 const goHome=useCallback(()=>{
  setPanel('closed');
  setWorkspace(null);
  sceneRef.current?.reset();
  requestAnimationFrame(()=>sceneRef.current?.resize());
  writeOfficeUrl(null,null);
 },[writeOfficeUrl]);

 const openWorkspace=useCallback((next:HqWorkspaceTarget)=>{
  setPanel(next.room);
  setWorkspace(next);
  sceneRef.current?.enter(next.room);
  requestAnimationFrame(()=>sceneRef.current?.resize());
  writeOfficeUrl(next,next.room);
 },[writeOfficeUrl]);

 const closeWorkspace=useCallback(()=>{
  const roomId=workspaceRef.current?.room??null;
  setWorkspace(null);
  if(roomId)sceneRef.current?.enter(roomId);
  requestAnimationFrame(()=>sceneRef.current?.resize());
  writeOfficeUrl(null,roomId);
 },[writeOfficeUrl]);

 const showAll=useCallback(()=>{
  setPanel('all');
  setWorkspace(null);
  sceneRef.current?.reset();
  requestAnimationFrame(()=>sceneRef.current?.resize());
  writeOfficeUrl(null,'all');
 },[writeOfficeUrl]);

 const applyBoard=useCallback((nextBoard:HqBoard,live:HqSummary)=>{
  const view=mergeHqPublished(live,nextBoard);
  setBoard(nextBoard);
  setSummary(view);
  sceneRef.current?.setSummary(view);
  sceneRef.current?.setHandoffs(nextBoard.handoffs??[]);
 },[]);

 const applyOffice=useCallback((next:OfficeState)=>{
  if(next.liveSummary)liveSummaryRef.current=next.liveSummary;
  else if(next.summary&&!next.board)liveSummaryRef.current=next.summary;
  if(next.board)applyBoard(next.board,liveSummaryRef.current);
  else if(next.summary){
   setSummary(next.summary);
   sceneRef.current?.setSummary(next.summary);
  }
 },[applyBoard]);

 const loginNext=useCallback(()=>{
  const next=`${window.location.pathname}${window.location.search}`||'/office/hq';
  window.location.href=`/login?next=${encodeURIComponent(next)}`;
 },[]);

 const refresh=useCallback(async(quiet=false,boardOnly=false)=>{
  if(refreshLock.current)return;
  refreshLock.current=true;
  if(!quiet){setBusy(true);setError('');}
  try{
   const res=await fetch(boardOnly?'/api/office/hq/office?scope=board':'/api/office/hq/office',{cache:'no-store'});
   if(res.status===401){loginNext();return;}
   if(!res.ok)throw new Error('load');
   const data=await res.json() as OfficeState;
   if(boardOnly&&data.board){
    applyBoard(data.board,liveSummaryRef.current);
   }else{
    applyOffice(data);
    lastSummaryAt.current=Date.now();
   }
  }catch{
   if(!quiet)setError('Оффис шинэчлэгдсэнгүй. Дахин оролдоно уу.');
  }finally{
   refreshLock.current=false;
   if(!quiet)setBusy(false);
  }
 },[applyBoard,applyOffice,loginNext]);

 const post=useCallback(async(body:Record<string,unknown>)=>{
  setBusy(true);setError('');
  try{
   const res=await fetch('/api/office/hq/office',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
   if(res.status===401){loginNext();return;}
   const data=await res.json() as OfficeState&{error?:string};
   if(!res.ok)throw new Error(data.error||'request');
   if(data.board)applyOffice(data);
   else await refresh();
  }catch(err){
   setError(err instanceof Error?err.message:'Хүсэлт амжилтгүй.');
  }finally{setBusy(false);}
 },[applyOffice,loginNext,refresh]);

 const submitCommand=useCallback(async()=>{
  if(objective.trim().length<3||busy)return;
  if(!requestIdRef.current||submittedTextRef.current!==objective)requestIdRef.current=crypto.randomUUID();
  submittedTextRef.current=objective;
  setBusy(true);setError('');setSubmitted(false);
  try{
   const res=await fetch('/api/office/hq/office',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'objective',objective,urgency,department,requestId:requestIdRef.current})});
   if(res.status===401){loginNext();return;}
   const data=await res.json() as OfficeState&{error?:string};
   if(!res.ok)throw new Error(data.error||'Даалгавар хадгалагдсангүй.');
   applyOffice(data);
   setSubmitted(true);
   setObjective('');
   requestIdRef.current=null;
   submittedTextRef.current='';
  }catch(err){
   setError(err instanceof Error?err.message:'Даалгавар хадгалагдсангүй.');
  }finally{setBusy(false);}
 },[applyOffice,busy,department,loginNext,objective,urgency]);

 const confirmPair=useCallback(async()=>{
  if(!pairHash)return;
  setPairState('saving');
  try{
   const res=await fetch('/api/office/hq/pair',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'pair',hash:pairHash})});
   if(!res.ok){
    const check=await fetch('/api/office/hq/office?scope=board',{cache:'no-store'});
    const data=check.ok?await check.json() as OfficeState:null;
    if(!data?.board?.paired)throw new Error('pair');
    applyOffice({summary:liveSummaryRef.current,board:data.board,storage:data.storage});
   }
   setPairState('done');
   pairStateRef.current='done';
   setPairNotice(true);
   writeOfficeUrl(workspaceRef.current,workspaceRef.current?.room??(panel==='closed'?null:panel));
   await refresh(true);
  }catch{setPairState('error');}
 },[applyOffice,pairHash,panel,refresh,writeOfficeUrl]);

 const revokePair=useCallback(async()=>{
  setPairState('saving');
  try{
   const res=await fetch('/api/office/hq/pair',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'revoke'})});
   if(!res.ok)throw new Error('revoke');
   setPairState('idle');
   await refresh(true);
  }catch{setPairState('error');}
 },[refresh]);

 useEffect(()=>{
  if(harness){
   applyOffice({summary:harness.summary,liveSummary:harness.summary,board:harness.board,storage:'harness'});
   if(harness.openSalesBrief){
    setPanel('sales');
    setWorkspace({room:'sales',view:'tenders'});
    sceneRef.current?.enter('sales');
   }
   return;
  }
  void refresh();
 },[applyOffice,harness,refresh]);
 useEffect(()=>{
  if(!pairNotice)return;
  const timer=window.setTimeout(()=>setPairNotice(false),4000);
  return()=>window.clearTimeout(timer);
 },[pairNotice]);
 useEffect(()=>{
   const tick=()=>{
   if(harness||document.visibilityState!=='visible')return;
   const stale=Date.now()-lastSummaryAt.current>180000;
   void refresh(true,!stale);
  };
  const timer=window.setInterval(tick,25000);
  const onVis=()=>{if(document.visibilityState==='visible')tick();};
  document.addEventListener('visibilitychange',onVis);
  return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',onVis);};
 },[harness,refresh]);

 useEffect(()=>{
  const canvas=canvasRef.current,labels=labelsRef.current;
  if(!canvas||!labels)return;
  try{
   const scene=new HqScene(canvas,labels,openRoom);
   scene.setSummary(summaryRef.current);
   scene.start();
   sceneRef.current=scene;
   if(initialRoomRef.current)scene.enter(initialRoomRef.current);
   const onResize=()=>scene.resize();
   const observer=new ResizeObserver(onResize);
   observer.observe(canvas.parentElement??canvas);
   window.addEventListener('resize',onResize);
   return()=>{observer.disconnect();window.removeEventListener('resize',onResize);scene.stop();sceneRef.current=null;};
  }catch{
   setFallback(true);
  }
 },[openRoom]);

 useEffect(()=>{sceneRef.current?.setSummary(summary);},[summary]);
 useEffect(()=>{sceneRef.current?.setHandoffs(board?.handoffs??[]);},[board]);
 useEffect(()=>{
  const start=performance.now();
  let frame=0;
  const tick=()=>{
   sceneRef.current?.resize();
   if(performance.now()-start<480)frame=requestAnimationFrame(tick);
  };
  frame=requestAnimationFrame(tick);
  return()=>cancelAnimationFrame(frame);
 },[panelOpen,workspaceOpen]);

 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   const target=e.target as HTMLElement|null;
   if(target&&(target.tagName==='INPUT'||target.tagName==='TEXTAREA'||target.tagName==='SELECT'||target.isContentEditable))return;
   if(e.key==='Escape'){if(workspaceRef.current)closeWorkspace();else goHome();}
   if(e.key==='+'||e.key==='=')sceneRef.current?.zoomBy(1.18);
   if(e.key==='-'||e.key==='_')sceneRef.current?.zoomBy(.85);
  };
  window.addEventListener('keydown',onKey);
  return()=>window.removeEventListener('keydown',onKey);
 },[closeWorkspace,goHome]);

 const active=room?summary.rooms[room]:null;
 const listed=board?hqCeoListedItems(board):{pending:[],active:[],done:[],count:0};
 const pending=listed.pending;
 const doneItems=listed.done;
 const activeItems=listed.active;
 const stamp=(value:string|null|undefined)=>value?formatPerth(value):'';
 const comms=useMemo(()=>(board?.comms??[]).filter(item=>commsDept==='all'||item.department===commsDept).slice(0,12),[board,commsDept]);
 const roomAgents=room?agentsFor(room):[];
 const showBusiness=panel==='all'||room==='ceo';
 const rankedTenders=board?rankedSalesTenders(board.work,board.decisions):[];
 const salesRecords=room==='sales'&&active?unrankedSalesRecords(active.records,board?.work??[]):active?.records??[];
 const decide=(id:string,decision:'approved'|'rejected')=>void post({action:'decide_approval',id,decision});
 const refreshTenders=useCallback(async()=>{
  if(harness)return;
  setBusy(true);setError('');
  try{
   const res=await fetch('/api/office/tenders',{method:'POST',cache:'no-store'});
   if(res.status===401){loginNext();return;}
   if(!res.ok)throw new Error('scan');
   await refresh(true);
  }catch{
   setError('Тендерийн скан шинэчлэгдсэнгүй.');
  }finally{setBusy(false);}
 },[harness,loginNext,refresh]);
 const openHref=(href:string)=>{
  const url=new URL(href,'https://stillpartners.local');
  const next=legacyOfficeTarget(url.pathname,url.searchParams);
  if(next)openWorkspace(next);
 };
 const auditDiagnostics=room==='audit'&&board?.paired?<section>
  <p>AI CEO холбогдсон.</p>
  {!revokeAsk?<button type="button" className="hq-system-link" onClick={()=>setRevokeAsk(true)}>Холболтыг цуцлах</button>:<>
   <p>Холболтыг цуцлах уу? AI CEO дахин холбогдох хүртэл даалгавар авахгүй.</p>
   <button type="button" onClick={()=>{setRevokeAsk(false);void revokePair();}}>Цуцлахыг баталгаажуулах</button>
   <button type="button" onClick={()=>setRevokeAsk(false)}>Болих</button>
  </>}
 </section>:null;

 return <main className={`hq${panelOpen?' panel-open':''}${workspaceOpen?' workspace-open':''}`}>
  <header className="hq-top">
   <div>
    <p className="hq-brand"><strong className="hq-mark">◩</strong> STILL PARTNERS</p>
    <small>3D HQ　/　PERTH</small>
   </div>
   <div className="hq-nav">
    <button type="button" onClick={showAll}>Бүх ажил</button>
   </div>
  </header>
  <section className="hq-stage" aria-label="3D Digital Office">
   <canvas ref={canvasRef} className="hq-canvas" aria-label="Still Partners digital office"/>
   <div ref={labelsRef} className="hq-labels"/>
   {fallback&&<section className="hq-fallback">
    <p>3D оффис ачаалагдсангүй. Өрөө сонгоно уу.</p>
    <div className="hq-fallback-grid">{(['ceo','hr','ops','finance','sales','audit','archive'] as HqRoomId[]).map(id=><button key={id} type="button" onClick={()=>openRoom(id)}>{summary.rooms[id].label}</button>)}</div>
   </section>}
  </section>
  <footer className="hq-foot">
   <div>
    <small>ЭХ МЭДЭЭ　{summary.today.replaceAll('-','.')}</small>
    <small>Шууд бүртгэл · {formatPerth(summary.generatedAt)}</small>
   </div>
   <nav className="hq-nav">
    <button type="button" onClick={goHome}>Төв</button>
    <button type="button" aria-label="Холдуулах" onClick={()=>sceneRef.current?.zoomBy(.85)}>−</button>
    <button type="button" aria-label="Ойртуулах" onClick={()=>sceneRef.current?.zoomBy(1.18)}>＋</button>
    <button type="button" onClick={()=>room?goHome():openRoom('ceo')}>{room?'Төвд буцах':'Дотор орох'}</button>
   </nav>
   <small className="hq-tip">Чирж эргүүлнэ · Алба сонгоно</small>
  </footer>
  {pairHash&&pairState!=='done'&&!board?.paired&&!panelOpen&&<section className="hq-fallback">
   <p>AI CEO-г энэ оффистой холбох уу? Холбосны дараа AI CEO зөвхөн HQ самбарын даалгавар уншиж, үр дүн нийтэлнэ. Төлбөр, имэйл, устгал хийхгүй.</p>
   <button type="button" className="hq-main" disabled={pairState==='saving'} onClick={()=>void confirmPair()}>Холболтыг баталгаажуулах</button>
   {pairState==='error'&&<p className="hq-error">Холболт хадгалагдсангүй.</p>}
  </section>}
  {pairNotice&&!panelOpen&&<section className="hq-fallback"><p className="hq-calm">AI CEO холбогдлоо.</p></section>}
  {panelOpen&&<aside className="hq-panel" role="dialog" aria-label={workspace?active?.label??'Ажлын самбар':panel==='all'?'Бүх ажил':active?.label}>
   <button type="button" className="hq-close" onClick={goHome} aria-label="Хаах">✕</button>
   {!workspace&&<>
   <small>STILL PARTNERS　/　HQ</small>
   <h2>{panel==='all'?'Бүх ажил':active?.label}</h2>
   </>}
   {error&&<p className="hq-error" role="alert">{error}</p>}
   {pairHash&&pairState!=='done'&&!board?.paired&&<section className="hq-system">
    <p>AI CEO-г энэ оффистой холбох уу? Холбосны дараа AI CEO зөвхөн HQ самбарын даалгавар уншиж, үр дүн нийтэлнэ. Төлбөр, имэйл, устгал хийхгүй.</p>
    <button type="button" className="hq-main" disabled={pairState==='saving'} onClick={()=>void confirmPair()}>Холболтыг баталгаажуулах</button>
    {pairState==='error'&&<p className="hq-error">Холболт хадгалагдсангүй.</p>}
   </section>}
   {pairNotice&&<p className="hq-calm">AI CEO холбогдлоо.</p>}
   {workspace&&<HqDepartmentWork target={workspace} summary={summary} board={board} rankedTenders={rankedTenders} busy={busy} harness={!!harness} auditSlot={auditDiagnostics} onBack={closeWorkspace} onOpen={openWorkspace} onDecide={decide} onRefreshTenders={()=>void refreshTenders()}/>}
   {!workspace&&showBusiness&&<>
    <h3>Даалгавар өгөх</h3>
    <form onSubmit={e=>{e.preventDefault();submitCommand();}}>
     <input value={objective} onChange={e=>{const next=e.target.value;setObjective(next);if(requestIdRef.current&&next!==submittedTextRef.current)requestIdRef.current=null;}} maxLength={2000} placeholder="AI CEO-д даалгавар бичих"/>
     <div className="hq-command-row">
      <button type="button" aria-pressed={urgency==='normal'} onClick={()=>setUrgency('normal')}>Энгийн</button>
      <button type="button" aria-pressed={urgency==='urgent'} onClick={()=>setUrgency('urgent')}>Яаралтай</button>
      <select value={department} onChange={e=>setDepartment(e.target.value as HqCommandTarget)} aria-label="Хэлтэс">
       <option value="all">AI CEO бүгд</option>
       <option value="finance">Санхүү</option>
       <option value="ops">Үйл ажиллагаа</option>
       <option value="hr">Хүний нөөц</option>
       <option value="sales">Борлуулалт</option>
      </select>
     </div>
     <div className="hq-presets">{PRESETS.map(item=><button key={item.label} type="button" onClick={()=>{setObjective(item.text);setDepartment(item.department);if(requestIdRef.current&&item.text!==submittedTextRef.current)requestIdRef.current=null;}}>{item.label}</button>)}</div>
     <button type="submit" className="hq-main" disabled={busy||objective.trim().length<3}>Илгээх</button>
    </form>
    {submitted&&<p className="hq-calm">Даалгавар хадгалагдлаа · AI CEO үр дүнг энд нийтэлнэ</p>}
    <small>НЭЭЛТТЭЙ {listed.pending.length+listed.active.length}　/　НИЙТ {listed.count}</small>
    <h3>Шийдвэр хэрэгтэй</h3>
    {pending.length?pending.map(item=><article className="hq-task" key={item.id}>
     <strong>{item.title}</strong>
     <p>{item.detail}</p>
     {item.kind==='decision'?<HqDecisionActions id={item.id} busy={busy} onDecide={decide}/>:<>
      <span className="hq-status">Эзэмшигчийн хариу хэрэгтэй</span>
      <textarea value={replyDraft[item.id]??''} onChange={e=>setReplyDraft(current=>({...current,[item.id]:e.target.value}))} maxLength={2000} placeholder="AI CEO-д хариу бичих"/>
      <button type="button" disabled={busy||!(replyDraft[item.id]??'').trim()} onClick={()=>void post({action:'reply_task',id:item.id,reply:replyDraft[item.id]})}>Хариу илгээх</button>
     </>}
    </article>):<p className="hq-empty">Одоогоор шийдвэр хүлээсэн ажил алга.</p>}
    <h3>Хийгдэж байна</h3>
    {activeItems.length?activeItems.map(item=><article className="hq-task" key={item.id}><strong>{item.department} · {item.title}</strong><p>{item.detail}</p>{'ownerReply' in item&&item.ownerReply?<p className="hq-note">Эзэмшигчийн хариу: {item.ownerReply}</p>:null}<span className="hq-status">{item.status==='open'||item.status==='waiting'||item.status==='blocked'?item.status==='blocked'?'Гацсан':item.status==='waiting'?'Хүлээгдэж буй':'Нээлттэй':taskStatusLabel(item.status)}</span></article>):<p className="hq-empty">Идэвхтэй ажил алга.</p>}
    <h3>Болсон</h3>
    {doneItems.length?doneItems.map(item=><article className="hq-task" key={item.id}><strong>✓ {item.department} · {item.title}</strong><p>{item.detail}</p></article>):<p className="hq-empty">Дууссан ажил хараахан алга.</p>}
   </>}
   {room&&active&&!workspace&&<>
    {room==='ceo'&&<p className="hq-summary">Албаны товчлол тухайн өрөөний ажлын самбарыг энд нээнэ.</p>}
    {room!=='ceo'&&<p className="hq-summary">{(room==='sales'?salesRecords:active.records).length?active.summary:active.summary.includes('уншигдсангүй')?active.summary:'Энэ өрөөнд харуулах нээлттэй бүртгэл алга.'}</p>}
    {active.links.map(link=>{
     const url=new URL(link.href,'https://stillpartners.local');
     const next=legacyOfficeTarget(url.pathname,url.searchParams);
     const primary=link.label==='Тендер нээх'||link.label==='Үйл ажиллагаа нээх'||link.label==='Төлбөрийн дэлгэц';
     return next?<button key={link.href+link.label} type="button" className={primary?'hq-main':undefined} onClick={()=>openWorkspace(next)}>{link.label}</button>:<a key={link.href+link.label} href={link.href}>{link.label}</a>;
    })}
    {room!=='ceo'&&active.metrics.length>0&&<div className="hq-metrics">{active.metrics.map(m=><article key={m.label}><small>{m.label}</small><strong>{m.value}</strong></article>)}</div>}
    {room!=='ceo'&&<small>НЭЭЛТТЭЙ {(room==='sales'?salesRecords:active.records).length}　/　НИЙТ {(room==='sales'?salesRecords:active.records).length}</small>}
    {room!=='ceo'&&((room==='sales'?salesRecords:active.records).length?(room==='sales'?salesRecords:active.records).map(item=><article className="hq-task" key={item.id}>
     <strong>{item.title}</strong>
     <p>{item.detail}</p>
     {stamp(item.at)&&<small>{stamp(item.at)}</small>}
     {item.href&&(item.href.startsWith('http')?<a href={item.href} target="_blank" rel="noreferrer">Эх зар нээх</a>:<button type="button" onClick={()=>openHref(item.href!)}>Нээх</button>)}
    </article>):<p className="hq-empty">Энэ өрөөнд харуулах нээлттэй бүртгэл алга.</p>)}
    {roomAgents.length>0&&roomAgents.map(agent=><article className="hq-record" key={agent.id}><strong>{agent.name}</strong><p>{agent.duty}</p></article>)}
   </>}
   {(showBusiness||room)&&!workspace&&<>
    <h3>Харилцаа</h3>
    <div className="hq-command-row">
     <select value={commsDept} onChange={e=>setCommsDept(e.target.value)} aria-label="Хэлтэс шүүх">
      <option value="all">Бүгд</option>
      <option value="ceo">CEO</option>
      <option value="hr">Хүний нөөц</option>
      <option value="ops">Үйл ажиллагаа</option>
      <option value="finance">Санхүү</option>
      <option value="sales">Борлуулалт</option>
      <option value="audit">Аудит</option>
     </select>
    </div>
    {comms.length?comms.map(item=><article className="hq-record" key={item.id}>
     <strong>{item.sender} → {item.receiver}</strong>
     <p>{item.message}</p>
     {stamp(item.at)&&<small>{stamp(item.at)}</small>}
    </article>):<p className="hq-empty">Харилцаа хараахан алга.</p>}
    {showBusiness&&<>
     <h3>Хараат бус аудитын дүгнэлт</h3>
     {(board?.audit??[]).filter(item=>!item.resolved).length?(board?.audit??[]).filter(item=>!item.resolved).map(item=><article className="hq-record" key={item.id}><strong>{item.title}</strong><p>{item.detail}</p>{stamp(item.at)&&<small>{stamp(item.at)}</small>}</article>):<p className="hq-empty">Аудитын дүгнэлт хараахан нийтлэгдээгүй.</p>}
    </>}
   </>}
  </aside>}
 </main>;
}

'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {formatPerth,type HqRoomId,type HqSummary} from '@/lib/office/hq-types';
import {HQ_ARCHIVE_FOLDERS,agentsFor} from '@/lib/office/hq-org';
import type {HqBoard,HqCommandTarget,HqCommandUrgency} from '@/lib/office/hq-board';
import {HqScene} from './hq-scene';

type OfficeState={summary:HqSummary;board:HqBoard;storage:string;note?:string};
type PanelTab='status'|'room'|'comms';

const PRESETS=[
 {label:'Баримтын багц бэлдэх',text:'Баримтын багц бэлдэх: compliance болон worker pack',department:'hr' as const},
 {label:'Өнөөдрийн төлбөрийн нэгтгэл',text:'Өнөөдрийн төлбөрийн нэгтгэл бэлдэх. Төлбөр хийхгүй.',department:'finance' as const},
 {label:'Клиентэд имэйл ноорог',text:'Клиентэд имэйл ноорог бэлдэх. Илгээхгүй.',department:'sales' as const},
 {label:'Шинэ ажил / тендер шалгах',text:'Шинэ ажил / тендер шалгах',department:'sales' as const}
];

export function HqCommandCenter({initial}:{initial:HqSummary}){
 const canvasRef=useRef<HTMLCanvasElement>(null);
 const labelsRef=useRef<HTMLDivElement>(null);
 const sceneRef=useRef<HqScene|null>(null);
 const summaryRef=useRef(initial);
 const [summary,setSummary]=useState(initial);
 summaryRef.current=summary;
 const [board,setBoard]=useState<HqBoard|null>(null);
 const [room,setRoom]=useState<HqRoomId|null>(null);
 const [tab,setTab]=useState<PanelTab>('status');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [fallback,setFallback]=useState(false);
 const [objective,setObjective]=useState('');
 const [urgency,setUrgency]=useState<HqCommandUrgency>('normal');
 const [department,setDepartment]=useState<HqCommandTarget>('all');
 const [synthetic,setSynthetic]=useState(false);
 const [submitted,setSubmitted]=useState(false);
 const [systemOpen,setSystemOpen]=useState(false);
 const [commsDept,setCommsDept]=useState('all');
 const [commsRound,setCommsRound]=useState('all');

 const openRoom=useCallback((id:HqRoomId)=>{
  setRoom(id);
  setTab('room');
  sceneRef.current?.enter(id);
 },[]);

 const goHome=useCallback(()=>{
  setRoom(null);
  sceneRef.current?.reset();
 },[]);

 const applyOffice=useCallback((next:OfficeState)=>{
  if(next.summary)setSummary(next.summary);
  if(next.board){
   setBoard(next.board);
   sceneRef.current?.setCycle(next.board.cycle);
   if(next.summary)sceneRef.current?.setSummary(next.summary);
  }
 },[]);

 const refresh=useCallback(async()=>{
  setBusy(true);setError('');
  try{
   const res=await fetch('/api/office/hq/office',{cache:'no-store'});
   if(res.status===401){window.location.href='/login?next=%2Foffice%2Fhq';return;}
   if(!res.ok)throw new Error('load');
   applyOffice(await res.json() as OfficeState);
  }catch{
   setError('Оффис шинэчлэгдсэнгүй. Дахин оролдоно уу.');
  }finally{setBusy(false);}
 },[applyOffice]);

 const post=useCallback(async(body:Record<string,unknown>)=>{
  setBusy(true);setError('');
  try{
   const res=await fetch('/api/office/hq/office',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
   if(res.status===401){window.location.href='/login?next=%2Foffice%2Fhq';return;}
   const data=await res.json() as OfficeState&{error?:string};
   if(!res.ok)throw new Error(data.error||'request');
   if(data.board)applyOffice(data);
   else await refresh();
  }catch(err){
   setError(err instanceof Error?err.message:'Хүсэлт амжилтгүй.');
  }finally{setBusy(false);}
 },[applyOffice,refresh]);

 const submitCommand=useCallback(()=>{
  if(objective.trim().length<3)return;
  setSubmitted(true);
  void post({action:'objective',objective,urgency,department,synthetic});
 },[department,objective,post,synthetic,urgency]);

 useEffect(()=>{void refresh();},[refresh]);

 useEffect(()=>{
  const canvas=canvasRef.current,labels=labelsRef.current;
  if(!canvas||!labels)return;
  try{
   const scene=new HqScene(canvas,labels,openRoom);
   scene.setSummary(summaryRef.current);
   scene.start();
   sceneRef.current=scene;
   const onResize=()=>scene.resize();
   const observer=new ResizeObserver(onResize);
   observer.observe(canvas);
   window.addEventListener('resize',onResize);
   return()=>{observer.disconnect();window.removeEventListener('resize',onResize);scene.stop();sceneRef.current=null;};
  }catch{
   setFallback(true);
  }
 },[openRoom]);

 useEffect(()=>{sceneRef.current?.setSummary(summary);},[summary]);
 useEffect(()=>{sceneRef.current?.setCycle(board?.cycle??null);},[board]);

 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   if(e.key==='Escape')goHome();
   if(e.key==='+'||e.key==='=')sceneRef.current?.zoomBy(1.18);
   if(e.key==='-'||e.key==='_')sceneRef.current?.zoomBy(0.85);
  };
  window.addEventListener('keydown',onKey);
  return()=>window.removeEventListener('keydown',onKey);
 },[goHome]);

 const capability=board?.capability;
 const cycle=board?.cycle??null;
 const active=room?summary.rooms[room]:null;
 const pending=board?.approvals.filter(item=>item.status==='pending')??[];
 const doneItems=[
  ...(cycle?.handoffs.filter(item=>item.resolution==='resolved').map(item=>({id:item.id,title:item.topic,detail:item.reply||item.question}))??[]),
  ...(board?.tasks.filter(item=>item.status==='done').slice(0,4).map(item=>({id:item.id,title:item.title,detail:item.evidence}))??[])
 ];
 const activeItems=[
  ...(board?.objectives.filter(item=>item.status!=='planned'&&item.status!=='error').map(item=>({id:item.id,title:item.text,detail:'CEO хүлээж авлаа'}))??[]),
  ...(board?.tasks.filter(item=>item.status==='open').slice(0,4).map(item=>({id:item.id,title:item.title,detail:item.evidence}))??[])
 ];
 const comms=useMemo(()=>(cycle?.comms??[]).filter(item=>(commsDept==='all'||item.department===commsDept)&&(commsRound==='all'||item.round===commsRound)),[cycle,commsDept,commsRound]);
 const roomAgents=room?agentsFor(room):[];

 return <main className={`hq${synthetic?' synthetic':''}`}>
  <header className="hq-top">
   <h1>Still Partners · Digital Office</h1>
   <div className="hq-top-actions">
    {synthetic&&<span className="hq-test-pill">Туршилтын өгөгдөл</span>}
    <Link href="/office">Office</Link>
   </div>
  </header>
  <div className="hq-shell">
   <section className="hq-stage" aria-label="3D Digital Office">
    <canvas ref={canvasRef} className="hq-canvas" aria-label="Still Partners digital office"/>
    <div ref={labelsRef} className="hq-labels"/>
    <div className="hq-controls">
     <button type="button" onClick={goHome}>Төв</button>
     <button type="button" aria-label="Zoom out" onClick={()=>sceneRef.current?.zoomBy(0.85)}>−</button>
     <button type="button" aria-label="Zoom in" onClick={()=>sceneRef.current?.zoomBy(1.18)}>+</button>
    </div>
    {fallback&&<section className="hq-fallback">
     <p>3D office did not load. Choose a room.</p>
     <div className="hq-fallback-grid">{Object.values(summary.rooms).map(r=><button key={r.id} type="button" onClick={()=>openRoom(r.id)}>{r.label}</button>)}</div>
    </section>}
   </section>
   <nav className="hq-mobile-rooms" aria-label="HQ rooms">
    {Object.values(summary.rooms).map(r=><button key={r.id} type="button" onClick={()=>openRoom(r.id)}>{r.short}</button>)}
   </nav>
   <aside className="hq-panel">
    <div className="hq-tabs" role="tablist">
     <button type="button" role="tab" aria-selected={tab==='status'} onClick={()=>setTab('status')}>Ажлын төлөв</button>
     <button type="button" role="tab" aria-selected={tab==='room'} onClick={()=>setTab('room')}>Өрөө</button>
     <button type="button" role="tab" aria-selected={tab==='comms'} onClick={()=>setTab('comms')}>Харилцаа</button>
    </div>
    {error&&<p className="hq-error" role="alert">{error}</p>}
    {tab==='status'&&<>
     <div className="hq-panel-body">
      <section>
       <h2>Шийдвэр хэрэгтэй</h2>
       {pending.length?pending.map(item=><article className="hq-record" key={item.id}>
        <strong>{item.action==='payment'?'Төлбөрийн ноорог':item.action==='external_email'?'Клиент имэйл ноорог':item.summary}</strong>
        <p>{item.summary}</p>
        <span className="hq-status wait">Зөвшөөрөл хүлээж байна</span>
        <div className="hq-links">
         <button type="button" onClick={()=>void post({action:'decide_approval',id:item.id,decision:'approved'})}>Зөвшөөрөх</button>
         <button type="button" onClick={()=>void post({action:'decide_approval',id:item.id,decision:'rejected'})}>Татгалзах</button>
        </div>
       </article>):<p className="hq-empty">Одоогоор шийдвэр хүлээсэн ажил алга.</p>}
      </section>
      <section>
       <h2>Болсон</h2>
       {doneItems.length?doneItems.slice(0,6).map(item=><article className="hq-record" key={item.id}>
        <strong>✓ {item.title}</strong>
        <p>{item.detail}</p>
       </article>):<p className="hq-empty">Дууссан ажил хараахан алга.</p>}
      </section>
      <section>
       <h2>Хийгдэж байна</h2>
       {activeItems.length?activeItems.slice(0,6).map(item=><article className="hq-record" key={item.id}>
        <strong>{item.title}</strong>
        <p>{item.detail}</p>
       </article>):<p className="hq-empty">Идэвхтэй ажил алга.</p>}
      </section>
     </div>
     <section className="hq-command-dock">
      <h2>Даалгавар өгөх</h2>
      <form className="hq-command" onSubmit={e=>{e.preventDefault();submitCommand();}}>
       <input value={objective} onChange={e=>setObjective(e.target.value)} maxLength={2000} placeholder="AI CEO-д даалгавар бичих"/>
       <div className="hq-command-row">
        <button type="button" aria-pressed={urgency==='normal'} onClick={()=>setUrgency('normal')}>Энгийн</button>
        <button type="button" aria-pressed={urgency==='urgent'} onClick={()=>setUrgency('urgent')}>Яаралтай</button>
        <select value={department} onChange={e=>setDepartment(e.target.value as HqCommandTarget)} aria-label="Хэлтэс">
         <option value="all">AI CEO бүгд</option>
         <option value="finance">Finance</option>
         <option value="ops">Operations</option>
         <option value="hr">HR</option>
         <option value="sales">Sales/BD</option>
        </select>
        <button type="submit" disabled={busy||objective.trim().length<3}>Илгээх</button>
       </div>
       <div className="hq-presets">{PRESETS.map(item=><button key={item.label} type="button" onClick={()=>{setObjective(item.text);setDepartment(item.department);}}>{item.label}</button>)}</div>
      </form>
      {submitted&&<p className="hq-calm">CEO хүлээж авлаа · бэлэн болмогц мэдэгдэнэ</p>}
     </section>
    </>}
    {tab==='room'&&<div className="hq-panel-body">
     {!active&&<p className="hq-empty">3D өрөө сонгоно уу.</p>}
     {active&&<>
      <h2>{active.label}</h2>
      <p className="hq-summary">{active.summary}</p>
      <div className="hq-metrics">{active.metrics.map(m=><article key={m.label}><small>{m.label}</small><strong>{m.value}</strong></article>)}</div>
      {roomAgents.length>0&&<div className="hq-agents">{roomAgents.map(agent=><article key={agent.id}><strong>{agent.name}</strong><small>{agent.duty}</small></article>)}</div>}
      {room==='archive'&&<div className="hq-agents">{HQ_ARCHIVE_FOLDERS.map(folder=><article key={folder}><strong>{folder}/</strong><small>Filing cabinet</small></article>)}</div>}
      <div className="hq-links">{active.links.map(link=><Link key={link.href+link.label} href={link.href}>{link.label}</Link>)}</div>
      {active.records.slice(0,6).map(item=><article className="hq-record" key={item.id}>
       <strong>{item.title}</strong>
       <p>{item.detail}</p>
       <small>{formatPerth(item.at)}</small>
      </article>)}
      {room==='audit'&&<>
       <button type="button" className="hq-system-link" onClick={()=>setSystemOpen(v=>!v)}>Системийн төлөв</button>
       {systemOpen&&<div className="hq-system">
        <p>AI: {capability?.aiMode??'off_cost_protected'}</p>
        <p>Caps: {capability?`${capability.usage.requests}/${capability.caps.dailyRequests} requests · ${capability.usage.tokens}/${capability.caps.dailyMaxTokens} tokens · $${capability.usage.usd}/$${capability.caps.dailyMaxUsd}`:'loading'}</p>
        <p>{capability?.note}</p>
        <button type="button" aria-pressed={synthetic} onClick={()=>setSynthetic(v=>!v)}>{synthetic?'Туршилтын горим асаалттай':'Туршилтын горим'}</button>
        <button type="button" disabled={busy} onClick={()=>{setSynthetic(true);setSubmitted(true);void post({action:'synthetic_cycle',objective:objective||undefined});}}>Туршилтын мөчлөг ажиллуулах</button>
       </div>}
      </>}
     </>}
    </div>}
    {tab==='comms'&&<div className="hq-panel-body">
     <h2>Харилцаа</h2>
     <div className="hq-command-row">
      <select value={commsDept} onChange={e=>setCommsDept(e.target.value)} aria-label="Хэлтэс шүүх">
       <option value="all">Бүгд</option>
       <option value="ceo">CEO</option>
       <option value="hr">HR</option>
       <option value="ops">Operations</option>
       <option value="finance">Finance</option>
       <option value="sales">Sales/BD</option>
       <option value="audit">Audit</option>
      </select>
      <select value={commsRound} onChange={e=>setCommsRound(e.target.value)} aria-label="Round шүүх">
       <option value="all">Бүх round</option>
       <option value="round1">Round 1</option>
       <option value="round2">Round 2</option>
       <option value="audit">Audit</option>
      </select>
     </div>
     {comms.length?comms.map(item=><article className="hq-record" key={item.id}>
      <strong>{item.sender} → {item.receiver}</strong>
      <p>{item.message}</p>
      <small>{formatPerth(item.at)}</small>
     </article>):<p className="hq-empty">Харилцаа хараахан алга.</p>}
     {cycle&&<>
      <h3>Эх өгөгдөл</h3>
      {cycle.audit.sourceData.map(item=><article className="hq-record" key={item.title}><strong>{item.title}</strong><p>{item.detail}</p></article>)}
      <h3>Банкны баталгаажсан орлого</h3>
      {cycle.audit.bankReceipts.map(item=><article className="hq-record" key={item.title}><strong>{item.title}</strong><p>{item.detail}</p></article>)}
      <h3>Хараат бус аудитын дүгнэлт</h3>
      {cycle.audit.findings.map(item=><article className="hq-record" key={item.title}><strong>{item.title}</strong><p>{item.detail}</p></article>)}
     </>}
    </div>}
   </aside>
  </div>
 </main>;
}

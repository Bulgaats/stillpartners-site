'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {formatPerth,type HqRoomId,type HqSummary} from '@/lib/office/hq-types';
import {agentsFor} from '@/lib/office/hq-org';
import type {HqBoard,HqCommandTarget,HqCommandUrgency} from '@/lib/office/hq-board';
import {syntheticHqSummary} from '@/lib/office/hq-synthetic';
import {HqScene} from './hq-scene';

type OfficeState={summary:HqSummary;board:HqBoard;storage:string;note?:string};
type PanelMode='closed'|'all'|HqRoomId;

const PRESETS=[
 {label:'Баримтын багц бэлдэх',text:'Баримтын багц бэлдэх: нийцэл болон ажилтны багц',department:'hr' as const},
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
 const [panel,setPanel]=useState<PanelMode>('closed');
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

 const room=panel!=='closed'&&panel!=='all'?panel:null;
 const panelOpen=panel!=='closed';

 const openRoom=useCallback((id:HqRoomId)=>{
  if(id==='owner')return;
  setPanel(id);
  sceneRef.current?.enter(id);
  requestAnimationFrame(()=>sceneRef.current?.resize());
 },[]);

 const goHome=useCallback(()=>{
  setPanel('closed');
  sceneRef.current?.reset();
  requestAnimationFrame(()=>sceneRef.current?.resize());
 },[]);

 const showAll=useCallback(()=>{
  setPanel('all');
  sceneRef.current?.reset();
  requestAnimationFrame(()=>sceneRef.current?.resize());
 },[]);

 const applyOffice=useCallback((next:OfficeState)=>{
  if(next.summary)setSummary(next.summary);
  if(next.board){
   setBoard(next.board);
   setSynthetic(Boolean(next.board.synthetic));
   const view=next.board.synthetic?syntheticHqSummary(next.board.cycle,next.summary?.today??summaryRef.current.today):next.summary;
   if(view){
    setSummary(view);
    sceneRef.current?.setSummary(view);
   }
   sceneRef.current?.setCycle(next.board.cycle);
  }else if(next.summary){
   setSummary(next.summary);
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
   observer.observe(canvas.parentElement??canvas);
   window.addEventListener('resize',onResize);
   return()=>{observer.disconnect();window.removeEventListener('resize',onResize);scene.stop();sceneRef.current=null;};
  }catch{
   setFallback(true);
  }
 },[openRoom]);

 useEffect(()=>{sceneRef.current?.setSummary(summary);},[summary]);
 useEffect(()=>{sceneRef.current?.setCycle(board?.cycle??null);},[board]);
 useEffect(()=>{sceneRef.current?.resize();},[panelOpen]);

 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   if(e.key==='Escape')goHome();
   if(e.key==='+'||e.key==='=')sceneRef.current?.zoomBy(1.18);
   if(e.key==='-'||e.key==='_')sceneRef.current?.zoomBy(.85);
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
 const showBusiness=panel==='all'||room==='ceo';

 return <main className={`hq${panelOpen?' panel-open':''}${synthetic?' synthetic':''}`}>
  <header className="hq-top">
   <div>
    <p className="hq-brand"><strong className="hq-mark">◩</strong> STILL PARTNERS</p>
    <small>3D HQ　/　PERTH</small>
   </div>
   <div className="hq-nav">
    {(synthetic||board?.synthetic)&&<span className="hq-test-pill">Туршилтын өгөгдөл</span>}
    <button type="button" onClick={showAll}>Бүх ажил</button>
   </div>
  </header>
  <section className="hq-stage" aria-label="3D Digital Office">
   <canvas ref={canvasRef} className="hq-canvas" aria-label="Still Partners digital office"/>
   <div ref={labelsRef} className="hq-labels"/>
   {fallback&&<section className="hq-fallback">
    <p>3D office did not load. Choose a room.</p>
    <div className="hq-fallback-grid">{(['ceo','hr','ops','finance','sales','audit','archive'] as HqRoomId[]).map(id=><button key={id} type="button" onClick={()=>openRoom(id)}>{summary.rooms[id].label}</button>)}</div>
   </section>}
  </section>
  <footer className="hq-foot">
   <div>
    <small>ЭХ МЭДЭЭ　{summary.today.replaceAll('-','.')}</small>
    <small>{(synthetic||board?.synthetic)?'Туршилтын өгөгдөл · бодит бүртгэл биш':'Шууд бүртгэл · зөвхөн уншина'}</small>
   </div>
   <nav className="hq-nav">
    <button type="button" onClick={goHome}>Төв</button>
    <button type="button" aria-label="Холдуулах" onClick={()=>sceneRef.current?.zoomBy(.85)}>−</button>
    <button type="button" aria-label="Ойртуулах" onClick={()=>sceneRef.current?.zoomBy(1.18)}>＋</button>
    <button type="button" onClick={()=>room?goHome():openRoom('ceo')}>{room?'Төвд буцах':'Дотор орох'}</button>
   </nav>
   <small className="hq-tip">Чирж эргүүлнэ · Алба сонгоно</small>
  </footer>
  {panelOpen&&<aside className="hq-panel" role="dialog" aria-label={panel==='all'?'Бүх ажил':active?.label}>
   <button type="button" className="hq-close" onClick={goHome} aria-label="Хаах">✕</button>
   <small>STILL PARTNERS　/　HQ</small>
   <h2>{panel==='all'?'Бүх ажил':active?.label}</h2>
   {error&&<p className="hq-error" role="alert">{error}</p>}
   {room==='ceo'&&active&&<>
    <small>НЭЭЛТТЭЙ {active.records.length}　/　НИЙТ {active.records.length}</small>
    {active.records.length?active.records.map(item=><article className="hq-task" key={item.id}>
     <strong>{item.title}</strong>
     <p>{item.detail}</p>
     <small>{item.id} · {formatPerth(item.at)}</small>
     {item.href&&<Link href={item.href}>Нээх</Link>}
    </article>):<p className="hq-empty">Энэ өрөөнд харуулах нээлттэй бүртгэл алга.</p>}
   </>}
   {showBusiness&&<>
    <h3>Шийдвэр хэрэгтэй</h3>
    {pending.length?pending.map(item=><article className="hq-record" key={item.id}>
     <strong>{item.action==='payment'?'Төлбөрийн ноорог':item.action==='external_email'?'Клиент имэйл ноорог':item.summary}</strong>
     <p>{item.summary}</p>
     <span className="hq-status">Зөвшөөрөл хүлээж байна</span>
     <button type="button" onClick={()=>void post({action:'decide_approval',id:item.id,decision:'approved'})}>Зөвшөөрөх</button>
     <button type="button" onClick={()=>void post({action:'decide_approval',id:item.id,decision:'rejected'})}>Татгалзах</button>
    </article>):<p className="hq-empty">Одоогоор шийдвэр хүлээсэн ажил алга.</p>}
    <h3>Хийгдэж байна</h3>
    {activeItems.length?activeItems.slice(0,6).map(item=><article className="hq-record" key={item.id}><strong>{item.title}</strong><p>{item.detail}</p></article>):<p className="hq-empty">Идэвхтэй ажил алга.</p>}
    <h3>Болсон</h3>
    {doneItems.length?doneItems.slice(0,6).map(item=><article className="hq-record" key={item.id}><strong>✓ {item.title}</strong><p>{item.detail}</p></article>):<p className="hq-empty">Дууссан ажил хараахан алга.</p>}
    <h3>Даалгавар өгөх</h3>
    <form onSubmit={e=>{e.preventDefault();submitCommand();}}>
     <input value={objective} onChange={e=>setObjective(e.target.value)} maxLength={2000} placeholder="AI CEO-д даалгавар бичих"/>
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
     <div className="hq-presets">{PRESETS.map(item=><button key={item.label} type="button" onClick={()=>{setObjective(item.text);setDepartment(item.department);}}>{item.label}</button>)}</div>
     <button type="submit" className="hq-main" disabled={busy||objective.trim().length<3}>Илгээх</button>
    </form>
    {submitted&&<p className="hq-calm">CEO хүлээж авлаа · бэлэн болмогц мэдэгдэнэ</p>}
   </>}
   {room&&room!=='ceo'&&active&&<>
    <p className="hq-summary">{active.records.length?active.summary:'Энэ өрөөнд харуулах нээлттэй бүртгэл алга.'}</p>
    {active.metrics.length>0&&<div className="hq-metrics">{active.metrics.map(m=><article key={m.label}><small>{m.label}</small><strong>{m.value}</strong></article>)}</div>}
    <small>НЭЭЛТТЭЙ {active.records.length}　/　НИЙТ {active.records.length}</small>
    {active.records.length?active.records.map(item=><article className="hq-task" key={item.id}>
     <strong>{item.title}</strong>
     <p>{item.detail}</p>
     <small>{item.id} · {formatPerth(item.at)}</small>
     {item.href&&<Link href={item.href}>Нээх</Link>}
    </article>):<p className="hq-empty">Энэ өрөөнд харуулах нээлттэй бүртгэл алга.</p>}
    {roomAgents.length>0&&roomAgents.map(agent=><article className="hq-record" key={agent.id}><strong>{agent.name}</strong><p>{agent.duty}</p></article>)}
    {active.links.map(link=><Link key={link.href+link.label} href={link.href}>{link.label}</Link>)}
    {room==='audit'&&<>
     <button type="button" className="hq-system-link" onClick={()=>setSystemOpen(v=>!v)}>Системийн төлөв</button>
     {systemOpen&&<div className="hq-system">
      <p>AI: {capability?.aiMode??'off_cost_protected'}</p>
      <p>Хязгаар: {capability?`${capability.usage.requests}/${capability.caps.dailyRequests} хүсэлт · ${capability.usage.tokens}/${capability.caps.dailyMaxTokens} токен · $${capability.usage.usd}/$${capability.caps.dailyMaxUsd}`:'ачаалж байна'}</p>
      <button type="button" aria-pressed={synthetic} onClick={()=>setSynthetic(v=>!v)}>{synthetic?'Туршилтын горим асаалттай':'Туршилтын горим'}</button>
      <button type="button" disabled={busy} onClick={()=>{setSynthetic(true);setSubmitted(true);void post({action:'synthetic_cycle',objective:objective||undefined});}}>Туршилтын мөчлөг ажиллуулах</button>
     </div>}
    </>}
   </>}
   {(showBusiness||room)&&<>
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
     <select value={commsRound} onChange={e=>setCommsRound(e.target.value)} aria-label="Үе шат шүүх">
      <option value="all">Бүх үе</option>
      <option value="round1">1-р тойрог</option>
      <option value="round2">2-р тойрог</option>
      <option value="audit">Аудит</option>
     </select>
    </div>
    {comms.length?comms.map(item=><article className="hq-record" key={item.id}>
     <strong>{item.sender} → {item.receiver}</strong>
     <p>{item.message}</p>
     <small>{formatPerth(item.at)}</small>
    </article>):<p className="hq-empty">Харилцаа хараахан алга.</p>}
    {cycle&&showBusiness&&<>
     <h3>Эх өгөгдөл</h3>
     {cycle.audit.sourceData.map(item=><article className="hq-record" key={item.title}><strong>{item.title}</strong><p>{item.detail}</p></article>)}
     <h3>Банкны баталгаажсан орлого</h3>
     {cycle.audit.bankReceipts.map(item=><article className="hq-record" key={item.title}><strong>{item.title}</strong><p>{item.detail}</p></article>)}
     <h3>Хараат бус аудитын дүгнэлт</h3>
     {cycle.audit.findings.map(item=><article className="hq-record" key={item.title}><strong>{item.title}</strong><p>{item.detail}</p></article>)}
    </>}
   </>}
  </aside>}
 </main>;
}

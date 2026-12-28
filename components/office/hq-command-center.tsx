'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {formatPerth,type HqRoomId,type HqSummary} from '@/lib/office/hq-types';
import {agentsFor} from '@/lib/office/hq-org';
import {hqCeoListedItems,taskStatusLabel,type HqBoard,type HqCommandTarget,type HqCommandUrgency} from '@/lib/office/hq-board';
import {HqScene} from './hq-scene';

type OfficeState={summary:HqSummary;board:HqBoard;storage:string;note?:string};
type PanelMode='closed'|'all'|HqRoomId;

const PRESETS=[
 {label:'Баримтын багц бэлдэх',text:'Баримтын багц бэлдэх: нийцэл болон ажилтны багц',department:'hr' as const},
 {label:'Өнөөдрийн төлбөрийн нэгтгэл',text:'Өнөөдрийн төлбөрийн нэгтгэл бэлдэх. Төлбөр хийхгүй.',department:'finance' as const},
 {label:'Клиентэд имэйл ноорог',text:'Клиентэд имэйл ноорог бэлдэх. Илгээхгүй.',department:'sales' as const},
 {label:'Шинэ ажил / тендер шалгах',text:'Шинэ ажил / тендер шалгах',department:'sales' as const}
];

export function HqCommandCenter({initial,pairHash=''}:{initial:HqSummary;pairHash?:string}){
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
 const [submitted,setSubmitted]=useState(false);
 const [commsDept,setCommsDept]=useState('all');
 const [pairState,setPairState]=useState<'idle'|'saving'|'done'|'error'>('idle');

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
   const view=next.summary;
   if(view){
    const listed=hqCeoListedItems(next.board);
    view.rooms.ceo.count=listed.pending.length+listed.active.length;
    view.rooms.ceo.warn=view.rooms.ceo.count>0;
    setSummary(view);
    sceneRef.current?.setSummary(view);
   }
   sceneRef.current?.setHandoffs(next.board.handoffs??[]);
  }else if(next.summary){
   setSummary(next.summary);
  }
 },[]);

 const refresh=useCallback(async(quiet=false)=>{
  if(!quiet){setBusy(true);setError('');}
  try{
   const res=await fetch('/api/office/hq/office',{cache:'no-store'});
   if(res.status===401){window.location.href='/login?next=%2Foffice%2Fhq';return;}
   if(!res.ok)throw new Error('load');
   applyOffice(await res.json() as OfficeState);
  }catch{
   if(!quiet)setError('Оффис шинэчлэгдсэнгүй. Дахин оролдоно уу.');
  }finally{if(!quiet)setBusy(false);}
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

 const submitCommand=useCallback(async()=>{
  if(objective.trim().length<3)return;
  setBusy(true);setError('');setSubmitted(false);
  try{
   const res=await fetch('/api/office/hq/office',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'objective',objective,urgency,department})});
   if(res.status===401){window.location.href='/login?next=%2Foffice%2Fhq';return;}
   const data=await res.json() as OfficeState&{error?:string};
   if(!res.ok)throw new Error(data.error||'request');
   applyOffice(data);
   setSubmitted(true);
   setObjective('');
  }catch(err){
   setError(err instanceof Error?err.message:'Даалгавар хадгалагдсангүй.');
  }finally{setBusy(false);}
 },[applyOffice,department,objective,urgency]);

 const confirmPair=useCallback(async()=>{
  if(!pairHash)return;
  setPairState('saving');
  try{
   const res=await fetch('/api/office/hq/pair',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'pair',hash:pairHash})});
   if(!res.ok)throw new Error('pair');
   setPairState('done');
   await refresh(true);
  }catch{setPairState('error');}
 },[pairHash,refresh]);

 const revokePair=useCallback(async()=>{
  setPairState('saving');
  try{
   const res=await fetch('/api/office/hq/pair',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'revoke'})});
   if(!res.ok)throw new Error('revoke');
   setPairState('idle');
   await refresh(true);
  }catch{setPairState('error');}
 },[refresh]);

 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{
  const timer=window.setInterval(()=>{void refresh(true);},8000);
  return()=>window.clearInterval(timer);
 },[refresh]);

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
 useEffect(()=>{sceneRef.current?.setHandoffs(board?.handoffs??[]);},[board]);
 useEffect(()=>{sceneRef.current?.resize();},[panelOpen]);

 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   const target=e.target as HTMLElement|null;
   if(target&&(target.tagName==='INPUT'||target.tagName==='TEXTAREA'||target.tagName==='SELECT'||target.isContentEditable))return;
   if(e.key==='Escape')goHome();
   if(e.key==='+'||e.key==='=')sceneRef.current?.zoomBy(1.18);
   if(e.key==='-'||e.key==='_')sceneRef.current?.zoomBy(.85);
  };
  window.addEventListener('keydown',onKey);
  return()=>window.removeEventListener('keydown',onKey);
 },[goHome]);

 const active=room?summary.rooms[room]:null;
 const listed=board?hqCeoListedItems(board):{pending:[],active:[],done:[],count:0};
 const pending=listed.pending;
 const doneItems=listed.done;
 const activeItems=listed.active;
 const stamp=(value:string|null|undefined)=>value?formatPerth(value):'';
 const comms=useMemo(()=>(board?.comms??[]).filter(item=>commsDept==='all'||item.department===commsDept),[board,commsDept]);
 const roomAgents=room?agentsFor(room):[];
 const showBusiness=panel==='all'||room==='ceo';

 return <main className={`hq${panelOpen?' panel-open':''}`}>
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
  {pairHash&&pairState!=='done'&&!panelOpen&&<section className="hq-fallback">
   <p>Гадаад туслахыг энэ оффистой холбох уу? Холбосны дараа туслах зөвхөн HQ самбарын даалгавар уншиж, үр дүн нийтэлнэ. Төлбөр, имэйл, устгал хийхгүй.</p>
   <button type="button" className="hq-main" disabled={pairState==='saving'} onClick={()=>void confirmPair()}>Холболтыг баталгаажуулах</button>
   {pairState==='error'&&<p className="hq-error">Холболт хадгалагдсангүй.</p>}
  </section>}
  {panelOpen&&<aside className="hq-panel" role="dialog" aria-label={panel==='all'?'Бүх ажил':active?.label}>
   <button type="button" className="hq-close" onClick={goHome} aria-label="Хаах">✕</button>
   <small>STILL PARTNERS　/　HQ</small>
   <h2>{panel==='all'?'Бүх ажил':active?.label}</h2>
   {error&&<p className="hq-error" role="alert">{error}</p>}
   {pairHash&&pairState!=='done'&&<section className="hq-system">
    <p>Гадаад туслахыг энэ оффистой холбох уу? Холбосны дараа туслах зөвхөн HQ самбарын даалгавар уншиж, үр дүн нийтэлнэ. Төлбөр, имэйл, устгал хийхгүй.</p>
    <button type="button" className="hq-main" disabled={pairState==='saving'} onClick={()=>void confirmPair()}>Холболтыг баталгаажуулах</button>
    {pairState==='error'&&<p className="hq-error">Холболт хадгалагдсангүй.</p>}
   </section>}
   {board?.paired&&<p className="hq-calm">Гадаад туслах холбогдсон. <button type="button" className="hq-system-link" onClick={()=>void revokePair()}>Холболтыг цуцлах</button></p>}
   {showBusiness&&<>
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
    {submitted&&<p className="hq-calm">Даалгавар хадгалагдлаа · туслах үр дүнг энд нийтэлнэ</p>}
    <small>НЭЭЛТТЭЙ {listed.pending.length+listed.active.length}　/　НИЙТ {listed.count}</small>
    <h3>Шийдвэр хэрэгтэй</h3>
    {pending.length?pending.map(item=><article className="hq-task" key={item.id}>
     <strong>{item.title}</strong>
     <p>{item.detail}</p>
     <span className="hq-status">Зөвшөөрөл хүлээж байна</span>
     <button type="button" onClick={()=>void post({action:'decide_approval',id:item.id,decision:'approved'})}>Шийдвэрийг бүртгэх · төлбөр, илгээлт хийхгүй</button>
     <button type="button" onClick={()=>void post({action:'decide_approval',id:item.id,decision:'rejected'})}>Татгалзсаныг бүртгэх · юу ч илгээхгүй</button>
    </article>):<p className="hq-empty">Одоогоор шийдвэр хүлээсэн ажил алга.</p>}
    <h3>Хийгдэж байна</h3>
    {activeItems.length?activeItems.map(item=><article className="hq-task" key={item.id}><strong>{item.title}</strong><p>{item.detail}</p><span className="hq-status">{taskStatusLabel(item.status)}</span></article>):<p className="hq-empty">Идэвхтэй ажил алга.</p>}
    <h3>Болсон</h3>
    {doneItems.length?doneItems.map(item=><article className="hq-task" key={item.id}><strong>✓ {item.title}</strong><p>{item.detail}</p></article>):<p className="hq-empty">Дууссан ажил хараахан алга.</p>}
   </>}
   {room&&room!=='ceo'&&active&&<>
    <p className="hq-summary">{active.records.length?active.summary:'Энэ өрөөнд харуулах нээлттэй бүртгэл алга.'}</p>
    {active.links.map(link=><Link key={link.href+link.label} href={link.href}>{link.label}</Link>)}
    {active.metrics.length>0&&<div className="hq-metrics">{active.metrics.map(m=><article key={m.label}><small>{m.label}</small><strong>{m.value}</strong></article>)}</div>}
    <small>НЭЭЛТТЭЙ {active.records.length}　/　НИЙТ {active.records.length}</small>
    {active.records.length?active.records.map(item=><article className="hq-task" key={item.id}>
     <strong>{item.title}</strong>
     <p>{item.detail}</p>
     {stamp(item.at)&&<small>{stamp(item.at)}</small>}
     {item.href&&<Link href={item.href}>Нээх</Link>}
    </article>):<p className="hq-empty">Энэ өрөөнд харуулах нээлттэй бүртгэл алга.</p>}
    {roomAgents.length>0&&roomAgents.map(agent=><article className="hq-record" key={agent.id}><strong>{agent.name}</strong><p>{agent.duty}</p></article>)}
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
    </div>
    {comms.length?comms.map(item=><article className="hq-record" key={item.id}>
     <strong>{item.sender} → {item.receiver}</strong>
     <p>{item.message}</p>
     {stamp(item.at)&&<small>{stamp(item.at)}</small>}
    </article>):<p className="hq-empty">Харилцаа хараахан алга.</p>}
    {showBusiness&&<>
     <h3>Хараат бус аудитын дүгнэлт</h3>
     {(board?.audit??[]).length?(board?.audit??[]).map(item=><article className="hq-record" key={item.id}><strong>{item.title}</strong><p>{item.detail}</p>{stamp(item.at)&&<small>{stamp(item.at)}</small>}</article>):<p className="hq-empty">Аудитын дүгнэлт хараахан нийтлэгдээгүй.</p>}
    </>}
   </>}
  </aside>}
 </main>;
}

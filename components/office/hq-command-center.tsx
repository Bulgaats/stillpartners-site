'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {formatPerth,type HqRoomId,type HqSummary} from '@/lib/office/hq-types';
import {HQ_AGENTS,HQ_ARCHIVE_FOLDERS,agentsFor} from '@/lib/office/hq-org';
import {HQ_BUSINESS_RULES} from '@/lib/office/hq-rules';
import type {HqBoard,HqCommandTarget,HqCommandTracker,HqCommandUrgency} from '@/lib/office/hq-board';
import {SYNTHETIC_BADGE} from '@/lib/office/hq-synthetic';
import {HqScene} from './hq-scene';

type OfficeState={summary:HqSummary;board:HqBoard;storage:string;note?:string;badge?:string|null};

const PRESETS=[
 {label:'Баримтын багц бэлдэх',text:'Баримтын багц бэлдэх: compliance болон worker pack',department:'hr' as const},
 {label:'Өнөөдрийн төлбөрийн нэгтгэл',text:'Өнөөдрийн төлбөрийн нэгтгэл / bank transfer table бэлдэх. Төлбөр хийхгүй.',department:'finance' as const},
 {label:'Клиентэд имэйл ноорог',text:'Клиентэд имэйл ноорог бэлдэх. Илгээхгүй.',department:'sales' as const},
 {label:'Шинэ ажил / тендер шалгах',text:'Шинэ ажил / тендер шалгах',department:'sales' as const}
];

const TRACKER: {id:HqCommandTracker;label:string}[]=[
 {id:'waiting',label:'Хүлээгдэж байна'},
 {id:'delegated',label:'CEO хуваарилсан'},
 {id:'working',label:'Хэлтэс ажиллаж байна'},
 {id:'audited',label:'Audit шалгасан'},
 {id:'awaiting_owner',label:'Owner зөвшөөрөл хүлээж байна'}
];

const MODE_LABEL={off_cost_protected:'Off / Cost-Protected',synthetic_sandbox:'Synthetic Sandbox',cloud_ai:'Cloud AI'} as const;

export function HqCommandCenter({initial}:{initial:HqSummary}){
 const canvasRef=useRef<HTMLCanvasElement>(null);
 const labelsRef=useRef<HTMLDivElement>(null);
 const sceneRef=useRef<HqScene|null>(null);
 const summaryRef=useRef(initial);
 const [summary,setSummary]=useState(initial);
 summaryRef.current=summary;
 const [board,setBoard]=useState<HqBoard|null>(null);
 const [note,setNote]=useState('');
 const [room,setRoom]=useState<HqRoomId|null>(null);
 const [overview,setOverview]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [fallback,setFallback]=useState(false);
 const [objective,setObjective]=useState('');
 const [urgency,setUrgency]=useState<HqCommandUrgency>('normal');
 const [department,setDepartment]=useState<HqCommandTarget>('all');
 const [synthetic,setSynthetic]=useState(false);
 const [commsOpen,setCommsOpen]=useState(false);
 const [commandOpen,setCommandOpen]=useState(true);
 const [commsDept,setCommsDept]=useState('all');
 const [commsRound,setCommsRound]=useState('all');

 const openRoom=useCallback((id:HqRoomId)=>{
  setRoom(id);
  setOverview(false);
  setCommsOpen(false);
  sceneRef.current?.enter(id);
 },[]);

 const goHome=useCallback(()=>{
  setRoom(null);
  setOverview(false);
  sceneRef.current?.reset();
 },[]);

 const showAll=useCallback(()=>{
  setRoom(null);
  setOverview(true);
  sceneRef.current?.overview();
 },[]);

 const applyOffice=useCallback((next:OfficeState)=>{
  if(next.summary)setSummary(next.summary);
  if(next.board){
   setBoard(next.board);
   setNote(next.note||next.board.capability.note);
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
   setError('Амьд оффис шинэчлэгдсэнгүй. Өмнөх уншилтыг харуулж байна.');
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
   setError(err instanceof Error?err.message:'HQ request failed');
  }finally{setBusy(false);}
 },[applyOffice,refresh]);

 const submitCommand=useCallback(()=>{
  if(objective.trim().length<3)return;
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
   window.addEventListener('resize',onResize);
   return()=>{window.removeEventListener('resize',onResize);scene.stop();sceneRef.current=null;};
  }catch{
   setFallback(true);
  }
 },[openRoom]);

 useEffect(()=>{sceneRef.current?.setSummary(summary);},[summary]);
 useEffect(()=>{sceneRef.current?.setCycle(board?.cycle??null);},[board]);

 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){goHome();setCommsOpen(false);}
   if(e.key==='+'||e.key==='=')sceneRef.current?.zoomBy(1.18);
   if(e.key==='-'||e.key==='_')sceneRef.current?.zoomBy(0.85);
  };
  window.addEventListener('keydown',onKey);
  return()=>window.removeEventListener('keydown',onKey);
 },[goHome]);

 const active=room?summary.rooms[room]:overview?summary.rooms.ceo:null;
 const capability=board?.capability;
 const cycle=board?.cycle??null;
 const roomTasks=board?.tasks.filter(task=>!room||task.department===room||(room==='ceo'&&task.department==='ceo'))??[];
 const roomAgents=room?agentsFor(room):HQ_AGENTS.filter(agent=>agent.role==='owner'||agent.role==='ceo');
 const latest=board?.objectives[0];
 const tracker=latest?.tracker??(cycle?'awaiting_owner':'waiting');
 const comms=useMemo(()=>(cycle?.comms??[]).filter(item=>(commsDept==='all'||item.department===commsDept)&&(commsRound==='all'||item.round===commsRound)),[cycle,commsDept,commsRound]);
 const mode=synthetic?'synthetic_sandbox':capability?.aiMode??'off_cost_protected';

 return <main className={`hq${synthetic?' synthetic':''}`}>
  <header className="hq-top">
   <div>
    <p className="hq-kicker">STILL PARTNERS · OWNER ABOVE CEO</p>
    <h1>Digital Office · Perth</h1>
    <p className="hq-sub">{MODE_LABEL[mode]} · {capability?`${capability.usage.requests}/${capability.caps.dailyRequests} req · ${capability.usage.tokens}/${capability.caps.dailyMaxTokens} tok · $${capability.usage.usd}/$${capability.caps.dailyMaxUsd}`:'caps loading'}</p>
   </div>
   <div className="hq-top-actions">
    <Link href="/office">Office</Link>
    <button type="button" onClick={()=>setCommsOpen(v=>!v)}>Агентуудын харилцаа</button>
    <button type="button" onClick={()=>void refresh()} disabled={busy}>{busy?'Working…':'Шинэчлэх'}</button>
   </div>
  </header>
  {synthetic&&<p className="hq-badge">{SYNTHETIC_BADGE} · Synthetic Verification Run · $0 API cost</p>}
  <div className="hq-stage">
   <canvas ref={canvasRef} className="hq-canvas" aria-label="Still Partners digital office"/>
   <div ref={labelsRef} className="hq-labels"/>
  </div>
  {!room&&!overview&&!commsOpen&&<nav className="hq-mobile-rooms" aria-label="HQ rooms">
   {Object.values(summary.rooms).map(r=><button key={r.id} type="button" onClick={()=>openRoom(r.id)}>{r.short} · {r.count}</button>)}
  </nav>}
  <form className={`hq-command${commandOpen?'':' collapsed'}`} onSubmit={e=>{e.preventDefault();submitCommand();}}>
   <button type="button" className="hq-command-toggle" aria-expanded={commandOpen} onClick={()=>setCommandOpen(v=>!v)}>AI CEO-д даалгавар өгөх {commandOpen?'▾':'▸'}</button>
   <div className="hq-command-body">
    <label>AI CEO-д даалгавар өгөх
     <input value={objective} onChange={e=>setObjective(e.target.value)} maxLength={2000} placeholder="Жишээ: баримтын багц бэлдээд клиентэд ноорог хий"/>
    </label>
    <div className="hq-command-row">
     <button type="button" aria-pressed={urgency==='normal'} onClick={()=>setUrgency('normal')}>Энгийн</button>
     <button type="button" aria-pressed={urgency==='urgent'} onClick={()=>setUrgency('urgent')}>Яаралтай</button>
     <select value={department} onChange={e=>setDepartment(e.target.value as HqCommandTarget)} aria-label="Target department">
      <option value="all">AI CEO бүгд</option>
      <option value="finance">Finance</option>
      <option value="ops">Operations</option>
      <option value="hr">HR</option>
      <option value="sales">Sales/BD</option>
     </select>
     <button type="submit" disabled={busy||objective.trim().length<3}>Өгөх</button>
    </div>
    <div className="hq-presets">{PRESETS.map(item=><button key={item.label} type="button" onClick={()=>{setObjective(item.text);setDepartment(item.department);}}>{item.label}</button>)}</div>
    <div className="hq-command-row">
     <button type="button" aria-pressed={synthetic} onClick={()=>setSynthetic(v=>!v)}>{synthetic?'Synthetic mode on':'Synthetic Verification Mode'}</button>
     <button type="button" disabled={busy} onClick={()=>void post({action:'synthetic_cycle',objective:objective||undefined})}>Run Synthetic Level 3 Cycle</button>
    </div>
    <ol className="hq-tracker">{TRACKER.map(step=><li key={step.id} className={TRACKER.findIndex(s=>s.id===tracker)>=TRACKER.findIndex(s=>s.id===step.id)?'on':''}>{step.label}</li>)}</ol>
   </div>
  </form>
  <p className="hq-live">{capability?.note||`Шууд бүртгэл · ${formatPerth(summary.generatedAt)}`}{note&&capability?` · ${note}`:''}</p>
  {error&&<p className="hq-error" role="alert">{error}</p>}
  {fallback&&<section className="hq-fallback">
   <p>3D office did not load. Choose a room.</p>
   <div className="hq-fallback-grid">{Object.values(summary.rooms).map(r=><button key={r.id} type="button" onClick={()=>openRoom(r.id)}>{r.label} · {r.count}</button>)}</div>
  </section>}
  <div className="hq-controls">
   <button type="button" onClick={goHome}>Төв</button>
   <button type="button" aria-label="Zoom out" onClick={()=>sceneRef.current?.zoomBy(0.85)}>−</button>
   <button type="button" aria-label="Zoom in" onClick={()=>sceneRef.current?.zoomBy(1.18)}>+</button>
   <button type="button" onClick={showAll}>Бүх ажил</button>
  </div>
  <footer className="hq-foot">
   <span>ЭХ МЭДЭЭ · {summary.today.replaceAll('-','.')} · work@stillpartners.net</span>
   <span>Owner → CEO → department teams · Archive is filing only</span>
  </footer>
  {commsOpen&&<aside className="hq-panel hq-comms" role="dialog" aria-label="Live Agent Comms">
   <button type="button" className="hq-close" onClick={()=>setCommsOpen(false)} aria-label="Хаах">✕</button>
   <p className="hq-kicker">LIVE AGENT COMMS</p>
   <h2>Агентуудын харилцаа</h2>
   <div className="hq-command-row">
    <select value={commsDept} onChange={e=>setCommsDept(e.target.value)} aria-label="Filter department">
     <option value="all">Бүх алба</option>
     <option value="ceo">CEO</option>
     <option value="hr">HR</option>
     <option value="ops">Operations</option>
     <option value="finance">Finance</option>
     <option value="sales">Sales/BD</option>
     <option value="audit">Audit</option>
    </select>
    <select value={commsRound} onChange={e=>setCommsRound(e.target.value)} aria-label="Filter round">
     <option value="all">Бүх round</option>
     <option value="round1">Round 1 Handoff</option>
     <option value="round2">Round 2 Reply</option>
     <option value="audit">Audit Check</option>
    </select>
   </div>
   {comms.length?comms.map(item=><article className="hq-record" key={item.id}>
    <strong>{item.sender} → {item.receiver}</strong>
    <p>{item.message}</p>
    <small>{formatPerth(item.at)} · {item.round} · {item.evidenceRef} · {item.status}</small>
   </article>):<p className="hq-empty">No agent conversation yet. Run a Synthetic Level 3 Cycle or give the CEO an objective.</p>}
   {cycle&&<>
    <h3>Эх өгөгдөл · Source Data</h3>
    {cycle.audit.sourceData.map(item=><article className="hq-record" key={item.title}><strong>{item.title}</strong><p>{item.detail}</p></article>)}
    <h3>Банкны баталгаажсан орлого · Confirmed Bank Receipts</h3>
    {cycle.audit.bankReceipts.map(item=><article className="hq-record" key={item.title}><strong>{item.title}</strong><p>{item.detail}</p><small>{item.confirmed?'Confirmed':'Not confirmed'}</small></article>)}
    <h3>Хараат бус аудитын дүгнэлт · Independent Audit Findings</h3>
    {cycle.audit.findings.map(item=><article className="hq-record" key={item.title}><strong>{item.severity} · {item.title}</strong><p>{item.detail}</p></article>)}
   </>}
  </aside>}
  {(active||overview)&&!commsOpen&&<aside className="hq-panel" role="dialog" aria-label={overview?'Бүх ажил':active?.label}>
   <button type="button" className="hq-close" onClick={goHome} aria-label="Хаах">✕</button>
   <p className="hq-kicker">STILL PARTNERS / OFFICE</p>
   <h2>{overview?'Бүх ажил':room==='ceo'||room==='owner'?'Owner’s CEO Watch':active?.label}</h2>
   {(room==='ceo'||room==='owner')&&<>
    <p className="hq-summary">{cycle?.ceoSummary||'Give the CEO an objective. A model plan appears only when Cloud AI is on and under the daily caps.'}</p>
    <div className="hq-metrics">
     <article><small>Objective</small><strong>{cycle?.objective||latest?.text||'None yet'}</strong></article>
     <article><small>Cycle phase</small><strong>{cycle?({idle:'Idle',round1:'Round 1 Collect & Delegate',round2:'Round 2 Inter-Department Replies',round3:'Round 3 Independent Audit',approval:'Owner Approval Queue'}[cycle.phase]):'Idle'}</strong></article>
     <article><small>Mode</small><strong>{cycle?.label||MODE_LABEL[mode]}</strong></article>
     <article><small>Pending decisions</small><strong>{board?.approvals.filter(a=>a.status==='pending').length??0}</strong></article>
    </div>
   </>}
   {!overview&&active&&room!=='ceo'&&room!=='owner'&&<>
    <p className="hq-summary">{active.summary}</p>
    <div className="hq-metrics">{active.metrics.map(m=><article key={m.label}><small>{m.label}</small><strong>{m.value}</strong>{m.hint&&<span>{m.hint}</span>}</article>)}</div>
   </>}
   {!overview&&active&&<>
    <h3>Working agents</h3>
    <div className="hq-agents">{roomAgents.map(agent=><article key={agent.id}><strong>{agent.name}</strong><small>{agent.role} · {agent.duty}</small></article>)}</div>
    {room&&room!=='archive'&&room!=='ceo'&&room!=='owner'&&<button type="button" className="hq-refresh" disabled={busy} onClick={()=>void post({action:'department',department:room,objective:objective||active.summary})}>Run collect → prepare → verify</button>}
    {room==='archive'&&<div className="hq-agents">{HQ_ARCHIVE_FOLDERS.map(folder=><article key={folder}><strong>{folder}/</strong><small>Filing cabinet folder</small></article>)}</div>}
    <div className="hq-links">{active.links.map(link=><Link key={link.href+link.label} href={link.href}>{link.label} · Ажлын хэсэг рүү орох</Link>)}</div>
    <h3>Department work</h3>
    {roomTasks.length?roomTasks.slice(0,8).map(task=><article className="hq-record" key={task.id}>
     <strong>{task.stage} · {task.title}</strong>
     <p>{task.evidence}</p>
     <small>{formatPerth(task.createdAt)} · {task.status}</small>
    </article>):<p className="hq-empty">No HQ task yet. Live records below are the current source.</p>}
    <h3>Live records</h3>
    {active.records.length?active.records.map(item=><article className="hq-record" key={item.id}>
     <strong>{item.title}</strong>
     <p>{item.detail}</p>
     <small>{formatPerth(item.at)}</small>
     {item.href&&<Link href={item.href}>Нээх →</Link>}
    </article>):<p className="hq-empty">Энэ албанд харуулах амьд бүртгэл алга.</p>}
    {active.notes.map(item=><p className="hq-note" key={item}>{item}</p>)}
   </>}
   {overview&&<>
    <p className="hq-summary">Owner objectives, CEO plans, department handoffs and approval decisions.</p>
    {board?.objectives.slice(0,4).map(item=><article className="hq-record" key={item.id}><strong>{item.status} · {item.text}</strong><small>{formatPerth(item.createdAt)} · {item.tracker||'waiting'}</small></article>)}
    {board?.plans.slice(0,3).map(plan=><article className="hq-record" key={plan.id}><strong>{plan.coverage}</strong><p>{plan.summary}</p></article>)}
    <h3>Owner approvals</h3>
    {board?.approvals.length?board.approvals.slice(0,6).map(item=><article className="hq-record" key={item.id}>
     <strong>{item.action} · {item.status}</strong>
     <p>{item.summary}</p>
     {item.status==='pending'&&<div className="hq-links"><button type="button" onClick={()=>void post({action:'decide_approval',id:item.id,decision:'approved'})}>Approve</button><button type="button" onClick={()=>void post({action:'decide_approval',id:item.id,decision:'rejected'})}>Reject</button></div>}
    </article>):<p className="hq-empty">No pending protected actions. HQ cannot pay, send or delete.</p>}
    <h3>Business rules</h3>
    {HQ_BUSINESS_RULES.map(rule=><p className="hq-note" key={rule}>{rule}</p>)}
   </>}
  </aside>}
 </main>;
}

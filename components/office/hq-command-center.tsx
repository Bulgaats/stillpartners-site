'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {formatPerth,type HqRoomId,type HqSummary} from '@/lib/office/hq-types';
import {HQ_AGENTS,HQ_ARCHIVE_FOLDERS,agentsFor} from '@/lib/office/hq-org';
import {HQ_BUSINESS_RULES} from '@/lib/office/hq-rules';
import type {HqBoard} from '@/lib/office/hq-board';
import {HqScene} from './hq-scene';

type OfficeState={summary:HqSummary;board:HqBoard;storage:string;note?:string};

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

 const openRoom=useCallback((id:HqRoomId)=>{
  setRoom(id);
  setOverview(false);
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
  setSummary(next.summary);
  setBoard(next.board);
  setNote(next.note||next.board.capability.note);
  sceneRef.current?.setSummary(next.summary);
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
   if(data.summary&&data.board)applyOffice(data);
   else await refresh();
  }catch(err){
   setError(err instanceof Error?err.message:'HQ request failed');
  }finally{setBusy(false);}
 },[applyOffice,refresh]);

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

 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   if(e.key==='Escape')goHome();
   if(e.key==='+'||e.key==='=')sceneRef.current?.zoomBy(1.18);
   if(e.key==='-'||e.key==='_')sceneRef.current?.zoomBy(0.85);
  };
  window.addEventListener('keydown',onKey);
  return()=>window.removeEventListener('keydown',onKey);
 },[goHome]);

 const active=room?summary.rooms[room]:overview?summary.rooms.ceo:null;
 const capability=board?.capability;
 const roomTasks=board?.tasks.filter(task=>!room||task.department===room||(room==='ceo'&&task.department==='ceo'))??[];
 const roomAgents=room?agentsFor(room):HQ_AGENTS.filter(agent=>agent.role==='owner'||agent.role==='ceo');

 return <main className="hq">
  <canvas ref={canvasRef} className="hq-canvas" aria-label="Still Partners digital office"/>
  <div ref={labelsRef} className="hq-labels"/>
  <header className="hq-top">
   <div>
    <p className="hq-kicker">STILL PARTNERS · OWNER ABOVE CEO</p>
    <h1>Digital Office · Perth</h1>
    <p className="hq-sub">LIVE OFFICE · AI ONLY WHEN CONFIGURED · APPROVAL REQUIRED FOR PAY / SEND / DELETE</p>
   </div>
   <div className="hq-top-actions">
    <Link href="/office">Office</Link>
    <button type="button" onClick={()=>void refresh()} disabled={busy}>{busy?'Working…':'Шинэчлэх'}</button>
   </div>
  </header>
  <form className="hq-objective" onSubmit={e=>{e.preventDefault();if(objective.trim())void post({action:'objective',objective});}}>
   <label>Owner objective for the AI CEO
    <input value={objective} onChange={e=>setObjective(e.target.value)} maxLength={2000} placeholder="Find money leaks and set this week’s priorities"/>
   </label>
   <button type="submit" disabled={busy||objective.trim().length<3}>Give to CEO</button>
  </form>
  <p className="hq-live">{capability?`${capability.status} · ${capability.note}`:`Шууд бүртгэл · ${formatPerth(summary.generatedAt)}`}{note&&capability?` · ${note}`:''}</p>
  {error&&<p className="hq-error" role="alert">{error}</p>}
  {fallback&&<section className="hq-fallback">
   <p>3D office did not load. Choose a room.</p>
   <div className="hq-fallback-grid">{Object.values(summary.rooms).map(r=><button key={r.id} type="button" onClick={()=>openRoom(r.id)}>{r.label} · {r.count}</button>)}</div>
  </section>}
  {!room&&!overview&&<nav className="hq-mobile-rooms" aria-label="HQ rooms">
   {Object.values(summary.rooms).map(r=><button key={r.id} type="button" onClick={()=>openRoom(r.id)}>{r.short} · {r.count}</button>)}
  </nav>}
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
  {(active||overview)&&<aside className="hq-panel" role="dialog" aria-label={overview?'Бүх ажил':active?.label}>
   <button type="button" className="hq-close" onClick={goHome} aria-label="Хаах">✕</button>
   <p className="hq-kicker">STILL PARTNERS / OFFICE</p>
   <h2>{overview?'Бүх ажил':active?.label}</h2>
   {!overview&&active&&<>
    <p className="hq-summary">{active.summary}</p>
    <div className="hq-metrics">{active.metrics.map(m=><article key={m.label}><small>{m.label}</small><strong>{m.value}</strong>{m.hint&&<span>{m.hint}</span>}</article>)}</div>
    <h3>Working agents</h3>
    <div className="hq-agents">{roomAgents.map(agent=><article key={agent.id}><strong>{agent.name}</strong><small>{agent.role} · {agent.duty}</small></article>)}</div>
    {room&&room!=='archive'&&room!=='ceo'&&<button type="button" className="hq-refresh" disabled={busy} onClick={()=>void post({action:'department',department:room,objective:objective||active.summary})}>Run collect → prepare → verify</button>}
    {room==='ceo'&&<p className="hq-note">Give the CEO an objective above. A plan appears only after a real model or queued assistant run. Collected evidence is live Office data, not AI.</p>}
    {room==='archive'&&<div className="hq-agents">{HQ_ARCHIVE_FOLDERS.map(folder=><article key={folder}><strong>{folder}/</strong><small>Filing cabinet folder</small></article>)}</div>}
    <div className="hq-links">{active.links.map(link=><Link key={link.href+link.label} href={link.href}>{link.label} · Ажлын хэсэг рүү орох</Link>)}</div>
    <button type="button" className="hq-refresh" onClick={()=>void refresh()} disabled={busy}>Шинэчлэх</button>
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
    {board?.objectives.slice(0,4).map(item=><article className="hq-record" key={item.id}><strong>{item.status} · {item.text}</strong><small>{formatPerth(item.createdAt)}</small></article>)}
    {board?.plans.slice(0,3).map(plan=><article className="hq-record" key={plan.id}><strong>CEO plan · {plan.source}{plan.model?` · ${plan.model}`:''}</strong><p>{plan.summary}</p><small>{plan.coverage}</small></article>)}
    {board?.handoffs.slice(0,6).map(item=><article className="hq-record" key={item.id}><strong>{item.from} → {item.to}</strong><p>{item.item}</p><small>{item.verified?'Verified handoff':'Not independently verified'}</small></article>)}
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

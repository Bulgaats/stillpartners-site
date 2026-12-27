'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {formatPerth,type HqRoomId,type HqSummary} from '@/lib/office/hq-types';
import {HqScene} from './hq-scene';

export function HqCommandCenter({initial}:{initial:HqSummary}){
 const canvasRef=useRef<HTMLCanvasElement>(null);
 const labelsRef=useRef<HTMLDivElement>(null);
 const sceneRef=useRef<HqScene|null>(null);
 const summaryRef=useRef(initial);
 const [summary,setSummary]=useState(initial);
 summaryRef.current=summary;
 const [room,setRoom]=useState<HqRoomId|null>(null);
 const [overview,setOverview]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [fallback,setFallback]=useState(false);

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

 const refresh=useCallback(async()=>{
  setBusy(true);setError('');
  try{
   const res=await fetch('/api/office/hq/summary',{cache:'no-store'});
   if(res.status===401){window.location.href='/login?next=%2Foffice%2Fhq';return;}
   if(!res.ok)throw new Error('load');
   const next=await res.json() as HqSummary;
   setSummary(next);
   sceneRef.current?.setSummary(next);
  }catch{
   setError('Амьд тоо шинэчлэгдсэнгүй. Өмнөх уншилтыг харуулж байна.');
  }finally{setBusy(false);}
 },[]);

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
 const allRecords=overview?Object.values(summary.rooms).flatMap(r=>r.records.map(item=>({...item,room:r.short}))):[];

 return <main className="hq">
  <canvas ref={canvasRef} className="hq-canvas" aria-label="Still Partners 3D HQ"/>
  <div ref={labelsRef} className="hq-labels"/>
  <header className="hq-top">
   <div>
    <p className="hq-kicker">STILL PARTNERS</p>
    <h1>3D HQ · Perth</h1>
    <p className="hq-sub">LOCAL REFERENCE · LIVE OFFICE DATA · READ ONLY</p>
   </div>
   <div className="hq-top-actions">
    <Link href="/office">Office</Link>
    <button type="button" onClick={()=>void refresh()} disabled={busy}>{busy?'Шинэчилж байна…':'Шинэчлэх'}</button>
   </div>
  </header>
  <p className="hq-live">Шууд бүртгэл · {formatPerth(summary.generatedAt)}{summary.unavailable.length?` · Зарим хүснэгт уншигдсангүй: ${summary.unavailable.join(', ')}`:''}</p>
  {error&&<p className="hq-error" role="alert">{error}</p>}
  {fallback&&<section className="hq-fallback">
   <p>3D график ачаалагдсангүй. Албаа сонгоно уу.</p>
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
   <span>ЭХ МЭДЭЭ · {summary.today.replaceAll('-','.')} · HQ · ҮҮЛЭНД ХАДГАЛАХГҮЙ</span>
   <span>Чирж эргүүлнэ · Алба сонгоно</span>
  </footer>
  {(active||overview)&&<aside className="hq-panel" role="dialog" aria-label={overview?'Бүх ажил':active?.label}>
   <button type="button" className="hq-close" onClick={goHome} aria-label="Хаах">✕</button>
   <p className="hq-kicker">STILL PARTNERS / HQ</p>
   <h2>{overview?'Бүх ажил':active?.label}</h2>
   {!overview&&active&&<>
    <p className="hq-summary">{active.summary}</p>
    <div className="hq-metrics">{active.metrics.map(m=><article key={m.label}><small>{m.label}</small><strong>{m.value}</strong>{m.hint&&<span>{m.hint}</span>}</article>)}</div>
    <div className="hq-links">{active.links.map(link=><Link key={link.href+link.label} href={link.href}>{link.label} · Ажлын хэсэг рүү орох</Link>)}</div>
    <button type="button" className="hq-refresh" onClick={()=>void refresh()} disabled={busy}>Шинэчлэх</button>
    <h3>Сүүлийн бүртгэл</h3>
    {active.records.length?active.records.map(item=><article className="hq-record" key={item.id}>
     <strong>{item.title}</strong>
     <p>{item.detail}</p>
     <small>{formatPerth(item.at)}</small>
     {item.href&&<Link href={item.href}>Нээх →</Link>}
    </article>):<p className="hq-empty">Энэ албанд харуулах амьд бүртгэл алга.</p>}
    {active.notes.map(note=><p className="hq-note" key={note}>{note}</p>)}
   </>}
   {overview&&<>
    <p className="hq-summary">Бүх албаны нээлттэй ажил. Тоо нь амьд Office бүртгэлээс уншина.</p>
    <div className="hq-metrics">{Object.values(summary.rooms).map(r=><article key={r.id}><small>{r.label}</small><strong>{r.count}</strong></article>)}</div>
    <button type="button" className="hq-refresh" onClick={()=>void refresh()} disabled={busy}>Шинэчлэх</button>
    {allRecords.length?allRecords.slice(0,24).map(item=><article className="hq-record" key={item.room+item.id}>
     <strong>{item.room} · {item.title}</strong>
     <p>{item.detail}</p>
     <small>{formatPerth(item.at)}</small>
    </article>):<p className="hq-empty">Нээлттэй бүртгэл алга.</p>}
   </>}
  </aside>}
 </main>;
}

import {HQ_ROOM_ORDER,type HqRoomId,type HqSummary} from '@/lib/office/hq-types';
import {cycleBeams,type HqLevel3Cycle} from '@/lib/office/hq-cycle';

export type HqSceneState={
 yaw:number;
 pitch:number;
 zoom:number;
 room:HqRoomId|null;
 overview:boolean;
};

type Pod={
 id:HqRoomId;
 x:number;
 y:number;
 z:number;
 color:string;
 gold:boolean;
};

const COLORS:Record<HqRoomId,string>={
 owner:'#f7e7b0',
 ceo:'#f0c14b',
 hr:'#5ee0c5',
 ops:'#4cc3ff',
 finance:'#62d48a',
 sales:'#6aa8ff',
 archive:'#b794f6',
 audit:'#f0a35e'
};

const RING:HqRoomId[]=['hr','ops','finance','sales','audit'];

function pods():Pod[]{
 const list:Pod[]=[
  {id:'owner',x:0,y:0,z:-8.6,color:COLORS.owner,gold:true},
  {id:'ceo',x:0,y:0,z:0,color:COLORS.ceo,gold:true}
 ];
 RING.forEach((id,i)=>{
  const a=-Math.PI/2+i*(Math.PI*2/RING.length);
  list.push({id,x:Math.cos(a)*13.2,y:0,z:Math.sin(a)*11.4,color:COLORS[id],gold:false});
 });
 list.push({id:'archive',x:0,y:0,z:16.8,color:COLORS.archive,gold:false});
 return list;
}

function clamp(n:number,a:number,b:number){return Math.max(a,Math.min(b,n));}
function mobileShort(id:HqRoomId){
 return ({owner:'Эзэмшигч',ceo:'Захирал',hr:'HR',ops:'Ops',finance:'Санхүү',sales:'Борлуулалт',archive:'Архив',audit:'Аудит'} as Record<HqRoomId,string>)[id];
}

export class HqScene{
 readonly canvas:HTMLCanvasElement;
 private ctx:CanvasRenderingContext2D;
 private pods=pods();
 private state:HqSceneState={yaw:0.42,pitch:0.92,zoom:1,room:null,overview:false};
 private target={yaw:0.42,pitch:0.92,zoom:1,lookX:0,lookY:0.4,lookZ:0,dist:58};
 private cam={x:0,y:40,z:42,lookX:0,lookY:0.4,lookZ:0};
 private summary:HqSummary|null=null;
 private cycle:HqLevel3Cycle|null=null;
 private raf=0;
 private running=false;
 private pointer:{id:number;x:number;y:number;yaw:number;pitch:number}|null=null;
 private pinch:number|null=null;
 private onPick:(id:HqRoomId)=>void;
 private labels:HTMLElement;
 private reduced=false;

 constructor(canvas:HTMLCanvasElement,labels:HTMLElement,onPick:(id:HqRoomId)=>void){
  const ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('Canvas unavailable');
  this.canvas=canvas;
  this.ctx=ctx;
  this.labels=labels;
  this.onPick=onPick;
  this.reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  this.bind();
  this.resize();
  this.reset();
 }

 setSummary(summary:HqSummary){this.summary=summary;this.syncLabels();}
 setCycle(cycle:HqLevel3Cycle|null){this.cycle=cycle;}

 getState(){return this.state;}

 start(){
  if(this.running)return;
  this.running=true;
  const tick=(t:number)=>{
   if(!this.running)return;
   this.frame(t);
   this.raf=requestAnimationFrame(tick);
  };
  this.raf=requestAnimationFrame(tick);
 }

 stop(){
  this.running=false;
  cancelAnimationFrame(this.raf);
 }

 resize(){
  const dpr=Math.min(window.devicePixelRatio||1,1.7);
  const w=this.canvas.clientWidth||window.innerWidth;
  const h=this.canvas.clientHeight||window.innerHeight;
  this.canvas.width=Math.max(1,Math.floor(w*dpr));
  this.canvas.height=Math.max(1,Math.floor(h*dpr));
  this.ctx.setTransform(dpr,0,0,dpr,0,0);
  if(!this.state.room&&!this.state.overview)this.reset();
 }

 reset(){
  const compact=this.canvas.clientWidth<760||this.canvas.clientHeight<420;
  this.state={yaw:0.42,pitch:compact?1.08:0.92,zoom:1,room:null,overview:false};
  this.target={yaw:0.42,pitch:compact?1.08:0.92,zoom:1,lookX:0,lookY:0.4,lookZ:compact?0:2.2,dist:compact?(this.canvas.clientHeight<320?50:58):62};
  this.syncLabels();
 }

 overview(){
  this.state.room=null;
  this.state.overview=true;
  this.target={yaw:0.2,pitch:1.12,zoom:0.82,lookX:0,lookY:0.2,lookZ:0,dist:this.canvas.clientWidth<760?92:72};
  this.syncLabels();
 }

 zoomBy(factor:number){
  this.state.zoom=clamp(this.state.zoom*factor,0.62,2.35);
  this.target.zoom=this.state.zoom;
 }

 enter(id:HqRoomId){
  const pod=this.pods.find(p=>p.id===id);
  if(!pod)return;
  this.state.room=id;
  this.state.overview=false;
  this.target.lookX=pod.x;
  this.target.lookY=1.35;
  this.target.lookZ=pod.z;
  this.target.dist=id==='ceo'||id==='owner'?11.5:10.2;
  this.target.pitch=0.38;
  this.target.yaw=Math.atan2(pod.x,pod.z+0.001);
  this.syncLabels();
 }

 private bind(){
  const el=this.canvas;
  el.addEventListener('pointerdown',e=>{
   el.setPointerCapture(e.pointerId);
   this.pointer={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:this.state.yaw,pitch:this.state.pitch};
  });
  el.addEventListener('pointermove',e=>{
   if(!this.pointer||this.pointer.id!==e.pointerId)return;
   this.state.yaw=this.pointer.yaw-(e.clientX-this.pointer.x)*0.006;
   this.state.pitch=clamp(this.pointer.pitch+(e.clientY-this.pointer.y)*0.004,0.28,1.42);
   this.target.yaw=this.state.yaw;
   this.target.pitch=this.state.pitch;
  });
  const end=(e:PointerEvent)=>{
   if(!this.pointer||this.pointer.id!==e.pointerId)return;
   const moved=Math.hypot(e.clientX-this.pointer.x,e.clientY-this.pointer.y);
   this.pointer=null;
   if(moved<8)this.pick(e.clientX,e.clientY);
  };
  el.addEventListener('pointerup',end);
  el.addEventListener('pointercancel',()=>{this.pointer=null;});
  el.addEventListener('wheel',e=>{
   e.preventDefault();
   this.zoomBy(Math.exp(-e.deltaY*0.001));
  },{passive:false});
  el.addEventListener('touchstart',e=>{
   if(e.touches.length===2)this.pinch=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
  },{passive:true});
  el.addEventListener('touchmove',e=>{
   if(e.touches.length===2&&this.pinch){
    const dist=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
    this.zoomBy(dist/this.pinch);
    this.pinch=dist;
   }
  },{passive:true});
  el.addEventListener('touchend',()=>{this.pinch=null;});
 }

 private pick(clientX:number,clientY:number){
  const rect=this.canvas.getBoundingClientRect();
  const x=clientX-rect.left,y=clientY-rect.top;
  let best: {id:HqRoomId;d:number}|null=null;
  for(const pod of this.pods){
   const p=this.project(pod.x,1.4,pod.z);
   if(!p||p.z<0)continue;
   const d=Math.hypot(p.x-x,p.y-y);
   const radius=pod.gold?54:46;
   if(d<radius&&(!best||d<best.d))best={id:pod.id,d};
  }
  if(best)this.onPick(best.id);
 }

 private project(x:number,y:number,z:number){
  const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
  const dx=x-this.cam.lookX,dy=y-this.cam.lookY,dz=z-this.cam.lookZ;
  const cy=Math.cos(this.state.yaw),sy=Math.sin(this.state.yaw);
  const cp=Math.cos(this.state.pitch),sp=Math.sin(this.state.pitch);
  const rx=dx*cy-dz*sy;
  const rz=dx*sy+dz*cy;
  const ry=dy*cp-rz*sp;
  const rz2=dy*sp+rz*cp;
  const depth=rz2+this.target.dist/this.state.zoom;
  if(depth<=0.2)return null;
  const f=Math.min(w,h)*0.92;
  return {x:w/2+(rx*f)/depth,y:h/2-(ry*f)/depth,z:depth,s:f/depth};
 }

 private frame(t:number){
  const lerp=this.reduced?1:0.085;
  this.state.yaw+=(this.target.yaw-this.state.yaw)*lerp;
  this.state.pitch+=(this.target.pitch-this.state.pitch)*lerp;
  this.state.zoom+=(this.target.zoom-this.state.zoom)*lerp;
  this.cam.lookX+=(this.target.lookX-this.cam.lookX)*lerp;
  this.cam.lookY+=(this.target.lookY-this.cam.lookY)*lerp;
  this.cam.lookZ+=(this.target.lookZ-this.cam.lookZ)*lerp;
  this.draw(t/1000);
  this.placeLabels();
 }

 private draw(time:number){
  const ctx=this.ctx,w=this.canvas.clientWidth,h=this.canvas.clientHeight;
  ctx.clearRect(0,0,w,h);
  const bg=ctx.createRadialGradient(w*0.5,h*0.42,40,w*0.5,h*0.5,Math.max(w,h)*0.72);
  bg.addColorStop(0,'#123056');
  bg.addColorStop(0.55,'#071526');
  bg.addColorStop(1,'#040b14');
  ctx.fillStyle=bg;
  ctx.fillRect(0,0,w,h);
  this.drawGrid();
  this.drawRing(17.6,'#1d4f78');
  this.drawRing(16.2,'#2a6ea0');
  this.drawRing(8.4,'#163a5c');
  this.drawSpokes();
  this.drawHandoffs(time);
  this.drawCycleBeams(time);
  const ordered=[...this.pods].sort((a,b)=>(this.project(b.x,0,b.z)?.z??0)-(this.project(a.x,0,a.z)?.z??0));
  for(const pod of ordered)this.drawPod(pod,time);
 }

 private drawGrid(){
  const ctx=this.ctx;
  ctx.strokeStyle='rgba(70,140,190,0.16)';
  ctx.lineWidth=1;
  for(let i=-24;i<=24;i+=2){
   this.line(-24,-0.9,i,24,-0.9,i);
   this.line(i,-0.9,-24,i,-0.9,24);
  }
 }

 private drawRing(radius:number,color:string){
  const ctx=this.ctx;
  ctx.beginPath();
  for(let i=0;i<=64;i++){
   const a=i/64*Math.PI*2;
   const p=this.project(Math.cos(a)*radius,-0.35,Math.sin(a)*radius);
   if(!p)continue;
   if(i===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y);
  }
  ctx.strokeStyle=color;
  ctx.lineWidth=1.4;
  ctx.stroke();
 }

 private drawCycleBeams(time:number){
  const beams=cycleBeams(this.cycle);
  for(const [i,beam] of beams.entries()){
   const from=this.pods.find(p=>p.id===beam.from),to=this.pods.find(p=>p.id===beam.to);
   if(!from||!to)continue;
   const a=this.project(from.x,0.35,from.z),b=this.project(to.x,0.35,to.z);
   if(!a||!b)continue;
   const color=beam.round==='audit'?'#f0a35e':beam.round==='round2'?'#62d48a':'#7ec8ff';
   this.ctx.strokeStyle=color+'cc';
   this.ctx.lineWidth=2.2;
   this.ctx.beginPath();
   this.ctx.moveTo(a.x,a.y);
   this.ctx.lineTo(b.x,b.y);
   this.ctx.stroke();
   const u=this.reduced?0.5:((time*0.42+i*0.11)%1);
   this.ctx.fillStyle='#ffffff';
   this.ctx.beginPath();
   this.ctx.arc(a.x+(b.x-a.x)*u,a.y+(b.y-a.y)*u,3.4,0,Math.PI*2);
   this.ctx.fill();
  }
 }

 private drawSpokes(){
  const ceo=this.pods.find(p=>p.id==='ceo')!;
  for(const pod of this.pods.filter(p=>p.id!=='ceo')){
   const a=this.project(ceo.x,0.05,ceo.z),b=this.project(pod.x,0.05,pod.z);
   if(!a||!b)continue;
   this.ctx.strokeStyle='rgba(90,170,220,0.28)';
   this.ctx.lineWidth=1.2;
   this.ctx.beginPath();
   this.ctx.moveTo(a.x,a.y);
   this.ctx.lineTo(b.x,b.y);
   this.ctx.stroke();
  }
 }

 private drawHandoffs(time:number){
  if(!this.summary)return;
  for(const [i,link] of this.summary.handoffs.entries()){
   const from=this.pods.find(p=>p.id===link.from),to=this.pods.find(p=>p.id===link.to);
   if(!from||!to)continue;
   const a=this.project(from.x,0.15,from.z),b=this.project(to.x,0.15,to.z);
   if(!a||!b)continue;
   this.ctx.strokeStyle=COLORS[link.from]+'99';
   this.ctx.lineWidth=1.6;
   this.ctx.beginPath();
   this.ctx.moveTo(a.x,a.y);
   this.ctx.lineTo(b.x,b.y);
   this.ctx.stroke();
   const u=this.reduced?0.5:((time*0.28+i*0.17)%1);
   const px=a.x+(b.x-a.x)*u,py=a.y+(b.y-a.y)*u;
   this.ctx.fillStyle='#f4fbff';
   this.ctx.beginPath();
   this.ctx.arc(px,py,3.1,0,Math.PI*2);
   this.ctx.fill();
  }
 }

 private drawPod(pod:Pod,time:number){
  const base=this.project(pod.x,0,pod.z);
  if(!base)return;
  const r=(pod.gold?3.35:2.7)*base.s;
  const ctx=this.ctx;
  ctx.save();
  ctx.shadowColor=pod.color;
  ctx.shadowBlur=pod.gold?30:18;
  ctx.fillStyle=pod.gold?'#1a160c':'#081624';
  ctx.beginPath();
  ctx.ellipse(base.x,base.y+r*0.08,r*1.18,r*0.46,0,0,Math.PI*2);
  ctx.fill();
  ctx.strokeStyle=pod.color;
  ctx.lineWidth=pod.gold?3.2:2.2;
  for(const scale of [1.18,1.02,0.86]){
   ctx.beginPath();
   ctx.ellipse(base.x,base.y,r*scale,r*0.4*scale,0,0,Math.PI*2);
   ctx.stroke();
  }
  ctx.shadowBlur=0;
  ctx.fillStyle='#0c2238';
  ctx.beginPath();
  ctx.ellipse(base.x,base.y-r*0.08,r*0.78,r*0.28,0,0,Math.PI*2);
  ctx.fill();
  if(pod.id==='archive')this.drawCabinets(base,r);
  else if(this.state.room===pod.id)this.drawTeam(pod,base,r,time);
  else{
   this.drawDesk(pod,base,r);
   this.drawRobot(pod,base,r,time);
  }
  if(pod.id==='owner')this.drawOwner(base,r,time);
  if(this.cycle&&pod.id!=='archive'){
   ctx.fillStyle=this.cycle.phase==='approval'?'#f0c14b':'#62d48a';
   ctx.beginPath();
   ctx.arc(base.x+r*0.7,base.y-r*0.7,4,0,Math.PI*2);
   ctx.fill();
  }
  ctx.restore();
 }

 private drawOwner(base:{x:number;y:number},r:number,time:number){
  const ctx=this.ctx;
  const bob=this.reduced?0:Math.sin(time*1.2)*1.4;
  ctx.fillStyle='#f7e7b0';
  ctx.beginPath();
  ctx.ellipse(base.x,base.y-r*1.15+bob,r*0.16,r*0.14,0,0,Math.PI*2);
  ctx.fill();
  ctx.fillStyle='#f0c14b';
  ctx.fillRect(base.x-r*0.12,base.y-r*0.98+bob,r*0.24,r*0.16);
 }

 private drawCabinets(base:{x:number;y:number},r:number){
  const ctx=this.ctx;
  for(const [i,label] of ['Co','HR','Op','Fi'].entries()){
   const x=base.x-r*0.54+i*r*0.36;
   ctx.fillStyle='#1a1430';
   ctx.fillRect(x,base.y-r*0.62,r*0.3,r*0.5);
   ctx.strokeStyle='#b794f6';
   ctx.strokeRect(x,base.y-r*0.62,r*0.3,r*0.5);
   ctx.fillStyle='#d7c6ff';
   ctx.font='10px Arial';
   ctx.fillText(label,x+4,base.y-r*0.34);
  }
 }

 private drawTeam(pod:Pod,base:{x:number;y:number},r:number,time:number){
  const roles=pod.id==='owner'?['Owner']:pod.id==='ceo'?['CEO']:pod.id==='audit'?['Lead','Collect','Verify']:['Lead','Collect','Prepare','Verify'];
  roles.forEach((role,i)=>{
   const x=base.x+(i-(roles.length-1)/2)*r*0.42;
   this.drawDesk(pod,{x,y:base.y},r*0.72);
   this.drawRobot(pod,{x,y:base.y},r*0.72,time+i);
   this.ctx.fillStyle='#c5d7e8';
   this.ctx.font='10px Arial';
   this.ctx.fillText(role,x-14,base.y+r*0.28);
  });
 }

 private drawDesk(pod:Pod,base:{x:number;y:number},r:number){
  const ctx=this.ctx;
  ctx.fillStyle='#16324c';
  ctx.fillRect(base.x-r*0.42,base.y-r*0.18,r*0.84,r*0.16);
  ctx.fillStyle=pod.color;
  ctx.fillRect(base.x-r*0.42,base.y-r*0.2,r*0.84,2);
  for(const side of [-1,1]){
   ctx.fillStyle='#0a1828';
   ctx.fillRect(base.x+side*r*0.28-r*0.12,base.y-r*0.46,r*0.24,r*0.22);
   ctx.fillStyle=pod.color+'cc';
   ctx.fillRect(base.x+side*r*0.28-r*0.1,base.y-r*0.43,r*0.2,r*0.16);
  }
 }

 private drawRobot(pod:Pod,base:{x:number;y:number},r:number,time:number){
  const ctx=this.ctx;
  const bob=this.reduced?0:Math.sin(time*1.6+pod.x)*2.2;
  const x=base.x,y=base.y-r*0.52+bob;
  ctx.fillStyle='#d5e4f2';
  ctx.beginPath();
  ctx.ellipse(x,y,r*0.2,r*0.18,0,0,Math.PI*2);
  ctx.fill();
  ctx.fillStyle='#102033';
  ctx.beginPath();
  ctx.ellipse(x,y+1,r*0.15,r*0.11,0,0,Math.PI*2);
  ctx.fill();
  ctx.fillStyle=pod.color;
  ctx.beginPath();
  ctx.arc(x-r*0.055,y,2.2,0,Math.PI*2);
  ctx.arc(x+r*0.055,y,2.2,0,Math.PI*2);
  ctx.fill();
  ctx.fillStyle='#9fb6cc';
  ctx.fillRect(x-r*0.14,y+r*0.16,r*0.28,r*0.2);
  ctx.fillStyle=pod.color;
  ctx.fillRect(x-r*0.18,y+r*0.38,r*0.36,3);
 }

 private line(x1:number,y1:number,z1:number,x2:number,y2:number,z2:number){
  const a=this.project(x1,y1,z1),b=this.project(x2,y2,z2);
  if(!a||!b)return;
  this.ctx.beginPath();
  this.ctx.moveTo(a.x,a.y);
  this.ctx.lineTo(b.x,b.y);
  this.ctx.stroke();
 }

 private syncLabels(){
  this.labels.replaceChildren();
  for(const id of HQ_ROOM_ORDER){
   const btn=document.createElement('button');
   btn.type='button';
   btn.className='hq-pin'+(id==='ceo'?' gold':'');
   btn.dataset.room=id;
   btn.addEventListener('click',()=>this.onPick(id));
   const name=document.createElement('span');
   name.className='hq-pin-name';
   const count=document.createElement('i');
   btn.append(name,count);
   this.labels.append(btn);
  }
  this.placeLabels();
 }

 private placeLabels(){
  const hide=Boolean(this.state.room);
  for(const btn of Array.from(this.labels.querySelectorAll<HTMLButtonElement>('.hq-pin'))){
   const id=btn.dataset.room as HqRoomId;
   const pod=this.pods.find(p=>p.id===id);
   const room=this.summary?.rooms[id];
   if(!pod||!room){btn.hidden=true;continue;}
   const p=this.project(pod.x,pod.gold?3.3:2.8,pod.z);
   btn.hidden=hide||!p||p.z<0;
   if(!p)continue;
   btn.style.left=`${p.x}px`;
   btn.style.top=`${p.y}px`;
   btn.style.setProperty('--pin',pod.color);
   const name=btn.querySelector('.hq-pin-name');
   const count=btn.querySelector('i');
   if(name)name.textContent=this.canvas.clientWidth<760?mobileShort(id):room.short;
   if(count)count.textContent=String(room.count);
   btn.classList.toggle('warn',room.warn);
   btn.setAttribute('aria-label',`${room.label} · ${room.count}`);
  }
 }
}

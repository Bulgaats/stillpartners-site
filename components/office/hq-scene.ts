import * as THREE from 'three';
import type {HqLevel3Cycle} from '@/lib/office/hq-cycle';
import type {HqRoomId,HqSummary} from '@/lib/office/hq-types';

export type HqSceneRoom=Exclude<HqRoomId,'owner'>;

type PodSpec={id:HqSceneRoom;x:number;z:number;color:number;gold:boolean};

const DARK=0x10233a;
const MID=0x304965;
const LIGHT=0xc4d7ef;
const GOLD=0xffc26e;

const RING: {id:HqSceneRoom;color:number}[]=[
 {id:'finance',color:0x60e2ff},
 {id:'ops',color:0x51c4ff},
 {id:'sales',color:0x78dfff},
 {id:'audit',color:0xffb961},
 {id:'hr',color:0xae9fff}
];

function ringRadii(mobile:boolean){
 return mobile?{x:9.1,z:16.4}:{x:13,z:12};
}

function pods(mobile=false):PodSpec[]{
 const {x:rx,z:rz}=ringRadii(mobile);
 const list:PodSpec[]=[{id:'ceo',x:0,z:0,color:GOLD,gold:true}];
 RING.forEach((room,i)=>{
  const a=-Math.PI/2+i*(Math.PI*2/RING.length);
  list.push({id:room.id,x:rx*Math.cos(a),z:rz*Math.sin(a),color:room.color,gold:false});
 });
 return list;
}

export class HqScene{
 readonly canvas:HTMLCanvasElement;
 private renderer:THREE.WebGLRenderer;
 private scene=new THREE.Scene();
 private camera=new THREE.PerspectiveCamera(36,1,.1,250);
 private labels:HTMLElement;
 private onPick:(id:HqRoomId)=>void;
 private pods=pods();
 private groups=new Map<HqSceneRoom,THREE.Group>();
 private paths=new Map<HqSceneRoom,THREE.Group>();
 private mobileLayout=false;
 private laidOut=false;
 private robots:{head:THREE.Object3D;arms:THREE.Object3D[]}[]=[];
 private dots:{mesh:THREE.Object3D;length:number;from:HqSceneRoom;to:HqSceneRoom}[]=[];
 private globe:THREE.Object3D|null=null;
 private pins:HTMLButtonElement[]=[];
 private summary:HqSummary|null=null;
 private cycle:HqLevel3Cycle|null=null;
 private room:HqSceneRoom|null=null;
 private yaw=0;
 private pitch=1;
 private zoom=1;
 private look=new THREE.Vector3();
 private goal=new THREE.Vector3();
 private pointer:{id:number;x:number;y:number;yaw:number;pitch:number}|null=null;
 private pinch:number|null=null;
 private raf=0;
 private running=false;
 private first=true;
 private reduced=false;
 private raycaster=new THREE.Raycaster();
 private pointerNdc=new THREE.Vector2();
 private materials=new Map<string,THREE.Material>();
 private geos:{box?:THREE.BoxGeometry;ball?:THREE.SphereGeometry}={};

 constructor(canvas:HTMLCanvasElement,labels:HTMLElement,onPick:(id:HqRoomId)=>void){
  this.canvas=canvas;
  this.labels=labels;
  this.onPick=onPick;
  this.reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  this.renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});
  this.camera.position.set(0,55,32);
  this.build();
  this.bind();
  this.resize();
 }

 setSummary(summary:HqSummary){
  this.summary=summary;
  this.syncPins();
 }

 setCycle(cycle:HqLevel3Cycle|null){
  this.cycle=cycle;
 }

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
  this.renderer.dispose();
 }

 resize(){
  const parent=this.canvas.parentElement;
  const w=parent?.clientWidth||this.canvas.clientWidth||window.innerWidth;
  const h=parent?.clientHeight||this.canvas.clientHeight||window.innerHeight;
  this.camera.aspect=w/Math.max(1,h);
  this.camera.updateProjectionMatrix();
  this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.6));
  this.renderer.setSize(w,h,false);
  this.layout(window.innerWidth<=720);
 }

 reset(){
  this.room=null;
  this.yaw=0;
  this.pitch=1;
  this.zoom=1;
  this.syncPins();
 }

 overview(){this.reset();}

 enter(id:HqRoomId){
  if(id==='owner')return;
  this.room=id;
  this.syncPins();
 }

 zoomBy(factor:number){
  this.zoom=THREE.MathUtils.clamp(this.zoom*factor,.62,2.4);
 }

 private mat(color:number,basic=false){
  const key=`${color}:${basic}`;
  const cached=this.materials.get(key);
  if(cached)return cached;
  const material=basic?new THREE.MeshBasicMaterial({color}):new THREE.MeshStandardMaterial({color,metalness:.33,roughness:.42});
  this.materials.set(key,material);
  return material;
 }

 private add(parent:THREE.Object3D,geo:THREE.BufferGeometry,color:number,x:number,y:number,z:number,basic=false){
  const mesh=new THREE.Mesh(geo,this.mat(color,basic));
  mesh.position.set(x,y,z);
  parent.add(mesh);
  return mesh;
 }

 private box(parent:THREE.Object3D,color:number,x:number,y:number,z:number,sx:number,sy:number,sz:number,basic=false){
  const mesh=this.add(parent,this.geos.box??=new THREE.BoxGeometry(),color,x,y,z,basic);
  mesh.scale.set(sx,sy,sz);
  return mesh;
 }

 private ball(parent:THREE.Object3D,color:number,x:number,y:number,z:number,scale:number,basic=false){
  const mesh=this.add(parent,this.geos.ball??=new THREE.SphereGeometry(1,24,16),color,x,y,z,basic);
  mesh.scale.setScalar(scale);
  return mesh;
 }

 private cyl(parent:THREE.Object3D,color:number,y:number,radius:number,height:number,basic=false){
  return this.add(parent,new THREE.CylinderGeometry(radius,radius,height,48),color,0,y,0,basic);
 }

 private torus(parent:THREE.Object3D,color:number,y:number,radius:number,tube=.025){
  const mesh=this.add(parent,new THREE.TorusGeometry(radius,tube,6,80),color,0,y,0,true);
  mesh.rotation.x=Math.PI/2;
  return mesh;
 }

 private build(){
  this.scene.add(new THREE.HemisphereLight(0xe2f0ff,0x465a89,2));
  const key=new THREE.PointLight(0xc3f0ff,3);
  key.position.set(-6,12,7);
  this.scene.add(key);
  const fill=new THREE.PointLight(0x488afe,4);
  fill.position.set(5,4,-7);
  this.scene.add(fill);
  const grid=new THREE.GridHelper(180,120,0x20507a,0x194360);
  grid.position.y=-1.3;
  const gridMat=grid.material as THREE.Material;
  gridMat.transparent=true;
  gridMat.opacity=.42;
  this.scene.add(grid);
  for(const radius of [5,5.1,9.7,16,16.1,19])this.torus(this.scene,0x184964,-1.1,radius);

  this.pods.forEach((pod,index)=>this.buildPod(pod,index));
  this.buildArchive();
  this.syncPins();
 }

 private buildPod(pod:PodSpec,index:number){
  const group=new THREE.Group();
  group.position.set(pod.x,0,pod.z);
  group.userData.room=pod.id;
  this.scene.add(group);
  this.groups.set(pod.id,group);

  if(pod.id!=='ceo'){
   const path=new THREE.Group();
   this.scene.add(path);
   this.paths.set(pod.id,path);
   path.rotation.y=Math.atan2(pod.x,pod.z);
   const length=Math.hypot(pod.x,pod.z);
   this.box(path,DARK,0,-.31,length/2,.42,.17,length);
   for(const side of [-1,1])this.box(path,pod.color,side*.13,-.2,length/2,.037,.04,length,true);
   const dot=this.ball(path,0xf7ffff,0,-.14,0,.12,true);
   this.dots.push({mesh:dot,length,from:'ceo',to:pod.id});
   path.userData.length=length;
  }

  this.cyl(group,DARK,-.65,3.47,.8);
  this.cyl(group,MID,-.23,3.52,.17);
  this.cyl(group,DARK,-.08,3.32,.18);
  this.torus(group,pod.color,-.4,3.49,.052);
  this.torus(group,pod.color,.02,3.23);
  this.torus(group,MID,.03,2.8);

  for(let i=-5;i<=5;i++){
   const wall=new THREE.Group();
   group.add(wall);
   wall.rotation.y=i*.262;
   const height=3.1-Math.abs(i)*.24;
   this.box(wall,MID,0,height/2,-3.09,.795,height,.18);
   this.box(wall,DARK,0,height/2,-2.98,.71,height-.15,.07);
   this.box(wall,pod.color,0,height,-3.08,.78,.046,.2,true);
   this.box(wall,pod.color,.32,height*.48,-2.927,.028,height*.81,.025,true);
   if(Math.abs(i)>2)for(let k=0;k<5;k++)this.box(wall,0x579a7d,0,.4+k*.19,-2.93,.39,.055,.04,true);
  }

  for(const side of [-1,1]){
   this.box(group,MID,side*1.55,.46,.68,.2,.92,.78);
   this.box(group,pod.color,side*1.55,.65,1.08,.14,.19,.02,true);
  }
  this.box(group,MID,0,.97,.7,3.6,.16,1);
  this.box(group,pod.color,0,.95,1.21,3.55,.044,.03,true);
  this.box(group,DARK,0,1.08,.6,1.08,.05,.43);
  for(let i=0;i<3;i++)this.box(group,LIGHT,0,1.116,.47+i*.12,.91,.012,.04);

  for(const side of [-1,1]){
   const monitor=new THREE.Group();
   group.add(monitor);
   monitor.position.set(side*1.19,1.65,.79);
   monitor.rotation.y=-side*.46;
   this.box(monitor,MID,0,-.42,0,.09,.49,.12);
   this.box(monitor,DARK,0,0,0,1.05,.74,.09);
   this.box(monitor,0x0c49a2,0,0,.053,.97,.65,.02,true);
   for(let i=0;i<7;i++){
    const width=.25+.55*Math.abs(Math.sin(i*5+index));
    this.box(monitor,i%3?pod.color:LIGHT,width/2-.41,.24-i*.08,.07,width,.026,.016,true);
   }
  }

  const body=new THREE.Group();
  group.add(body);
  body.position.z=-.34;
  this.cyl(body,MID,.55,.42,1);
  this.ball(body,LIGHT,0,1.24,0,.52).scale.z=.38;
  this.ball(body,DARK,0,1.42,.31,.2);
  this.ball(body,pod.color,0,1.44,.45,.095,true);
  const head=new THREE.Group();
  body.add(head);
  head.position.y=2;
  this.ball(head,LIGHT,0,0,0,.56).scale.y=.49;
  this.ball(head,0x071687,0,-.03,.275,.5).scale.set(.505,.35,.32);
  const arms:THREE.Object3D[]=[];
  for(const side of [-1,1]){
   this.ball(head,pod.color,side*.18,-.035,.578,.06,true).scale.y=.099;
   this.ball(head,MID,side*.527,0,0,.145);
   const arm=new THREE.Group();
   body.add(arm);
   arm.position.set(side*.46,1.45,0);
   arms.push(arm);
   this.ball(arm,MID,0,0,0,.156);
   const hand=this.ball(arm,LIGHT,-side*.08,-.14,.41,.15);
   hand.scale.z=.46;
   hand.rotation.x=.32;
   hand.rotation.y=-side*.19;
   this.ball(arm,MID,-side*.17,-.28,.83,.125);
  }
  this.robots.push({head,arms});

  if(pod.id==='ceo'){
   this.globe=new THREE.Mesh(new THREE.IcosahedronGeometry(1.05,2),new THREE.MeshBasicMaterial({color:GOLD,wireframe:true,transparent:true,opacity:.48}));
   group.add(this.globe);
   this.globe.position.set(0,3.48,-1.05);
   this.torus(this.globe,GOLD,0,1.32);
  }
 }

 private layout(mobile:boolean){
  if(this.laidOut&&this.mobileLayout===mobile)return;
  this.laidOut=true;
  this.mobileLayout=mobile;
  this.pods=pods(mobile);
  for(const pod of this.pods){
   const group=this.groups.get(pod.id);
   if(group)group.position.set(pod.x,0,pod.z);
   const path=this.paths.get(pod.id);
   if(!path)continue;
   const length=Math.hypot(pod.x,pod.z);
   const prev=Number(path.userData.length)||length;
   path.rotation.y=Math.atan2(pod.x,pod.z);
   path.scale.z=length/Math.max(prev,.001);
   path.userData.length=length;
   const dot=this.dots.find(item=>item.to===pod.id);
   if(dot)dot.length=length;
  }
  const archive=this.groups.get('archive');
  if(archive)archive.position.set(0,0,mobile?7.6:5.85);
 }

 private buildArchive(){
  const cabinet=new THREE.Group();
  cabinet.position.set(0,0,5.85);
  cabinet.scale.setScalar(1.72);
  cabinet.userData.room='archive';
  this.scene.add(cabinet);
  this.groups.set('archive',cabinet);
  this.cyl(cabinet,DARK,-.22,1.42,.32);
  this.torus(cabinet,0xb794f6,-.04,1.34,.035);
  this.box(cabinet,MID,0,1.02,0,1.92,1.92,1.12);
  this.box(cabinet,DARK,0,1.02,.58,1.74,1.74,.08);
  this.box(cabinet,0xb794f6,0,2.04,0,2.04,.12,1.2,true);
  this.box(cabinet,LIGHT,0,2.12,0,1.2,.05,.28,true);
  for(const y of [.42,1.02,1.62]){
   this.box(cabinet,MID,0,y,.62,1.58,.46,.07);
   this.box(cabinet,0xb794f6,0,y,.67,1.42,.1,.035,true);
   this.box(cabinet,LIGHT,0,y,.72,.34,.1,.045,true);
   this.box(cabinet,DARK,-.56,y,.68,.2,.2,.035);
   this.box(cabinet,0x8d7ad6,-.56,y,.71,.1,.1,.02,true);
  }
  this.box(cabinet,MID,-.78,.2,.22,.18,.4,.78);
  this.box(cabinet,MID,.78,.2,.22,.18,.4,.78);
  this.box(cabinet,DARK,0,.08,.58,1.7,.08,.08);
 }

 private syncPins(){
  this.labels.replaceChildren();
  this.pins=[];
  const rooms:[HqSceneRoom,string][]=[
   ['ceo',this.summary?.rooms.ceo.short??'CEO'],
   ...RING.map(room=>[room.id,this.summary?.rooms[room.id].short??room.id] as [HqSceneRoom,string]),
   ['archive',this.summary?.rooms.archive.short??'Архив']
  ];
  for(const [id,label] of rooms){
   const btn=document.createElement('button');
   btn.type='button';
   btn.className='hq-pin'+(this.summary?.rooms[id]?.warn?' warn':'');
   btn.dataset.room=id;
   btn.append(document.createTextNode(label));
   const count=document.createElement('i');
   count.textContent=String(this.summary?.rooms[id]?.count??0);
   btn.append(count);
   btn.addEventListener('click',()=>this.onPick(id));
   this.labels.append(btn);
   this.pins.push(btn);
  }
 }

 private bind(){
  const el=this.canvas;
  el.addEventListener('pointerdown',e=>{
   el.setPointerCapture(e.pointerId);
   this.pointer={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:this.yaw,pitch:this.pitch};
  });
  el.addEventListener('pointermove',e=>{
   if(!this.pointer||this.pointer.id!==e.pointerId)return;
   this.yaw=this.pointer.yaw-(e.clientX-this.pointer.x)*.006;
   this.pitch=THREE.MathUtils.clamp(this.pointer.pitch+(e.clientY-this.pointer.y)*.004,.45,1.48);
  });
  const end=(e:PointerEvent)=>{
   if(!this.pointer||this.pointer.id!==e.pointerId)return;
   const moved=Math.hypot(e.clientX-this.pointer.x,e.clientY-this.pointer.y);
   this.pointer=null;
   if(moved<7)this.pick(e.clientX,e.clientY);
  };
  el.addEventListener('pointerup',end);
  el.addEventListener('pointercancel',()=>{this.pointer=null;});
  el.addEventListener('wheel',e=>{
   e.preventDefault();
   this.zoomBy(Math.exp(-e.deltaY*.001));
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
  this.pointerNdc.set(((clientX-rect.left)/rect.width)*2-1,-((clientY-rect.top)/rect.height)*2+1);
  this.raycaster.setFromCamera(this.pointerNdc,this.camera);
  const hits=this.raycaster.intersectObjects(this.scene.children,true);
  for(const hit of hits){
   let obj:THREE.Object3D|null=hit.object;
   while(obj&&obj.userData.room==null)obj=obj.parent;
   if(obj?.visible&&obj.userData.room){
    this.onPick(obj.userData.room as HqRoomId);
    return;
   }
  }
 }

 private frame(t:number){
  const time=t/1000;
  this.robots.forEach(({head,arms},i)=>{
   head.rotation.y=Math.sin(time*1.3+i)*.32;
   head.rotation.x=.11+Math.sin(time*3+i)*.06;
   arms.forEach((arm,j)=>{arm.rotation.x=.055*Math.sin(time*9+j*Math.PI+i);});
  });
  const active=new Set((this.cycle?.handoffs??[]).flatMap(item=>[item.fromDept,item.toDept]));
  this.dots.forEach((dot,i)=>{
   const live=!this.cycle||active.has(dot.to as 'hr'|'ops'|'finance'|'sales'|'audit')||dot.from==='ceo';
   const speed=live?.42:.18;
   dot.mesh.position.z=3.6+(dot.length-7.2)*((time*speed+i*.23)%1);
   dot.mesh.visible=live||!this.cycle;
  });
  if(this.globe)this.globe.rotation.y=time*.34;

  const mobile=window.innerWidth<=720;
  this.layout(mobile);
  const entered=Boolean(this.room);
  const overviewDist=mobile
   ?Math.max(62,34/Math.max(this.camera.aspect,.42))
   :Math.max(54,52/Math.max(this.camera.aspect,.72));
  const archive=this.room==='archive';
  const dist=(entered?(archive?(mobile?12.4:11.2):(mobile?13.2:11.4)):overviewDist)/this.zoom;
  const pitch=entered?(archive?.3:mobile?.4:.34):this.pitch;
  const target=this.room?this.groups.get(this.room):null;
  this.goal.set(target?.position.x??0,entered?(archive?1.7:mobile?1.35:1.5):.5,target?.position.z??0);
  const next=new THREE.Vector3(Math.sin(this.yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(this.yaw)*Math.cos(pitch)).multiplyScalar(dist).add(this.goal);
  const lerp=this.first||this.reduced?1:.087;
  this.first=false;
  this.camera.position.lerp(next,lerp);
  this.look.lerp(this.goal,lerp);
  this.camera.lookAt(this.look);
  this.camera.updateMatrixWorld();

  this.placePins(entered);

  for(const [id,group] of this.groups)group.visible=!entered||id===this.room||id!=='archive';
  this.renderer.render(this.scene,this.camera);
 }

 private placePins(entered:boolean){
  const width=this.labels.clientWidth||this.canvas.clientWidth;
  const height=this.labels.clientHeight||this.canvas.clientHeight;
  const placed:{pin:HTMLButtonElement;x:number;y:number;w:number;h:number}[]=[];
  this.pins.forEach(pin=>{
   const id=pin.dataset.room as HqSceneRoom;
   const group=this.groups.get(id);
   if(!group)return;
   const pos=group.position.clone();
   pos.y=id==='ceo'?6.15:id==='archive'?4.55:4.15;
   pos.project(this.camera);
   pin.hidden=entered||pos.z>1||pos.z<0;
   if(pin.hidden)return;
   const w=pin.offsetWidth||88;
   const h=pin.offsetHeight||32;
   let x=((pos.x+1)/2)*width;
   let y=((1-pos.y)/2)*height-10;
   x=THREE.MathUtils.clamp(x,w/2+6,width-w/2-6);
   y=THREE.MathUtils.clamp(y,h+8,height-8);
   placed.push({pin,x,y,w,h});
  });
  for(let pass=0;pass<8;pass++){
   for(let i=0;i<placed.length;i++){
    for(let j=i+1;j<placed.length;j++){
     const a=placed[i],b=placed[j];
     const overlapX=(a.w+b.w)/2+8-Math.abs(a.x-b.x);
     const overlapY=(a.h+b.h)/2+8-Math.abs(a.y-b.y);
     if(overlapX>0&&overlapY>0){
      const dir=a.y<=b.y?-1:1;
      a.y=THREE.MathUtils.clamp(a.y+dir*overlapY/2,a.h+8,height-8);
      b.y=THREE.MathUtils.clamp(b.y-dir*overlapY/2,b.h+8,height-8);
     }
    }
   }
  }
  for(const item of placed){
   item.pin.style.left=`${item.x}px`;
   item.pin.style.top=`${item.y}px`;
  }
 }
}

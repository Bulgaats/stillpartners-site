import type {HqRoomId} from './hq-types';

export const HQ_WORK_ROOMS=['ceo','hr','ops','finance','sales','archive','audit'] as const;
export type HqWorkRoom=(typeof HQ_WORK_ROOMS)[number];

export type HqWorkspaceTarget={
 room:HqWorkRoom;
 view:string;
 from?:string;
 to?:string;
 payday?:string;
 date?:string;
 folder?:string;
 notice?:string;
};

export type HqRoomLocation={
 room:HqWorkRoom;
 workspace:HqWorkspaceTarget|null;
};

export const HQ_WORK_VIEWS:Record<HqWorkRoom,{id:string;label:string}[]>={
 ceo:[{id:'departments',label:'Алба'}],
 hr:[
  {id:'roster',label:'Гэрээт жагсаалт'},
  {id:'inductions',label:'Индукц'},
  {id:'documents',label:'Нийцэл ба баримт'},
  {id:'connections',label:'Холболт'}
 ],
 ops:[
  {id:'daily',label:'Өдрийн бүртгэл'},
  {id:'sites',label:'Талбай ба төлөвлөгөө'},
  {id:'history',label:'Цаг ба тонн'}
 ],
 finance:[
  {id:'payrun',label:'Төлбөрийн дэлгэц'},
  {id:'incoming',label:'Ирсэн инвойс'},
  {id:'clients',label:'Харилцагчийн нэхэмжлэх'},
  {id:'decisions',label:'Шийдвэр'},
  {id:'rates',label:'Тохирсон үнэ'}
 ],
 sales:[
  {id:'tenders',label:'Тендер'},
  {id:'inbox',label:'Ажлын хайрцаг'}
 ],
 archive:[
  {id:'cabinet',label:'Шүүгээ'},
  {id:'documents',label:'Баримт'},
  {id:'paid',label:'Төлсөн инвойс'},
  {id:'mail',label:'Ажлын имэйл'}
 ],
 audit:[
  {id:'findings',label:'Дүгнэлт'},
  {id:'reconcile',label:'Тулгалт'},
  {id:'diagnostics',label:'Оношлогоо'}
 ]
};

const FOLDERS=new Set(['Company','HR','Operations','Finance']);

export function isHqWorkRoom(value:string|null|undefined):value is HqWorkRoom{
 return !!value&&(HQ_WORK_ROOMS as readonly string[]).includes(value);
}

export function defaultHqView(room:HqWorkRoom){
 return HQ_WORK_VIEWS[room][0].id;
}

export function hqViewLabel(room:HqWorkRoom,view:string){
 return HQ_WORK_VIEWS[room].find(item=>item.id===view)?.label??HQ_WORK_VIEWS[room][0].label;
}

function validDay(value:string|null|undefined){
 return !!value&&/^\d{4}-\d{2}-\d{2}$/.test(value);
}

function noticeFrom(params:URLSearchParams){
 if(params.get('connected'))return 'connected';
 if(params.get('disconnected'))return 'disconnected';
 const error=params.get('error');
 if(error)return `error:${error}`;
 return params.get('notice')||undefined;
}

export function workspaceHref(target:HqWorkspaceTarget){
 const query=new URLSearchParams();
 query.set('room',target.room);
 query.set('view',target.view);
 if(target.from)query.set('from',target.from);
 if(target.to)query.set('to',target.to);
 if(target.payday)query.set('payday',target.payday);
 if(target.date)query.set('date',target.date);
 if(target.folder)query.set('folder',target.folder);
 if(target.notice==='connected')query.set('connected','1');
 else if(target.notice==='disconnected')query.set('disconnected','1');
 else if(target.notice?.startsWith('error:'))query.set('error',target.notice.slice(6));
 else if(target.notice)query.set('notice',target.notice);
 return `/office/hq?${query}`;
}

export function roomHref(room:HqWorkRoom){
 return `/office/hq?room=${room}`;
}

export function parseHqSearch(params:URLSearchParams):HqRoomLocation|null{
 const room=params.get('room');
 if(!isHqWorkRoom(room))return null;
 const requested=params.get('view');
 const views=HQ_WORK_VIEWS[room];
 const view=requested&&views.some(item=>item.id===requested)?requested:defaultHqView(room);
 const folder=params.get('folder');
 const workspace:HqWorkspaceTarget={room,view};
 if(validDay(params.get('from')))workspace.from=params.get('from')!;
 if(validDay(params.get('to')))workspace.to=params.get('to')!;
 if(validDay(params.get('payday')))workspace.payday=params.get('payday')!;
 if(validDay(params.get('date')))workspace.date=params.get('date')!;
 if(folder&&FOLDERS.has(folder))workspace.folder=folder;
 const notice=noticeFrom(params);
 if(notice)workspace.notice=notice;
 return {room,workspace:params.has('view')?workspace:null};
}

export function legacyOfficeTarget(pathname:string,params:URLSearchParams):HqWorkspaceTarget|null{
 const path=pathname.replace(/\/$/,'')||'/';
 if(path==='/office/hq'){
  const parsed=parseHqSearch(params);
  if(!parsed)return null;
  return parsed.workspace??{room:parsed.room,view:defaultHqView(parsed.room)};
 }
 if(path==='/operations'){
  const from=validDay(params.get('from'))?params.get('from')!:undefined;
  const to=validDay(params.get('to'))?params.get('to')!:undefined;
  return {room:'ops',view:from&&to?'history':'daily',from,to};
 }
 if(path==='/office/payrun'){
  return {room:'finance',view:'payrun',payday:validDay(params.get('payday'))?params.get('payday')!:undefined};
 }
 if(path==='/office/mail'){
  return params.get('view')==='invoices'?{room:'finance',view:'incoming'}:{room:'archive',view:'mail'};
 }
 if(path==='/office/connections'){
  return {room:'hr',view:'connections',notice:noticeFrom(params)};
 }
 if(path==='/office'){
  const from=validDay(params.get('from'))?params.get('from')!:undefined;
  const to=validDay(params.get('to'))?params.get('to')!:undefined;
  const date=validDay(params.get('date'))?params.get('date')!:undefined;
  const payday=validDay(params.get('payday'))?params.get('payday')!:undefined;
  const view=params.get('view');
  if(view==='invoices')return {room:'finance',view:'clients',from,to,payday};
  if(view==='plans')return {room:'ops',view:'sites',date,from,to};
  if(view==='history')return {room:'ops',view:'history',from,to};
  return {room:'ops',view:'daily',from,to,date,payday};
 }
 return null;
}

export function searchParamsFromRecord(record:Record<string,string|string[]|undefined>|undefined){
 const params=new URLSearchParams();
 if(!record)return params;
 for(const [key,value] of Object.entries(record)){
  if(typeof value==='string'&&value)params.set(key,value);
  else if(Array.isArray(value)&&value[0])params.set(key,value[0]);
 }
 return params;
}

export function legacyRedirectHref(pathname:string,record?:Record<string,string|string[]|undefined>){
 const target=legacyOfficeTarget(pathname,searchParamsFromRecord(record));
 return target?workspaceHref(target):'/office/hq';
}

export function hqLoginNext(params:URLSearchParams,pair:string){
 const next=new URLSearchParams();
 for(const key of ['room','view','from','to','payday','date','folder','connected','disconnected','error','notice']){
  const value=params.get(key);
  if(value)next.set(key,value);
 }
 if(/^[a-f0-9]{64}$/.test(pair))next.set('pair',pair);
 const query=next.toString();
 return query?`/office/hq?${query}`:'/office/hq';
}

export function isInternalOfficeHref(href:string){
 if(!href||href.startsWith('http://')||href.startsWith('https://')||href.startsWith('mailto:'))return false;
 try{
  const url=new URL(href,'https://stillpartners.local');
  return legacyOfficeTarget(url.pathname,url.searchParams)!==null;
 }catch{
  return false;
 }
}

export function targetFromHref(href:string):HqWorkspaceTarget|null{
 try{
  const url=new URL(href,'https://stillpartners.local');
  if(url.origin!=='https://stillpartners.local'&&!href.startsWith('/'))return null;
  return legacyOfficeTarget(url.pathname,url.searchParams);
 }catch{
  return null;
 }
}

export function asWorkRoom(id:HqRoomId):HqWorkRoom|null{
 return isHqWorkRoom(id)?id:null;
}

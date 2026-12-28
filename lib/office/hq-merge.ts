import type {HqBoard} from './hq-board';
import {hqCeoListedItems} from './hq-board';
import type {HqSummary} from './hq-types';

export function cloneHqSummary(summary:HqSummary):HqSummary{
 return {
  ...summary,
  rooms:Object.fromEntries(Object.entries(summary.rooms).map(([id,room])=>[id,{...room,records:[...room.records],metrics:[...room.metrics],links:[...room.links],notes:[...room.notes]}])) as HqSummary['rooms'],
  handoffs:[...summary.handoffs],
  unavailable:[...summary.unavailable]
 };
}

export function mergeHqPublished(summary:HqSummary,board:HqBoard):HqSummary{
 const next=cloneHqSummary(summary);
 for(const item of board.work){
  const room=next.rooms[item.department];
  if(!room||item.status==='done')continue;
  if(room.records.some(record=>record.id===item.id))continue;
  room.records=[{id:item.id,title:item.title,detail:item.detail,at:item.at,href:undefined},...room.records];
  room.count=room.records.length;
  room.warn=true;
 }
 for(const finding of board.audit.filter(item=>!item.resolved)){
  if(next.rooms.audit.records.some(record=>record.id===finding.id))continue;
  next.rooms.audit.records=[{id:finding.id,title:finding.title,detail:finding.detail,at:finding.at},...next.rooms.audit.records];
 }
 next.rooms.audit.count=next.rooms.audit.records.length;
 const listed=hqCeoListedItems(board);
 next.rooms.ceo.count=listed.pending.length+listed.active.length;
 next.rooms.ceo.warn=next.rooms.ceo.count>0;
 return next;
}

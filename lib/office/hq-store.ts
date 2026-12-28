import 'server-only';
import {createServiceRoleSupabaseClient} from '@/lib/supabase/server';
import {emptyHqBoard,type HqBoard} from './hq-board';
import {hqCapability} from './hq-capability';

const BUCKET='invoices';
const PATH='office-internal/hq/board.json';

function serviceClient(){
 try{return createServiceRoleSupabaseClient();}
 catch{return null;}
}

export async function loadHqBoard():Promise<{board:HqBoard;storage:'stored'|'empty'|'unavailable';note?:string}>{
 const capability=hqCapability();
 const db=serviceClient();
 if(!db)return {board:emptyHqBoard(capability),storage:'unavailable',note:'HQ board storage needs the existing server credential. Plans are not persisted here.'};
 const {data,error}=await db.storage.from(BUCKET).download(PATH);
 if(error||!data)return {board:emptyHqBoard(capability),storage:'empty'};
 try{
  const parsed=JSON.parse(await data.text()) as HqBoard;
  if(parsed?.version===1&&Array.isArray(parsed.objectives)){
   const empty=emptyHqBoard(capability);
   return {board:{...empty,...parsed,capability,cycle:parsed.cycle??null,synthetic:Boolean(parsed.synthetic),approvals:parsed.approvals??[],handoffs:parsed.handoffs??[],plans:parsed.plans??[],tasks:parsed.tasks??[],decisions:parsed.decisions??[]},storage:'stored'};
  }
 }catch{/* fall through */}
 return {board:emptyHqBoard(capability),storage:'empty'};
}

export async function saveHqBoard(board:HqBoard):Promise<boolean>{
 const db=serviceClient();
 if(!db)return false;
 const body=new Blob([JSON.stringify(board)],{type:'application/json'});
 const {error}=await db.storage.from(BUCKET).upload(PATH,body,{contentType:'application/json',upsert:true});
 if(error){console.info('hq_board_save_failed',{message:error.message});return false;}
 return true;
}

import {unzipSync} from 'fflate';
import {SaxesParser} from 'saxes';
import {labeledInvoiceCsv} from './invoice-csv';

const sheetPattern=/^xl\/worksheets\/sheet[1-9][0-9]?\.xml$/;
function xml(bytes:Uint8Array){
 if(bytes.length>400_000)throw new Error('Workbook exceeds size limit.');
 const input=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 const parser=new SaxesParser({xmlns:false});
 parser.on('doctype',()=>{throw new Error('DTD not allowed.');});
 return {parser,parse:()=>parser.write(input).close()};
}
const n=(s:string)=>s.substring(s.lastIndexOf(':')+1);
export function labeledInvoiceXlsx(bytes:Uint8Array):string{
 try{
  let files=0,worksheets=0;
  const parts=unzipSync(bytes,{filter:f=>{
   if(++files>160)throw new Error('Too many workbook entries.');
   const isSheet=sheetPattern.test(f.name);
   if(isSheet&&++worksheets>6)throw new Error('Too many invoice sheets.');
   if(!isSheet&&f.name!=='xl/sharedStrings.xml')return false;
   if(f.originalSize>400_000||(f.compression!==0&&f.compression!==8))throw new Error('Workbook part is unsupported.');
   return true;
  }});
  const array:string[]=[];
  const shared=parts['xl/sharedStrings.xml'];
  if(shared){
   const {parser,parse}=xml(shared);let si=false,t=false,text='';
   parser.on('opentag',tag=>{if(n(tag.name)==='si'){si=true;text='';}if(n(tag.name)==='t')t=true;});
   parser.on('text',value=>{if(si&&t)text+=value;});
   parser.on('closetag',tag=>{if(n(tag.name)==='t')t=false;if(n(tag.name)==='si'){
    array.push(text);si=false;if(array.length>4000)throw new Error('Too many workbook strings.');
   }});
   parse();
  }
  const candidates:string[]=[];
  for(const [name,data] of Object.entries(parts)){
   if(!sheetPattern.test(name))continue;
   const {parser,parse}=xml(data);
   let rows=0,tagText=false,current:{col:number;type:string;text:string;formula:boolean}|null=null;
   let pair=['',''];const csv:string[]=[];
   parser.on('opentag',tag=>{
    const type=n(tag.name);
    if(type==='row'){if(++rows>500)throw new Error('Too many workbook rows.');pair=['',''];}
    if(type==='c'){
     const col=/^([AB])\d+$/.exec(tag.attributes.r??'')?.[1];
     current=col?{col:col==='A'?0:1,type:tag.attributes.t??'',text:'',formula:false}:null;
    }
    if(type==='f'&&current)current.formula=true;
    if(type==='v'||type==='t')tagText=true;
   });
   parser.on('text',s=>{if(tagText&&current)current.text+=s;});
   parser.on('closetag',tag=>{
    const type=n(tag.name);
    if(type==='c'&&current){
     if(!current.formula)pair[current.col]=current.type==='s'?(array[Number(current.text)]??''):current.text;
     current=null;
    }
    if(type==='v'||type==='t')tagText=false;
    if(type==='row'){
     if(/^(?:total|invoice total|amount due)$/i.test(pair[0].trim())&&/^\d+(?:\.\d{1,2})?$/.test(pair[1]))
      pair[1]='$'+Number(pair[1]).toFixed(2);
     csv.push(pair.map(x=>'"'+x.replace(/"/g,'""')+'"').join(','));
    }
   });
   parse();
   const c=labeledInvoiceCsv(csv.join('\n'),'sheet.csv');
   if(c)candidates.push(c);
  }
  return candidates.length===1?candidates[0]:'';
 }catch{return '';}
}

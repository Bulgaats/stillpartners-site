// Only consume two-column label/value sheets. Never evaluate formulas.
const labels=new Set(['supplier','contractor','from','abn','bill to abn','invoice number','invoice no','work period','work date','service period','invoice total','total','amount due','bsb','account number','account name','payee']);
export function labeledInvoiceCsv(input:string,filename:string):string{
 if(input.length>100_000)return '';
 const sep=filename.toLowerCase().endsWith('.tsv')?'\t':',';
 const rows:string[][]=[];let row:string[]=[],v='',quoted=false,closed=false;
 function cell(){row.push(v.trim());v='';closed=false;}
 function line(){cell();rows.push(row);row=[];}
 for(let i=0;i<input.length;i++){
  const c=input[i];if(quoted){if(c==='"'){if(input[i+1]==='"'){v+='"';i++;}else{quoted=false;closed=true;}}else{v+=c;}continue;}
  if(c===sep)cell();
  else if(c==='\r'||c==='\n'){if(c==='\r'&&input[i+1]==='\n')i++;line();if(rows.length>500)return '';}
  else if(c==='"'&&!v&&!closed)quoted=true;
  else if(closed){if(c!==' ')return '';}
  else v+=c;
 }
 if(quoted)return '';line();
 if(!rows.some(r=>r[0]?.toUpperCase()==='INVOICE'||r[0]?.toUpperCase()==='TAX INVOICE'))return '';
 return ['TAX INVOICE',...rows.filter(r=>r.length===2&&labels.has(r[0].toLowerCase())&&r[1].length>0&&r[1].length<=150&&!/^[=+@-]/.test(r[1])&&!/[\r\n]/.test(r[1])).map(([k,v])=>k+': '+v)].join('\n');
}

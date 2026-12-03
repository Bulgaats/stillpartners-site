import {inspectHostedIntake} from '@/lib/office/hosted-intake';
import type {InvoiceSnapshot} from '@/lib/office/invoice-snapshot';

export async function LiveInvoices({owner,from,to,snapshot}:{owner:string;from:string;to:string;snapshot:InvoiceSnapshot|null}){
 const result=await inspectHostedIntake(owner,from,to,snapshot).catch(()=>null);
 if(!result)return <section id="live-invoices" className="ember-panel"><h2>Ажлын Gmail-ээс шинэ инвойс</h2><p>Ажлын Gmail-ийг одоо шалгаж чадсангүй. Хадгалсан бүртгэл хэвээр.</p><a className="ember-link" href="/office/mail?view=invoices">Ажлын имэйл нээх</a></section>;
 const ordered=[...result.rows].sort((a,b)=>Number(b.inCycle)-Number(a.inCycle)||Number(!!b.claim)-Number(!!a.claim));
 return <section id="live-invoices" className="ember-panel"><h2>Ажлын Gmail-ээс шинэ инвойс</h2>
  <p className="ember-footnote">Мак шаардахгүй. Бүртгэлтэй тулгасан шинэ баримтуудыг доор харуулна. Энэ жагсаалт бүртгэл эсвэл төлбөрийн төлөвийг өөрчлөхгүй.</p>
  <p className="ember-footnote">Шалгасан: {new Date(result.checkedAt).toLocaleString('en-AU',{timeZone:'Australia/Perth'})} (Перт)</p>
  {(result.partial||result.failures>0)&&<p role="status">Gmail-ийн шалгалт бүрэн биш. {result.failures?result.failures+' имэйл уншигдаагүй. ':''}Бүх инвойсыг шалгасан гэж үзэхгүй.</p>}
  {!ordered.length&&<p>Шалгасан имэйлээс бүртгэлтэй тулгахад шинэ баримт илрээгүй.</p>}
  {ordered.map(x=><article key={x.key} className="ember-person"><strong>{x.claim?x.claim.issuer+' · '+x.claim.number:x.filename}</strong>
   {x.claim&&<p>{x.claim.from} – {x.claim.to} · {new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(x.claim.cents/100)}</p>}
   <p>{x.reason}</p><a className="ember-link" target="_blank" rel="noreferrer" href={x.source}>Эх имэйл ↗</a>
  </article>)}
 </section>;
}

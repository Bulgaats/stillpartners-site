export function HqDecisionActions({id,busy,onDecide}:{id:string;busy?:boolean;onDecide:(id:string,decision:'approved'|'rejected')=>void}){
 return <>
  <span className="hq-status">Зөвшөөрөл хүлээж байна</span>
  <p className="hq-note">Төлбөр болон илгээлт зөвхөн эзэмшигчийн зөвшөөрлөөр үргэлжилнэ. Энэ товч төлбөр хийхгүй, имэйл илгээхгүй.</p>
  <button type="button" disabled={busy} onClick={()=>onDecide(id,'approved')}>Зөвшөөрөх</button>
  <button type="button" disabled={busy} onClick={()=>onDecide(id,'rejected')}>Татгалзах</button>
 </>;
}

import type {Metadata} from 'next';
import Link from 'next/link';
import {redirect} from 'next/navigation';
import {getSessionProfile} from '@/lib/auth/session';
import {loadTenderSnapshot} from '@/lib/office/tenders/store';
import {CHECKED_NO_MATCH,SEED_RESEARCHED_AT,SEED_SUMMARY,SOURCE_NOTES} from '@/lib/office/tenders/scan';
import {TenderScanner} from '@/components/office/tender-scanner';
import '@/components/office/ember.css';

export const metadata:Metadata={title:'Tenders & opportunities · Still Partners Office',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';

export default async function TendersPage(){
 const session=await getSessionProfile().catch(()=>null);
 if(!session)redirect('/login?next=%2Foffice%2Ftenders');
 if(session.profile.role!=='admin'||!session.profile.is_active)redirect('/office');
 const loaded=await loadTenderSnapshot();
 return <main className="ember"><div className="ember-shell"><div className="ember-content">
  <nav className="ember-chips" aria-label="Office"><Link className="ember-link" href="/office" prefetch={false}>← Office</Link></nav>
  <div className="ember-heading"><p className="eyebrow">STILL PARTNERS / OFFICE</p><h1>Tenders &amp; opportunities</h1><p className="muted">Public tenders and builder quote requests for reinforcement and steel-fixing work in Perth and Western Australia, and the organisations behind them.</p></div>
  <TenderScanner initial={loaded.snapshot} storage={loaded.storage} storageNote={loaded.note} researchedAt={SEED_RESEARCHED_AT} summary={SEED_SUMMARY} sourceNotes={SOURCE_NOTES} checkedNoMatch={CHECKED_NO_MATCH}/>
 </div></div></main>;
}

import {useEffect,useState} from 'react';
import {ArrowLeft,Plus,RefreshCw,X,ChevronLeft,Search,Bookmark} from 'lucide-react';
import './initial-screening.css';
import {AreaDecisionComparison} from './AreaDecisionContext';
import SharedInvestmentLeads from './SharedInvestmentLeads';
import {readInvestorProfile} from './InvestorPreferences';

const money=(v:any)=>v==null?'לא ידוע':'₪'+Math.round(Number(v)).toLocaleString('he-IL');
const count=(v:any)=>v==null?'—':Number(v).toLocaleString('he-IL');
const shortDate=(v:any)=>{if(!v)return 'לא ידוע';const d=new Date(v);return Number.isNaN(d.getTime())?'לא ידוע':d.toLocaleDateString('he-IL',{day:'numeric',month:'numeric',year:'2-digit',timeZone:'Asia/Jerusalem'})};
const reasons:Record<string,string>={user_priority:'בעדיפות שלך',saved:'במעקב שלך',official_address:'כתובת בפרויקט מתועד',documented_initiative:'יוזמת התחדשות מתועדת',historical_price_gap:'פער מחיר היסטורי',historical_research_signal:'פער מחיר למחקר',address_and_comparables:'מועמד למחקר באזור מיקוד'};
const reasonClass=(r:any)=>r.research_reason==='user_priority'?'personal':r.research_reason==='official_address'||r.research_reason==='documented_initiative'?'planning':r.research_reason?.includes('gap')||r.research_reason==='historical_research_signal'?'potential':'neutral';
const next:Record<string,string>={verify_listing:'אימות מודעה',resolve_address:'אימות כתובת',check_renewal_address:'בדיקת התחדשות',refresh_sales:'עדכון עסקאות',financial_legal_review:'בדיקת כדאיות וזכויות'};
const profileHref=(r:any)=>'#/research?candidateMarket='+encodeURIComponent(r.market)+'&candidate='+encodeURIComponent(r.listing_id);

function AddResearchProperty({onClose}:{onClose:()=>void}){
 const [fields,setFields]=useState<Record<string,string>>({city:'',address:'',neighborhood:'',url:'',price:'',area_sqm:'',rooms:'',floor:'',property_type:'',note:''});
 const [priority,setPriority]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(){setBusy(true);setError('');try{
 const r=await fetch('/api/opportunities',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mode:'manual_research',...fields,priority})});
 const j=await r.json();if(!r.ok||!j.listing_id)throw Error('לא ניתן להוסיף את הנכס. בדוק את הכתובת והנתונים.');
 location.hash='#/research?candidateMarket=sale&candidate='+encodeURIComponent(j.listing_id);
 }catch(e:any){setError(e.message)}finally{setBusy(false)}}
 const change=(k:string,v:string)=>setFields(f=>({...f,[k]:v}));
 return <section className="home-add-panel" aria-label="הוספת נכס"><div className="home-add-head"><h2>הוספת נכס</h2><button type="button" onClick={onClose} aria-label="סגור הוספת נכס"><X size={18}/></button></div><form onSubmit={e=>{e.preventDefault();submit()}}><div className="finance-fields">
 {([{k:'city',label:'עיר',required:true},{k:'address',label:'רחוב ומספר בית',required:true},{k:'neighborhood',label:'שכונה (אם ידועה)'},{k:'url',label:'קישור למודעה / מקור',type:'url'},{k:'price',label:'מחיר מבוקש (₪)',type:'number',min:100000,max:50000000},{k:'area_sqm',label:'שטח במ״ר',type:'number',min:15,max:500},{k:'rooms',label:'חדרים',type:'number',min:1,max:15},{k:'floor',label:'קומה'}] as {k:string;label:string;required?:boolean;type?:string;min?:number;max?:number}[]).map(f=><label key={f.k}>{f.label}<input required={f.required} type={f.type||'text'} min={f.min} max={f.max} step={f.type==='number'?'any':undefined} value={fields[f.k]} onChange={e=>change(f.k,e.target.value)}/></label>)}
 <label>סוג נכס<select value={fields.property_type} onChange={e=>change('property_type',e.target.value)}><option value="">לא ידוע</option><option value="apartment">דירה</option><option value="other">אחר</option></select></label>
 <label>מה חשוב לך לבדוק?<textarea maxLength={2000} value={fields.note} onChange={e=>change('note',e.target.value)} placeholder="למשל: פינוי בינוי, מחיר יעד, שכירות"/></label></div>
 <label className="home-priority-check"><input type="checkbox" checked={priority} onChange={e=>setPriority(e.target.checked)}/> תעדף את הנכס למחקר מעמיק</label><small className="home-form-note">המידע נשמר במרחב העבודה המשותף; המודעה דורשת אימות.</small>
 <button type="submit" disabled={busy}>{busy?'מוסיף נכס…':'הוסף למחקר'}</button>{error&&<p role="alert">{error}</p>}</form></section>
}


function CandidateRow({r}:{r:any}){
 const dims=[r.area_sqm!=null?count(r.area_sqm)+' מ״ר':null,r.rooms!=null?count(r.rooms)+' חד׳':null,r.floor!==null&&r.floor!==undefined&&r.floor!==''?'קומה '+r.floor:null].filter(Boolean).join(' · ');
 const gap=r.discount_pct!=null&&Number.isFinite(Number(r.discount_pct))?Number(r.discount_pct):null;
 return <article className="home-property"><a href={profileHref(r)} aria-label={'פתח מחקר נכס: '+(r.address||'כתובת חסרה')}>
 <div className="home-property-main"><div className="home-property-address"><h3>{r.address||'כתובת חסרה'}</h3><span>{[r.neighborhood,r.city].filter(Boolean).join(' · ')||'מיקום חסר'}</span></div><div className="home-property-price"><strong>{money(r.price)}</strong><span>{dims||'פרטי הדירה חסרים'}</span></div><ChevronLeft className="home-property-chevron" size={17} aria-hidden="true"/></div>
 <div className="home-property-meta"><span className={'home-reason '+reasonClass(r)}>{reasons[r.research_reason]||'נכס למחקר'}</span>{gap!=null&&<span className="home-gap">פער היסטורי {gap.toLocaleString('he-IL',{maximumFractionDigits:1})}%</span>}<span className={r.verified_live?'home-availability verified':'home-availability'}><i/>{r.verified_live?'זמינות אומתה':'לא אומתה זמינות'}</span></div>
 <div className="home-property-evidence"><span>{count(r.comp_count??0)} עסקאות להשוואה{r.latest_comp_date?' · '+shortDate(r.latest_comp_date):''}</span><span>{next[r.research_next_step]||'השלמת מידע'}</span></div></a></article>
}
export default function InvestmentHome({areas}:{areas:any[]}){
 const [sharedMode,setSharedMode]=useState(()=>{const p=readInvestorProfile();return Boolean(p.budget||p.equity||p.minYield||p.focusOnly||p.requireVerified)});
 const [data,setData]=useState<any>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0),[busy,setBusy]=useState(true),[adding,setAdding]=useState(false),[expanded,setExpanded]=useState(false);
 useEffect(()=>{const ac=new AbortController();setBusy(true);setError('');fetch('/api/opportunities?mode=focused_research',{cache:'no-store',signal:ac.signal}).then(async r=>{const j=await r.json();if(!r.ok||!Array.isArray(j.rows))throw Error('לא ניתן לטעון נכסים');if(!ac.signal.aborted)setData(j)}).catch(e=>{if(!ac.signal.aborted)setError(e.message)}).finally(()=>{if(!ac.signal.aborted)setBusy(false)});return()=>ac.abort()},[retry]);
 const s=data?.summary,rows=data?.rows||[],visible=expanded?rows:rows.slice(0,4);
 return <section className="screen investment-home" dir="rtl">
 <div className="home-heading"><h1>סקירת השקעות</h1><button className="home-add-button" onClick={()=>setAdding(a=>!a)} aria-expanded={adding}><Plus size={17}/>הוסף נכס למחקר</button></div>
 {adding&&<AddResearchProperty onClose={()=>setAdding(false)}/>}
 <div className="home-kpis" aria-label="תמונת מצב">
 <a href="#home-research" onClick={e=>{e.preventDefault();document.getElementById('home-research')?.scrollIntoView({behavior:'smooth',block:'start'})}}><span>מחקר ממוקד</span><strong>{count(s?.total)}</strong></a>
 <a href="#/opps?decision=priority&market=sale"><span>עדיפות מחיר</span><strong>{count(s?.priority_count)}</strong></a>
 <a href="#/research?decision=insufficient&market=sale"><span>טרם הוערכו</span><strong>{count(s?.unassessed)}</strong></a>
 </div>
 <div className="home-subline"><span>{s?.sale_count!=null?count(s.sale_count)+' נכסים':'מאגר נכסים'}{s?.sale_verified!=null?' · '+count(s.sale_verified)+' אומתו כפעילים':''}</span><div className="home-subline-actions"><a className="home-saved-link" href="#/opps?decision=saved&market=sale"><Bookmark size={13}/> במעקב{s?.saved!=null?' ('+count(s.saved)+')':''}</a><a className="home-saved-link" aria-label="בעדיפות שלי" href="#/opps?decision=prioritized&market=sale">בעדיפות שלי{s?.prioritized!=null?' ('+count(s.prioritized)+')':''}</a></div></div>
 {error&&<div role="alert" className="home-inline-message">{error}<button onClick={()=>setRetry(n=>n+1)}><RefreshCw size={14}/>נסה שוב</button></div>}
 <section id="home-research" className="home-research-section">
 <div className="home-list-head"><h2>נכסים לבדיקה</h2><a href="#/opps?decision=all&market=sale">כל ההזדמנויות <ArrowLeft size={14}/></a></div>
 <div className="home-research-tabs"><button type="button" aria-pressed={!sharedMode} onClick={()=>setSharedMode(false)}>מחקר ממוקד</button><button type="button" aria-pressed={sharedMode} onClick={()=>setSharedMode(true)}>התאמה לפרופיל</button></div>
 {sharedMode?<SharedInvestmentLeads/>:<>
 {busy&&!data&&<div role="status" className="home-loading"><RefreshCw size={14} className="spin"/>טוען נכסים…</div>}
 {data&&!rows.length&&<p className="home-inline-message">אין כרגע נכסים בתור המחקר.</p>}
 <div className="home-property-list">{visible.map((r:any)=><CandidateRow key={r.market+':'+r.listing_id} r={r}/>)}</div>
 {rows.length>4&&<button className="home-show-more" onClick={()=>setExpanded(x=>!x)}>{expanded?'הצג פחות':'הצג עוד '+count(rows.length-4)+' נכסים'}<ChevronLeft size={14}/></button>}
 </>}
 </section>
 {areas.length>0&&<section className="home-areas-section"><div className="home-list-head"><h2>אזורי מיקוד</h2><a href="#/areas">מחקר אזורי <ArrowLeft size={14}/></a></div><div className="home-area-table"><div className="home-area-labels"><span>שכונה</span><span>חציון למ״ר</span><span>עסקאות בשנה</span></div>{areas.map(a=><a key={a.id} href={'#/areas?neighborhoodId='+encodeURIComponent(a.id)} className="home-area-row"><div><strong>{a.name}</strong><small>{a.city}</small></div><div><strong>{money(a.avg_price_sqm)}</strong><small>{a.latest_deal_date?'עד '+shortDate(a.latest_deal_date):'מועד לא ידוע'}</small></div><span>{count(a.transactions_12m)}</span></a>)}</div><AreaDecisionComparison/></section>}
 <div className="home-secondary-links"><a href="#/research?decision=all&market=sale"><Search size={16}/>חיפוש לפי נכס</a><a href="#/renewal">פרויקטי התחדשות<ArrowLeft size={14}/></a></div>
 </section>
}

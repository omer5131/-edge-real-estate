import {useEffect,useState} from 'react';
import {ArrowLeft,RefreshCw} from 'lucide-react';
import ListingSource from './ListingSource';
import './initial-screening.css';
const money=(v:any)=>v==null?'—':'₪'+Math.round(Number(v)).toLocaleString('he-IL');
const date=(v:any)=>v?String(v).slice(0,10):'לא ידוע';
const reasons:Record<string,string>={user_priority:'עדיפות מחקר שביקשת',saved:'נכס במעקב',official_address:'כתובת מופיעה במסמך התחדשות רשמי',documented_initiative:'כתובת מופיעה ביוזמת התחדשות מתועדת · טעון אימות עדכני',historical_price_gap:'פער מול עסקאות עבר באזור מיקוד',historical_research_signal:'פוטנציאל מחיר היסטורי — נדרש אימות שטח ושווי עדכני',address_and_comparables:'כתובת ומדגם להשוואה באזור מיקוד'};
const next:Record<string,string>={verify_listing:'אימות זמינות ומחיר',resolve_address:'השלמת כתובת',check_renewal_address:'בדיקת הכללת הבניין',refresh_sales:'רענון עסקאות',financial_legal_review:'בדיקת כדאיות וזכויות'};
function AddResearchProperty(){
 const [fields,setFields]=useState<Record<string,string>>({city:'',address:'',neighborhood:'',url:'',price:'',area_sqm:'',rooms:'',floor:'',property_type:'',note:''});
 const [priority,setPriority]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(){setBusy(true);setError('');try{
 const r=await fetch('/api/opportunities',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mode:'manual_research',...fields,priority})});
 const j=await r.json();if(!r.ok||!j.listing_id)throw Error('לא ניתן להוסיף את הנכס. בדוק את הכתובת והנתונים.');
 location.hash='#/research?candidateMarket=sale&candidate='+encodeURIComponent(j.listing_id);
 }catch(e:any){setError(e.message)}finally{setBusy(false)}}
 const change=(k:string,v:string)=>setFields(f=>({...f,[k]:v}));
 return <details className="decision-checks"><summary>הוסף נכס למחקר</summary><form onSubmit={e=>{e.preventDefault();submit()}}><div className="finance-fields">
 {([{k:'city',label:'עיר',required:true},{k:'address',label:'רחוב ומספר בית',required:true},{k:'neighborhood',label:'שכונה (אם ידועה)'},{k:'url',label:'קישור למודעה / מקור',type:'url'},{k:'price',label:'מחיר מבוקש (₪)',type:'number',min:100000,max:50000000},{k:'area_sqm',label:'שטח במ״ר',type:'number',min:15,max:500},{k:'rooms',label:'חדרים',type:'number',min:1,max:15},{k:'floor',label:'קומה'}] as {k:string;label:string;required?:boolean;type?:string;min?:number;max?:number}[]).map(f=><label key={f.k}>{f.label}<input required={f.required} type={f.type||'text'} min={f.min} max={f.max} step={f.type==='number'?'any':undefined} value={fields[f.k]} onChange={e=>change(f.k,e.target.value)}/></label>)}
 <label>סוג נכס<select value={fields.property_type} onChange={e=>change('property_type',e.target.value)}><option value="">לא ידוע</option><option value="apartment">דירה</option><option value="other">אחר</option></select></label>
 <label>מה חשוב לך לבדוק?<textarea maxLength={2000} value={fields.note} onChange={e=>change('note',e.target.value)} placeholder="למשל: פינוי בינוי, מחיר יעד, שכירות"/></label></div>
 <label><input type="checkbox" checked={priority} onChange={e=>setPriority(e.target.checked)}/> תעדף את הנכס למחקר מעמיק</label><p><small>נכס שהוזן ידנית אינו מודעה מאומתת. המחקר נשמר במרחב העבודה המשותף.</small></p>
 <button type="submit" disabled={busy}>{busy?'מוסיף נכס…':'הוסף למחקר'}</button>{error&&<p role="alert">{error}</p>}</form></details>
}

export default function InvestmentHome({areas}:{areas:any[]}){
 const [data,setData]=useState<any>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0),[busy,setBusy]=useState(true);
 useEffect(()=>{const ac=new AbortController();setBusy(true);setError('');fetch('/api/opportunities?mode=focused_research',{cache:'no-store',signal:ac.signal}).then(async r=>{const j=await r.json();if(!r.ok||!Array.isArray(j.rows))throw Error('לא ניתן לטעון את תור המחקר');if(!ac.signal.aborted)setData(j)}).catch(e=>{if(!ac.signal.aborted)setError(e.message)}).finally(()=>{if(!ac.signal.aborted)setBusy(false)});return()=>ac.abort()},[retry]);
 return <section className="screen investment-home" dir="rtl">
 <div className="page-head"><div><h1>מה כדאי לבדוק עכשיו?</h1><p>{data?.summary?data.summary.total+' נכסים למחקר ממוקד · '+data.summary.address_matches+' התאמות כתובת להתחדשות':'נכסים למחקר ממוקד'}</p></div><button onClick={()=>setRetry(n=>n+1)} disabled={busy}><RefreshCw size={14}/> רענן</button></div>
 <AddResearchProperty/><div className="screening-filters"><a href="#/research?decision=all&market=sale">חיפוש נכס</a><a href="#/opps?decision=saved&market=sale">הנכסים שלי</a><a href="#/opps?decision=prioritized&market=sale">בעדיפות שלי</a><a href="#/areas">מחקר אזורי</a><a href="#/renewal">פרויקטי התחדשות</a></div>
 {error&&<p role="alert">{error} <button onClick={()=>setRetry(n=>n+1)}>נסה שוב</button></p>}{busy&&<p role="status">טוען נכסים…</p>}
 {data?.summary?.verified===0&&<p className="screening-notice">טרם אומתה זמינות המועמדות. הרשימה נועדה למחקר, לא להצעות רכישה.</p>}
 <p className="screening-notice"><strong>גם נכסים שטרם הוערכו נכנסים למחקר.</strong> חוסר נתונים אינו ציון שלילי. <a href="#/research?decision=insufficient&market=sale">הצג נכסים שטרם ניתן להעריך</a></p><div className="home-section-head"><h2>תור המחקר</h2><a href="#/opps">כל ההזדמנויות <ArrowLeft size={14}/></a></div>
 {data&&!data.rows.length&&<p>אין כרגע מועמדות העומדות בתנאי תור המחקר.</p>}
 <div className="home-candidates">{(data?.rows||[]).map((r:any)=><article key={r.market+':'+r.listing_id}><div className="home-section-head"><div><h3>{r.address||'כתובת חסרה'}</h3><p>{r.city} · {r.neighborhood}</p></div><small>{r.verified_live?'פעילות אומתה':'זמינות לא אומתה'}</small></div><div className="home-values"><div><span>מחיר מבוקש</span><b>{money(r.price)}</b></div><div><span>שטח / חדרים</span><b>{r.area_sqm??'—'} מ״ר / {r.rooms??'—'}</b></div><div><span>פער היסטורי</span><b>{r.discount_pct==null?'—':r.discount_pct+'%'}</b></div></div><p><strong>{reasons[r.research_reason]||'נכס למחקר'}</strong></p><small>{r.comp_count??0} עסקאות דומות · אחרונה {date(r.latest_comp_date)} · {r.renewal_matches>0?'ראיית כתובת רשמית':'שיוך להתחדשות טרם אומת'}</small><p>הבדיקה הבאה: {next[r.research_next_step]||'השלמת מידע'}</p><ListingSource url={r.url}/><a className="home-action" href={'#/research?candidateMarket='+encodeURIComponent(r.market)+'&candidate='+encodeURIComponent(r.listing_id)}>פתח מחקר נכס <ArrowLeft size={14}/></a></article>)}</div>
 <details><summary>מידע אזורי נוסף</summary><div className="home-candidates">{areas.map(a=><article key={a.id}><h3>{a.name} · {a.city}</h3><p>{money(a.avg_price_sqm)} למ״ר · {a.transactions_12m??'—'} עסקאות במדגם</p><small>עסקה אחרונה {date(a.latest_deal_date)}</small><a className="home-action" href={'#/areas?neighborhoodId='+encodeURIComponent(a.id)}>מחקר אזורי</a></article>)}</div></details>
 </section>
}
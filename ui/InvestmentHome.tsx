import {useEffect,useState} from 'react';
import {ArrowLeft,AlertCircle,RefreshCw} from 'lucide-react';
import './initial-screening.css';
const money=(v:any)=>v==null?'—':'₪'+Math.round(Number(v)).toLocaleString('he-IL');
const date=(v:any)=>v?String(v).slice(0,10):'לא ידוע';
export default function InvestmentHome({areas}:{areas:any[]}){
 const [data,setData]=useState<any>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0),[busy,setBusy]=useState(true);
 useEffect(()=>{const ac=new AbortController();setBusy(true);setError('');fetch('/api/opportunities?mode=home',{cache:'no-store',signal:ac.signal}).then(async r=>{const j=await r.json();if(!r.ok||!j.summary)throw Error('לא ניתן לטעון את תור המחקר');if(!ac.signal.aborted)setData(j)}).catch(e=>{if(!ac.signal.aborted)setError(e.message)}).finally(()=>{if(!ac.signal.aborted)setBusy(false)});return()=>ac.abort()},[retry]);
 const s=data?.summary,c=data?.area_coverage;
 return <section className="screen investment-home" dir="rtl">
 <div className="page-head"><div><span className="eyebrow">EDGE · סביבת השקעות</span><h1>מה כדאי לבדוק עכשיו?</h1><p>מועמדות לבדיקה, נכסים במעקב ומצב הראיות — בלי לערבב בין גילוי לבין מלאי פעיל.</p></div><button onClick={()=>setRetry(n=>n+1)} disabled={busy}><RefreshCw size={14}/> רענן</button></div>
 {error&&<p role="alert">{error} <button onClick={()=>setRetry(n=>n+1)}>נסה שוב</button></p>}{busy&&<p role="status">טוען תמונת מצב…</p>}
 <div className="home-metrics">{[['מועמדות בעדיפות',s?.priority,'#/opps'],['אומתו כפעילות',s?.verified,'#/opps?decision=verified&market=all'],['במעקב או מחקר',s?.saved,'#/opps?decision=saved&market=all'],['תיקי עסקה פתוחים',s?.open_deals,'#/deals']].map(([k,v,url])=><a key={k} href={url}><span>{k}</span><strong>{v??'—'}</strong></a>)}</div>
 <div className="screening-notice"><AlertCircle size={18}/><div><strong>איכות המידע</strong><p>{c?c.priced+' מתוך '+c.neighborhoods+' שכונות עם מדגם מחיר; '+c.stale+' מדגמים ישנים מ־90 יום.':'כיסוי המידע טרם נטען.'} {s&&s.verified===0?'אין כרגע מודעות עם אימות פעילות עדכני.':''} <a href="#/data">מצב מקורות</a></p></div></div>
 <div className="home-section-head"><h2>מועמדות להמשך בדיקה</h2><a href="#/opps">כל ההזדמנויות <ArrowLeft size={14}/></a></div>
 {data&&!data.priorities.length&&<p>אין מועמדות בעדיפות לפי הנתונים שנקלטו; אין להסיק שאין עסקאות בשוק.</p>}
 <div className="home-candidates">{(data?.priorities||[]).map((r:any)=><article key={r.market+':'+r.listing_id}><div className="home-section-head"><div><h3>{r.address||'כתובת חסרה'}</h3><p>{r.city} · {r.neighborhood}</p></div><small>{r.verified_live?'פעילות אומתה':'דורש אימות מקור'}</small></div><div className="home-values"><div><span>מבוקש</span><b>{money(r.price)}</b></div><div><span>אומדן היסטורי</span><b>{money(r.indicative_value)}</b></div><div><span>פער היסטורי</span><b>{r.discount_pct==null?'—':r.discount_pct+'%'}</b></div></div><p>אטרקטיביות מחיר {r.price_attractiveness??'—'}/100 · איכות ראיות {r.evidence_score}/100 · {r.comp_count} עסקאות</p><a className="home-action" href={'#/opps?candidateMarket='+encodeURIComponent(r.market)+'&candidate='+encodeURIComponent(r.listing_id)}>פתח מחקר נכס <ArrowLeft size={14}/></a></article>)}</div>
 <div className="home-section-head"><h2>אזורי המיקוד</h2><a href="#/areas">מפת מחקר</a></div><div className="home-candidates">{areas.map(a=><article key={a.id}><h3>{a.name} · {a.city}</h3><p>{money(a.avg_price_sqm)} למ״ר · {a.transactions_12m} עסקאות במדגם</p><small>עסקה אחרונה {date(a.latest_deal_date)} · {a.data_quality==='stale'?'מדגם ישן':'מדגם היסטורי'}</small><a className="home-action" href={'#/areas?neighborhoodId='+encodeURIComponent(a.id)}>מחקר אזורי <ArrowLeft size={14}/></a></article>)}</div>
 </section>
}
import {useEffect,useState} from 'react';
const money=(v:unknown)=>v==null||v===''||!Number.isFinite(Number(v))?'לא ידוע':'₪'+Number(v).toLocaleString('he-IL',{maximumFractionDigits:0});
const date=(v:unknown)=>v?new Date(String(v)).toLocaleDateString('he-IL'):'לא ידוע';
const statuses:Record<string,string>={opportunity:'הזדמנות לבדיקה',watch:'למעקב',stale:'לא אומתה לאחרונה',incomplete:'חסרים פרטים',insufficient_comps:'חסרות עסקאות השוואה'};
const box={border:'1px solid var(--border,#d5d9df)',borderRadius:12,padding:16,marginBottom:12};
function safeUrl(v:unknown){try{const u=new URL(String(v));return u.protocol==='https:'?u.href:null}catch{return null}}
export default function OpportunityRadar({onOpen}:{onOpen:(x:any)=>void}){
 const [data,setData]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[version,reload]=useState(0),[showQueue,setShowQueue]=useState(false);
 useEffect(()=>{const ctrl=new AbortController();setBusy(true);setError('');fetch('/api/opportunities?mode=radar',{cache:'no-store',signal:ctrl.signal}).then(async r=>{if(!r.ok)throw Error('מנוע ההזדמנויות אינו זמין');const j=await r.json();if(!Array.isArray(j.items)||!Array.isArray(j.summary))throw Error('נתונים לא תקינים');setData(j);setBusy(false)}).catch(e=>{if(e.name!=='AbortError'){setError(e.message);setBusy(false);setData(null)}});return()=>ctrl.abort()},[version]);
 const count=(s:string)=>Number(data?.summary?.find((r:any)=>r.opportunity_status===s)?.count||0);
 const pending=Number(data?.pending?.find((r:any)=>r.market==='sale')?.count||0);
 return <div className="screen" dir="rtl"><div className="page-head"><div><span className="eyebrow">Edge · Evidence radar</span><h1>עסקאות ששווה לבדוק</h1><p>מודעות עדכניות בלבד, עם ראיות להשוואת מחיר. התחדשות עירונית נספרת רק אם הכתובת אומתה.</p></div><button onClick={()=>reload(v=>v+1)} disabled={busy}>רענון</button></div>
 {busy?<p>טוען נתוני אמת…</p>:error?<div role="alert" style={box}>{error} — נסה לרענן.</div>:data&&<>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:8,marginBottom:16}}>
 {[[count('opportunity'),'הזדמנויות'],[count('stale'),'מודעות לא עדכניות'],[count('insufficient_comps')+count('incomplete'),'חסרים נתונים'],[pending,'מודעות לאימות']].map(([n,label])=><div key={String(label)} style={box}><strong style={{fontSize:26}}>{n}</strong><div>{label}</div></div>)}</div>
 {!count('opportunity')&&<div style={box}><strong>אין כרגע הזדמנות שעומדת בסף הראיות.</strong><p>אין פירוש הדבר שאין עסקאות בשוק. בדוק את תור האימות ואת מצב המקורות; מודעות ישנות לא יקבלו ציון.</p></div>}
 {data.items.map((a:any)=><article key={a.id} style={box}><div style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><strong>{a.address||'כתובת חסרה'} · {a.city}</strong><span>{statuses[a.opportunity_status]||a.opportunity_status}{a.score==null?'':' · '+a.score+'/100'}</span></div><p>{a.neighborhood} · {money(a.asking_price)} · {a.sqm??'—'} מ״ר · {a.rooms??'—'} חדרים</p>
 {a.score!=null&&<p>אומדן לפי עסקאות דומות: {money(a.adjusted_value)} · פער {Number(a.discount_pct).toFixed(1)}% · {a.comp_count} עסקאות השוואה (אחרונה: {date(a.latest_comp_date)})</p>}
 {a.verified_renewal_projects>0&&<p>כתובת במתחם מאומת: {a.project_name} · {a.renewal_status||'שלב לא ידוע'} {safeUrl(a.renewal_source)&&<a href={safeUrl(a.renewal_source)!} target="_blank" rel="noreferrer">מקור</a>}</p>}
 {a.reduction_pct>=5&&<p>ירידת מחיר מדווחת: {Number(a.reduction_pct).toFixed(1)}%</p>}<p>נצפתה לאחרונה: {date(a.last_seen_at)}</p>
 <button onClick={()=>onOpen(a)}>פתח תיק נכס</button>{safeUrl(a.url)&&<> · <a href={safeUrl(a.url)!} target="_blank" rel="noreferrer">מודעת מקור</a></>}</article>)}
 <div style={box}><button onClick={()=>setShowQueue(x=>!x)} aria-expanded={showQueue}>{showQueue?'הסתר':'הצג'} מועמדות לאימות באזורי היעד ({data.queue?.length||0} אחרונות)</button><p>אלה רשומות חיפוש, לא מודעות פעילות מאומתות. אין ציון או הערכת שווי.</p>
 {showQueue&&data.queue?.map((q:any)=><div key={q.listing_id} style={{padding:'10px 0',borderBottom:'1px solid #8884'}}><strong>{q.address||'כתובת חסרה'} · {q.city} · {q.neighborhood}</strong><div>{money(q.price)} · {q.sqm||'—'} מ״ר · {q.rooms||'—'} חדרים</div><div>נאספה {date(q.collected_at)} · ממתינה לאימות</div>{safeUrl(q.url)&&<a href={safeUrl(q.url)!} target="_blank" rel="noreferrer">בדיקת מודעת המקור</a>}</div>)}</div>
 <div style={box}><strong>בריאות מקורות</strong>{data.health?.map((h:any)=><p key={h.source_id}>{h.source_id}: {h.health} · ריצה אחרונה {date(h.last_finished_at)}</p>)}<small>עודכן: {date(data.generatedAt)} · {data.model}</small></div>
 </>}</div>
}

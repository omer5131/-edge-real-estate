import {useEffect,useState} from 'react';
import ListingSource from './ListingSource';
const money=(v:any)=>v==null?'לא זמין':'₪'+Math.round(Number(v)).toLocaleString('he-IL');
const val=(v:any)=>v==null?'לא זמין':String(v);
const pct=(v:any)=>v==null?'לא זמין':v+'%';
export default function CandidateComparison({ids,onClose,onRemove}:{ids:string[];onClose:()=>void;onRemove:(id:string)=>void}){
 const [data,setData]=useState<any>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const key=ids.join(',');
 useEffect(()=>{const ac=new AbortController();setData(null);setError('');if(ids.length<2)return;fetch('/api/opportunities?'+new URLSearchParams({mode:'candidate_compare',ids:key}),{cache:'no-store',signal:ac.signal}).then(async r=>{const j=await r.json();if(!r.ok||!Array.isArray(j.rows))throw Error('לא ניתן לטעון השוואה');if(!ac.signal.aborted)setData(j)}).catch(e=>{if(!ac.signal.aborted)setError(e.message)});return()=>ac.abort()},[key,retry]);
 const rows=data?.rows||[];
 const metrics:[string,(r:any)=>string][]=[
 ['מחיר מבוקש',r=>money(r.price)],['מ״ר / חדרים',r=>val(r.area_sqm)+' / '+val(r.rooms)],
 ['מחיר למ״ר',r=>r.area_sqm>0&&r.price!=null?money(r.price/r.area_sqm):'לא זמין'],
 ['אומדן היסטורי מותאם',r=>money(r.indicative_value)],['פער מחיר',r=>pct(r.discount_pct)],
 ['מדגם עסקאות',r=>val(r.comp_count)],['עסקה אחרונה',r=>val(r.latest_comp_date).slice(0,10)],
 ['מקור עסקאות',r=>r.comparison_pool==='archive'?'ארכיון OVER':r.comparison_pool==='canonical'?'קנוני':'חסר'],
 ['אטרקטיביות מחיר',r=>val(r.price_attractiveness)],['איכות ראיות',r=>val(r.evidence_score)],
 ['זמינות',r=>r.verified_live?'אומתה':'לא אומתה'],['מדגם שכירות תואם',r=>val(r.rent_sample_count)],
 ['חציון שכירות מבוקשת',r=>money(r.median_rent)],['תשואה ברוטו תיאורטית',r=>pct(r.illustrative_gross_yield_pct)],
 ['איכות מדגם שכירות',r=>r.rent_pool==='verified_asking'?'בקשות פעילות מאומתות':r.rent_pool==='discovery_asking'?'גילוי לא מאומת':'חסר'],
 ['ראיית התחדשות בכתובת',r=>r.renewal_matches>0?'קיימת; נדרש אימות בניין':'אין ראיה מספקת']
 ];
 return <section className="screen screening" dir="rtl"><button onClick={onClose}>חזרה לתוצאות</button><h1>השוואת מועמדות לרכישה</h1><p>השוואה על בסיס המדגם הקיים לכל נכס. חציון אינו שומת נכס; שכירות מבוקשת אינה חוזה; אין דירוג תשואה כאשר הנחות המימון חסרות.</p>
 {ids.length<2?<p>בחר לפחות שתי מועמדות להשוואה.</p>:error?<p role="alert">{error} <button onClick={()=>setRetry(n=>n+1)}>נסה שוב</button></p>:!data?<p role="status">טוען נתוני השוואה…</p>:<>{data.missing?.length>0&&<p role="alert">{data.missing.length} מועמדות אינן זמינות במאגר כעת.</p>}<div className="table-wrap compare-table"><table><thead><tr><th>מדד</th>{rows.map((r:any)=><th key={r.listing_id}>{r.address||'כתובת חסרה'}<small>{r.city} · {r.neighborhood}</small><ListingSource url={r.url} sourceId="yad2"/><button onClick={()=>onRemove(r.listing_id)}>הסר מהשוואה</button></th>)}</tr></thead><tbody>{metrics.map(([label,fn])=><tr key={label}><th>{label}</th>{rows.map((r:any)=><td key={r.listing_id}>{fn(r)}</td>)}</tr>)}<tr><th>המשך מחקר</th>{rows.map((r:any)=><td key={r.listing_id}><a href={'#/opps?candidateMarket=sale&candidate='+encodeURIComponent(r.listing_id)}>פתח נכס</a></td>)}</tr></tbody></table></div></>}
 </section>
}
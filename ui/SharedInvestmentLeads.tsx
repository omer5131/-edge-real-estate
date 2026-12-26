import {useEffect,useState} from 'react';
import {readInvestorProfile,investorParams} from './InvestorPreferences';
const money=(v:any)=>v==null?'לא ידוע':'₪'+Math.round(Number(v)).toLocaleString('he-IL');
const pct=(v:any)=>v==null?'לא ידוע':Number(v).toLocaleString('he-IL',{maximumFractionDigits:1})+'%';
const date=(v:any)=>v?new Date(v).toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem'}):'לא ידוע';
const reasons:Record<string,string>={user_priority:'בעדיפות שלך',saved:'במעקב',documented_address:'כתובת ברשומת התחדשות',conservative_historical_signal:'פער מול רבעון תחתון היסטורי',historical_signal:'פער מול חציון היסטורי',exploration:'מחקר פתוח — מידע חסר'};
function Lead({row:r}:{row:any}){
 return <article className="home-property"><a href={'#/research?candidateMarket=sale&candidate='+encodeURIComponent(r.listing_id)}>
 <div className="home-property-main"><div className="home-property-address"><h3>{r.address||'כתובת חסרה'}</h3><span>{[r.neighborhood,r.city].filter(Boolean).join(' · ')}</span></div><div className="home-property-price"><strong>{money(r.price)}</strong><span>{r.rooms??'—'} חד׳ · {r.area_sqm??'—'} מ״ר</span></div></div>
 <div className="home-property-meta"><span className="home-reason neutral">{reasons[r.reason]||'מועמד למחקר'}</span><span className={r.availability_verified?'home-availability verified':'home-availability'}>{r.availability_verified?'זמינות אומתה':'זמינות לא אומתה'}</span></div>
 <div className="home-property-evidence"><span>{r.sales_sample_count!=null?r.sales_sample_count+' עסקאות · '+date(r.latest_deal_date):'אין מדגם השוואה'}</span><span>{r.indicative_historical_gap_pct!=null?'פער מול חציון '+pct(r.indicative_historical_gap_pct):'טרם הוערך'}</span></div>
 </a></article>
}
export default function SharedInvestmentLeads(){
 const [city,setCity]=useState('חיפה'),[data,setData]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[retry,setRetry]=useState(0),[expanded,setExpanded]=useState(false);
 const profile=readInvestorProfile(),p=investorParams(profile);
 const budget=p.get('maxPrice'),minYield=p.get('minYield');
 const query=new URLSearchParams({mode:'shared_leads',city,...(budget!==null?{maxPrice:budget}:{}),...(minYield!==null?{minYield}:{}),focusOnly:String(profile.focusOnly),requireVerified:String(profile.requireVerified)}).toString();
 useEffect(()=>{const ac=new AbortController();setBusy(true);setData(null);setError('');fetch('/api/opportunities?'+query,{signal:ac.signal,cache:'no-store'}).then(async res=>{const j=await res.json();if(!res.ok||!Array.isArray(j.rows)||!j.summary)throw Error('לא ניתן לטעון את המחקר המשותף.');if(!ac.signal.aborted)setData(j)}).catch(e=>{if(!ac.signal.aborted)setError(e.message)}).finally(()=>{if(!ac.signal.aborted)setBusy(false)});return()=>ac.abort()},[query,retry]);
 const s=data?.summary,rows=data?.rows||[],exploration=data?.exploration||[];
 return <section className="home-research-section" aria-label="איתותי השקעה לפי פרופיל">
 <div className="home-list-head"><h2>איתותי השקעה</h2><label>עיר <select aria-label="עיר לחיפוש השקעות" value={city} onChange={e=>{setCity(e.target.value);setExpanded(false)}}>{['חיפה','נתניה','פתח תקווה',''].map(c=><option key={c} value={c}>{c||'כל הערים'}</option>)}</select></label></div>
 <div className="home-subline"><span>{budget!==null?'תקציב עד '+money(budget):'ללא מגבלת מחיר'}{profile.focusOnly?' · אזורי מיקוד בלבד':''}{profile.requireVerified?' · פעילות מאומתת בלבד':''}{minYield!==null?' · תשואה מאומתת לפחות '+pct(minYield):''}</span><a href={'#/opps?'+p.toString()}>עדכון פרופיל משקיע</a></div>
 {busy&&<p role="status">טוען איתותים מבוססי שכונה וכתובת…</p>}
 {error&&<p role="alert">{error} <button onClick={()=>setRetry(x=>x+1)}>נסה שוב</button></p>}
 {s&&<><div className="home-kpis"><div><span>מועמדות בסינון</span><strong>{s.candidates}</strong></div><div><span>פער היסטורי חיובי</span><strong>{s.historical_signals}</strong></div><div><span>עם השוואות עדכניות</span><strong>{s.fresh_sales}</strong></div></div>
 <p className="home-inline-message">{Number(s.fresh_sales)===0?'לא נמצאה קבוצת השוואה עם לפחות חמש עסקאות ב־90 הימים האחרונים. ':''}הסדר הוא תעדוף מחקר, לא דירוג השקעה או שווי נוכחי.</p>
 {!rows.length?<p>אין מועמדות שעומדות בסינון. נתונים חסרים אינם הוכחה שאין עסקאות בשוק.</p>:<div className="home-property-list">{(expanded?rows:rows.slice(0,3)).map((r:any)=><Lead key={r.listing_id} row={r}/>)}</div>}
 {rows.length>3&&<button className="home-show-more" onClick={()=>setExpanded(x=>!x)}>{expanded?'הצג פחות':'עוד איתותים'}</button>}
 {exploration.length>0&&<><h3>השלמת מידע: לא לפספס הזדמנות</h3><Lead row={exploration[0]}/></>}
 </>}
 </section>
}

import {useState,useEffect} from 'react';
import ListingSource from './ListingSource';
const number=(x:any,d=0)=>x==null?'לא ידוע':Number(x).toLocaleString('he-IL',{maximumFractionDigits:d});
const money=(x:any)=>x==null?'לא ידוע':'₪'+number(x);
const percent=(x:any)=>x==null?'לא ידוע':(Number(x)>0?'+':'')+number(x,2)+'%';
const day=(x:any)=>x?new Date(x).toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem'}):'לא ידוע';
const source=(x:any)=>x==='archive'?'ארכיון OVER':x==='canonical'?'עסקאות קנוניות':'מקור לא ידוע';
const stageNames:Record<string,string>={early:'תכנון ראשוני',statutory:'תכנון סטטוטורי',approved:'מאושרת לפני מימוש',licensed:'מאושרת אחרי רישוי',realization:'מאושרת במימוש',unknown:'שלב לא ידוע'};
const checkNames:Record<string,string>={verify_listing:'אימות זמינות ומחיר',confirm_area:'אימות שטח והגדרתו',refresh_sales:'השלמת עסקאות עדכניות ודומות',verify_rent:'ביסוס הכנסה משכירות',verify_renewal_if_thesis:'אם התזה היא התחדשות — אימות שיוך הבניין',verify_rights_budget:'בדיקת זכויות, עלות כוללת ומימון'};
const numUnit=(x:any)=>x==null?'לא ידוע':number(x)+' יח״ד';
const kpi=(label:string,value:any)=><div key={label}><span>{label}</span><strong>{value}</strong></div>;

function AreaMarket({a}:{a:any}){
 const m=a.market,i=a.inventory;
 return <><div className="edge-decision-metrics">
 {kpi('חציון מכירות למ״ר',money(m?.median_price_sqm))}
 {kpi('עסקאות ב־12 חודשים',number(m?.count_12m))}
 {kpi('שינוי חציון שנתי',percent(m?.price_change_1y_pct))}
 {kpi('מודעות מכירה שאומתו',number(i?.sale_verified))}
 </div><small>{m?source(m.pool)+' · עסקה אחרונה '+day(m.latest_deal_date)+' · '+(m.fresh?'מדגם היסטורי':'מדגם ישן — לא שווי עדכני'):'אין מדגם מכירות זמין.'}{m?.p25_price_sqm!=null&&m?.p75_price_sqm!=null?' · 50% האמצעיים: '+money(m.p25_price_sqm)+'–'+money(m.p75_price_sqm)+' למ״ר':''}</small></>;
}
function Population({p}:{p:any}){
 if(!p)return <p className="edge-decision-muted">אין פרופיל אוכלוסייה משויך.</p>;
 return <><div className="edge-decision-metrics">
 {kpi('אוכלוסייה '+(p.year||''),number(p.population))}
 {kpi('שינוי 2022–2024',percent(p.growth_pct))}
 {kpi('משקי בית שוכרים '+(p.census_year||''),p.renter_share_pct==null?'לא ידוע':number(p.renter_share_pct,1)+'%')}
 {kpi('גודל משק בית '+(p.census_year||''),number(p.household_size,1))}
 </div><small>{p.safe_for_score?'שיוך נתוני למ״ס שנבדק':'שיוך גאוגרפי זמני · הקשר מחקרי בלבד, לא לציון או לחיזוי ביקוש'}. {p.statistical_areas!=null?number(p.statistical_areas)+' אזורים סטטיסטיים. ':''}{p.population_delta!=null?'שינוי מדווח: '+number(p.population_delta)+' תושבים. ':''}{(p.source_labels||[]).join(' · ')}</small>
 <details><summary>פרטי מפקד ומקורות שיוך</summary><div className="edge-decision-metrics">{kpi('שיעור בעלות',p.owner_share_pct==null?'לא ידוע':number(p.owner_share_pct,1)+'%')}{kpi('תעודה אקדמית',p.academic_share_pct==null?'לא ידוע':number(p.academic_share_pct,1)+'%')}{kpi('שיעור תעסוקה לפי מקור',p.employment_pct==null?'לא ידוע':number(p.employment_pct,1)+'%')}{kpi('גידול שנתי ממוצע',percent(p.annualized_growth_pct))}</div><small>מדדי המפקד מתייחסים ל־{p.census_year||'שנה לא ידועה'}; לא סדרת מגמות דמוגרפיה.</small>{(p.mapping_sources||[]).map((s:any,i:number)=><div key={i}>{s.url?<a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a>:s.name}</div>)}</details></>;
}
const planStageLabels:Record<string,string>={process_reported:'בהליך תכנון לפי מקור',deposit_reported:'הפקדה לפי מקור',approved_reported:'אישור לפי מקור',rejected_reported:'דחייה לפי מקור',unknown:'שלב לא ברור'};
function SourceFreshness({a}:{a:any}){
 const h=a.closed_sales_source;
 if(!h)return null;
 const reason=({authorization_or_access_required:'נדרש חידוש הרשאת גישה למקור העסקאות',refresh_failed:'עדכון מקור העסקאות נכשל',never_synced:'לא תועד סנכרון מקור',stale:'סנכרון המקור ישן',recent:'קיים דיווח על סנכרון מקור'} as Record<string,string>)[h.state]||'מצב הסנכרון אינו ידוע';
 return <small className={h.state==='recent'?'edge-decision-muted':'edge-decision-warning'}>{reason} · סנכרון מאגר אחרון {day(h.last_success_at)}{h.city_readiness==='historical_only_unverified_sync'?' · טרם אומת סנכרון עירוני מוצלח':''}. אין כיסוי שוק מאומת.</small>;
}
function StatutoryPlanning({a}:{a:any}){
 const p=a.statutory_planning;if(!p)return null;
 const count=(stage:string)=>p.local_stage_counts?.find((s:any)=>s.stage===stage)?.count??0;
 return <><h4>תכנון סטטוטורי · XPLAN</h4>{p.total_plans>0?<><div className="edge-decision-metrics">
 {kpi('תוכניות מקומיות חופפות',number(p.local_plan_count))}
 {kpi('בהליך או הפקדה לפי המקור',number(count('process_reported')+count('deposit_reported')))}
 {kpi('אישור מדווח במקור',number(count('approved_reported')))}
 {kpi('תוכניות רב־רשותיות',number(p.regional_plan_count))}
 </div><small>חפיפה לגבול שכונה זמני בלבד. תאריך העדכון המקורי משויך לכל תוכנית; לא אימות נוכחי, לא זיהוי בניין ולא אומדן תוספת יח״ד.</small></>:<p className="edge-decision-muted">לא נמצאו תוכניות סטטוטוריות שעברו את בדיקות המיקום והזיהוי במאגר הקיים — לא עדות שאין תוכניות בשכונה.</p>}
 {p.legacy_spatial_excluded>0&&<small className="edge-decision-warning">{number(p.legacy_spatial_excluded)} רשומות מהשיוך הקודם לא עברו בדיקת חפיפה מרחבית.</small>}
 <details><summary>תוכניות סטטוטוריות ומסמכי מקור</summary>{p.unconfirmed_jurisdiction_records>0&&<small>{number(p.unconfirmed_jurisdiction_records)} רשומות חופפות ללא רשות תואמת הושארו מחוץ לרשימה.</small>}
 {(p.plans||[]).map((x:any)=><div key={x.plan_number} className="edge-decision-plan"><strong>{x.name}</strong><small>{x.plan_number} · {x.scope==='local'?'מקומית':'רב־רשותית'} · {planStageLabels[x.stage]||'שלב לא ידוע'}{x.status?' · '+x.status:''}</small><small>עדכון מקור {day(x.source_updated_at)} · קליטה {day(x.observed_at)}{x.station?' · תחנה: '+x.station:''}{x.status_conflict?' · סתירה בסטטוסים':''}</small>{x.source_url&&<ListingSource url={x.source_url}/>}</div>)}
 {p.total_plans>p.display_limit&&<small>מוצגות {number(p.display_limit)} מתוך {number(p.total_plans)} תוכניות.</small>}</details></>;
}
function Renewal({a}:{a:any}){
 const r=a.renewal,p=a.planning,i=a.infrastructure;
 if(!r)return <p>נתוני התחדשות לא נטענו</p>;
 return <><div className="edge-decision-metrics">
 {kpi('תוכניות מזוהות במאגר',r.raw_records?number(r.distinct_numbered_plans):'אין כיסוי')}
 {kpi('תוספת יח״ד מדווחת ועקבית',numUnit(r.net_units))}
 {kpi('מתוכן בשלבי אישור ומעלה',numUnit(r.advanced_net_units))}
 {kpi('תוכניות עם נתוני יח״ד עקביים',number(r.qualified_plan_count))}
 </div><small>סכום תוספות מדווחות רק בתוכניות מובחנות עם מקור רשמי ומספרים עקביים; לא תחזית היצע או מימוש. ייתכנו חפיפות. שיוך שכונה אינו שיוך בניין.</small>
 {r.conflicting_plans>0&&<small className="edge-decision-warning">{number(r.conflicting_plans)} תוכניות עם סתירות הוחרגו מחישוב יח״ד.</small>}
 <details><summary>שלבי תוכניות, מקורות ופערי כיסוי</summary><div className="edge-decision-stages">{(r.by_stage||[]).filter((s:any)=>s.count).map((s:any)=><div key={s.stage}><span>{stageNames[s.stage]||s.stage}</span><strong>{number(s.count)} תוכניות</strong><small>{numUnit(s.net_units)} · תוספת עקבית</small></div>)}</div>
 {r.duplicate_records>0&&<small>{number(r.duplicate_records)} רשומות כפולות קובצו לפי מספר תוכנית.</small>}
 {(r.plans||[]).map((x:any)=><div key={x.plan_number} className="edge-decision-plan"><strong>{x.name||x.plan_number}</strong><small>{x.plan_number} · {stageNames[x.stage]||'שלב לא ידוע'} · {x.official_source?'דיווח ממשלתי':'מקור משני'} · נצפה {day(x.observed_at)}</small><small>{number(x.existing_units)} קיימות → {number(x.planned_units)} מוצעות{(x.unit_conflict||x.stage_conflict)?' · נתונים סותרים — לא בחישוב':x.net_units==null?' · אין בסיס לסיכום': ' · תוספת '+number(x.net_units)}</small><ListingSource url={x.source_url}/></div>)}
 {(r.unnumbered||[]).map((x:any,j:number)=><div key={'unnumbered'+j} className="edge-decision-plan"><strong>{x.name||'יוזמה ללא זיהוי'}</strong><small>ללא מספר תוכנית — לא נספרת כתוכנית מזוהה</small><ListingSource url={x.source_url}/></div>)}
 <p className="edge-decision-muted">{!a.statutory_planning&&(p?.records?'תכנון נוסף: '+number(p.records)+' רשומות, '+number(p.identified_plans)+' מספרי תוכנית מזוהים. ':'אין רשומות תכנון נוספות משויכות. ')}תשתיות: {i?.records?number(i.records)+' רשומות משויכות, '+number(i.dated_records)+' עם תאריך יעד מדווח.':'אין נתונים משויכים — לא עדות שאין פרויקטים.'}</p></details></>;
}
export function AreaDecisionPanel({area}:{area:any}){
 if(!area)return <article className="edge-decision-panel"><h3>סטטיסטיקה והיצע עתידי</h3><p>לא נמצאה שכונה משויכת עם נתוני מחקר.</p></article>;
 return <article className="edge-decision-panel"><h3>סטטיסטיקה והיצע עתידי · {area.name}</h3><h4>אוכלוסייה ומשקי בית</h4><Population p={area.population}/><h4>התחדשות עירונית</h4><Renewal a={area}/><StatutoryPlanning a={area}/><SourceFreshness a={area}/><h4>שוק השכירות</h4><div className="edge-decision-metrics">{kpi('חציון שכירות מבוקשת · גילוי',money(area.inventory?.indicative_rent))}{kpi('מדגם גילוי',number(area.inventory?.rent_sample))}{kpi('מודעות שכירות מאומתות',number(area.inventory?.rent_verified))}</div><small>קליטה אחרונה {day(area.inventory?.latest_rent_retrieval)} · לא חוזים ולא אומדן תשואה של הדירה.</small></article>;
}
export function CandidateDecisionBrief({brief,onNavigate}:{brief:any;onNavigate:(v:string)=>void}){
 if(!brief)return null;
 const b=brief;
 return <article className="edge-decision-panel"><h3>תמונת מחיר וסיכון למחקר</h3><div className="edge-decision-metrics">
 {kpi('מחיר מבוקש למ״ר',money(b.asking_price_sqm))}
 {kpi('חציון שכונתי היסטורי למ״ר',money(b.broad_historical_median))}
 {kpi('פער מול חציון רחב',percent(b.broad_gap_pct))}
 </div><small>{b.area_basis==='indexed_unverified'?'שטח '+number(b.subject_area)+' מ״ר לפי פרסום מאונדקס, לא אומת · '+day(b.area_observed_on):b.area_basis==='conflict'?'שטחים סותרים — החישוב הושהה':b.area_basis==='canonical_reported'?'שטח מדווח '+number(b.subject_area)+' מ״ר':'שטח חסר — אין חישוב למ״ר'}{b.broad_sample_count!=null?' · '+number(b.broad_sample_count)+' עסקאות באזור · עד '+day(b.broad_sample_date):''}. {b.broad_historical_median!=null?(b.broad_fresh?'חציון רחב, ללא התאמה למאפייני הדירה.':'מדגם ישן ולא מותאם לדירה — פער למחקר בלבד, לא הנחה מוכחת.'):'לא נמצא מדגם אזורי מספק.'}</small>{b.area_source_url&&<ListingSource url={b.area_source_url}/>}
 <div className="edge-decision-actions">{(b.checks||[]).slice(0,3).map((c:any)=><button key={c.key} onClick={()=>onNavigate(c.tab)}>{checkNames[c.key]||'בדיקה נוספת'}</button>)}</div><button className="edge-decision-more" onClick={()=>onNavigate('area')}>נתוני אוכלוסייה והיצע עתידי</button></article>;
}
export function AreaDecisionComparison(){
 const [open,setOpen]=useState(false),[areas,setAreas]=useState<any[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{if(!open||areas)return;const ac=new AbortController();setBusy(true);setError('');fetch('/api/opportunities?mode=area_decision',{cache:'no-store',signal:ac.signal}).then(async r=>{const j=await r.json();if(!r.ok||!Array.isArray(j.areas))throw Error('השוואת האזורים לא נטענה');if(!ac.signal.aborted)setAreas(j.areas)}).catch(e=>{if(!ac.signal.aborted)setError(e.message)}).finally(()=>{if(!ac.signal.aborted)setBusy(false)});return()=>ac.abort()},[open,areas,retry]);
 return <div className="edge-area-compare"><button className="edge-decision-more" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'סגור השוואת אזורים':'השווה אזורי השקעה'}</button>{open&&<section aria-label="השוואת אזורי השקעה"><small>השוואת מדגמים קיימים, ללא דירוג כדאיות. נתוני אוכלוסייה משויכים זמנית והתוכניות אינן תחזית מימוש.</small>{busy&&<p role="status">טוען נתוני אזורים…</p>}{error&&<p role="alert">{error} <button onClick={()=>setRetry(v=>v+1)}>נסה שוב</button></p>}{areas?.length===0&&<p>אין אזורים מוגדרים.</p>}
 {areas?.map(a=><article key={a.neighborhood_id} className="edge-decision-panel"><div className="edge-decision-head"><h3>{a.name} · {a.city}</h3><a href={'#/research?market=sale&decision=all&neighborhoodId='+encodeURIComponent(a.neighborhood_id)}>נכסים באזור</a></div><AreaMarket a={a}/><SourceFreshness a={a}/><h4>אוכלוסייה</h4><Population p={a.population}/><h4>התחדשות</h4><Renewal a={a}/><StatutoryPlanning a={a}/><a href={'#/areas?neighborhoodId='+encodeURIComponent(a.neighborhood_id)}>מחקר שכונה</a></article>)}</section>}</div>;
}

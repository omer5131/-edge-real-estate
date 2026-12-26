import ListingSource from './ListingSource';
const money=(v:any)=>v==null?'לא ידוע':'₪'+Math.round(Number(v)).toLocaleString('he-IL');
const pct=(v:any)=>v==null?'לא ידוע':Number(v).toLocaleString('he-IL',{maximumFractionDigits:1})+'%';
const date=(v:any)=>v?new Date(v).toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem'}):'לא ידוע';
const level:Record<string,string>={address:'כתובת',parcel:'גוש וחלקה',street:'רחוב',neighborhood:'שכונה'};
const gaps:Record<string,string>={city_identity:'אימות עיר',numbered_address:'כתובת ממוספרת',canonical_neighborhood:'מיפוי שכונה',comparable_property_attributes:'מאפייני דירה להשוואה',fresh_matched_closed_sales:'עסקאות סגורות עדכניות',matched_asking_rent:'מדגם שכירות תואם',renewal_address_check:'בדיקת התחדשות בכתובת',demographic_mapping_or_quality:'אימות דמוגרפיה',transport_infrastructure_mapping:'התאמת תחבורה ותשתיות'};
export default function SharedGeoContext({data,available,areaConflict=false}:{data:any;available:boolean;areaConflict?:boolean}){
 if(!available)return <article className="decision-checks"><h2>הקשר משותף</h2><p role="alert">המידע לא נטען. אין להסיק שהוא חסר במקור.</p></article>;
 if(!data)return null;
 const rent=areaConflict?data.broad_asking_rent_context:(data.indicative_observed_asking_rent??data.broad_asking_rent_context);
 return <article className="decision-checks"><h2>הקשר מהשכונה, הרחוב והבניין</h2>
 <div className="decision-grid"><div><strong>עסקאות סגורות</strong><p>{data.sales_sample_count??'—'} עסקאות · {level[data.sales_context_level]||'אין התאמה'} · אחרונה {date(data.latest_deal_date)}</p><small>{data.sales_pool==='archive'?'ארכיון OVER':data.sales_pool==='canonical'?'מאגר קנוני':'מקור לא ידוע'} · חציון {money(data.median_pp_sqm)} למ״ר</small></div>
 <div><strong>פער מחיר היסטורי</strong><p>{areaConflict?'מושהה — פער שטח':pct(data.indicative_historical_gap_pct)}</p><small>מבוסס על קבוצת שטח וחדרים. אינו שומה נוכחית; אם קיימת אי־התאמה בשטח נדרש בירור.</small></div>
 <div><strong>שכירות מבוקשת</strong><p>{money(rent)}{rent!=null?' לחודש':''}</p><small>{!areaConflict&&data.indicative_observed_asking_rent!=null?'מדגם מאפיינים דומים':data.broad_asking_rent_context!=null?'הקשר רחב בלבד':'אין מדגם מתאים'}{data.asking_ad_count!=null?' · '+data.asking_ad_count+' מודעות':''} · לא חוזים או זמינות מאומתת</small></div>
 <div><strong>תכנון ודמוגרפיה</strong><p>{Number(data.exact_address_project_count)>0?'כתובת מופיעה ברשומה תכנונית':'שיוך כתובת לפרויקט לא אומת'}</p><small>{data.demographic_year!=null?'דמוגרפיה '+data.demographic_year+(data.demographic_score_ready?'':' · מיפוי טעון אימות'):'אין פרופיל דמוגרפי תואם'} · {Number(data.mapped_infrastructure_count)>0?data.mapped_infrastructure_count+' פרויקטי תשתית ממופים':'נתוני תשתית חסרים'}</small></div></div>
 {data.renewal_context&&<details><summary>פרויקטי התחדשות לפי רמת התאמה</summary>{Object.entries(data.renewal_context).map(([k,items]:[string,any])=><div key={k}><strong>{level[k]||k}</strong>{Array.isArray(items)&&items.map((p:any,i:number)=><p key={p.project_id+':'+i}>{p.name||'פרויקט'} · {p.stage||p.status||'שלב לא ידוע'} · {p.relation==='record_verified_address'?'כתובת ברשומה מאומתת; נדרש אימות זכויות':'הקשר בלבד'} <ListingSource url={p.source_url}/></p>)}</div>)}</details>}
 {data.missing_layers?.length>0&&<p><strong>המידע שטרם הושלם:</strong> {data.missing_layers.map((k:string)=>gaps[k]||k).join(' · ')}</p>}
 {data.shared_evidence?.length>0&&<details><summary>{data.shared_evidence.length} ראיות משותפות ומקורות</summary>{data.shared_evidence.map((e:any)=><p key={e.id}>{level[e.geo_level]||'עיר'} · {date(e.source_date)} · {e.limitation} <ListingSource url={e.source_url}/></p>)}</details>}
 <small>הדאטה משותף לנכסים באותה גיאוגרפיה; לא הוכחה למצב הדירה, לשווי או לזכויות.</small></article>
}

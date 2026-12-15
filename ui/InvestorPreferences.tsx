import {useEffect,useState} from 'react';
const key='edge-investor-preferences-v1';
export type InvestorProfile={budget:string;equity:string;equityPct:string;acquisitionCosts:string;minYield:string;requireVerified:boolean;focusOnly:boolean};
const defaults:InvestorProfile={budget:'',equity:'',equityPct:'',acquisitionCosts:'',minYield:'',requireVerified:false,focusOnly:false};
export function readInvestorProfile():InvestorProfile{try{const saved=JSON.parse(localStorage.getItem(key)||'{}');return {...defaults,...Object.fromEntries(Object.keys(defaults).filter(k=>typeof saved[k]===typeof defaults[k as keyof InvestorProfile]).map(k=>[k,saved[k]]))}}catch{return {...defaults}}}
const fields:{key:'budget'|'equity'|'equityPct'|'acquisitionCosts'|'minYield';label:string;step:number;max:number}[]=[
 {key:'budget',label:'מחיר רכישה מרבי (₪)',step:1,max:50000000},
 {key:'equity',label:'הון עצמי זמין כולל עלויות (₪)',step:1,max:50000000},
 {key:'equityPct',label:'חלק ההון העצמי ממחיר הרכישה (%)',step:.1,max:100},
 {key:'acquisitionCosts',label:'הוצאות רכישה ושיפוץ משוערות (₪)',step:1,max:10000000},
 {key:'minYield',label:'תשואה ברוטו מבוקשת מינימלית (%)',step:.1,max:50}
];
export function investorParams(p:InvestorProfile){const q=new URLSearchParams({market:'sale',decision:'all'});if(p.budget)q.set('maxPrice',p.budget);if(p.equity&&p.equityPct&&p.acquisitionCosts!=='') {const available=Number(p.equity)-Number(p.acquisitionCosts);const cap=Math.max(0,available/(Number(p.equityPct)/100));q.set('maxPrice',String(Math.min(p.budget?Number(p.budget):Infinity,Math.floor(cap))))}if(p.minYield)q.set('minYield',p.minYield);if(p.requireVerified)q.set('decision','verified');if(p.focusOnly)q.set('focusOnly','true');return q}
export default function InvestorPreferences(){
 const [p,setP]=useState(readInvestorProfile),[notice,setNotice]=useState('');
 const set=(k:keyof InvestorProfile,v:string|boolean)=>{setP(old=>({...old,[k]:v}));setNotice('')};
 useEffect(()=>{setNotice('')},[]);
 function apply(){for(const f of fields){const x=p[f.key];if(x!==''&&(!Number.isFinite(Number(x))||Number(x)<(f.key==='equityPct'?1:0)||Number(x)>f.max)){setNotice('ערך לא תקין: '+f.label);return}}
 if(p.equity&&(p.equityPct===''||p.acquisitionCosts==='')){setNotice('לסינון לפי הון עצמי נדרשות גם הנחת שיעור הון עצמי והוצאות רכישה.');return}
 try{localStorage.setItem(key,JSON.stringify(p))}catch{setNotice('לא ניתן לשמור העדפות בדפדפן; ניתן להמשיך לסינון חד־פעמי.')}
 location.hash='#/opps?'+investorParams(p);
 }
 return <section className="candidate-finance"><h2>פרופיל חיפוש השקעה</h2><p>העדפות אופציונליות הנשמרות בדפדפן הזה בלבד. אין הנחת מימון, זכאות למשכנתה, מס או תשואה אוטומטית.</p><form onSubmit={e=>{e.preventDefault();apply()}}><div className="finance-fields">{fields.map(f=><label key={f.key}>{f.label}<input type="number" min={f.key==='equityPct'?1:0} max={f.max} step={f.step} value={p[f.key]} onChange={e=>set(f.key,e.target.value)}/></label>)}</div><label><input type="checkbox" checked={p.focusOnly} onChange={e=>set('focusOnly',e.target.checked)}/> רק שכונות המיקוד</label><label><input type="checkbox" checked={p.requireVerified} onChange={e=>set('requireVerified',e.target.checked)}/> רק פעילות מאומתת</label><p>סינון לפי תשואה דורש לפחות חמש מודעות שכירות דומות ואימות פעילות של מדגם השכירות; אם אין ראיות לא יוצג אומדן מנוחש. סינון הון עצמי משתמש בהנחות שהזנת, לא באישור אשראי.</p><button type="submit">החל סינון לפי הפרופיל</button> <button type="button" onClick={()=>{setP({...defaults});try{localStorage.removeItem(key)}catch{}setNotice('ההעדפות אופסו')}}>אפס</button></form>{notice&&<p role="status">{notice}</p>}</section>
}
import {queryDatabase,databaseTransaction} from '../db.js';
import {overJson,payloadHash} from './overApi.js';
const id='fd06f5ae-8a4f-4120-b275-8a514ad23499';
const cities=['4000','7400','7900'];
const PAGE=100;
export async function fetchCityPage(city:string,offset:number,deadline:number){
 if(!cities.includes(city)||!Number.isInteger(offset)||offset<0||offset>=100000)throw Error('Invalid or out-of-scope city page');
 const q=new URLSearchParams({filters:JSON.stringify({settlement_code:city}),limit:String(PAGE),offset:String(offset),sort:'first_seen desc,row_hash desc'});
 const result=await overJson('/api/append/'+id+'/datastore_search?'+q,deadline);
 const rows=result?.result?.records,total=Number(result?.result?.total);
 if(result?.success!==true||result?.result?.total==null||!Array.isArray(rows)||!Number.isSafeInteger(total)||total<0||rows.length>PAGE||rows.length!==Math.min(PAGE,Math.max(0,total-offset)))throw Error('Invalid or incomplete city page; cursor retained');
 let previous=Infinity;
 for(const r of rows){
  const time=Date.parse(r?.first_seen);
  if(String(r?.settlement_code)!==city||!Number.isFinite(time)||time>previous)throw Error('City/source ordering mismatch; cursor retained');
  previous=time;
 }
 return {rows,total,fingerprint:payloadHash(rows)};
}
function keep(row:any){
 const v=String(row.deal_date??'');
 const match=v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
 if(match)return Number(match[3])>=2022;
 const iso=v.match(/^(\d{4})-\d{2}-\d{2}/);
 return iso?Number(iso[1])>=2022:false;
}
// A bounded reconciliation, not a full census. If the head shifts, restart;
// if the documented offset cap is reached, report it rather than claim complete.
export async function runOverCitySync(options:{city?:string;deadline?:number}={}){
 const deadline=options.deadline??Date.now()+55000,report:any[]=[];
 const scope=options.city?[options.city]:cities;
 if(scope.some(c=>!cities.includes(c)))throw Error('Only the three covered cities are enabled');
 for(const city of scope){
  if(deadline-Date.now()<6000)break;
  try{
   const [state]=await queryDatabase('SELECT * FROM edge_over_city_sync_state WHERE city_code=$1',[city]);
   if(!state)throw Error('Apply db/094 first');
   const first=await fetchCityPage(city,0,deadline);
   const [local]=await queryDatabase(`SELECT max(first_seen::timestamptz) latest FROM over_fd06f5ae8a4f4120b2758a514ad23499 WHERE settlement_code=$1`,[city]);
   if(local?.latest&&(!first.rows.length||Date.parse(first.rows[0].first_seen)<Date.parse(local.latest)))throw Error('Public feed head predates existing archive; source freshness or sort unverified');
   let offset=state.head_fingerprint===first.fingerprint&&state.status==='partial'?Number(state.offset_next):0;
   if(offset>=100000)offset=0;
   const page=offset===0?first:await fetchCityPage(city,offset,deadline);
   if(page.total!==first.total)throw Error('Source total changed during scan; retry from last safe state');
   // Detect shifted pages by verifying the previously committed page before continuing.
   if(offset>0){
    const prior=await fetchCityPage(city,offset-PAGE,deadline);
    if(prior.fingerprint!==state.last_page_fingerprint)throw Error('Source page changed; restart required');
   }
   const rows=page.rows.filter(keep).map(r=>({hash:payloadHash(r),first_seen:new Date(r.first_seen).toISOString(),payload:r}));
   const next=offset+page.rows.length;
   const status=next>=page.total?'scan_complete':next>=100000?'source_limit':'partial';
   await databaseTransaction([
    {text:`INSERT INTO edge_over_city_observations(city_code,payload_hash,source_first_seen,payload)
    SELECT $1,x.hash,x.first_seen::timestamptz,x.payload FROM jsonb_to_recordset($2::jsonb) AS x(hash text,first_seen text,payload jsonb) ON CONFLICT DO NOTHING`,params:[city,JSON.stringify(rows)]},
    {text:`UPDATE edge_over_city_sync_state SET offset_next=$2,head_fingerprint=$3,last_page_fingerprint=$4,
     scan_started_at=CASE WHEN $5=0 THEN now() ELSE scan_started_at END,last_attempt_at=now(),last_success_at=now(),source_total=$6,
     fetched_count=CASE WHEN $5=0 THEN $7 ELSE fetched_count+$7 END,status=$8,last_error=NULL WHERE city_code=$1`,params:[city,next,first.fingerprint,page.fingerprint,offset,page.total,page.rows.length,status]}
   ]);
   report.push({city,status,observed:page.rows.length,retained:rows.length,offset:next,total:page.total});
  }catch(e:any){
   const message=String(e?.message??e);
   await queryDatabase("UPDATE edge_over_city_sync_state SET last_attempt_at=now(),status='failed',last_error=$2 WHERE city_code=$1",[city,message]);
   report.push({city,status:'failed',error:message});
   if(/HTTP (401|403|429)/.test(message))break;
  }
 }
 return {ok:report.length===scope.length&&report.every(r=>r.status!=='failed'),report};
}

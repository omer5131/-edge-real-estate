/** Source-preserving XPLAN normalization. Planning evidence is context, not rights or investment score. */
const str=(v:any):string|null=>typeof v==='string'||typeof v==='number'?String(v).trim()||null:null;
const officialLink=(v:any)=>{try{const u=new URL(String(v));return u.protocol==='https:'&&u.hostname==='mavat.iplan.gov.il'&&!u.username&&!u.password?u.href:null}catch{return null}};
const date=(v:any):string|null=>{if(v==null||v==='')return null;const d=new Date(typeof v==='number'||/^\d{12,13}$/.test(String(v))?Number(v):v);return Number.isFinite(d.getTime())&&d.getUTCFullYear()>=1900&&d.getUTCFullYear()<=2100?d.toISOString():null};
export function parseXplanAttributes(input:any){
 const a=Object.fromEntries(Object.entries(input&&typeof input==='object'&&!Array.isArray(input)?input:{}).map(([k,v])=>[k.toLowerCase(),v]));
 const get=(...keys:string[])=>keys.map(k=>str(a[k.toLowerCase()])).find(v=>v!=null)||null;
 const unitRaw=get('housing_units','num_of_units','yechidot_diur','units');
 const units=unitRaw!=null&&/^\d+$/.test(unitRaw)&&Number(unitRaw)<=2147483647?Number(unitRaw):null;
 return {identity:get('mp_id','pl_id','objectid','oid','id','plan_id','mivat_code','entity_id'),plan_number:get('pl_number','plan_num','plan_number','mivat_code','mispar_tochnit','plan_no'),name:get('pl_name','plan_name','name','shem_tochnit','entity_name'),status:get('internet_short_status','status','plan_status','status_desc','matzav'),station:get('station_desc','stage'),authority:get('pa_concat','authority','auth_name','pl_authority','mosad_tichnun'),jurisdictions:get('ja_concat'),jurisdiction:get('jurstiction_area_name','jurisdiction_area_name'),plan_type:get('entity_subtype_desc','plan_charactor_name'),source_url:officialLink(get('pl_url','source_url','plan_url')),source_updated_at:date(get('last_update_date')),housing_units:units};
}
export const PLAN_EVIDENCE_ROWS_SQL=`SELECT COALESCE(jsonb_agg(jsonb_build_object(
 'id',q.id,'source_id',q.source_id,'source_plan_id',q.source_plan_id,'plan_number',q.plan_number,'name',q.name,'status',q.status,'authority',q.authority,'source_url',q.source_url,'housing_units',q.housing_units,'approved_at',q.approved_at,'deposited_at',q.deposited_at,'observed_at',q.observed_at,'source_updated_at',q.source_updated_at,
 'raw_record_id',q.raw_record_id,'attributes',r.payload->'attributes','legacy_assigned',q.neighborhood_id=n.id,
 'geometry_relation',CASE WHEN q.geom IS NULL OR n.geom IS NULL THEN 'missing_geometry' WHEN NOT (q.geom && n.geom) THEN 'outside_bbox' WHEN ST_SRID(q.geom)<>ST_SRID(n.geom) OR NOT ST_IsValid(q.geom) OR NOT ST_IsValid(n.geom) THEN 'invalid_geometry' WHEN ST_Intersects(q.geom,n.geom) THEN 'intersects' ELSE 'outside_polygon' END
 )),'[]'::jsonb) FROM planning_plans q LEFT JOIN raw_records r ON r.id=q.raw_record_id AND r.source_id=q.source_id
 WHERE q.neighborhood_id=n.id OR (q.geom && n.geom)`;
const stage=(s:string|null)=>{
 if(!s)return 'unknown';
 if(['פרסום אישור','התכנית אושרה','תכנית אושרה','מאושרת'].includes(s))return 'approved_reported';
 if(['פרסום הפקדה','בתהליך הפקדה','הפקדה להתנגדויות'].includes(s))return 'deposit_reported';
 if(['קיום תנאי סף','הועברה לו. מקומית','פרסום הכנה','תסקיר סביבתי','בתהליך אישור'].includes(s))return 'process_reported';
 if(s==='דחיית תכנית')return 'rejected_reported';
 return 'unknown';
};
function scope(a:ReturnType<typeof parseXplanAttributes>,city:string){
 const split=(x:string|null)=>(x||'').split(/[,;،]/).map(s=>s.trim()).filter(Boolean);
 const all=[...new Set([...split(a.jurisdictions),...split(a.jurisdiction)])];
 if(!all.length)return 'unknown';
 if(!all.includes(city))return 'other_city';
 return all.length===1?'local':'multi_jurisdiction';
}
export function summarizeStatutoryPlanning(rows:any[],city:string){
 const groups=new Map<string,any[]>();
 let legacy=0,legacySpatialExcluded=0,spatial=0,unconfirmedJurisdiction=0,unidentified=0,rawNumbered=0,rawStatus=0;
 for(const q of rows){
  const x=q.source_id==='xplan'?parseXplanAttributes(q.attributes):null;
  const num=x?.plan_number||str(q.plan_number),status=x?.status||str(q.status);
  if(q.legacy_assigned===true){legacy++;if(num)rawNumbered++;if(num&&status)rawStatus++;if(q.geometry_relation!=='intersects')legacySpatialExcluded++;}
  if(q.geometry_relation!=='intersects')continue;
  spatial++;
  const geography=x?scope(x,city):'unknown';
  if(geography!=='local'&&geography!=='multi_jurisdiction'){unconfirmedJurisdiction++;continue}
  if(!num){unidentified++;continue}
  const key=num.replace(/\s*([-\/])\s*/g,'$1');
  const item={id:q.id,source_id:q.source_id,source_plan_id:q.source_plan_id,plan_number:key,name:x?.name||str(q.name)||key,status,station:x?.station||null,authority:x?.authority||str(q.authority),plan_type:x?.plan_type||null,stage:stage(status),scope:geography,source_url:x?.source_url||officialLink(q.source_url),source_updated_at:x?.source_updated_at||date(q.source_updated_at),observed_at:date(q.observed_at),housing_units:x?.housing_units??(typeof q.housing_units==='number'&&q.housing_units>=0?q.housing_units:null),approved_at:q.approved_at??null,deposited_at:q.deposited_at??null,raw_record_id:q.raw_record_id??null,relation:'intersects_neighborhood_boundary_only'};
  groups.set(key,[...(groups.get(key)||[]),item]);
 }
 const plans=[...groups.values()].map(g=>{
  const sorted=g.sort((a,b)=>String(b.source_updated_at||b.observed_at||'').localeCompare(String(a.source_updated_at||a.observed_at||'')));
  const row=sorted[0],statuses=[...new Set(g.map(v=>v.status).filter(Boolean))],scopes=[...new Set(g.map(v=>v.scope))];
  const status_conflict=statuses.length>1,scope_conflict=scopes.length>1;
  return {...row,stage:status_conflict?'unknown':row.stage,status:status_conflict?null:row.status,scope:scope_conflict?'multi_jurisdiction':row.scope,status_conflict,duplicate_records:g.length-1};
 });
 const local=plans.filter(p=>p.scope==='local'),regional=plans.filter(p=>p.scope==='multi_jurisdiction');
 const rank=(x:any)=>({deposit_reported:0,process_reported:1,approved_reported:2,unknown:3,rejected_reported:4} as any)[x.stage]??9;
 plans.sort((a,b)=>(a.scope==='local'?0:1)-(b.scope==='local'?0:1)||rank(a)-rank(b)||String(b.source_updated_at||'').localeCompare(String(a.source_updated_at||''))||a.plan_number.localeCompare(b.plan_number));
 return {version:'statutory-planning-v1',legacy_records:legacy,legacy_numbered_from_source:rawNumbered,legacy_status_from_source:rawStatus,legacy_spatial_excluded:legacySpatialExcluded,spatial_records:spatial,unconfirmed_jurisdiction_records:unconfirmedJurisdiction,unidentified_spatial_records:unidentified,local_plan_count:local.length,regional_plan_count:regional.length,local_stage_counts:['process_reported','deposit_reported','approved_reported','rejected_reported','unknown'].map(stage=>({stage,count:local.filter(p=>p.stage===stage).length})),total_plans:plans.length,display_limit:30,plans:plans.slice(0,30),coverage:plans.length?'provisional_spatial_context':'no_qualified_spatial_context'};
}
export async function readStatutoryPlanning(query:(sql:string,params:unknown[])=>Promise<any[]>,neighborhoodId:string){
 const rows=await query(`SELECT c.name_he city,(${PLAN_EVIDENCE_ROWS_SQL}) planning_rows FROM neighborhoods n JOIN cities c ON c.id=n.city_id WHERE n.id=$1::uuid`,[neighborhoodId]);
 return rows.length?summarizeStatutoryPlanning(rows[0].planning_rows||[],rows[0].city):null;
}

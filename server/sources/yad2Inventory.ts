import {createHash} from 'node:crypto';
import {normalizeListing,yad2Url} from './yad2Source.js';
import {pipelineDb} from './yad2Pipeline.js';

type DB=ReturnType<typeof pipelineDb>;
type Kind='live_feed'|'live_detail';
export function inventoryObservation(market:string,raw:any,kind:Kind,observedAt:string,evidence:Record<string,unknown>){
 const {id,data}=normalizeListing(raw);
 if(!['sale','rent'].includes(market))throw Error('Invalid market');
 if(!Number.isFinite(Date.parse(observedAt))||Date.parse(observedAt)>Date.now())throw Error('Invalid observation timestamp');
 if(!['חיפה','נתניה','פתח תקווה'].includes(data.city))throw Error('Inventory city outside approved scope');
 if(kind==='live_detail'&&(evidence.identity_verified!==true||evidence.active_verified!==true||typeof evidence.provider!=='string'||!evidence.provider||typeof evidence.license_reference!=='string'||!evidence.license_reference.trim()))throw Error('Live detail requires documented permission and explicit activity/identity evidence');
 // Exact field values remain as observed. An absent detail field does not inherit a stale feed value.
 const key=createHash('sha256').update(JSON.stringify([kind,observedAt,data])).digest('hex');
 return {id,data,write:{text:`INSERT INTO edge_yad2_observations(market,listing_id,source_url,observation_kind,source_observed_at,payload,evidence,observation_key)
 VALUES($1,$2,$3,$4,$5::timestamptz,$6::jsonb,$7::jsonb,$8) ON CONFLICT DO NOTHING`,params:[market,id,data.url,kind,observedAt,JSON.stringify(data),JSON.stringify(evidence),key]}};
}
export async function captureInventoryPage(db:DB,scope:any,page:any){
 if(page.provider!=='brightdata'||page.context?.verification_pending===true||page.context?.acquisition_mode==='search_discovery'||page.context?.authorized_live!==true)throw Error('Unverified or cached source page cannot enter live inventory');
 const writes:any[]=[];let invalid=0,excluded=0;
 for(const raw of page.payload.listings){
  if(String(raw.url||'').includes('/yad1/')){excluded++;continue;}
  try{
   const o=inventoryObservation(scope.market,raw,'live_feed',new Date(page.collected_at).toISOString(),{page_id:page.id,scope_id:scope.id,crawl_id:scope.cycle_id,page_url:page.url,provider:page.provider});
   if(scope.config?.city_names&&!scope.config.city_names.includes(o.data.city)){excluded++;continue;}
   writes.push(o.write);
  }catch{invalid++;}
 }
 if(writes.length)await db.transaction(writes);
 if(invalid)throw Error('Inventory page contains invalid listing records; checkpoint not advanced');
 return {saved:writes.length,excluded};
}
export async function refreshInventoryDetails(db:DB,scope:any,load:(url:string,feed:boolean)=>Promise<any>,limit:number){
 // Feed and search discovery stay separate. Only a matching fetched detail may enter the verified stream.
 const rows=await db.query(`WITH candidates AS (
 SELECT DISTINCT ON(listing_id) listing_id,source_url,payload,source_observed_at FROM (
 SELECT listing_id,source_url,payload,source_observed_at FROM edge_yad2_observations WHERE market=$1 AND observation_kind='live_feed'
 AND evidence->>'scope_id'=$2 AND source_observed_at>=now()-interval '14 days'
 UNION ALL
 SELECT listing_id,payload->>'url',payload,NULL::timestamptz FROM yad2_source_records WHERE market=$1 AND scope_id=$2 AND state='awaiting_detail' AND payload->>'url' IS NOT NULL
 ) candidates_raw ORDER BY listing_id,source_observed_at DESC NULLS LAST
 ) SELECT f.* FROM candidates f
 WHERE NOT EXISTS(SELECT 1 FROM edge_yad2_observations d WHERE d.market=$1 AND d.listing_id=f.listing_id AND d.observation_kind='live_detail'
 AND d.source_observed_at>=now()-interval '7 days'
 AND (f.source_observed_at IS NULL OR (d.payload->>'price') IS NOT DISTINCT FROM (f.payload->>'price')))
 ORDER BY f.source_observed_at DESC NULLS LAST,f.listing_id LIMIT $3`,[scope.market,scope.id,limit]);
 let saved=0;
 for(const r of rows){
  const raw=await load(yad2Url(r.source_url),false);
  // Do not infer active status from a successfully loaded HTML page.
  if(raw?.source_status!=='active'||!scope.config?.license_reference)throw Error('Explicit active status or source permission missing; keep pending');
  const o=inventoryObservation(scope.market,raw,'live_detail',new Date().toISOString(),{scope_id:scope.id,crawl_id:scope.cycle_id,identity_verified:true,active_verified:true,provider:'authorized_configured_connector',license_reference:scope.config.license_reference});
  if(o.id!==r.listing_id)throw Error('Inventory detail identity mismatch');
  if(scope.config?.city_names&&!scope.config.city_names.includes(o.data.city))throw Error('Inventory detail city mismatch');
  await db.transaction([o.write]);saved++;
 }
 return saved;
}
export async function projectInventoryDetails(db:DB,limit:number){
 const rows=await db.query(`SELECT DISTINCT ON(o.market,o.listing_id) o.* FROM edge_yad2_observations o
 LEFT JOIN yad2_dataset d ON d.market=o.market AND d.listing_id=o.listing_id
 WHERE o.observation_kind='live_detail' AND o.evidence->>'identity_verified'='true'
 AND o.evidence->>'active_verified'='true' AND nullif(trim(o.evidence->>'license_reference'),'') IS NOT NULL
 AND nullif(trim(o.evidence->>'provider'),'') IS NOT NULL
 AND o.source_observed_at BETWEEN now()-interval '7 days' AND now()
 AND o.payload->>'city' IN ('חיפה','נתניה','פתח תקווה')
 AND (d.last_seen_at IS NULL OR d.last_seen_at<o.source_observed_at)
 ORDER BY o.market,o.listing_id,o.source_observed_at DESC LIMIT $1`,[limit]);
 let processed=0;
 for(const r of rows){
  const {id,data}=normalizeListing(r.payload);
  if(id!==r.listing_id)throw Error('Inventory observation identity mismatch');
  if(!(data.price>0)||!(data.area_sqm>0)||!(data.rooms>0)||!data.address)continue;
  // Invalid/missing publication dates are not invented; a verified live older ad is still inventory.
  const pub=data.published_at;
  if(typeof pub!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(pub)||!Number.isFinite(Date.parse(pub))||new Date(pub).toISOString().slice(0,10)!==pub||pub>new Date(r.source_observed_at).toISOString().slice(0,10))data.published_at=null;
  await db.transaction([{text:`INSERT INTO yad2_dataset(market,listing_id,url,price,city,neighborhood,address,rooms,area_sqm,floor,published_at,data,first_seen_at,last_seen_at,changed_at,status)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::timestamptz,$13::timestamptz,$13::timestamptz,'active')
   ON CONFLICT(market,listing_id) DO UPDATE SET url=EXCLUDED.url,price=EXCLUDED.price,city=EXCLUDED.city,neighborhood=EXCLUDED.neighborhood,address=EXCLUDED.address,rooms=EXCLUDED.rooms,area_sqm=EXCLUDED.area_sqm,floor=EXCLUDED.floor,published_at=EXCLUDED.published_at,data=EXCLUDED.data,last_seen_at=EXCLUDED.last_seen_at,status='active',
   changed_at=CASE WHEN yad2_dataset.data IS DISTINCT FROM EXCLUDED.data THEN EXCLUDED.last_seen_at ELSE yad2_dataset.changed_at END
   WHERE EXCLUDED.last_seen_at>yad2_dataset.last_seen_at`,params:[r.market,id,data.url,data.price,data.city,data.neighborhood,data.address,data.rooms,data.area_sqm,data.floor==null?null:String(data.floor),data.published_at,JSON.stringify(data),r.source_observed_at]},{text:"UPDATE yad2_source_records SET state='processed',reason=NULL,processed_at=now() WHERE market=$1 AND listing_id=$2 AND state='awaiting_detail'",params:[r.market,id]}]);processed++;
 }
 return processed;
}

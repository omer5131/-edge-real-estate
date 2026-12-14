import type { VercelRequest,VercelResponse } from '@vercel/node';
import { sql } from '../server/db.js';
import {createDealForListing,deleteNote,getDealBundle,listDeals,saveNote,saveScenario,setDealStage,setOffer,updateDueDiligence,updateNextAction,saveTask,createDdItem} from '../server/dealWorkflow.js';
import {ingestExternalListing,recentExternalIntakes} from '../server/externalListingIngestion.js';

const n=(v:any)=>{if(v==null||v==='')return null;const x=Number(v);return Number.isFinite(x)?x:null};
const bool=(v:any)=>String(v||'').toLowerCase()==='true';

export default async function handler(req:VercelRequest,res:VercelResponse){
 if(req.method==='POST'){
  const b=req.body||{};
  if(b.mode==='external_data'){
   try{
    const payload={...b}; delete payload.mode;
    const result=await ingestExternalListing(payload as any);
    return res.status(result.ok?200:202).json(result);
   }catch(error:any){
    const message=String(error?.message||error);
    const bad=/required|invalid_request|invalid_listing_type|invalid_intake_mode/i.test(message);
    return res.status(bad?400:500).json({ok:false,error:message});
   }
  }
  if(b.mode==='workflow'){
   try{
    let result:any;
    switch(String(b.action||'')){
     case 'create_deal': result=await createDealForListing(String(b.listing_id||'')); break;
     case 'set_stage': result=await setDealStage(String(b.deal_id||''),String(b.stage||''),b.rejection_reason??null); break;
     case 'next_action': result=await updateNextAction(String(b.deal_id||''),b.next_action==null?null:String(b.next_action)); break;
     case 'set_offer': result=await setOffer(String(b.deal_id||''),b.offer_price_nis==null?null:Number(b.offer_price_nis)); break;
     case 'save_scenario': result=await saveScenario(b); break;
     case 'save_note': result=await saveNote(b); break;
     case 'delete_note': result=await deleteNote(String(b.deal_id||''),String(b.note_id||'')); break;
     case 'update_dd': result=await updateDueDiligence(b); break;
     case 'save_task': result=await saveTask(b); break;
     case 'create_dd_item': result=await createDdItem(b); break;
     default:return res.status(400).json({error:'unknown_workflow_action'});
    }
    return res.status(200).json({ok:true,data:result});
   }catch(e){return res.status(400).json({error:e instanceof Error?e.message:String(e)});}
  }
  if(!b.entity_id)return res.status(400).json({error:'entity_id_required'});
  if(b.action==='unsubscribe'){
   await sql`DELETE FROM asset_subscriptions WHERE entity_type=${b.entity_type||'listing'} AND entity_id=${b.entity_id}::uuid`;
   return res.status(200).json({ok:true,subscribed:false});
  }
  const sub=await sql`INSERT INTO asset_subscriptions(entity_type,entity_id,status,enrichment_level,notes)
   VALUES(${b.entity_type||'listing'},${b.entity_id}::uuid,${b.status||'watching'},'full',${b.notes||null})
   ON CONFLICT(entity_type,entity_id) DO UPDATE SET status=EXCLUDED.status,enrichment_level='full',
    notes=coalesce(EXCLUDED.notes,asset_subscriptions.notes),updated_at=now() RETURNING *`;
  return res.status(200).json({ok:true,subscribed:true,subscription:sub[0]});
 }
 if(req.method!=='GET')return res.status(405).json({error:'method_not_allowed'});

 const mode=String(req.query.mode||'');
 if(mode==='external_data'){
  try{
   const limit=Math.max(1,Math.min(100,Number(req.query.limit||30)));
   return res.status(200).json({ok:true,intakes:await recentExternalIntakes(limit)});
  }catch(e){return res.status(503).json({error:e instanceof Error?e.message:String(e)});}
 }
 if(mode==='deals'){
  try{return res.status(200).json({deals:await listDeals()});}
  catch(e){return res.status(503).json({error:e instanceof Error?e.message:String(e)});}
 }
 if(mode==='deal'){
  try{
   const data=await getDealBundle({dealId:typeof req.query.deal_id==='string'?req.query.deal_id:undefined,listingId:typeof req.query.listing_id==='string'?req.query.listing_id:undefined});
   return data?res.status(200).json(data):res.status(404).json({error:'deal_not_found'});
  }catch(e){return res.status(503).json({error:e instanceof Error?e.message:String(e)});}
 }

 if(mode==='radar'){
  try{
   const [summary,items,queue,pending,health]=await Promise.all([
    sql`SELECT opportunity_status,count(*)::int count FROM edge_deal_signals_v1 GROUP BY 1`,
    sql`SELECT id::text,address,city,neighborhood,url,asking_price,sqm,rooms,floor,price_sqm,adjusted_value,discount_pct,score,comp_count,latest_comp_date,confidence,verified_renewal_projects,project_name,renewal_status,renewal_source,reduction_pct,days_on_market,last_seen_at,opportunity_status,quality_flags,manual_flag FROM edge_deal_signals_v1 WHERE system_flag OR manual_flag ORDER BY system_flag DESC,score DESC NULLS LAST,last_seen_at DESC,id LIMIT 100`,
    sql`SELECT listing_id,payload->>'url' url,payload->>'address' address,payload->>'city' city,payload->>'neighborhood' neighborhood,payload->>'price' price,payload->>'rooms' rooms,payload->>'area_sqm' sqm,collected_at,reason FROM yad2_source_records WHERE market='sale' AND state='awaiting_detail' AND payload->>'city' IN ('חיפה','נתניה','פתח תקווה') AND (regexp_replace(coalesce(payload->>'neighborhood',''),'קריית|קרית','קרית','g') IN ('קרית שפרינצק','קרית אליעזר','קרית נורדאו','יוספטל')) ORDER BY collected_at DESC,listing_id LIMIT 30`,
    sql`SELECT market,count(*)::int count,max(collected_at) latest FROM yad2_source_records WHERE state='awaiting_detail' GROUP BY 1`,
    sql`SELECT source_id,health,health_reason,last_finished_at,canonical_rows FROM provider_health WHERE source_id IN ('yad2_sale','yad2_rent','urban_renewal_gov','over_deals') ORDER BY source_id`
   ]);
   res.setHeader('Cache-Control','no-store');return res.status(200).json({summary,items,queue,pending,health,generatedAt:new Date().toISOString(),model:'edge-evidence-v1'});
  }catch(e){console.error('radar unavailable',e);return res.status(503).json({error:'radar_unavailable'});}
 }
 if(mode==='research'){
  const q=String(req.query.q||'').trim(),city=String(req.query.city||'').trim(),area=String(req.query.area||'').trim();
  const minPrice=n(req.query.minPrice),maxPrice=n(req.query.maxPrice),minRooms=n(req.query.minRooms),maxRooms=n(req.query.maxRooms);
  const minSqm=n(req.query.minSqm),maxSqm=n(req.query.maxSqm),minScore=n(req.query.minScore);
  const subscribed=bool(req.query.subscribed),system=bool(req.query.system),followed=bool(req.query.followed);
  const limit=Math.min(500,Math.max(25,n(req.query.limit)||200)),offset=Math.max(0,n(req.query.offset)||0);
  const sortAllowed=new Set(['last_seen_at','asking_price_nis','asking_pp_sqm','score','discount_pct','days_on_market','comp_count']);
  const sort=sortAllowed.has(String(req.query.sort))?String(req.query.sort):'last_seen_at';
  const dir=String(req.query.dir).toLowerCase()==='asc'?'ASC':'DESC';

  const rows=await sql`
   WITH latest AS (
    SELECT DISTINCT ON(listing_id) listing_id,asking_price_nis,area_sqm,rooms,floor,broker_name,observed_at
    FROM listing_snapshots ORDER BY listing_id,observed_at DESC
   ), lifecycle AS (
    SELECT listing_id,count(*)::int snapshot_count,
     extract(epoch from (max(observed_at)-min(observed_at)))/86400.0 observed_span_days
    FROM listing_snapshots GROUP BY listing_id
   ), score AS (
    SELECT DISTINCT ON(entity_id) entity_id,score,calculated_at,model_version
    FROM opportunity_scores WHERE entity_type='listing' ORDER BY entity_id,calculated_at DESC
   ), comps AS (
    SELECT neighborhood_id,
      percentile_cont(.5) WITHIN GROUP(ORDER BY COALESCE(normalized_pp_sqm,pp_sqm))
       FILTER(WHERE deal_date>=current_date-interval '18 months') comp_pp_sqm,
      count(*) FILTER(WHERE deal_date>=current_date-interval '18 months')::int comp_count,
      max(deal_date) latest_comp_date
    FROM comparable_transactions WHERE neighborhood_id IS NOT NULL GROUP BY neighborhood_id
   ), renew AS (
    SELECT neighborhood_id,count(*)::int renewal_projects,
      count(*) FILTER(WHERE in_execution)::int renewal_in_execution
    FROM renewal_projects WHERE neighborhood_id IS NOT NULL GROUP BY neighborhood_id
   ), plans AS (
    SELECT neighborhood_id,count(*)::int planning_plans
    FROM planning_plans WHERE neighborhood_id IS NOT NULL GROUP BY neighborhood_id
   ), base AS (
    SELECT l.id,l.source_id,l.source_listing_id,l.canonical_address,l.url,l.status,l.first_seen_at,l.last_seen_at,
      n.slug neighborhood_id,n.name_he neighborhood,c.name_he city,
      latest.asking_price_nis::float8,latest.area_sqm::float8,latest.rooms::float8,latest.floor::float8,
      latest.broker_name,latest.observed_at,
      CASE WHEN latest.area_sqm>0 THEN (latest.asking_price_nis/latest.area_sqm)::float8 END asking_pp_sqm,
      g.score::float8,g.observed_at score_at,g.model_version,
      g.system_flag,
      (sub.id IS NOT NULL) manual_flag,sub.id subscription_id,sub.status subscription_status,sub.enrichment_level,sub.subscribed_at,
      (fa.id IS NOT NULL AND fa.is_active) followed_area,
      CASE WHEN life.snapshot_count>=2 AND life.observed_span_days>=1 THEN floor(life.observed_span_days)::int END days_on_market,
      CASE WHEN life.snapshot_count>=2 AND life.observed_span_days>=1 THEN sig.price_reductions::int END price_reductions,
      life.snapshot_count,life.observed_span_days::float8,
      CASE WHEN life.snapshot_count>=2 AND life.observed_span_days>=1 THEN sig.original_asking_price::float8 END original_asking_price,
      CASE WHEN life.snapshot_count>=2 AND life.observed_span_days>=1 THEN sig.total_reduction_pct::float8 END total_reduction_pct,
      g.comp_count,g.comp_pp_sqm,g.latest_comp_date,
      CASE WHEN g.score IS NOT NULL THEN g.adjusted_value END estimated_value_nis,
      CASE WHEN g.score IS NOT NULL THEN g.discount_pct END discount_pct,
      g.confidence,g.opportunity_status,g.quality_flags,
      coalesce(renew.renewal_projects,0)::int renewal_projects,coalesce(renew.renewal_in_execution,0)::int renewal_in_execution,
      coalesce(plans.planning_plans,0)::int planning_plans
    FROM listings l
    LEFT JOIN lifecycle life ON life.listing_id=l.id
    LEFT JOIN latest ON latest.listing_id=l.id
    LEFT JOIN neighborhoods n ON n.id=l.neighborhood_id
    LEFT JOIN cities c ON c.id=l.city_id
    LEFT JOIN edge_deal_signals_v1 g ON g.id=l.id
    LEFT JOIN asset_subscriptions sub ON sub.entity_type='listing' AND sub.entity_id=l.id
    LEFT JOIN followed_areas fa ON fa.neighborhood_id=l.neighborhood_id
    LEFT JOIN listing_seller_signals sig ON sig.listing_id=l.id
    LEFT JOIN comps ON comps.neighborhood_id=l.neighborhood_id
    LEFT JOIN renew ON renew.neighborhood_id=l.neighborhood_id
    LEFT JOIN plans ON plans.neighborhood_id=l.neighborhood_id
    WHERE l.status='active'
   )
   SELECT *,count(*) OVER()::int total_count FROM base
   WHERE (${q}='' OR coalesce(canonical_address,'') ILIKE ${'%'+q+'%'} OR coalesce(neighborhood,'') ILIKE ${'%'+q+'%'} OR coalesce(city,'') ILIKE ${'%'+q+'%'})
    AND (${city}='' OR city=${city})
    AND (${area}='' OR neighborhood_id=${area})
    AND (${minPrice}::float8 IS NULL OR asking_price_nis>=${minPrice})
    AND (${maxPrice}::float8 IS NULL OR asking_price_nis<=${maxPrice})
    AND (${minRooms}::float8 IS NULL OR rooms>=${minRooms})
    AND (${maxRooms}::float8 IS NULL OR rooms<=${maxRooms})
    AND (${minSqm}::float8 IS NULL OR area_sqm>=${minSqm})
    AND (${maxSqm}::float8 IS NULL OR area_sqm<=${maxSqm})
    AND (${minScore}::float8 IS NULL OR score>=${minScore})
    AND (NOT ${subscribed} OR manual_flag)
    AND (NOT ${system} OR system_flag)
    AND (NOT ${followed} OR followed_area)
   ORDER BY
    CASE WHEN ${sort}='score' AND ${dir}='DESC' THEN score END DESC NULLS LAST,
    CASE WHEN ${sort}='score' AND ${dir}='ASC' THEN score END ASC NULLS LAST,
    CASE WHEN ${sort}='asking_price_nis' AND ${dir}='DESC' THEN asking_price_nis END DESC NULLS LAST,
    CASE WHEN ${sort}='asking_price_nis' AND ${dir}='ASC' THEN asking_price_nis END ASC NULLS LAST,
    CASE WHEN ${sort}='asking_pp_sqm' AND ${dir}='DESC' THEN asking_pp_sqm END DESC NULLS LAST,
    CASE WHEN ${sort}='asking_pp_sqm' AND ${dir}='ASC' THEN asking_pp_sqm END ASC NULLS LAST,
    CASE WHEN ${sort}='discount_pct' AND ${dir}='DESC' THEN discount_pct END DESC NULLS LAST,
    CASE WHEN ${sort}='discount_pct' AND ${dir}='ASC' THEN discount_pct END ASC NULLS LAST,
    CASE WHEN ${sort}='days_on_market' AND ${dir}='DESC' THEN days_on_market END DESC NULLS LAST,
    CASE WHEN ${sort}='days_on_market' AND ${dir}='ASC' THEN days_on_market END ASC NULLS LAST,
    CASE WHEN ${sort}='comp_count' AND ${dir}='DESC' THEN comp_count END DESC NULLS LAST,
    CASE WHEN ${sort}='comp_count' AND ${dir}='ASC' THEN comp_count END ASC NULLS LAST,
    CASE WHEN ${sort}='last_seen_at' AND ${dir}='DESC' THEN last_seen_at END DESC NULLS LAST,
    CASE WHEN ${sort}='last_seen_at' AND ${dir}='ASC' THEN last_seen_at END ASC NULLS LAST,
    last_seen_at DESC
   LIMIT ${limit} OFFSET ${offset}`;

  const facets=await sql`
   SELECT array_remove(array_agg(DISTINCT c.name_he ORDER BY c.name_he),NULL) cities,
     count(*)::int universe_count,
     count(*) FILTER(WHERE s.id IS NOT NULL)::int subscribed_count
   FROM listings l LEFT JOIN cities c ON c.id=l.city_id
   LEFT JOIN asset_subscriptions s ON s.entity_type='listing' AND s.entity_id=l.id
   WHERE l.status='active'`;
  return res.status(200).json({assets:rows,total:rows[0]?.total_count||0,facets:facets[0]||{},limit,offset});
 }

 const rows=await sql`
 SELECT id::text,address,neighborhood_id,neighborhood,city,asking_price,sqm,rooms,floor,price_sqm,
   CASE WHEN score IS NOT NULL THEN adjusted_value END adjusted_value,
   CASE WHEN score IS NOT NULL THEN discount_pct END discount_pct,score,model_version,system_flag,manual_flag,
   comp_count,latest_comp_date,confidence,days_on_market,price_points,original_price,url,last_seen_at,opportunity_status,quality_flags
 FROM edge_deal_signals_v1 WHERE system_flag OR manual_flag
 ORDER BY system_flag DESC,score DESC NULLS LAST,last_seen_at DESC,id LIMIT 300`;
 res.setHeader('Cache-Control','no-store');
 res.status(200).json({data:rows,source:'edge-postgres'});
}

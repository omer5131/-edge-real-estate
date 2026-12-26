import type { VercelRequest,VercelResponse } from '@vercel/node';
import { sql,queryDatabase } from '../server/db.js';
import {createDealForListing,deleteNote,getDealBundle,listDeals,saveNote,saveScenario,setDealStage,setOffer,updateDueDiligence,updateNextAction,saveTask,createDdItem} from '../server/dealWorkflow.js';
import {CANDIDATE_SCREENING_QUERY,CANDIDATE_OBSERVED_SCREENING_QUERY} from '../server/candidateScreening.js';
import {readAreaDecision,buildCandidateDecision} from '../server/investmentDecision.js';
import {readCandidateSections} from '../server/candidateResearchProgress.js';
import {ingestExternalListing,recentExternalIntakes} from '../server/externalListingIngestion.js';

const n=(v:any)=>{if(v==null||v==='')return null;const x=Number(v);return Number.isFinite(x)?x:null};
const bool=(v:any)=>String(v||'').toLowerCase()==='true';

export default async function handler(req:VercelRequest,res:VercelResponse){
 if(req.method==='POST'){
  const b=req.body||{};
  if(b.mode==='manual_research'){
   const city=typeof b.city==='string'?b.city.trim():'',address=typeof b.address==='string'?b.address.trim():'',neighborhood=typeof b.neighborhood==='string'?b.neighborhood.trim():'',floor=typeof b.floor==='string'?b.floor.trim():'',note=typeof b.note==='string'?b.note.trim():'',state=b.priority===false?'watching':'researching';
   const price=n(b.price),area=n(b.area_sqm),rooms=n(b.rooms),type=b.property_type==='apartment'?'apartment':b.property_type==='other'?'other':null;
   let url:string|null=null;
   try{if(b.url){const u=new URL(String(b.url));if(u.protocol!=='https:'||u.username||u.password||u.href.length>2000)throw Error('invalid');url=u.href;}}catch{return res.status(400).json({error:'invalid_source_url'});}
   if(!city||city.length>100||!address||address.length>180||neighborhood.length>120||floor.length>30||note.length>2000||
      (b.price!=null&&b.price!==''&&(price==null||price<100000||price>50000000))||
      (b.area_sqm!=null&&b.area_sqm!==''&&(area==null||area<15||area>500))||
      (b.rooms!=null&&b.rooms!==''&&(rooms==null||rooms<1||rooms>15)))return res.status(400).json({error:'invalid_manual_research'});
   try{
    // Never fetch user URLs on the server; manual research is not a verified advertisement.
    const existing=url?await queryDatabase("SELECT listing_id FROM edge_listing_screening_v1 WHERE market='sale' AND source_url_kind='item' AND url=$1 LIMIT 2",[url]):[];
    if(existing.length===1){
     const id=existing[0].listing_id;
     await queryDatabase("INSERT INTO edge_candidate_workbench(market,listing_id,review_state,note) VALUES('sale',$1,$2,$3) ON CONFLICT(market,listing_id) DO UPDATE SET review_state=excluded.review_state,note=coalesce(nullif(excluded.note,''),edge_candidate_workbench.note),updated_at=now()",[id,state,note]);return res.json({ok:true,listing_id:id,existing:true});
    }
    const rows=await queryDatabase("WITH added AS (INSERT INTO edge_manual_research_candidates(listing_id,city,address,neighborhood,url,price,area_sqm,rooms,floor,property_type) VALUES('manual-'||gen_random_uuid()::text,$1,$2,nullif($3,''),$4,$5,$6,$7,nullif($8,''),$9) RETURNING listing_id) INSERT INTO edge_candidate_workbench(market,listing_id,review_state,note) SELECT 'sale',listing_id,$10,nullif($11,'') FROM added RETURNING listing_id",[city,address,neighborhood,url,price,area,rooms,floor,type,state,note]);
    return res.status(201).json({ok:true,listing_id:rows[0].listing_id});
   }catch{return res.status(503).json({error:'manual_research_unavailable'});}
  }
  if(b.mode==='candidate_review'){
   const market=String(b.market||''),id=String(b.listing_id||''),state=String(b.review_state||''),note=typeof b.note==='string'?b.note.trim():null;
   if(!['sale','rent'].includes(market)||!/^[-\w]{1,128}$/.test(id)||!['watching','researching','rejected','clear'].includes(state)||(note!==null&&note.length>2000))return res.status(400).json({error:'invalid_candidate_review'});
   try{
    if(state==='clear'){await queryDatabase('DELETE FROM edge_candidate_workbench WHERE market=$1 AND listing_id=$2',[market,id]);return res.json({ok:true,review:null});}
    const rows=await queryDatabase("INSERT INTO edge_candidate_workbench(market,listing_id,review_state,note) SELECT $1,$2,$3,$4 WHERE EXISTS(SELECT 1 FROM edge_listing_screening_v1 WHERE market=$1 AND listing_id=$2) ON CONFLICT(market,listing_id) DO UPDATE SET review_state=excluded.review_state,note=coalesce(excluded.note,edge_candidate_workbench.note),updated_at=now() RETURNING *",[market,id,state,note]);
    return rows.length?res.json({ok:true,review:rows[0]}):res.status(404).json({error:'candidate_not_found'});
   }catch{return res.status(503).json({error:'candidate_review_unavailable'});}
  }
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
 if(mode==='area_decision'){
  try{
   const id=String(req.query.neighborhoodId||'');
   if(id&&!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))return res.status(400).json({error:'invalid_neighborhood'});
   const areas=await readAreaDecision(queryDatabase,id||null);
   res.setHeader('Cache-Control','no-store');return res.json({areas});
  }catch{return res.status(503).json({error:'area_decision_unavailable'});}
 }
 if(mode==='candidate_compare'){
  try{
   const ids=String(req.query.ids||'').split(',').filter(Boolean);
   if(ids.length<2||ids.length>3||new Set(ids).size!==ids.length||ids.some(id=>!/^[-\w]{1,128}$/.test(id)))return res.status(400).json({error:'invalid_comparison'});
   const rows=await queryDatabase("SELECT s.listing_id,s.address,s.city,s.neighborhood,s.price,s.area_sqm,s.rooms,s.url,s.verified_live,s.indicative_value,s.discount_pct,s.comp_count,s.latest_comp_date,s.comparison_pool,s.renewal_matches,s.renewal_source,a.price_attractiveness,a.evidence_score,a.next_step,r.rent_sample_count,r.rent_pool,r.median_rent,r.illustrative_gross_yield_pct FROM edge_listing_screening_v1 s JOIN edge_candidate_assessment_v1 a USING(market,listing_id) LEFT JOIN edge_candidate_rent_context_v1 r USING(market,listing_id) WHERE s.market='sale' AND s.listing_id=ANY($1::text[])",[ids]);
   res.setHeader('Cache-Control','no-store');return res.json({rows:ids.flatMap(id=>rows.filter(r=>r.listing_id===id)),missing:ids.filter(id=>!rows.some(r=>r.listing_id===id))});
  }catch{return res.status(503).json({error:'comparison_unavailable'});}
 }
 if(mode==='focused_research'){
  try{
   const result=await queryDatabase("WITH focused AS MATERIALIZED (SELECT f.*,o.public_observation_state,o.public_detail_at,o.public_feed_at FROM edge_focused_research_v1 f LEFT JOIN edge_yad2_public_observation_v1 o USING(market,listing_id)), inventory AS MATERIALIZED (SELECT s.market,s.listing_id,s.initial_score,s.screening_decision,s.verified_live,w.review_state,o.public_observation_state FROM edge_listing_screening_v1 s LEFT JOIN edge_candidate_workbench w USING(market,listing_id) LEFT JOIN edge_yad2_public_observation_v1 o USING(market,listing_id) WHERE s.market='sale' AND w.review_state IS DISTINCT FROM 'rejected'), page AS (SELECT * FROM focused ORDER BY research_tier,verified_live DESC,discount_pct DESC NULLS LAST,comp_count DESC,listing_id LIMIT 20) SELECT (SELECT COALESCE(jsonb_agg(to_jsonb(page) ORDER BY research_tier,verified_live DESC,discount_pct DESC NULLS LAST,comp_count DESC,listing_id),'[]'::jsonb) FROM page) rows,(SELECT jsonb_build_object('total',count(*),'verified',count(*) FILTER(WHERE verified_live),'address_matches',count(*) FILTER(WHERE renewal_matches>0)) FROM focused) || (SELECT jsonb_build_object('sale_count',count(*),'unassessed',count(*) FILTER(WHERE initial_score IS NULL),'priority_count',count(*) FILTER(WHERE screening_decision IN ('review_priority_verified','review_priority_unverified')),'saved',count(*) FILTER(WHERE review_state IN ('watching','researching')),'prioritized',count(*) FILTER(WHERE review_state='researching'),'sale_verified',count(*) FILTER(WHERE verified_live),'sale_observed',count(*) FILTER(WHERE public_observation_state IN ('public_detail_recent','public_feed_recent'))) FROM inventory) summary");
   res.setHeader('Cache-Control','no-store');return res.json(result[0]);
  }catch{return res.status(503).json({error:'focused_research_unavailable'});}
 }
 if(mode==='home'){
  try{
   const rows=await queryDatabase("WITH inventory AS MATERIALIZED (SELECT s.market,s.listing_id,s.address,s.city,s.neighborhood,s.price,s.indicative_value,s.discount_pct,s.comp_count,s.latest_comp_date,s.verified_live,s.screening_decision,s.initial_score,a.price_attractiveness,a.evidence_score,a.evidence_grade,a.next_step,w.review_state FROM edge_listing_screening_v1 s JOIN edge_candidate_assessment_v1 a USING(market,listing_id) LEFT JOIN edge_candidate_workbench w USING(market,listing_id)), priority AS (SELECT * FROM inventory WHERE screening_decision IN ('review_priority_unverified','review_priority_verified') AND review_state IS DISTINCT FROM 'rejected' ORDER BY verified_live DESC,evidence_score DESC,price_attractiveness DESC NULLS LAST,listing_id LIMIT 5) SELECT (SELECT jsonb_build_object('records',count(*),'priority',count(*) FILTER(WHERE screening_decision IN ('review_priority_unverified','review_priority_verified') AND review_state IS DISTINCT FROM 'rejected'),'verified',count(*) FILTER(WHERE verified_live),'saved',count(*) FILTER(WHERE review_state IN ('watching','researching')),'open_deals',(SELECT count(*) FROM deals WHERE status='open')) FROM inventory) summary,(SELECT coalesce(jsonb_agg(to_jsonb(priority) ORDER BY verified_live DESC,evidence_score DESC,price_attractiveness DESC NULLS LAST,listing_id),'[]'::jsonb) FROM priority) priorities,(SELECT jsonb_build_object('neighborhoods',count(*),'priced',count(*) FILTER(WHERE median_price_sqm_12m IS NOT NULL),'stale',count(*) FILTER(WHERE data_quality='stale')) FROM edge_research_area_metrics_v1) area_coverage");
   res.setHeader('Cache-Control','no-store');return res.json(rows[0]);
  }catch{return res.status(503).json({error:'home_unavailable'});}
 }
 if(mode==='candidate_detail'){
  try{
   const market=String(req.query.market||''),id=String(req.query.id||'');
   if(!['sale','rent'].includes(market)||!/^[-\w]{1,128}$/.test(id))return res.status(400).json({error:'invalid_candidate'});
   const rows=await queryDatabase("SELECT v.*,a.price_attractiveness,a.evidence_score,a.evidence_grade,a.next_step,a.assessment_version,f.first_evaluated_at,f.initial_score first_score,w.review_state,w.note,w.updated_at review_updated_at, l.id::text canonical_listing_id FROM edge_listing_screening_v1 v JOIN edge_candidate_assessment_v1 a USING(market,listing_id) LEFT JOIN edge_listing_screening_first_review f USING(market,listing_id,model_version) LEFT JOIN edge_candidate_workbench w USING(market,listing_id) LEFT JOIN LATERAL(SELECT id FROM listings WHERE v.market='sale' AND source_id='yad2_sale' AND source_listing_id=v.listing_id ORDER BY last_seen_at DESC LIMIT 1)l ON true WHERE v.market=$1 AND v.listing_id=$2",[market,id]);
   if(!rows.length)return res.status(404).json({error:'candidate_not_found'});
   const row=rows[0];
   const {rows:sections,unavailableSections}=await readCandidateSections({
    publicObservation:()=>queryDatabase('SELECT public_observation_state,public_detail_at,public_feed_at,public_source_url,public_observed_price FROM edge_yad2_public_observation_v1 WHERE market=$1 AND listing_id=$2',[market,id]),
    areaDecision:()=>row.neighborhood_id?readAreaDecision(queryDatabase,row.neighborhood_id):Promise.resolve([]),
    area:()=>row.neighborhood_id?queryDatabase("SELECT m.*,i.sale_discovered,i.rent_discovered,i.sale_verified,i.rent_verified,i.indicative_discovered_rent,i.indicative_rent_sample,i.latest_rent_retrieval FROM edge_research_area_metrics_v1 m JOIN edge_research_area_inventory_v1 i USING(neighborhood_id) WHERE m.neighborhood_id=$1",[row.neighborhood_id]):Promise.resolve([]),
    rent:()=>market==='sale'?queryDatabase('SELECT * FROM edge_candidate_rent_context_v1 WHERE listing_id=$1',[id]):Promise.resolve([]),
    tasks:()=>queryDatabase('SELECT task_key,priority,label,required_evidence FROM edge_candidate_research_queue_v1 WHERE market=$1 AND listing_id=$2 ORDER BY priority,task_key',[market,id]),
    geography:()=>queryDatabase('SELECT * FROM edge_candidate_geography_quality_v1 WHERE market=$1 AND listing_id=$2',[market,id]),
    renewal:()=>queryDatabase("SELECT * FROM edge_candidate_renewal_context_v1 WHERE market=$1 AND listing_id=$2 ORDER BY CASE relation WHEN 'exact_address_record_verified' THEN 1 WHEN 'exact_address_unverified' THEN 2 WHEN 'street_context_only' THEN 3 ELSE 4 END,project_name LIMIT 25",[market,id]),
    researchEvidence:()=>queryDatabase('SELECT id,task_key,source_url,source_kind,relation,facts,source_date,retrieved_at,note FROM edge_research_evidence WHERE market=$1 AND listing_id=$2 ORDER BY retrieved_at DESC,id DESC LIMIT 50',[market,id]),
    researchWork:()=>queryDatabase(`SELECT q.task_key,q.worker,q.last_attempt,q.last_outcome,q.evidence_count,q.eligible, CASE WHEN q.last_attempt IS NOT NULL THEN q.last_attempt + CASE WHEN q.last_outcome IN ('source_blocked','manual_required') THEN interval '7 days' ELSE interval '2 days' END END next_eligible_at, a.note last_attempt_note FROM edge_research_work_queue_v1 q LEFT JOIN LATERAL(SELECT note FROM edge_research_attempts a WHERE a.market=q.market AND a.listing_id=q.listing_id AND a.task_key=q.task_key ORDER BY attempted_at DESC,id DESC LIMIT 1)a ON true WHERE q.market=$1 AND q.listing_id=$2 ORDER BY q.priority`,[market,id]),
    reviewedFacts:()=>queryDatabase('SELECT id,evidence_id,fact_kind,fact_value,source_url,source_date,reviewed_at,reviewer_note FROM edge_reviewed_candidate_facts_v1 WHERE market=$1 AND listing_id=$2 AND city=$3 AND address=$4 ORDER BY reviewed_at DESC LIMIT 20',[market,id,row.city,row.address]),
    assessmentHistory:()=>queryDatabase('SELECT captured_at,state FROM edge_candidate_assessment_history WHERE market=$1 AND listing_id=$2 ORDER BY id DESC LIMIT 12',[market,id]),
    marketResearch:()=>market==='sale'?queryDatabase(`SELECT (SELECT to_jsonb(h) FROM edge_candidate_market_evidence_v1 h WHERE market=$1 AND listing_id=$2) AS market_evidence,(SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.grade,l.gush,l.helka),'[]'::jsonb) FROM edge_candidate_parcel_links_v1 l WHERE market=$1 AND listing_id=$2) AS parcel_links,(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.deal_date DESC),'[]'::jsonb) FROM (SELECT * FROM edge_candidate_parcel_sales_v1 WHERE market=$1 AND listing_id=$2 ORDER BY deal_date DESC LIMIT 40)p) AS parcel_sales`,[market,id]):Promise.resolve([])
   });
   const {area,rent,tasks,geography,renewal,researchEvidence,researchWork,reviewedFacts,assessmentHistory,marketResearch,areaDecision,publicObservation}=sections;
   Object.assign(row,publicObservation[0]||{});
   res.setHeader('Cache-Control','no-store');return res.json({row,area:area[0]||null,rent:rent[0]||null,tasks,geography:geography[0]||null,renewal,researchEvidence,researchWork,reviewedFacts,assessmentHistory,marketResearch:marketResearch[0]||null,areaDecision:areaDecision[0]||null,decisionBrief:market==='sale'?buildCandidateDecision(row,areaDecision[0],marketResearch[0],rent[0],renewal,researchEvidence,unavailableSections):null,unavailableSections});
  }catch{return res.status(503).json({error:'candidate_detail_unavailable'});}
 }
 if(mode==='screening'){
  try{
   const market=String(req.query.market||'sale'),decision=String(req.query.decision||'priority'),city=String(req.query.city||''),search=String(req.query.q||'').trim().slice(0,150),area=String(req.query.neighborhoodId||''),maxPrice=n(req.query.maxPrice),minYield=n(req.query.minYield),focusOnly=String(req.query.focusOnly)==='true';
   if((req.query.maxPrice!=null&&(maxPrice==null||maxPrice<0||maxPrice>50000000))||(req.query.minYield!=null&&(minYield==null||minYield<0||minYield>50)))return res.status(400).json({error:'invalid_investor_filter'});
   if(!['sale','rent','all'].includes(market)||!['priority','scored','all','verified','observed','insufficient','saved','prioritized','rejected'].includes(decision))return res.status(400).json({error:'invalid_screening_filter'});
   const limit=Math.min(100,Math.max(1,Number(req.query.limit)||50)),offset=Math.max(0,Number(req.query.offset)||0);
   if(!Number.isInteger(limit)||!Number.isInteger(offset))return res.status(400).json({error:'invalid_pagination'});
   const params=[market,city,decision,limit,offset,search,area,maxPrice,minYield,focusOnly];
   // A missing additive evidence migration must not break the existing research view.
   let rows;try{rows=await queryDatabase(CANDIDATE_OBSERVED_SCREENING_QUERY,params);}catch(error){if(decision==='observed')throw error;rows=await queryDatabase(CANDIDATE_SCREENING_QUERY,params);rows[0].public_observation_unavailable=true;}
   res.setHeader('Cache-Control','no-store');
   return res.json({...rows[0],limit,offset,model_version:'edge-screen-v1.0',coverage:'screening_not_live_inventory'});
  }catch(e){return res.status(503).json({error:'screening_unavailable'});}
 }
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
      sc.score::float8,sc.calculated_at score_at,sc.model_version,
      (sc.entity_id IS NOT NULL) system_flag,
      (sub.id IS NOT NULL) manual_flag,sub.id subscription_id,sub.status subscription_status,sub.enrichment_level,sub.subscribed_at,
      (fa.id IS NOT NULL AND fa.is_active) followed_area,
      CASE WHEN life.snapshot_count>=2 AND life.observed_span_days>=1 THEN floor(life.observed_span_days)::int END days_on_market,
      CASE WHEN life.snapshot_count>=2 AND life.observed_span_days>=1 THEN sig.price_reductions::int END price_reductions,
      life.snapshot_count,life.observed_span_days::float8,
      CASE WHEN life.snapshot_count>=2 AND life.observed_span_days>=1 THEN sig.original_asking_price::float8 END original_asking_price,
      CASE WHEN life.snapshot_count>=2 AND life.observed_span_days>=1 THEN sig.total_reduction_pct::float8 END total_reduction_pct,
      coalesce(comps.comp_count,0)::int comp_count,comps.comp_pp_sqm::float8 comp_pp_sqm,comps.latest_comp_date,
      CASE WHEN latest.area_sqm>0 AND comps.comp_pp_sqm>0 THEN (latest.area_sqm*comps.comp_pp_sqm)::float8 END estimated_value_nis,
      CASE WHEN latest.area_sqm>0 AND comps.comp_pp_sqm>0 THEN
       (100*(latest.area_sqm*comps.comp_pp_sqm-latest.asking_price_nis)/(latest.area_sqm*comps.comp_pp_sqm))::float8 END discount_pct,
      CASE WHEN comps.comp_count>=20 THEN 'high' WHEN comps.comp_count>=8 THEN 'medium'
       WHEN comps.comp_count>=3 THEN 'low' ELSE 'insufficient' END confidence,
      coalesce(renew.renewal_projects,0)::int renewal_projects,coalesce(renew.renewal_in_execution,0)::int renewal_in_execution,
      coalesce(plans.planning_plans,0)::int planning_plans
    FROM listings l
    LEFT JOIN lifecycle life ON life.listing_id=l.id
    LEFT JOIN latest ON latest.listing_id=l.id
    LEFT JOIN neighborhoods n ON n.id=l.neighborhood_id
    LEFT JOIN cities c ON c.id=l.city_id
    LEFT JOIN score sc ON sc.entity_id=l.id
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
 WITH latest_snap AS (
   SELECT DISTINCT ON(listing_id) * FROM listing_snapshots ORDER BY listing_id,observed_at DESC
 ), lifecycle AS (
   SELECT listing_id,count(*)::int snapshot_count,
     extract(epoch from (max(observed_at)-min(observed_at)))/86400.0 observed_span_days
   FROM listing_snapshots GROUP BY listing_id
 ), latest_score AS (
   SELECT DISTINCT ON(entity_id) entity_id,score,price_gap_score,renewal_score,seller_motivation_score,
     comp_confidence_score,risk_deduction,calculated_at,model_version
   FROM opportunity_scores WHERE entity_type='listing' ORDER BY entity_id,calculated_at DESC
 ), comps AS (
   SELECT neighborhood_id,
     percentile_cont(.5) WITHIN GROUP(ORDER BY COALESCE(normalized_pp_sqm,pp_sqm))
       FILTER(WHERE deal_date>=current_date-interval '18 months') comp_pp_sqm,
     count(*) FILTER(WHERE deal_date>=current_date-interval '18 months')::int comp_count,
     max(deal_date) latest_comp_date
   FROM comparable_transactions WHERE neighborhood_id IS NOT NULL GROUP BY neighborhood_id
 )
 SELECT l.id::text,l.canonical_address address,n.slug neighborhood_id,n.name_he neighborhood,c.name_he city,
   s.asking_price_nis::float8 asking_price,s.area_sqm::float8 sqm,s.rooms::float8 rooms,s.floor::float8 floor,
   CASE WHEN s.area_sqm>0 THEN (s.asking_price_nis/s.area_sqm)::float8 END price_sqm,
   CASE WHEN s.area_sqm>0 AND comps.comp_pp_sqm>0 THEN (s.area_sqm*comps.comp_pp_sqm)::float8 END adjusted_value,
   CASE WHEN s.area_sqm>0 AND comps.comp_pp_sqm>0 THEN
     (100*(s.area_sqm*comps.comp_pp_sqm-s.asking_price_nis)/(s.area_sqm*comps.comp_pp_sqm))::float8 END discount_pct,
   sc.score::float8 score,sc.model_version,sc.calculated_at,
   (sc.entity_id IS NOT NULL) system_flag,(sub.id IS NOT NULL) manual_flag,
   coalesce(comps.comp_count,0)::int comp_count,comps.latest_comp_date,
   CASE WHEN comps.comp_count>=20 THEN 'high' WHEN comps.comp_count>=8 THEN 'medium'
        WHEN comps.comp_count>=3 THEN 'low' ELSE 'insufficient' END confidence,
   CASE WHEN life.snapshot_count>=2 AND life.observed_span_days>=1 THEN floor(life.observed_span_days)::int END days_on_market,
   CASE WHEN life.snapshot_count>=2 AND life.observed_span_days>=1 THEN sig.price_reductions::int END price_reductions,
   life.snapshot_count,life.observed_span_days::float8,
   CASE WHEN life.snapshot_count>=2 AND life.observed_span_days>=1 THEN sig.original_asking_price::float8 END original_price,l.url,l.last_seen_at
 FROM listings l
 LEFT JOIN lifecycle life ON life.listing_id=l.id
 JOIN latest_snap s ON s.listing_id=l.id
 LEFT JOIN neighborhoods n ON n.id=l.neighborhood_id
 LEFT JOIN cities c ON c.id=l.city_id
 LEFT JOIN latest_score sc ON sc.entity_id=l.id
 LEFT JOIN asset_subscriptions sub ON sub.entity_type='listing' AND sub.entity_id=l.id
 LEFT JOIN listing_seller_signals sig ON sig.listing_id=l.id
 LEFT JOIN comps ON comps.neighborhood_id=l.neighborhood_id
 WHERE l.status='active' AND (sc.entity_id IS NOT NULL OR sub.id IS NOT NULL)
 ORDER BY (sub.id IS NOT NULL) DESC,sc.score DESC NULLS LAST,l.last_seen_at DESC
 LIMIT 300`;
 res.setHeader('Cache-Control','s-maxage=60, stale-while-revalidate=300');
 res.status(200).json({data:rows,source:'edge-postgres'});
}

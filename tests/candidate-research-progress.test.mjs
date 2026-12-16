import test from 'node:test';
import assert from 'node:assert/strict';
import {researchTaskState,readCandidateSections} from '../.server-test/server/candidateResearchProgress.js';

test('research work readiness is not verification and distinguishes manual and nonqueued tasks',()=>{
 assert.equal(researchTaskState('financial_inputs',null,false),'manual');
 assert.equal(researchTaskState('verify_activity',undefined,false),'unknown');
 assert.equal(researchTaskState('verify_activity',undefined),'not_queued');
 assert.equal(researchTaskState('verify_activity',{worker:'listing_research',eligible:true}),'ready');
 assert.equal(researchTaskState('verify_activity',{worker:'listing_research',eligible:false}),'waiting_for_retry');
 assert.equal(researchTaskState('verify_activity',{worker:'listing_research'}),'unknown');
});
test('optional research reads isolate synchronous and asynchronous failures from genuine empty results',async()=>{
 const result=await readCandidateSections({
   area:async()=>[{name:'known'}],
   marketResearch:()=>{throw Error('private error')},
   researchWork:async()=>{throw Error('another private error')},
   renewal:async()=>[],
 });
 assert.deepEqual(result.rows.area,[{name:'known'}]);
 assert.deepEqual(result.rows.renewal,[]);
 assert.deepEqual(result.unavailableSections,['marketResearch','researchWork']);
 assert.deepEqual(result.rows.marketResearch,[]);
 assert.equal(JSON.stringify(result).includes('private error'),false);
});

import {PGlite} from '@electric-sql/pglite';
import {CANDIDATE_SCREENING_QUERY} from '../.server-test/server/candidateScreening.js';
test('prioritized filter returns unscored researcher-selected candidates only; saved sorts them before scored watches',async()=>{
 const db=new PGlite();
 try{
   await db.exec(`CREATE TABLE edge_listing_screening_v1(market text,listing_id text,model_version text,city text,address text,neighborhood text,neighborhood_id text,price numeric,initial_score integer,discount_pct numeric,collected_at timestamptz,verified_live boolean,screening_decision text);
   CREATE TABLE edge_candidate_assessment_v1(market text,listing_id text,price_attractiveness int,evidence_score int,evidence_grade text,next_step text,assessment_version text);
   CREATE TABLE edge_listing_screening_first_review(market text,listing_id text,model_version text,first_evaluated_at timestamptz,initial_score int,screening_decision text);
   CREATE TABLE edge_candidate_workbench(market text,listing_id text,review_state text,note text);
   CREATE TABLE neighborhoods(id text,is_focus boolean);
   CREATE TABLE edge_candidate_rent_context_v1(market text,listing_id text,rent_pool text,illustrative_gross_yield_pct numeric);
   INSERT INTO edge_listing_screening_v1 VALUES
   ('sale','priority-unscored','v','חיפה','a','n','n',null,null,null,now(),false,'insufficient_evidence'),
   ('sale','watch-high','v','חיפה','b','n','n',1000000,99,20,now(),false,'review_priority_unverified'),
   ('sale','reject-high','v','חיפה','c','n','n',1000000,100,20,now(),false,'review_priority_unverified'),
   ('rent','priority-unscored','v','חיפה','d','n','n',4000,null,null,now(),false,'rental_context_only');
   INSERT INTO edge_candidate_assessment_v1 SELECT market,listing_id,null,20,'weak','verify_listing','v' FROM edge_listing_screening_v1;
   INSERT INTO edge_candidate_workbench VALUES ('sale','priority-unscored','researching',null),('sale','watch-high','watching',null),('sale','reject-high','rejected',null),('rent','priority-unscored','researching',null);`);
   async function list(decision){return (await db.query(CANDIDATE_SCREENING_QUERY,['sale','',decision,30,0,'','',null,null,false])).rows[0];}
   const priority=await list('prioritized');
   assert.deepEqual(priority.rows.map(r=>r.listing_id),['priority-unscored']);
   assert.equal(priority.rows[0].initial_score,null);
   assert.equal(priority.rows[0].verified_live,false);
   const saved=await list('saved');
   assert.deepEqual(saved.rows.map(r=>r.listing_id),['priority-unscored','watch-high']);
   const system=await list('priority');
   assert.deepEqual(system.rows.map(r=>r.listing_id),['watch-high']);
 }finally{await db.close()}
});

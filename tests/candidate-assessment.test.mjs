import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
test('independent assessment never equates a high discount with verified evidence',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`CREATE TABLE edge_listing_screening_v1(market text,listing_id text,initial_score int,discount_pct numeric,comp_count int,latest_comp_date date,verified_live boolean,source_url_kind text,neighborhood_id uuid,renewal_matches int,address text,price numeric,area_sqm numeric,rooms numeric,screening_decision text);
 INSERT INTO edge_listing_screening_v1 VALUES
 ('sale','cached',85,33,17,current_date-110,false,'item','11111111-1111-1111-1111-111111111111',0,'Main street',1000000,80,3,'review_priority_unverified'),
 ('sale','verified',90,20,15,current_date-30,true,'item','11111111-1111-1111-1111-111111111111',0,'Main 4',1000000,80,3,'review_priority_verified'),
 ('sale','no-comps',NULL,NULL,0,NULL,false,'search',NULL,0,NULL,1000000,80,3,'insufficient_evidence'),
 ('rent','rental',NULL,NULL,8,current_date-10,false,'item','11111111-1111-1111-1111-111111111111',0,'Main 4',4000,80,3,'rental_context_only');`);
  await db.exec(fs.readFileSync('db/101_candidate_assessment.sql','utf8'));
  const rows=(await db.query('SELECT * FROM edge_candidate_assessment_v1')).rows;
  const by=Object.fromEntries(rows.map(r=>[r.listing_id,r]));
  assert.equal(by.cached.price_attractiveness,100);
  assert.ok(by.cached.evidence_score<85);
  assert.notEqual(by.cached.evidence_grade,'strong');
  assert.equal(by.cached.next_step,'verify_listing');
  assert.equal(by.verified.evidence_score,100);
  assert.equal(by.verified.evidence_grade,'strong');
  assert.equal(by['no-comps'].price_attractiveness,null);
  assert.equal(by['no-comps'].next_step,'recover_source');
  assert.equal(by.rental.price_attractiveness,null);
  assert.equal(by.rental.next_step,'rental_context');
 }finally{await db.close()}
});

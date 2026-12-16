// Browser smoke test against the actual built SPA, with isolated synthetic API fixtures.
// No production database, real listing, or seller information is used or modified.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const page=await context.newPage();
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const base='http://127.0.0.1:4173';
const sample=(id,address,price)=>({market:'sale',listing_id:id,address,city:'חיפה',neighborhood:'קריית אליעזר',neighborhood_id:'fixture-n',price,rooms:3,area_sqm:70,url:'https://www.yad2.co.il/realestate/item/'+id,verified_live:false,comp_count:6,comparison_pool:'archive',indicative_value:1200000,discount_pct:20,price_attractiveness:80,evidence_score:57,screening_decision:'review_priority_unverified',next_step:'verify_listing',quality_flags:['activity_unverified'],property_fields:{property_type:'דירה'},model_version:'fixture',review_state:null});
const rows=[sample('fixture-a','נכס בדיקה א',950000),sample('fixture-b','נכס בדיקה ב',1000000)];
let saved=false,failRadar=false,seenFilter=false,manualAdded=false,priorityRequested=false;
const summary=()=>({records:2,priority:2,verified:0,saved:saved?1:0,open_deals:0,scored:2});
await page.route('**/api/**',async route=>{
 const u=new URL(route.request().url()),mode=u.searchParams.get('mode');
 const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 if(u.pathname==='/api/edge-data')return failRadar?json({error:'fixture offline'},503):json({mode:'live',generatedAt:new Date().toISOString(),areas:[],opportunities:[],sources:[]});
 if(u.pathname==='/api/data-status')return json({ok:true,freshness:[],counts:{},quality:[],targets:[],checkpoints:[]});
 if(u.pathname==='/api/opportunities'){
  if(route.request().method()==='POST'){const b=route.request().postDataJSON();if(b.mode==='manual_research'){assert.equal(b.city,'חיפה');assert.equal(b.address,'כתובת בדיקה 1');assert.equal(b.priority,true);manualAdded=true;return json({ok:true,listing_id:'fixture-manual'},201)}assert.equal(b.mode,'candidate_review');if(b.review_state==='researching')priorityRequested=true;saved=b.review_state==='watching';return json({ok:true,review:{review_state:b.review_state,note:b.note}})}
  if(mode==='focused_research')return json({rows:rows.map(r=>({...r,research_reason:'historical_price_gap',research_next_step:'verify_listing'})),summary:{total:2,verified:0,address_matches:0}});
  if(mode==='home')return json({summary:summary(),priorities:rows,area_coverage:{neighborhoods:31,priced:15,stale:15}});
  if(mode==='screening'){if(u.searchParams.get('maxPrice')==='900000')seenFilter=true;const cap=u.searchParams.get('maxPrice');const filtered=rows.filter(r=>!cap||r.price<=Number(cap)).map(r=>({...r,review_state:r.listing_id==='fixture-a'&&saved?'watching':null}));return json({rows:filtered,summary:summary(),total:filtered.length,model_version:'fixture'});}
  if(mode==='candidate_detail'){const row=u.searchParams.get('id')==='fixture-manual'?{...sample('fixture-manual','כתובת בדיקה 1',null),inventory_state:'manual_research'}:rows.find(r=>r.listing_id===u.searchParams.get('id'));return json({row:{...row,review_state:row.inventory_state==='manual_research'?'researching':saved?'watching':null},tasks:[{task_key:'verify_activity',label:'אימות פעילות ומחיר מבוקש',required_evidence:'ראיה עדכנית'}],rent:{rent_sample_count:0,examples:[]},geography:{neighborhood_status:'unique_neighborhood_name_or_alias',address_status:'street_only_or_unparsed'},renewal:[{project_id:'fixture-project',project_name:'פרויקט בדיקה',relation:'neighborhood_context_only'}],researchEvidence:[{id:1,task_key:'sales_comparables',source_url:'https://over.org.il',facts:{deal_date:'2025-01-01',amount_nis:300000,area_sqm:70,rooms:3,ownership_fraction:.25,conflicting_reported_amount_nis:1200000,source_type:'archive_parcel_transaction'},note:'partial fixture'},{id:2,task_key:'sales_comparables',source_url:'https://example.com/fixture',facts:{deal_date:'2025-01-01',amount_nis:1200000,area_sqm:70,rooms:3},note:'secondary fixture'},{id:3,task_key:'rent_evidence',source_url:'https://example.com/rent',facts:{asking_rent_nis:3600,area_sqm:65,rooms:3},note:'asking only'}],reviewedFacts:row.inventory_state==='manual_research'?[{id:4,fact_kind:'planning_initiative',fact_value:{plan_number:'fixture-plan',compound:'2'},source_url:'https://example.com/planning'}]:[],marketResearch:{market_evidence:{reported_area:70,research_area:55,area_basis:'cross_listing_scenario',area_source_url:'https://example.com/fixture',conservative_historical_gap_pct:-7.4,research_signal:false,cohorts:[{cohort:'pre2000',sample_count:9,latest_date:'2026-05-12',low_value:800000,mid_value:900000,high_value:1000000}]},parcel_links:[{evidence_id:5,gush:123,helka:2,grade:'secondary_hint',source_url:'https://example.com/parcel',parcel_in_spatial_inventory:true}],parcel_sales:[{source_key:'fixture-1',gush:123,helka:2,deal_date:'2026-05-24',amount_nis:200000,area_sqm:48,rooms:3,full_ownership_context:false,ownership_fraction:.2}]},assessmentHistory:[{captured_at:'2026-12-15',state:{comp_count:6,price_attractiveness:null,research_reason:'documented_initiative'}}],area:null})}
  if(mode==='candidate_compare')return json({rows,missing:[]});
  if(mode==='deals')return json({deals:[]});
 }
 return json({});
});
try{
 await page.goto(base+'/#/radar');
 await page.getByRole('heading',{name:'מה כדאי לבדוק עכשיו?'}).waitFor();
 await page.getByRole('heading',{name:'תור המחקר'}).waitFor();
 await page.getByRole('link',{name:'כל ההזדמנויות'}).click();
 await page.locator('.candidate-mobile article').first().waitFor({state:'visible'});
 assert.equal(await page.locator('.screening-table').isVisible(),false,'wide table is hidden on mobile');
 await page.locator('.candidate-mobile input[type=checkbox]').nth(0).check();
 await page.locator('.candidate-mobile input[type=checkbox]').nth(1).check();
 await page.getByRole('button',{name:'השווה מועמדות'}).click();
 await page.getByRole('heading',{name:'השוואת מועמדות לרכישה'}).waitFor();
 await page.locator('.compare-table').waitFor({state:'visible'});
 await page.getByRole('button',{name:'חזרה לתוצאות'}).click();
 await page.locator('.candidate-mobile article').first().getByRole('button',{name:'פתח מחקר נכס'}).click();
 await page.getByRole('heading',{name:'נכס בדיקה א'}).waitFor();
 assert.equal(await page.getByText('הקשר שכונה בלבד',{exact:true}).count(),0,'project detail hidden on overview');
 await page.getByRole('heading',{name:'מה חסר להחלטת השקעה?'}).waitFor();
 await page.getByRole('button',{name:'התחדשות עירונית',exact:true}).click();
 await page.getByRole('heading',{name:'האם הבניין כלול בפרויקט?'}).waitFor();
 await page.getByRole('heading',{name:'חסר מספר בית'}).waitFor();
 assert.equal(await page.getByText('כתובת נכללת ברשומה רשמית',{exact:true}).count(),0,'neighborhood context cannot imply address membership');
 await page.getByText('הקשר שכונה בלבד',{exact:true}).waitFor();
 await page.getByLabel('שטח דירת תמורה משוער (מ״ר)',{exact:true}).fill('80');
 await page.getByLabel('מחיר למ״ר — נמוך',{exact:true}).fill('20000');
 await page.getByLabel('מחיר למ״ר — גבוה',{exact:true}).fill('28000');
 await page.getByText('שווי ברוטו בתרחיש:',{exact:false}).waitFor();
 await page.getByRole('button',{name:'תעדף למחקר',exact:true}).click();
 await page.getByText('השינוי נשמר',{exact:true}).waitFor();
 assert.equal(priorityRequested,true);
 await page.getByRole('button',{name:'שמור למעקב'}).click();
 await page.getByText('השינוי נשמר',{exact:true}).waitFor();
 assert.equal(saved,true);
 await page.getByRole('button',{name:'עסקאות והשוואות',exact:true}).click();
 await page.getByRole('heading',{name:'עסקאות בבניין / בחלקה מדווחת'}).waitFor();
 await page.getByRole('heading',{name:'טווח עסקאות היסטורי לפי גיל הבניין'}).waitFor();
 await page.getByText('תרחיש לפי שטח בנוי מדווח במקור נוסף',{exact:false}).waitFor();
 await page.getByRole('heading',{name:'היסטוריית עסקאות בחלקות שנבדקו'}).waitFor();
 await page.getByText('20% — לא להשוואה מלאה',{exact:true}).waitFor();
 await page.getByText('עסקת חלק מזכויות — לא להשוואת שווי מלאה',{exact:true}).waitFor();
 await page.getByText('טרם נמצאו עסקאות פרטניות בבניין או בחלקה המדווחת.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'כדאיות כלכלית',exact:true}).click();
 await page.getByRole('heading',{name:'ראיות שכירות משלימות'}).waitFor();
 await page.getByRole('button',{name:'טען הנחות להמחשה (לא נתוני שוק)'}).click();
 await page.getByLabel('שכירות חודשית צפויה (₪)',{exact:true}).fill('4500');
 await page.getByLabel('מס רכישה (₪)',{exact:true}).fill('0');
 await page.getByLabel('מס במכירה (₪)',{exact:true}).fill('0');
 await page.getByLabel('יעד תשואה שנתית נטו לפני מימון (%)',{exact:true}).fill('5');
 await page.getByText('מחיר רכישה מרבי:',{exact:false}).waitFor();
 await page.getByRole('button',{name:'חשב שלושה תרחישים'}).click();
 await page.getByRole('heading',{name:'תוצאות הסימולציה'}).waitFor();
 assert.equal(await page.locator('.finance-results article').count(),3);
 await page.getByRole('button',{name:'חזרה לתוצאות'}).click();
 await page.locator('.candidate-mobile article').first().waitFor();
 await page.getByText('פרופיל משקיע וסינון תקציב',{exact:true}).click();
 await page.getByLabel('מחיר רכישה מרבי (₪)',{exact:true}).fill('900000');
 await page.getByRole('button',{name:'החל סינון לפי הפרופיל'}).click();
 await page.getByText('אין רשומות בסינון הזה.',{exact:false}).waitFor();
 assert.equal(seenFilter,true);
 await page.goto(base+'/#/radar');
 await page.getByText('הוסף נכס למחקר',{exact:true}).click();
 await page.getByLabel('עיר',{exact:true}).fill('חיפה');
 await page.getByLabel('רחוב ומספר בית',{exact:true}).fill('כתובת בדיקה 1');
 await page.getByRole('button',{name:'הוסף למחקר',exact:true}).click();
 await page.getByRole('heading',{name:'כתובת בדיקה 1',exact:true}).waitFor();
 assert.equal(manualAdded,true);
 await page.getByText('מחקר בעדיפות',{exact:true}).waitFor();
 await page.getByRole('button',{name:'התחדשות עירונית',exact:true}).click();
 await page.getByRole('heading',{name:'ראיה שנבדקה — יוזמה תכנונית'}).waitFor();
 assert.equal(await page.getByText('כתובת נכללת ברשומה רשמית',{exact:true}).count(),0,'historical planning initiative is not statutory membership');
 await page.getByRole('button',{name:'מקורות',exact:true}).click();
 await page.getByText('היסטוריית הערכה (1)',{exact:true}).click();
 await page.getByText('טרם הוערך',{exact:true}).waitFor();
 failRadar=true;
 await page.goto(base+'/#/opps');
 await page.reload();
 await page.locator('.candidate-mobile article').first().waitFor();
 await page.getByText('חלק מנתוני המערכת לא נטענו.',{exact:false}).waitFor();
 assert.deepEqual(errors,[]);
 console.log('Browser smoke passed: mobile navigation, comparison, candidate research, mock watch persistence, three scenarios, budget filter, and radar failure isolation.');
}finally{await browser.close()}

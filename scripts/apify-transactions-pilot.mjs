// Bounded GovMap transaction pilot via Apify. No automatic run or publication.
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {readFile,writeFile} from 'node:fs/promises';
export const actor='swerve~nadlan-deals';
export const allowedCities=['חיפה','נתניה','פתח תקווה'];
export function pilotRequest(city,maxItems=100){
 if(!allowedCities.includes(city)||!Number.isInteger(maxItems)||maxItems<1||maxItems>100)throw Error('Invalid city or item limit (1–100)');
 const url=new URL('https://api.apify.com/v2/actors/'+actor+'/run-sync-get-dataset-items');
 url.searchParams.set('maxItems',String(maxItems));url.searchParams.set('maxTotalChargeUsd','1.50');url.searchParams.set('timeout','120');
 return {url:url.toString(),body:{cities:[city],dealDateRange:'3',maxItems}};
}
const number=(v)=>typeof v==='number'&&Number.isFinite(v)?v:null;
function isoDate(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null; const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v?v:null}
const clean=(v)=>typeof v==='string'&&v.trim()?v.trim():null;
export function normalizeDeal(raw,city,now=new Date()){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid transaction record');
 const dealDate=isoDate(raw.dealDate),amount=number(raw.dealAmount),area=number(raw.area),rooms=number(raw.rooms);
 if(!allowedCities.includes(city)||clean(raw.cityName)!==city||!dealDate||dealDate>now.toISOString().slice(0,10)||!(amount>0)||!(area>0))throw Error('Missing or invalid city/date/price/area');
 const lat=number(raw.lat),lng=number(raw.lng);
 if((lat!==null||lng!==null)&&!(lat>=29&&lat<=34&&lng>=34&&lng<=36))throw Error('Invalid Israel coordinate pair');
 const row={source:'apify_swerve_nadlan_deals',attributed_upstream:'GovMap',source_asset_id:clean(raw.assetId),city,neighborhood:clean(raw.neighborhoodName),address:clean(raw.address),deal_date:dealDate,amount_nis:amount,area_sqm:area,rooms:rooms>0?rooms:null,floor:clean(raw.floor),property_type:clean(raw.propertyType),gush:clean(raw.gush),helka:clean(raw.helka),tat_helka:clean(raw.tatHelka),latitude:lat,longitude:lng,price_sqm:Math.round(amount/area),source_scraped_at:clean(raw.scrapedAt),ownership_fraction:null,verification_state:'candidate_unverified'};
 // An asset ID can recur across sales. Build an event fingerprint, never dedup on asset alone.
 const identity=[row.city,row.source_asset_id,row.gush,row.helka,row.tat_helka,row.address,row.deal_date,row.amount_nis,row.area_sqm,row.rooms,row.property_type];
 row.source_key=createHash('sha256').update(JSON.stringify(identity)).digest('hex');
 return row;
}
export function normalizeBatch(items,city,now=new Date()){
 if(!Array.isArray(items))throw Error('Actor returned a non-array response');
 const records=new Map(),rejected=[];
 for(let i=0;i<items.length;i++){try{const r=normalizeDeal(items[i],city,now);records.set(r.source_key,r)}catch(e){rejected.push({index:i,reason:e.message})}}
 return {received:items.length,accepted:records.size,duplicates:items.length-rejected.length-records.size,rejected,records:[...records.values()]};
}
export async function runPilot({city,maxItems=100,token,fetcher=fetch}){
 if(!token)throw Error('APIFY_TOKEN is not configured');
 const {url,body}=pilotRequest(city,maxItems);
 const res=await fetcher(url,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(150000)});
 if(!res.ok)throw Error('Apify run failed: HTTP '+res.status+'; do not automatically retry a billable run');
 const rows=await res.json();if(!Array.isArray(rows)||rows.length>maxItems)throw Error('Unexpected response size or shape; stop and inspect run');
 return normalizeBatch(rows,city);
}
export async function stageCandidates(records,sql){
 // Idempotent, no canonical transaction or score changes. Preserve manual decisions.
 if(!Array.isArray(records)||records.some(r=>r.verification_state!=='candidate_unverified'||r.source!=='apify_swerve_nadlan_deals'||!/^[0-9a-f]{64}$/.test(r.source_key)))throw Error('Invalid staged candidate');
 if(!records.length)return;
 await sql.query(`INSERT INTO edge_apify_transaction_candidates(source_key,source_id,city,deal_date,amount_nis,area_sqm,payload)
 SELECT x.source_key,x.source,x.city,x.deal_date::date,x.amount_nis,x.area_sqm,to_jsonb(x)
 FROM jsonb_to_recordset($1::jsonb) AS x(source_key text,source text,city text,deal_date text,amount_nis numeric,area_sqm numeric,neighborhood text,address text,rooms numeric,floor text,property_type text,gush text,helka text,tat_helka text,latitude numeric,longitude numeric,price_sqm numeric,source_asset_id text,source_scraped_at text,attributed_upstream text,ownership_fraction numeric,verification_state text)
 ON CONFLICT(source_key) DO UPDATE SET last_seen_at=now()`,[JSON.stringify(records)]);
}
async function main(){
 const city=process.argv[2]??'נתניה',mode=process.argv[3]??'--dry-run';
 const req=pilotRequest(city);
 if(mode==='--dry-run'){console.log(JSON.stringify({...req,billable:false,configured:!!process.env.APIFY_TOKEN},null,2));return}
 const output=process.argv[4];if(!output)throw Error('Provide a local output file path');
 let result;if(mode==='--run'){if(process.env.APIFY_APPROVE_PILOT!=='true')throw Error('Explicit pilot spending approval is required');result=await runPilot({city,token:process.env.APIFY_TOKEN})}
 else if(mode==='--import'){const file=process.argv[5];if(!file)throw Error('Provide actor dataset JSON file');result=normalizeBatch(JSON.parse(await readFile(file,'utf8')),city)}
 else throw Error('Use --dry-run, --run, or --import');
 await writeFile(output,JSON.stringify(result,null,2),{flag:'wx'});
 if(process.argv.includes('--stage')){if(!process.env.DATABASE_URL)throw Error('DATABASE_URL is not configured; JSON preserved');const {neon}=await import('@neondatabase/serverless');await stageCandidates(result.records,neon(process.env.DATABASE_URL))}
 console.log(JSON.stringify({received:result.received,accepted:result.accepted,duplicates:result.duplicates,rejected:result.rejected.length,output}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=1});

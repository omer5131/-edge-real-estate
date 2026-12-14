// Import a provider-delivered JSON export only with documented source permission.
// Run after server compilation and db/092 migration. Dry-run by default.
import fs from 'node:fs/promises';
import {inventoryObservation} from '../.server-build/server/sources/yad2Inventory.js';
import {databaseTransaction} from '../.server-build/server/db.js';
const [file,...flags]=process.argv.slice(2);
if(!file)throw Error('Usage: node scripts/import-yad2-authorized-feed.mjs file.json [--commit]');
const stat=await fs.stat(file);
if(!stat.isFile()||stat.size>25_000_000)throw Error('Expected a JSON file up to 25 MB');
const input=JSON.parse(await fs.readFile(file,'utf8'));
if(typeof input.provider!=='string'||!input.provider.trim()||typeof input.license_reference!=='string'||!input.license_reference.trim()||!Array.isArray(input.records)||input.records.length>10000)throw Error('Expected provider, license_reference and <=10000 records');
if(input.permission_confirmed!==true)throw Error('Documented permission for automated acquisition and storage is required');
const cities=new Set(['חיפה','נתניה','פתח תקווה']);
const writes=[],seen=new Set();let incomplete=0;
for(const row of input.records){
 if(!['sale','rent'].includes(row.market)||!cities.has(row.listing?.city))throw Error('Out of scope record');
 if(row.detail_verified!==true||row.active_verified!==true)throw Error('Only explicitly verified active details can enter this feed');
 const observed=Date.parse(row.observed_at);
 if(!Number.isFinite(observed)||observed>Date.now())throw Error('Invalid source observation time');
 const {id,data,write}=inventoryObservation(row.market,row.listing,'live_detail',new Date(observed).toISOString(),{
  provider:input.provider,license_reference:input.license_reference,identity_verified:true,active_verified:true,delivery:'authorized_export'
 });
 if(row.listing_id!==id)throw Error('Source identity mismatch');
 if(data.price==null||data.area_sqm==null||data.rooms==null||data.description==null||data.published_at==null||data.latitude==null||data.longitude==null)incomplete++;
 const key=row.market+':'+id+':'+observed;
 if(seen.has(key))throw Error('Duplicate identity and observation time in batch');
 seen.add(key);writes.push(write);
}
if(flags.includes('--commit')){
 if(process.env.YAD2_SOURCE_PERMISSION_CONFIRMED!=='true')throw Error('Set YAD2_SOURCE_PERMISSION_CONFIRMED=true only after reviewing actual permission');
 for(let i=0;i<writes.length;i+=250)await databaseTransaction(writes.slice(i,i+250));
}
console.log(JSON.stringify({mode:flags.includes('--commit')?'staged':'dry_run',records:writes.length,incomplete,scope:[...cities],next:'offline processor; no network or removal reconciliation'}));

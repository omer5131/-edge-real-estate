// Read-only diagnostics for documented public endpoints, no credentials or writes.
// Do not retry access-denied responses or use alternative identities.
const root='https://www.over.org.il',id='fd06f5ae-8a4f-4120-b275-8a514ad23499';
const city='4000';
async function check(name,path){
 try{
  const r=await fetch(new URL(path,root),{headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok){console.log(JSON.stringify({name,http:r.status,ok:false}));return false;}
  const j=await r.json(),rows=j.rows??j.records??j.results??j.deals??j.result?.records??j.result?.rows??j.result?.deals;
  const valid=Array.isArray(rows)&&rows.length===1&&j.success!==false&&!j.error;
  console.log(JSON.stringify({name,http:r.status,ok:valid,keys:Object.keys(j),rowCount:Array.isArray(rows)?rows.length:null,total:j.total??j.result?.total??null,rowFields:valid?Object.keys(rows[0]):[],sampleCity:valid?(rows[0].settlement_code??rows[0].settlement??null):null}));
  return valid;
 }catch(e){console.log(JSON.stringify({name,ok:false,error:e.name}));return false;}
}
// Separate documented non-SQL public services, rather than retrying the failed SQL request.
const archive=await check('documented archive rows','/api/append/'+id+'/datastore_search?'+new URLSearchParams({limit:'1',filters:JSON.stringify({settlement_code:city}),sort:'first_seen desc,row_hash desc'}));
const search=await check('documented property transaction search','/api/deals/search?'+new URLSearchParams({settlement:'חיפה',date_from:'2026-11-01',limit:'1'}));
if(!archive&&!search)process.exitCode=1;

// Validate documented sort/paging before treating any page as a latest delta.
// Public read-only; no secrets; stop on access denial.
const root='https://www.over.org.il',id='fd06f5ae-8a4f-4120-b275-8a514ad23499';
let passed=true;
for(const city of ['4000','7400','7900']){
 for(const sort of ['first_seen desc','first_seen asc']){
  const path='/api/append/'+id+'/datastore_search?'+new URLSearchParams({limit:'3',filters:JSON.stringify({settlement_code:city}),sort});
  try{
   const r=await fetch(new URL(path,root),{headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(25000)});
   if(!r.ok){console.log(JSON.stringify({city,sort,http:r.status}));passed=false;if([401,403,429].includes(r.status))break;continue;}
   const j=await r.json(),rows=j.result?.records;
   const ok=j.success===true&&Array.isArray(rows)&&rows.length>0&&rows.every(x=>String(x.settlement_code)===city&&Number.isFinite(Date.parse(x.first_seen)));
   console.log('EDGE_SORT '+JSON.stringify({city,sort,http:r.status,ok,total:j.result?.total??null,firstSeen:ok?rows.map(x=>x.first_seen):[],dealDates:ok?rows.map(x=>x.deal_date):[]}));
   passed=passed&&ok;
  }catch(e){passed=false;console.log(JSON.stringify({city,sort,error:e.name}));}
 }
}
if(!passed)process.exitCode=1;

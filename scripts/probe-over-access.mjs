// Public source pilot; one bounded request per currently covered city.
const root='https://www.over.org.il',id='fd06f5ae-8a4f-4120-b275-8a514ad23499';
let all=true;
for(const city of ['4000','7400','7900']){
 try{
  const path='/api/append/'+id+'/datastore_search?'+new URLSearchParams({limit:'5',filters:JSON.stringify({settlement_code:city}),sort:'first_seen desc,row_hash desc'});
  const r=await fetch(new URL(path,root),{headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(25000)});
  if(!r.ok){console.log(JSON.stringify({city,http:r.status,ok:false}));all=false;continue;}
  const j=await r.json(),rows=j.result?.records;
  const valid=j.success===true&&Array.isArray(rows)&&rows.length>0&&rows.every(x=>String(x.settlement_code)===city&&Number.isFinite(Date.parse(x.first_seen)));
  console.log('EDGE_CITY_SAMPLE '+JSON.stringify({city,http:r.status,ok:valid,total:j.result?.total??null,rows:valid?rows:[]}));
  all=all&&valid;
 }catch(e){all=false;console.log(JSON.stringify({city,ok:false,error:e.name}));}
}
if(!all)process.exitCode=1;

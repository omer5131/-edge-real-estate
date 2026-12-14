// Fixed, read-only probes. No credentials, no retries, no writes.
const root='https://www.over.org.il',id='fd06f5ae-8a4f-4120-b275-8a514ad23499';
const table='append_taxes_nadlan_full_f41fb496_fd06f5ae';
async function check(name,path,body){
 try{
  const r=await fetch(new URL(path,root),{method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{}),headers:{accept:'application/json',...(body?{'content-type':'application/json'}:{})},redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok){console.log(JSON.stringify({name,http:r.status,ok:false}));return false;}
  const j=await r.json(),rows=j.rows??j.records??j.result?.records??j.result?.rows;
  const valid=name==='schema'?j.table===table&&Array.isArray(j.columns):Array.isArray(rows)&&rows.length===1&&typeof rows[0]?.row_hash==='string'&&Number.isFinite(Date.parse(rows[0]?.first_seen))&&j.success!==false&&!j.error;
  console.log(JSON.stringify({name,http:r.status,ok:valid,keys:Object.keys(j),rowCount:Array.isArray(rows)?rows.length:null}));
  return valid;
 }catch(e){console.log(JSON.stringify({name,ok:false,error:e.name}));return false;}
}
const schema=await check('schema','/api/append/'+id+'/schema');
let ok=schema;
if(schema)for(const city of ['4000','7400','7900']){
 const good=await check('city:'+city,'/api/append/'+id+'/sql',{sql:'SELECT first_seen,row_hash FROM "'+table+'" WHERE settlement_code = \''+city+'\' ORDER BY first_seen DESC,row_hash DESC LIMIT 1'});
 ok=ok&&good;
}
if(!ok)process.exitCode=1;

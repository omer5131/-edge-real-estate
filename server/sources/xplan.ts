
import { sql } from '../db.js';
import { sha256 } from '../normalize.js';
import { parseXplanAttributes } from '../statutoryPlanning.js';

const SERVICE='https://ags.iplan.gov.il/arcgisiplan/rest/services/PlanningPublic/Xplan/MapServer';
const TARGETS=[
  {slug:'kiryat-eliezer-haifa',lat:32.82646,lon:34.97872},
  {slug:'kiryat-sprinzak-haifa',lat:32.82023,lon:34.96238},
  {slug:'kiryat-nordau-netanya',lat:32.28286,lon:34.85575},
  {slug:'yoseftal-petah-tikva',lat:32.09283,lon:34.90590},
];

async function getJson(url:string){
  const c=new AbortController(); const t=setTimeout(()=>c.abort(),20000);
  try{
    const r=await fetch(url,{headers:{'user-agent':'EdgeRealEstate/1.0'},signal:c.signal});
    if(!r.ok) throw new Error('XPLAN '+r.status);
    const body=await r.text();const ct=r.headers.get('content-type')||'';
    if(!body.trim().startsWith('{')&&!body.trim().startsWith('['))throw new Error('XPLAN non-JSON '+ct+' '+body.slice(0,80));
    return JSON.parse(body);
  }finally{clearTimeout(t)}
}
function polygonGeoJSON(g:any){
  if(!g?.rings||!Array.isArray(g.rings)||!g.rings.length)return null;
  return JSON.stringify({type:'Polygon',coordinates:g.rings});
}
export async function ingestXplan(runId:string){
  const root=await getJson(SERVICE+'?f=json');
  const layers=(root.layers||[]).filter((l:any)=>/plan|תכנ|קווים|blue/i.test(String(l.name||''))).slice(0,6);
  if(!layers.length && root.layers?.length) layers.push(...root.layers.slice(0,3));
  let fetched=0,inserted=0,updated=0,errors=0;
  // Recover existing source keys from linked raw attributes before introducing stable IDs.
  // Keep one legacy key when uniquely identified; do not collapse multiple stored plans.
  const old=await sql`SELECT q.source_plan_id,q.plan_number,r.payload->'attributes' attributes FROM planning_plans q LEFT JOIN raw_records r ON r.id=q.raw_record_id WHERE q.source_id='xplan'`;
  const identities=new Map<string,Set<string>>(),knownIdentity=new Map<string,string|null>();
  const remember=(key:string,id:string)=>{const ids=identities.get(key)||new Set<string>();ids.add(id);identities.set(key,ids)};
  const keys=(layer:any,a:ReturnType<typeof parseXplanAttributes>)=>[a.identity?layer+':id:'+a.identity:null,a.plan_number?layer+':number:'+a.plan_number:null].filter(Boolean) as string[];
  for(const row of old){const layer=String(row.source_plan_id).split(':')[0],p=parseXplanAttributes(row.attributes),key=String(row.source_plan_id);knownIdentity.set(key,p.identity);for(const k of keys(layer,{...p,plan_number:p.plan_number||row.plan_number}))remember(k,key)}

  for(const target of TARGETS){
    const n=await sql`SELECT id FROM neighborhoods WHERE slug=${target.slug} LIMIT 1`;
    if(!n.length)continue;
    for(const layer of layers){
      try{
        const d=0.015;
        const geom={xmin:target.lon-d,ymin:target.lat-d,xmax:target.lon+d,ymax:target.lat+d,spatialReference:{wkid:4326}};
        const u=new URL(SERVICE+'/'+layer.id+'/query');
        u.searchParams.set('f','json');u.searchParams.set('where','1=1');u.searchParams.set('geometry',JSON.stringify(geom));
        u.searchParams.set('geometryType','esriGeometryEnvelope');u.searchParams.set('inSR','4326');u.searchParams.set('outSR','4326');
        u.searchParams.set('spatialRel','esriSpatialRelIntersects');u.searchParams.set('outFields','*');u.searchParams.set('returnGeometry','true');
        u.searchParams.set('resultRecordCount','150');
        const p=await getJson(u.toString());
        if(p.error)throw new Error('XPLAN source returned an error');
        if(p.exceededTransferLimit===true)errors++; // bounded collection is not complete coverage
        for(const f of p.features||[]){
          fetched++;
          const a=f.attributes||{};
          const parsed=parseXplanAttributes(a);
          const candidates=new Set(keys(layer.id,parsed).flatMap(k=>Array.from(identities.get(k)||[])));
          const generated=layer.id+':'+(parsed.identity?'id:'+parsed.identity:parsed.plan_number?'number:'+parsed.plan_number:sha256({layer:layer.id,a}));
          const candidate=candidates.size===1?[...candidates][0]:null;
          const identityConflict=Boolean(candidate&&parsed.identity&&knownIdentity.get(candidate)&&knownIdentity.get(candidate)!==parsed.identity);
          const sourceKey=candidate&&!identityConflict?candidate:generated;
          // Retain raw payload for ambiguous legacy identities without manufacturing a new canonical row.
          const h=sha256({layer:layer.id,feature:f});
          const raw=await sql`
            INSERT INTO raw_records(source_id,external_id,entity_hint,payload_hash,payload,ingestion_run_id)
            VALUES('xplan',${sourceKey},'planning_plan',${h},${JSON.stringify(f)}::jsonb,${runId}::uuid)
            ON CONFLICT(source_id,external_id,payload_hash) DO UPDATE SET observed_at=now()
            RETURNING id`;
          if(candidates.size>1||identityConflict||!parsed.plan_number){errors++;continue}
          const plan=parsed.plan_number,name=parsed.name||plan,status=parsed.status,authority=parsed.authority,units=parsed.housing_units;
          const localJurisdiction=Array.from(new Set([parsed.jurisdictions,parsed.jurisdiction].flatMap(v=>(v||'').split(/[,;،]/).map(s=>s.trim()).filter(Boolean))));
          const city=localJurisdiction.length===1?localJurisdiction[0]:null;
          const gj=polygonGeoJSON(f.geometry);
          const existed=await sql`SELECT 1 FROM planning_plans WHERE source_id='xplan' AND source_plan_id=${sourceKey}`;
          await sql`
            WITH parsed_geom AS (SELECT CASE WHEN ${gj}::text IS NULL THEN NULL ELSE ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(${gj}),4326)) END geom),
            valid_geom AS (SELECT CASE WHEN ST_IsValid(geom) THEN geom ELSE NULL END geom FROM parsed_geom),
            assigned AS (SELECT CASE WHEN count(*)=1 THEN (array_agg(n.id))[1] ELSE NULL END neighborhood_id
              FROM neighborhoods n JOIN cities c ON c.id=n.city_id CROSS JOIN valid_geom g
              WHERE n.is_focus AND c.name_he=${city} AND n.geom && g.geom AND CASE WHEN ST_IsValid(n.geom) THEN ST_Intersects(n.geom,g.geom) ELSE false END)
            INSERT INTO planning_plans(source_id,source_plan_id,neighborhood_id,plan_number,name,status,authority,housing_units,source_url,geom,raw_record_id,source_updated_at)
            SELECT 'xplan',${sourceKey},a.neighborhood_id,${plan},${name},${status},${authority},${units},
              ${parsed.source_url||'https://ags.iplan.gov.il/'},g.geom,${Number(raw[0].id)},${parsed.source_updated_at}::timestamptz FROM valid_geom g CROSS JOIN assigned a
            ON CONFLICT(source_id,source_plan_id) DO UPDATE SET neighborhood_id=EXCLUDED.neighborhood_id,plan_number=EXCLUDED.plan_number,
              name=EXCLUDED.name,status=EXCLUDED.status,authority=EXCLUDED.authority,housing_units=EXCLUDED.housing_units,
              source_url=EXCLUDED.source_url,geom=EXCLUDED.geom,source_updated_at=EXCLUDED.source_updated_at,
              raw_record_id=EXCLUDED.raw_record_id,observed_at=now()`;
          knownIdentity.set(sourceKey,parsed.identity);
          for(const k of keys(layer.id,parsed))remember(k,sourceKey);
          existed.length?updated++:inserted++;
        }
      }catch(e){errors++;console.error('xplan',target.slug,layer.id,e)}
    }
  }
  return {fetched,inserted,updated,errors};
}

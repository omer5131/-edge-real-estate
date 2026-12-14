import type {VercelRequest,VercelResponse} from '@vercel/node';
import {queryDatabase} from '../db.js';
export default async function handler(req:VercelRequest,res:VercelResponse) {
 if(req.method!=='GET')return res.status(405).json({error:'method_not_allowed'});
 try {
  const q=req.query;
  if(q.history) {
   if(!['sale','rent'].includes(String(q.market)))return res.status(400).json({error:'market_required'});
   return res.json({rows:await queryDatabase('SELECT * FROM yad2_listing_changes WHERE market=$1 AND listing_id=$2 ORDER BY id DESC LIMIT 500',[q.market,q.history])});
  }
  if(q.view==='discovery'){
   const params:any[]=[];
   const where=["state='awaiting_detail'","scope_id IN (SELECT id FROM yad2_crawl_scopes WHERE enabled)"];
   const add=(expr:string,value:any)=>{params.push(value);where.push(expr.replace('?', ' the live research feed must age out of the requested window.
  const where:string[]=["published_at ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND published_at >= to_char(current_date - 30, 'YYYY-MM-DD') AND published_at <= to_char(current_date, 'YYYY-MM-DD')", "EXISTS(SELECT 1 FROM yad2_crawl_scopes s WHERE s.enabled AND s.market=yad2_dataset.market AND s.config->'city_names' ? yad2_dataset.city)"];const params:any[]=[];
  const add=(expr:string,value:any)=>{params.push(value);where.push(expr.replace('?',`$${params.length}`));};
  for(const field of ['market','city','neighborhood','status'])if(typeof q[field]==='string')add(`${field}=?`,q[field]);
  for(const [param,col,op] of [['minPrice','price','>='],['maxPrice','price','<='],['minRooms','rooms','>='],['maxRooms','rooms','<='],['minArea','area_sqm','>='],['maxArea','area_sqm','<=']]) {
   if(q[param]!==undefined){const v=Number(q[param]);if(!Number.isFinite(v))return res.status(400).json({error:'invalid_filter'});add(`${col}${op}?`,v);}
  }
  if(typeof q.search==='string')add("concat_ws(' ',address,city,neighborhood,data->>'description') ILIKE ?",`%${q.search}%`);
  if(q.priceDrops==='true')where.push("EXISTS(SELECT 1 FROM yad2_listing_changes c WHERE c.market=yad2_dataset.market AND c.listing_id=yad2_dataset.listing_id AND c.event='price_drop')");
  const limit=Math.min(200,Math.max(1,Number(q.limit)||50));const offset=Math.max(0,Number(q.offset)||0);
  if(!Number.isInteger(limit)||!Number.isInteger(offset))return res.status(400).json({error:'invalid_pagination'});
  const clause=where.length?'WHERE '+where.join(' AND '):'';
  const [rows,count]=await Promise.all([queryDatabase(`SELECT * FROM yad2_dataset ${clause} ORDER BY last_seen_at DESC,market,listing_id LIMIT $${params.length+1} OFFSET $${params.length+2}`,[...params,limit,offset]),queryDatabase(`SELECT count(*)::int total FROM yad2_dataset ${clause}`,params)]);
  return res.json({rows,total:count[0].total,limit,offset});
 }catch(e:any){return res.status(503).json({error:'yad2_dataset_unavailable'});}
}
+params.length));};
   for(const f of ['market','city','neighborhood'])if(typeof q[f]==='string'&&q[f])add(f+'=?',q[f]);
   for(const [param,col,op] of [['minPrice','price','>='],['maxPrice','price','<='],['minRooms','rooms','>='],['maxRooms','rooms','<='],['minArea','area_sqm','>='],['maxArea','area_sqm','<=']]){
    if(q[param]!==undefined){const v=Number(q[param]);if(!Number.isFinite(v))return res.status(400).json({error:'invalid_filter'});add(col+op+'?',v);}
   }
   if(typeof q.search==='string')add("concat_ws(' ',address,city,neighborhood) ILIKE ?",'%'+q.search+'%');
   // Discovery cannot support activity or price-change claims.
   if(q.priceDrops==='true'||q.status)return res.status(400).json({error:'verified_inventory_filter_not_available_for_discovery'});
   const limit=Math.min(200,Math.max(1,Number(q.limit)||50)),offset=Math.max(0,Number(q.offset)||0);
   if(!Number.isInteger(limit)||!Number.isInteger(offset))return res.status(400).json({error:'invalid_pagination'});
   const clause='WHERE '+where.join(' AND ');
   const [rows,count]=await Promise.all([
    queryDatabase('SELECT *, NULL::text published_at, NULL::timestamptz first_seen_at, NULL::timestamptz last_seen_at, '+ "'awaiting_detail'::text status"+' FROM edge_yad2_discovery_references_v1 '+clause+' ORDER BY collected_at DESC,market,listing_id LIMIT  the live research feed must age out of the requested window.
  const where:string[]=["published_at ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND published_at >= to_char(current_date - 30, 'YYYY-MM-DD') AND published_at <= to_char(current_date, 'YYYY-MM-DD')", "EXISTS(SELECT 1 FROM yad2_crawl_scopes s WHERE s.enabled AND s.market=yad2_dataset.market AND s.config->'city_names' ? yad2_dataset.city)"];const params:any[]=[];
  const add=(expr:string,value:any)=>{params.push(value);where.push(expr.replace('?',`$${params.length}`));};
  for(const field of ['market','city','neighborhood','status'])if(typeof q[field]==='string')add(`${field}=?`,q[field]);
  for(const [param,col,op] of [['minPrice','price','>='],['maxPrice','price','<='],['minRooms','rooms','>='],['maxRooms','rooms','<='],['minArea','area_sqm','>='],['maxArea','area_sqm','<=']]) {
   if(q[param]!==undefined){const v=Number(q[param]);if(!Number.isFinite(v))return res.status(400).json({error:'invalid_filter'});add(`${col}${op}?`,v);}
  }
  if(typeof q.search==='string')add("concat_ws(' ',address,city,neighborhood,data->>'description') ILIKE ?",`%${q.search}%`);
  if(q.priceDrops==='true')where.push("EXISTS(SELECT 1 FROM yad2_listing_changes c WHERE c.market=yad2_dataset.market AND c.listing_id=yad2_dataset.listing_id AND c.event='price_drop')");
  const limit=Math.min(200,Math.max(1,Number(q.limit)||50));const offset=Math.max(0,Number(q.offset)||0);
  if(!Number.isInteger(limit)||!Number.isInteger(offset))return res.status(400).json({error:'invalid_pagination'});
  const clause=where.length?'WHERE '+where.join(' AND '):'';
  const [rows,count]=await Promise.all([queryDatabase(`SELECT * FROM yad2_dataset ${clause} ORDER BY last_seen_at DESC,market,listing_id LIMIT $${params.length+1} OFFSET $${params.length+2}`,[...params,limit,offset]),queryDatabase(`SELECT count(*)::int total FROM yad2_dataset ${clause}`,params)]);
  return res.json({rows,total:count[0].total,limit,offset});
 }catch(e:any){return res.status(503).json({error:'yad2_dataset_unavailable'});}
}
+(params.length+1)+' OFFSET  the live research feed must age out of the requested window.
  const where:string[]=["published_at ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND published_at >= to_char(current_date - 30, 'YYYY-MM-DD') AND published_at <= to_char(current_date, 'YYYY-MM-DD')", "EXISTS(SELECT 1 FROM yad2_crawl_scopes s WHERE s.enabled AND s.market=yad2_dataset.market AND s.config->'city_names' ? yad2_dataset.city)"];const params:any[]=[];
  const add=(expr:string,value:any)=>{params.push(value);where.push(expr.replace('?',`$${params.length}`));};
  for(const field of ['market','city','neighborhood','status'])if(typeof q[field]==='string')add(`${field}=?`,q[field]);
  for(const [param,col,op] of [['minPrice','price','>='],['maxPrice','price','<='],['minRooms','rooms','>='],['maxRooms','rooms','<='],['minArea','area_sqm','>='],['maxArea','area_sqm','<=']]) {
   if(q[param]!==undefined){const v=Number(q[param]);if(!Number.isFinite(v))return res.status(400).json({error:'invalid_filter'});add(`${col}${op}?`,v);}
  }
  if(typeof q.search==='string')add("concat_ws(' ',address,city,neighborhood,data->>'description') ILIKE ?",`%${q.search}%`);
  if(q.priceDrops==='true')where.push("EXISTS(SELECT 1 FROM yad2_listing_changes c WHERE c.market=yad2_dataset.market AND c.listing_id=yad2_dataset.listing_id AND c.event='price_drop')");
  const limit=Math.min(200,Math.max(1,Number(q.limit)||50));const offset=Math.max(0,Number(q.offset)||0);
  if(!Number.isInteger(limit)||!Number.isInteger(offset))return res.status(400).json({error:'invalid_pagination'});
  const clause=where.length?'WHERE '+where.join(' AND '):'';
  const [rows,count]=await Promise.all([queryDatabase(`SELECT * FROM yad2_dataset ${clause} ORDER BY last_seen_at DESC,market,listing_id LIMIT $${params.length+1} OFFSET $${params.length+2}`,[...params,limit,offset]),queryDatabase(`SELECT count(*)::int total FROM yad2_dataset ${clause}`,params)]);
  return res.json({rows,total:count[0].total,limit,offset});
 }catch(e:any){return res.status(503).json({error:'yad2_dataset_unavailable'});}
}
+(params.length+2),[...params,limit,offset]),
    queryDatabase('SELECT count(*)::int total FROM edge_yad2_discovery_references_v1 '+clause,params)
   ]);
   return res.json({rows,total:count[0].total,limit,offset,view:'discovery',coverage:'not_verified_active_inventory'});
  }
  // Keep history, but the live research feed must age out of the requested window.
  const where:string[]=["published_at ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND published_at >= to_char(current_date - 30, 'YYYY-MM-DD') AND published_at <= to_char(current_date, 'YYYY-MM-DD')", "EXISTS(SELECT 1 FROM yad2_crawl_scopes s WHERE s.enabled AND s.market=yad2_dataset.market AND s.config->'city_names' ? yad2_dataset.city)"];const params:any[]=[];
  const add=(expr:string,value:any)=>{params.push(value);where.push(expr.replace('?',`$${params.length}`));};
  for(const field of ['market','city','neighborhood','status'])if(typeof q[field]==='string')add(`${field}=?`,q[field]);
  for(const [param,col,op] of [['minPrice','price','>='],['maxPrice','price','<='],['minRooms','rooms','>='],['maxRooms','rooms','<='],['minArea','area_sqm','>='],['maxArea','area_sqm','<=']]) {
   if(q[param]!==undefined){const v=Number(q[param]);if(!Number.isFinite(v))return res.status(400).json({error:'invalid_filter'});add(`${col}${op}?`,v);}
  }
  if(typeof q.search==='string')add("concat_ws(' ',address,city,neighborhood,data->>'description') ILIKE ?",`%${q.search}%`);
  if(q.priceDrops==='true')where.push("EXISTS(SELECT 1 FROM yad2_listing_changes c WHERE c.market=yad2_dataset.market AND c.listing_id=yad2_dataset.listing_id AND c.event='price_drop')");
  const limit=Math.min(200,Math.max(1,Number(q.limit)||50));const offset=Math.max(0,Number(q.offset)||0);
  if(!Number.isInteger(limit)||!Number.isInteger(offset))return res.status(400).json({error:'invalid_pagination'});
  const clause=where.length?'WHERE '+where.join(' AND '):'';
  const [rows,count]=await Promise.all([queryDatabase(`SELECT * FROM yad2_dataset ${clause} ORDER BY last_seen_at DESC,market,listing_id LIMIT $${params.length+1} OFFSET $${params.length+2}`,[...params,limit,offset]),queryDatabase(`SELECT count(*)::int total FROM yad2_dataset ${clause}`,params)]);
  return res.json({rows,total:count[0].total,limit,offset});
 }catch(e:any){return res.status(503).json({error:'yad2_dataset_unavailable'});}
}

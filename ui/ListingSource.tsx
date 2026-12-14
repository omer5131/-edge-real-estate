import {ExternalLink} from 'lucide-react';
import './listing-source.css';
// A clickable reference is not evidence that a listing is still active.
export function getListingSource(raw:unknown,sourceId?:string){
 if(typeof raw!=='string'||!raw.trim())return {url:null,kind:'missing',name:sourceId||'מקור לא ידוע'};
 try{
  const u=new URL(raw);
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password)return {url:null,kind:'missing',name:sourceId||'מקור לא ידוע'};
  const isYad2=['www.yad2.co.il','yad2.co.il'].includes(u.hostname.toLowerCase());
  const kind=isYad2?(/^\/realestate\/item\/(?:[\w-]+\/)?[\w-]+\/?$/.test(u.pathname)?'item':'search'):'reference';
  return {url:u.href,kind,name:isYad2?'יד2':u.hostname.replace(/^www\./,'')};
 }catch{return {url:null,kind:'missing',name:sourceId||'מקור לא ידוע'};}
}
export default function ListingSource({url,sourceId}:{url?:unknown;sourceId?:string}){
 const ref=getListingSource(url,sourceId);
 if(!ref.url)return <small className="listing-source missing" title="אין קישור שנשמר מהמקור">מקור חסר</small>;
 return <span className="listing-source" onClick={e=>e.stopPropagation()}><a href={ref.url} target="_blank" rel="noopener noreferrer" title={ref.url}>{ref.name} · {ref.kind==='item'?'מודעה מקורית':ref.kind==='search'?'דף חיפוש':'קישור מקור'} <ExternalLink size={12}/></a>{ref.kind==='search'&&<small className="missing">קישור ישיר חסר</small>}</span>;
}

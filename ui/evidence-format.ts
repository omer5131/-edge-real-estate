// Display adapter only: preserve each server benchmark's sign convention.
export function benchmarkGap(value:unknown,positiveMeansBelow:boolean){
 if(value==null||value==='')return 'לא ידוע';
 const n=Number(value);if(!Number.isFinite(n))return 'לא ידוע';
 if(Math.abs(n)<.05)return 'בסביבת המדד';
 return `${Math.abs(n).toFixed(1)}% ${((n>0)===positiveMeansBelow)?'מתחת':'מעל'} למדד`;
}

// Evidence display adapters. Never interpret an asking price as a closed sale,
// infer a current rent contract, or coerce an absent/invalid amount to zero.
function amount(v:unknown):number|null {
 if(v==null||v===''||typeof v==='boolean')return null;
 const n=Number(v);return Number.isFinite(n)&&n>0?n:null;
}
export function evidenceRentRows(f:any){
 const examples=Array.isArray(f?.examples)?f.examples:[];
 const candidates=[f,...examples].filter(x=>x&&typeof x==='object');
 return candidates.flatMap((x:any)=>{
  const asking=amount(x.asking_rent_nis_monthly??x.asking_rent_nis);
  const reported=amount(x.reported_rent_nis_monthly);
  const value=asking??reported;
  if(value==null)return [];
  return [{amount:value,kind:asking!=null?'asking':'seller_reported',address:x.address??x.reported_address??f.reported_address??null,
   area:x.area_sqm??null,rooms:x.rooms??null,date:x.published_date??x.updated_date??null,availableFrom:x.available_from??null}];
 });
}
export function evidenceSalePrice(x:any,sourceType:string){
 const isAsking=['newer_stock_asking','market_asking_summary','alternate_listing_price'].includes(sourceType);
 const isClosed=['reported_neighborhood_sales','new_build_closed_sale','reported_building_transaction','archive_parcel_transaction'].includes(sourceType);
 // Legacy price_nis is ambiguous absent an explicit source type.
 const price=isAsking?amount(x?.asking_price_nis??x?.price_nis):isClosed?amount(x?.amount_nis??x?.price_nis):null;
 return {price,kind:isAsking?'asking':isClosed?'closed_reported':'unknown'};
}

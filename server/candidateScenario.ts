import {calculateDeal,type DealAssumptions} from './dealEngine.js';
export const candidateScenarioVersion='candidate-scenario-v1/deal-engine-v2';
export type CandidateInputs={price:number;equityPct:number;interestPct:number;loanYears:number;monthlyRent:number;vacancyPct:number;annualOperating:number;purchaseTax:number;otherCosts:number;renovation:number;exitYears:number;appreciationPct:number;saleCostPct:number;saleTax:number};
const bounds:Record<keyof CandidateInputs,[number,number]>={price:[100000,50000000],equityPct:[1,100],interestPct:[0,25],loanYears:[1,40],monthlyRent:[0,100000],vacancyPct:[0,100],annualOperating:[0,1000000],purchaseTax:[0,10000000],otherCosts:[0,10000000],renovation:[0,10000000],exitYears:[1,30],appreciationPct:[-30,30],saleCostPct:[0,30],saleTax:[0,10000000]};
export function candidateScenarios(raw:Record<string,unknown>){
 const v={} as CandidateInputs;
 for(const key of Object.keys(bounds) as (keyof CandidateInputs)[]){
  const x=raw[key],n=Number(x),[lo,hi]=bounds[key];
  if(x==null||x===''||!['number','string'].includes(typeof x)||!Number.isFinite(n)||n<lo||n>hi)throw Error('invalid_input:'+key);
  v[key]=n;
 }
 if(!Number.isInteger(v.exitYears)||!Number.isInteger(v.loanYears))throw Error('invalid_input:years');
 const base:DealAssumptions={purchasePriceNis:v.price,purchaseTaxNis:v.purchaseTax,otherAcquisitionNis:v.otherCosts,renovationNis:v.renovation,loanAmountNis:v.price*(1-v.equityPct/100),annualInterestRatePct:v.interestPct,loanTermYears:v.loanYears,expectedMonthlyRentNis:v.monthlyRent,vacancyPct:v.vacancyPct,annualOtherOperatingNis:v.annualOperating,exitYears:v.exitYears,annualAppreciationPct:v.appreciationPct,saleCostsPct:v.saleCostPct,saleTaxNis:v.saleTax};
 const rows=[
 {name:'stress',assumptions:{...base,annualInterestRatePct:v.interestPct+1.5,expectedMonthlyRentNis:v.monthlyRent*.9,vacancyPct:Math.min(100,v.vacancyPct+5),annualAppreciationPct:v.appreciationPct-3,renovationNis:v.renovation*1.2}},
 {name:'base',assumptions:base},
 {name:'upside',assumptions:{...base,annualInterestRatePct:Math.max(0,v.interestPct-1),expectedMonthlyRentNis:v.monthlyRent*1.05,annualAppreciationPct:v.appreciationPct+2}}
 ];
 return {modelVersion:candidateScenarioVersion,scenarios:rows.map(r=>{const o=calculateDeal(r.assumptions,{skipTargetSolver:true});return {...r,outputs:{...o,maxPurchasePriceForTargetReturnNis:null}}})};
}

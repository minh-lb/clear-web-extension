import {canonicalHost,type SourceId} from './contracts';
export type CosmeticRule={domains:string[];excludedDomains:string[];selector:string;exception:boolean};
import { safeSelector, buildCss } from './selector-css';
import type {GuardMask} from './cosmetic-guards';
export {safeSelector,buildCss} from './selector-css';
const MAX_SOURCE_RULES=500000;
const within=(host:string,suffix:string)=>host===suffix||host.endsWith('.'+suffix);
type SelectorPolicy={selectors:string[];partial:boolean};
type Bucket={generic:CosmeticRule[];indexed:Map<string,CosmeticRule[]>;partial:boolean};
function validDomains(value:unknown):value is string[]{
 if(!Array.isArray(value)||value.length>500)return false;
 // Source scopes use the compiler's DNS syntax, not the stricter user-site policy.
 return value.every(v=>typeof v==='string'&&v.length<=253&&v.includes('.')&&v.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)));
}
function readRule(value:unknown):CosmeticRule|undefined{
 if(!value||typeof value!=='object')return;
 const r=value as Partial<CosmeticRule>;
 if(!safeSelector(r.selector)||!validDomains(r.domains)||!validDomains(r.excludedDomains)||typeof r.exception!=='boolean')return;
 return {selector:r.selector,domains:r.domains,excludedDomains:r.excludedDomains,exception:r.exception};
}
export class CosmeticIndex{
 private buckets=new Map<SourceId,Bucket>();
 private cache=new Map<string,SelectorPolicy>();
 constructor(data:Record<SourceId,unknown>){
   for(const [id,list] of Object.entries(data) as [SourceId,unknown][]){
     const bucket:Bucket={generic:[],indexed:new Map(),partial:false};this.buckets.set(id,bucket);
     if(!Array.isArray(list)||list.length>MAX_SOURCE_RULES){bucket.partial=true;continue;}
     for(const raw of list){
       const r=readRule(raw);
       // Unknown exception may affect an otherwise active hide. Suppress this entire
       // source's CSS rather than silently ignoring it.
       if(!r){bucket.partial=true;bucket.generic=[];bucket.indexed.clear();break;}
       if(!r.domains.length)bucket.generic.push(r);
       for(const domain of r.domains){
         const group=bucket.indexed.get(domain)??[];group.push(r);bucket.indexed.set(domain,group);
       }
     }
   }
 }
 forDocument(hostname:string,enabled:readonly SourceId[],revision:number,mask:GuardMask={generic:false,specific:false}):SelectorPolicy{
   const host=canonicalHost(hostname);
   const key=JSON.stringify([revision,host,[...enabled].sort(),mask.generic,mask.specific]);
   const cached=this.cache.get(key);if(cached){this.cache.delete(key);this.cache.set(key,cached);return cached;}
   const hide=new Set<string>(),specific=new Set<string>(),except=new Set<string>();let partial=false;
   const labels=host.split('.');
   for(const id of enabled){
     const bucket=this.buckets.get(id);
     if(!bucket||bucket.partial){partial=true;continue;}
     const rules=new Set(bucket.generic);
     for(let i=0;i<labels.length;i++)for(const rule of bucket.indexed.get(labels.slice(i).join('.'))??[])rules.add(rule);
     for(const rule of rules){
       if(rule.excludedDomains.some(domain=>within(host,domain)))continue;
       if(!rule.exception&&(rule.domains.length?mask.specific:mask.generic))continue;
       if(rule.exception)except.add(rule.selector);
       else{hide.add(rule.selector);if(rule.domains.length)specific.add(rule.selector);}
     }
   }
   // If any enabled source is untrusted, an exception may be missing across sources.
   const selectors=partial?[]:[...hide].filter(s=>!except.has(s)).sort((a,b)=>Number(specific.has(b))-Number(specific.has(a))||(a<b?-1:a>b?1:0));
   const rendered=buildCss(selectors,()=>true);
   const result={selectors:selectors.slice(0,rendered.count),partial:partial||rendered.partial};
   this.cache.set(key,result);if(this.cache.size>100)this.cache.delete(this.cache.keys().next().value!);
   return result;
 }
 clearCache(){this.cache.clear();}
}

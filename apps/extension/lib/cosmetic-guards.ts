import type {SourceId} from './contracts';
import {networkDocumentUrl} from './document-exemptions';
export type GuardMask={generic:boolean;specific:boolean};
type Guard={kind:'all'|'generic'|'specific';match:'suffix'|'prefix'|'substring';values:string[]};
function guard(value:unknown):Guard{
 if(!value||typeof value!=='object')throw Error('invalid_cosmetic_guard');
 const g=value as Guard;
 if(!['all','generic','specific'].includes(g.kind)||!['suffix','prefix','substring'].includes(g.match)||!Array.isArray(g.values)||!g.values.length||g.values.length>500||!g.values.every(v=>typeof v==='string'&&v.length>0&&v.length<=253&&(g.match==='substring'?/^:\/\/[a-z0-9:/.-]+$/.test(v):/^[a-z0-9.-]+$/.test(v))))throw Error('invalid_cosmetic_guard');
 return g;
}
export class CosmeticGuards{
 private bySource=new Map<SourceId,Guard[]>();
 constructor(data:Record<SourceId,unknown>){
   for(const [id,list] of Object.entries(data) as [SourceId,unknown][]){
     if(!Array.isArray(list)||list.length>500000)throw Error('invalid_cosmetic_guard_index');
     this.bySource.set(id,list.map(guard));
   }
 }
 mask(url:URL,sources:readonly SourceId[]):GuardMask{
   const out={generic:false,specific:false};
   const hostname=url.hostname.toLowerCase(),href=networkDocumentUrl(url).toLowerCase(),labels=hostname.split('.');
   const suffixes=labels.map((_,i)=>labels.slice(i).join('.'));
   for(const source of sources)for(const g of this.bySource.get(source)??[]){
     if(!g.values.some(v=>g.match==='substring'?href.includes(v):g.match==='prefix'?suffixes.some(s=>s.startsWith(v)):suffixes.includes(v)))continue;
     if(g.kind!=='specific')out.generic=true;
     if(g.kind!=='generic')out.specific=true;
   }
   return out;
 }
}

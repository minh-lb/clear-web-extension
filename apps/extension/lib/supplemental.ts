import {canonicalHost,RESOURCE_TYPES,PRIORITY} from './contracts';
import type {Rule} from './dnr';
export const SUPPLEMENTAL_URL='https://raw.githubusercontent.com/minh-lb/clear-web-extension/filter-data/filters/supplemental-fixture.txt';
export const MAX_REMOTE_BYTES=1024*1024,MAX_REMOTE_RULES=1000;
export type RemoteRule={id:number;hostname:string;action:'block'|'allow';resourceTypes:string[]};
export type Download={rules:RemoteRule[];sha256:string;lastSuccessAt:string};
export type Supplemental={enabled:boolean;status:'not-downloaded'|'ready'|'stale'|'error';rules:RemoteRule[];sha256:string|null;lastSuccessAt:string|null};
export const defaultSupplemental=():Supplemental=>({enabled:false,status:'not-downloaded',rules:[],sha256:null,lastSuccessAt:null});
function validTypes(types:unknown):types is string[]{
 return Array.isArray(types)&&types.length>0&&types.length<=RESOURCE_TYPES.length&&new Set(types).size===types.length&&types.every(t=>RESOURCE_TYPES.some(x=>t===x));
}
export function compileSupplemental(text:string):RemoteRule[]{
 if(new TextEncoder().encode(text).length>MAX_REMOTE_BYTES)throw Error('source_size');
 const distinct=new Map<string,Omit<RemoteRule,'id'>>();
 const lines=text.split(/\r?\n/);if(lines.length>10000)throw Error('source_line_count');
 for(const line of lines){
   const value=line.trim();
   if(!value||value.startsWith('!')&&!value.startsWith('!#')||/^\[Adblock Plus [0-9.]+\]$/.test(value))continue;
   if(value.length>32768)throw Error('source_line_size');
   const match=/^(@@)?\|\|([^\^]+)\^(?:\$([a-z_,]+))?$/.exec(value);
   if(!match)throw Error('unsupported_source_rule');
   const types=match[3]?match[3].split(','):[...RESOURCE_TYPES];
   if(!validTypes(types))throw Error('unsupported_source_types');
   const rule={hostname:canonicalHost(match[2]!),action:match[1]?'allow' as const:'block' as const,resourceTypes:types.sort()};
   distinct.set(JSON.stringify(rule),rule);
   if(distinct.size>MAX_REMOTE_RULES)throw Error('source_rule_budget');
 }
 if(!distinct.size)throw Error('empty_source');
 return [...distinct.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,rule],i)=>({...rule,id:10000+i}));
}
export async function downloadSupplemental(fetcher:typeof fetch=fetch):Promise<Download>{
 const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),30_000);
 try{
   const response=await fetcher(SUPPLEMENTAL_URL,{redirect:'error',credentials:'omit',cache:'no-store',signal:abort.signal,referrerPolicy:'no-referrer'});
   if(!response.ok||response.redirected||response.url!==SUPPLEMENTAL_URL||!/^text\/plain(?:\s*;|$)/i.test(response.headers.get('content-type')??''))throw Error('source_response');
   const size=response.headers.get('content-length');if(size!==null&&(!/^\d+$/.test(size)||Number(size)>MAX_REMOTE_BYTES))throw Error('source_size');
   if(!response.body)throw Error('source_body');
   const reader=response.body.getReader(),chunks:Uint8Array[]=[];let bytes=0;
   try{
     while(true){const result=await reader.read();if(result.done)break;bytes+=result.value.length;if(bytes>MAX_REMOTE_BYTES){await reader.cancel();throw Error('source_size');}chunks.push(result.value);}
   }finally{reader.releaseLock();}
   const data=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.length;}
   const rules=compileSupplemental(new TextDecoder('utf-8',{fatal:true}).decode(data));
   const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
   return{rules,sha256,lastSuccessAt:new Date().toISOString()};
 }finally{clearTimeout(timeout);}
}
export function readSupplemental(raw:unknown):Supplemental{
 if(raw===undefined)return defaultSupplemental();
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('invalid_supplemental');
 const x=raw as Supplemental;
 if(typeof x.enabled!=='boolean'||!['not-downloaded','ready','stale','error'].includes(x.status)||!Array.isArray(x.rules)||x.rules.length>MAX_REMOTE_RULES)throw Error('invalid_supplemental');
 if(x.rules.length>0&&((x.status!=='ready'&&x.status!=='stale')||typeof x.sha256!=='string'||!/^([a-f0-9]{64})$/.test(x.sha256)||typeof x.lastSuccessAt!=='string'||!Number.isFinite(Date.parse(x.lastSuccessAt))))throw Error('invalid_supplemental');
 if(x.rules.length===0&&(x.sha256!==null||x.lastSuccessAt!==null||x.status==='ready'||x.status==='stale'))throw Error('invalid_supplemental');
 const ids=new Set<number>();
 const rules=x.rules.map(rule=>{
   if(!rule||typeof rule!=='object'||!Number.isSafeInteger(rule.id)||rule.id<10000||rule.id>=10000+MAX_REMOTE_RULES||ids.has(rule.id)||typeof rule.hostname!=='string'||canonicalHost(rule.hostname)!==rule.hostname||!['allow','block'].includes(rule.action)||!validTypes(rule.resourceTypes))throw Error('invalid_supplemental_rule');
   ids.add(rule.id);return {id:rule.id,hostname:rule.hostname,action:rule.action,resourceTypes:rule.resourceTypes.slice().sort()};
 });
 return {enabled:x.enabled,status:x.status,rules,sha256:x.sha256,lastSuccessAt:x.lastSuccessAt};
}
export function remoteDnr(rule:RemoteRule):Rule{
 return {id:rule.id,priority:rule.action==='allow'?PRIORITY.allow:PRIORITY.block,action:{type:rule.action as Rule['action']['type']},condition:{urlFilter:'||'+rule.hostname+'^',resourceTypes:rule.resourceTypes as chrome.declarativeNetRequest.ResourceType[]}};
}

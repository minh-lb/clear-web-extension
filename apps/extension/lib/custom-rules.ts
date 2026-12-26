import {canonicalHost,RESOURCE_TYPES,PRIORITY} from './contracts';
import {safeSelector} from './selector-css';
import type {Rule} from './dnr';
export type NetworkDraft={kind:'network';action:'block'|'allow';pattern:string;resourceTypes:string[];initiator:string|null;confirmGlobal:boolean};
export type CosmeticDraft={kind:'cosmetic';hostname:string;selector:string};
export type CustomDraft=NetworkDraft|CosmeticDraft;
export type CustomRule=CustomDraft&{id:number};
function record(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('invalid_custom_rule');
 return value as Record<string,unknown>;
}
function keys(o:Record<string,unknown>,allowed:string[]){
 if(Object.keys(o).some(k=>!allowed.includes(k)))throw Error('invalid_custom_rule');
}
export function validateCustomDraft(value:unknown):CustomDraft{
 const d=record(value);
 if(d.kind==='cosmetic'){
   keys(d,['kind','hostname','selector']);
   if(typeof d.hostname!=='string'||!safeSelector(d.selector))throw Error('invalid_custom_cosmetic');
   return {kind:'cosmetic',hostname:canonicalHost(d.hostname),selector:d.selector};
 }
 if(d.kind!=='network')throw Error('invalid_custom_kind');
 keys(d,['kind','pattern','action','resourceTypes','initiator','confirmGlobal']);
 if((d.action!=='allow'&&d.action!=='block')||typeof d.pattern!=='string'||d.pattern.length>2048||typeof d.confirmGlobal!=='boolean')throw Error('invalid_custom_network');
 const anchored=/^\|\|([^\^]+)\^$/.exec(d.pattern);
 let pattern:string;
 if(anchored)pattern='||'+canonicalHost(anchored[1]!)+'^';
 else if(/^\|https?:\/\/.+\|$/.test(d.pattern)){
   const raw=d.pattern.slice(1,-1);
   if(/[|*^\\\s]/.test(raw))throw Error('invalid_exact_url');
   const u=new URL(raw);
   if(u.username||u.password||u.hash||!['http:','https:'].includes(u.protocol))throw Error('invalid_exact_url');
   canonicalHost(u.hostname);
   pattern='|'+u.href+'|';
 }else throw Error('unsupported_pattern');
 if(!Array.isArray(d.resourceTypes)||!d.resourceTypes.length||d.resourceTypes.length>RESOURCE_TYPES.length||!d.resourceTypes.every(t=>RESOURCE_TYPES.some(x=>x===t))||new Set(d.resourceTypes).size!==d.resourceTypes.length)throw Error('invalid_resource_types');
 const initiator=d.initiator===null?null:typeof d.initiator==='string'?canonicalHost(d.initiator):undefined;
 if(initiator===undefined||(initiator===null&&!d.confirmGlobal))throw Error('scope_confirmation_required');
 return {kind:'network',pattern,action:d.action,resourceTypes:[...d.resourceTypes].sort(),initiator,confirmGlobal:d.confirmGlobal};
}
export function readCustomRules(value:unknown):CustomRule[]{
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>500)throw Error('invalid_custom_rules');
 const ids=new Set<number>();
 return value.map(x=>{
   const o=record(x),{id,...draft}=o;
   if(typeof id!=='number'||!Number.isSafeInteger(id)||id<2000||id>2999||ids.has(id))throw Error('invalid_custom_id');
   ids.add(id);return {...validateCustomDraft(draft),id};
 });
}
export function toNetworkRule(rule:CustomRule):Rule{
 if(rule.kind!=='network')throw Error('not_network_rule');
 return {id:rule.id,priority:rule.action==='allow'?PRIORITY.customAllow:PRIORITY.customBlock,
   action:{type:rule.action as Rule['action']['type']},
   condition:{urlFilter:rule.pattern,...(!rule.pattern.startsWith('||')?{isUrlFilterCaseSensitive:true}:{}),resourceTypes:rule.resourceTypes as chrome.declarativeNetRequest.ResourceType[],...(rule.initiator?{initiatorDomains:[rule.initiator]}:{})}};
}
export function selectorsForHost(rules:readonly CustomRule[],hostname:string):string[]{
 return rules.flatMap(r=>r.kind==='cosmetic'&&r.hostname===hostname?[r.selector]:[]);
}

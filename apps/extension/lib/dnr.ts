import { PRIORITY, RESOURCE_TYPES, siteRegex, type SettingsV1 } from './contracts';
import {remoteDnr,MAX_REMOTE_RULES} from './supplemental';
import {toNetworkRule} from './custom-rules';
export type Rule=chrome.declarativeNetRequest.Rule;
type Resource=chrome.declarativeNetRequest.ResourceType;
type Action=chrome.declarativeNetRequest.RuleActionType;
import {STATIC_GROUPS,STATIC_IDS,STATIC_COUNTS,OPTIONAL_IDS} from './static-groups';
export class StaticUpdateError extends Error {}
export type DnrSnapshot={controls:Rule[];enabledRulesets:string[]};
export interface DnrPort{
 getDynamicRules():Promise<Rule[]>;
 getEnabledRulesets():Promise<string[]>;
 getAvailableStaticRuleCount():Promise<number>;
 isRegexSupported(regex:string):Promise<boolean>;
 updateDynamicRules(change:{removeRuleIds:number[];addRules:Rule[]}):Promise<void>;
 updateEnabledRulesets(change:{disableRulesetIds:string[];enableRulesetIds:string[]}):Promise<void>;
}
const owned=(id:number)=>id===1||(id>=1000&&id<=2999)||(id>=10000&&id<10000+MAX_REMOTE_RULES);
const sortRules=(r:Rule[])=>r.sort((a,b)=>a.id-b.id);
function canonical(value:unknown):unknown{
 if(Array.isArray(value))return value.map(canonical).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key,val])=>!(key==='isUrlFilterCaseSensitive'&&val===false)).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)]));
 return value;
}
export const fingerprint=(state:DnrSnapshot)=>JSON.stringify(canonical(state));
export function desiredDnr(s:SettingsV1,optional:readonly string[]=OPTIONAL_IDS):DnrSnapshot{
 const controls:Rule[]=s.sites.map(site=>({
   id:site.siteRuleId,priority:PRIORITY.site,action:{type:'allowAllRequests' as Action},
   condition:{...(site.includeSubdomains?{requestDomains:[site.hostname]}:{regexFilter:siteRegex(site.hostname)}),resourceTypes:['main_frame' as Resource]}
 }));
 controls.push(...s.customRules.filter(rule=>rule.kind==='network').map(toNetworkRule));
 if(s.supplemental.enabled)controls.push(...s.supplemental.rules.map(remoteDnr));
 if(s.protectionMode==='paused')controls.push({id:1,priority:PRIORITY.pause,action:{type:'allow' as Action},condition:{resourceTypes:['main_frame',...RESOURCE_TYPES] as Resource[]}});
 return{controls:sortRules(controls),enabledRulesets:STATIC_GROUPS.filter(group=>s.sources.some(source=>source.id===group.source&&source.enabled)&&(group.core||optional.includes(group.id))).map(group=>group.id).sort()};
}
export async function snapshotDnr(port:DnrPort):Promise<DnrSnapshot>{
 const [rules,enabled]=await Promise.all([port.getDynamicRules(),port.getEnabledRulesets()]);
 return {controls:sortRules(rules.filter(r=>owned(r.id))),enabledRulesets:enabled.filter(id=>STATIC_IDS.includes(id)).sort()};
}
export async function applyDnr(port:DnrPort,desired:DnrSnapshot):Promise<void>{
 const before=await snapshotDnr(port);
 const oldById=new Map(before.controls.map(rule=>[rule.id,JSON.stringify(canonical(rule))]));
 const newById=new Map(desired.controls.map(rule=>[rule.id,JSON.stringify(canonical(rule))]));
 const removeRuleIds=before.controls.filter(rule=>newById.get(rule.id)!==oldById.get(rule.id)).map(rule=>rule.id);
 const addRules=desired.controls.filter(rule=>newById.get(rule.id)!==oldById.get(rule.id));
 for(const rule of addRules)if(rule.condition.regexFilter&&!(await port.isRegexSupported(rule.condition.regexFilter)))throw new Error('regex_unsupported');
 const disableRulesetIds=before.enabledRulesets.filter(id=>!desired.enabledRulesets.includes(id));
 const enableRulesetIds=desired.enabledRulesets.filter(id=>!before.enabledRulesets.includes(id));
 const added=enableRulesetIds.reduce((n,id)=>n+(STATIC_COUNTS[id]??0),0);
 const removed=disableRulesetIds.reduce((n,id)=>n+(STATIC_COUNTS[id]??0),0);
 if(added>0&&added>removed+await port.getAvailableStaticRuleCount())throw new StaticUpdateError('static_quota_exceeded');
 // Install a new pause guard before changing static groups. Preserve other dynamic ownership.
 if(removeRuleIds.length||addRules.length)await port.updateDynamicRules({removeRuleIds,addRules});
 if(disableRulesetIds.length||enableRulesetIds.length){
   try{await port.updateEnabledRulesets({disableRulesetIds,enableRulesetIds});}
   catch{throw new StaticUpdateError('static_rules_rejected');}
 }
 if(fingerprint(await snapshotDnr(port))!==fingerprint(desired))throw new Error('dnr_readback_mismatch');
}

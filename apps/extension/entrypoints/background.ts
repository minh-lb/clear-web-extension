import { Coordinator, type StoragePort } from '../lib/coordinator';
import type { DnrPort } from '../lib/dnr';
import { authorize, canonicalHost, parseRequest, SOURCE_IDS, type SourceId, type Result, type SettingsV1 } from '../lib/contracts';
import { CosmeticIndex } from '../lib/cosmetics';
import {validateCustomDraft,selectorsForHost} from '../lib/custom-rules';
import {buildCss} from '../lib/selector-css';

export default defineBackground({
 type:'module',
 main(){
   const restored=browser.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
   const dnr:DnrPort={
     getDynamicRules:()=>chrome.declarativeNetRequest.getDynamicRules(),
     getEnabledRulesets:()=>chrome.declarativeNetRequest.getEnabledRulesets(),
     getAvailableStaticRuleCount:()=>chrome.declarativeNetRequest.getAvailableStaticRuleCount(),
     isRegexSupported:async regex=>(await chrome.declarativeNetRequest.isRegexSupported({regex})).isSupported,
     updateDynamicRules:change=>chrome.declarativeNetRequest.updateDynamicRules(change),
     updateEnabledRulesets:change=>chrome.declarativeNetRequest.updateEnabledRulesets(change)
   };
   const storage:StoragePort={
     async get(key){await restored;return (await chrome.storage.local.get(key))[key];},
     async set(values){await restored;await chrome.storage.local.set(values);},
     async remove(key){await restored;await chrome.storage.local.remove(key);}
   };
   const control=new Coordinator(dnr,storage);
   let cosmetics:Promise<CosmeticIndex>|undefined;
   function getCosmetics(){
     cosmetics??=Promise.all(SOURCE_IDS.map(async id=>{
       const response=await fetch(chrome.runtime.getURL('rules/'+id+'-cosmetics.json'));
       if(!response.ok)throw Error('fixture_unavailable');
       return [id,await response.json()] as const;
     })).then(pairs=>new CosmeticIndex(Object.fromEntries(pairs) as Record<SourceId,unknown>));
     return cosmetics;
   }
   const fail=(code:string):Result<never>=>({ok:false,error:{code,message:code,retryable:false}});
   async function tabUrl(id:number):Promise<URL|undefined>{
     try{const tab=await chrome.tabs.get(id);const u=new URL(tab.url??'');return /^https?:$/.test(u.protocol)?u:undefined;}catch{return undefined;}
   }
   async function tabHost(id:number):Promise<string|undefined>{
     try{const u=await tabUrl(id);return u?canonicalHost(u.hostname):undefined;}catch{return undefined;}
   }
   chrome.runtime.onMessage.addListener((raw,sender,respond)=>{
     void (async()=>{
       try{
         const r=parseRequest(raw);
         if(!authorize(r,sender,chrome.runtime.id))return fail('not_authorized');
         if(r.type==='GET_STATUS')return control.status(r.tabId===undefined?undefined:await tabHost(r.tabId));
         if(r.type==='GET_DIAGNOSTICS')return control.status();
         if(r.type==='VALIDATE_CUSTOM_RULE'){const valid=validateCustomDraft(r.draft);return {ok:true,revision:0,value:valid};}
         if(r.type==='GET_DOCUMENT_POLICY'){
           const id=sender.tab?.id;
           const current=id===undefined?undefined:await tabUrl(id);
           if(!current||current.origin!==new URL(sender.url!).origin)return fail('unsupported_document');
           const host=canonicalHost(current.hostname);
           const result=await control.status(host);
           if(!result.ok)return result;
           const v=result.value as {effectiveMode:string;settings:SettingsV1;actual:{enabledRulesets:string[]}};
           const enabledSourceIds=v.settings.sources.filter(source=>source.enabled&&v.actual.enabledRulesets.includes(source.id+'-core')).map(source=>source.id);
           const policy=v.effectiveMode==='enabled'?await (await getCosmetics()).forDocument(host,enabledSourceIds,result.revision):{selectors:[],partial:false};
           const selected=v.effectiveMode==='enabled'?[...new Set([...selectorsForHost(v.settings.customRules,host),...policy.selectors])]:[];
           const rendered=buildCss(selected,()=>true);
           return {ok:true,revision:result.revision,value:{revision:result.revision,effectiveMode:v.effectiveMode,enabledSourceIds,cosmeticSelectorGroups:selected.slice(0,rendered.count),partial:policy.partial||rendered.partial}};
         }
         if(r.type==='SET_SITE_ALLOWLIST'){
           const popup=new URL(sender.url!).pathname==='/popup.html';
           if(popup&&r.tabId===undefined)return fail('tab_required');
           if(r.tabId!==undefined&&await tabHost(r.tabId)!==canonicalHost(r.hostname))return fail('tab_origin_changed');
         }
         const result=await control.mutate(r);
         if(result.ok&&r.type!=='SET_LANGUAGE'){
           void cosmetics?.then(index=>index.clearCache()).catch(()=>undefined);
           try{const tabs=await chrome.tabs.query({});
           await Promise.allSettled(tabs.filter(tab=>tab.id!==undefined).map(tab=>chrome.tabs.sendMessage(tab.id!,{type:'POLICY_INVALIDATE',revision:result.revision})));}catch{/* Committed state remains authoritative; UI requires reload. */}
         }
         return result;
       }catch{return fail('invalid_request');}
     })().then(respond,()=>respond(fail('unexpected_error')));
     return true;
   });
   const initialize=()=>{void control.initialize().catch(()=>undefined);};
   chrome.runtime.onInstalled.addListener(initialize);
   chrome.runtime.onStartup.addListener(initialize);
   initialize();
 }
});

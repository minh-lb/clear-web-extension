import { Coordinator, type StoragePort } from '../lib/coordinator';
import type { DnrPort } from '../lib/dnr';
import { authorize, canonicalHost, parseRequest, SOURCE_IDS, type SourceId, type Result, type SettingsV1 } from '../lib/contracts';
import { CosmeticIndex } from '../lib/cosmetics';
import {DocumentExemptions} from '../lib/document-exemptions';
import {CosmeticGuards} from '../lib/cosmetic-guards';
import {validateCustomDraft,selectorsForHost} from '../lib/custom-rules';
import {buildCss} from '../lib/selector-css';
import {downloadSupplemental} from '../lib/supplemental';
import {advancedPolicy} from '../lib/advanced-policy';
import {PICKER_KEY,newPicker,readPicker,acceptPickerResult} from '../lib/picker-contract';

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
   let advancedWarningCount=0;
   async function statusWithDiagnostics(url?:URL){
     let host:string|undefined;
     try{if(url)host=canonicalHost(url.hostname);}catch{/* unsupported site */}
     const result=await control.status(host);
     if(!result.ok)return result;
     const v=result.value as {documentMode:string;settings:SettingsV1;actual:{enabledRulesets:string[]}};
     const active=v.settings.sources.filter(s=>s.enabled&&v.actual.enabledRulesets.includes(s.id+'-core')).map(s=>s.id);
     let sourceDocumentExempt=false;
     try{sourceDocumentExempt=!!url&&v.documentMode==='enabled'&&(await getDocumentExemptions()).matches(url,active);}
     catch{return {...result,value:{...v,effectiveMode:'partial',advancedWarningCount}};}
     return {...result,value:{...v,sourceDocumentExempt,advancedWarningCount}};
   }
   let cosmetics:Promise<CosmeticIndex>|undefined;
   function getCosmetics(){
     cosmetics??=Promise.all(SOURCE_IDS.map(async id=>{
       const response=await fetch(chrome.runtime.getURL('rules/'+id+'-cosmetics.json'));
       if(!response.ok)throw Error('fixture_unavailable');
       return [id,await response.json()] as const;
     })).then(pairs=>new CosmeticIndex(Object.fromEntries(pairs) as Record<SourceId,unknown>));
     return cosmetics;
   }
   let guards:Promise<CosmeticGuards>|undefined;
   function getCosmeticGuards(){
     guards??=Promise.all(SOURCE_IDS.map(async id=>{
       const response=await fetch(chrome.runtime.getURL('rules/'+id+'-cosmetic-guards.json'));
       if(!response.ok)throw Error('cosmetic_guard_data_unavailable');
       return [id,await response.json()] as const;
     })).then(pairs=>new CosmeticGuards(Object.fromEntries(pairs) as Record<SourceId,unknown>));
     return guards;
   }
   let documents:Promise<DocumentExemptions>|undefined;
   function getDocumentExemptions(){
     documents??=Promise.all(SOURCE_IDS.map(async id=>{
       const response=await fetch(chrome.runtime.getURL('rules/'+id+'-documents.json'));
       if(!response.ok)throw Error('document_exception_data_unavailable');
       return [id,await response.json()] as const;
     })).then(pairs=>new DocumentExemptions(Object.fromEntries(pairs) as Record<SourceId,unknown>));
     return documents;
   }
   const fail=(code:string):Result<never>=>({ok:false,error:{code,message:code,retryable:false}});
   async function tabUrl(id:number):Promise<URL|undefined>{
     try{const tab=await chrome.tabs.get(id);const u=new URL(tab.url??'');return /^https?:$/.test(u.protocol)?u:undefined;}catch{return undefined;}
   }
   async function tabHost(id:number):Promise<string|undefined>{
     try{const u=await tabUrl(id);return u?canonicalHost(u.hostname):undefined;}catch{return undefined;}
   }
   async function pickerState(){return readPicker((await chrome.storage.session.get(PICKER_KEY))[PICKER_KEY]);}
   async function clearPicker(tabId?:number){const existing=await pickerState();if(tabId===undefined||existing?.tabId===tabId){await chrome.storage.session.remove(PICKER_KEY);if(existing)void chrome.tabs.sendMessage(existing.tabId,{type:'CANCEL_PICKER'},{frameId:0}).catch(()=>undefined);}}
   chrome.tabs.onRemoved.addListener(id=>{void clearPicker(id).catch(()=>undefined);});
   chrome.tabs.onUpdated.addListener((id,info)=>{if(info.status==='loading')void clearPicker(id).catch(()=>undefined);});
   chrome.runtime.onMessage.addListener((raw,sender,respond)=>{
     void (async()=>{
       try{
         let r=parseRequest(raw);
         let pickerToClear:number|undefined;
         if(!authorize(r,sender,chrome.runtime.id))return fail('not_authorized');
         if(r.type==='GET_STATUS')return statusWithDiagnostics(r.tabId===undefined?undefined:await tabUrl(r.tabId));
         if(r.type==='GET_DIAGNOSTICS')return statusWithDiagnostics();
         if(r.type==='CLEAR_DIAGNOSTICS'){advancedWarningCount=0;return {ok:true,revision:0,value:null};}
         if(r.type==='ADVANCED_REPORT'){advancedWarningCount=Math.min(1000,advancedWarningCount+1);return {ok:true,revision:0,value:null};}
         if(r.type==='START_PICKER'){
           const current=await tabUrl(r.tabId);if(!current)return fail('unsupported_document');
           const host=canonicalHost(current.hostname);await clearPicker();
           const ticket=newPicker(r.tabId,current.origin,host,crypto.randomUUID());
           await chrome.storage.session.set({[PICKER_KEY]:ticket});
           try{const sent=await chrome.tabs.sendMessage(r.tabId,{type:'START_PICKER',token:ticket.token},{frameId:0});if(sent?.ok!==true)throw Error('picker_unavailable');}catch{await clearPicker(r.tabId);return fail('picker_unavailable');}
           return {ok:true,revision:0,value:ticket};
         }
         if(r.type==='GET_PICKER'){const ticket=await pickerState();return {ok:true,revision:0,value:ticket?.tabId===r.tabId&&ticket.origin===(await tabUrl(r.tabId))?.origin?ticket:null};}
         if(r.type==='CANCEL_PICKER'){await clearPicker(r.tabId);return {ok:true,revision:0,value:null};}
         if(r.type==='PICKER_RESULT'){const ticket=await pickerState(),tabId=sender.tab?.id;
           if(!ticket||tabId===undefined||ticket.tabId!==tabId||ticket.token!==r.token||ticket.origin!==new URL(sender.url!).origin||ticket.origin!==(await tabUrl(tabId))?.origin)return fail('picker_expired');
           if(r.selector===null){await chrome.storage.session.remove(PICKER_KEY);return {ok:true,revision:0,value:null};}
           const accepted=acceptPickerResult(ticket,r,tabId,ticket.origin);if(!accepted)return fail('picker_invalid');
           await chrome.storage.session.set({[PICKER_KEY]:accepted});return {ok:true,revision:0,value:null};
         }
         if(r.type==='CONFIRM_PICKER'){const ticket=await pickerState();
           if(!ticket?.candidate||ticket.tabId!==r.tabId||ticket.token!==r.token||ticket.origin!==(await tabUrl(r.tabId))?.origin)return fail('picker_expired');
           try{const current=await chrome.tabs.sendMessage(r.tabId,{type:'PICKER_VERIFY',token:r.token},{frameId:0});if(current?.ok!==true)return fail('picker_expired');}catch{return fail('picker_expired');}
           pickerToClear=r.tabId;r={type:'ADD_CUSTOM_RULE',draft:{kind:'cosmetic',hostname:ticket.hostname,selector:ticket.candidate.selector},requestId:r.requestId,expectedRevision:r.expectedRevision};
         }
         if(r.type==='VALIDATE_CUSTOM_RULE'){const valid=validateCustomDraft(r.draft);return {ok:true,revision:0,value:valid};}
         if(r.type==='GET_DOCUMENT_POLICY'){
           const id=sender.tab?.id;
           const current=id===undefined?undefined:await tabUrl(id);
           const documentUrl=new URL(sender.url!);
           if(!current||current.origin!==documentUrl.origin)return fail('unsupported_document');
           const host=canonicalHost(current.hostname);
           const result=await control.status(host);
           if(!result.ok)return result;
           const v=result.value as {documentMode:string;missingExpansion:string[];settings:SettingsV1;actual:{enabledRulesets:string[]}};
           const enabledSourceIds=v.settings.sources.filter(source=>source.enabled&&v.actual.enabledRulesets.includes(source.id+'-core')).map(source=>source.id);
           const sourceExempt=v.documentMode==='enabled'&&(await getDocumentExemptions()).matches(documentUrl,enabledSourceIds);
           const mask=v.documentMode==='enabled'&&!sourceExempt?(await getCosmeticGuards()).mask(documentUrl,enabledSourceIds):{generic:false,specific:false};
           const policy=v.documentMode==='enabled'&&!sourceExempt?await (await getCosmetics()).forDocument(host,enabledSourceIds,result.revision,mask):{selectors:[],partial:false};
           const selected=v.documentMode==='enabled'?[...new Set([...selectorsForHost(v.settings.customRules,host),...policy.selectors])]:[];
           const rendered=buildCss(selected,()=>true);
           return {ok:true,revision:result.revision,value:{revision:result.revision,effectiveMode:v.documentMode,enabledSourceIds,cosmeticSelectorGroups:selected.slice(0,rendered.count),partial:v.missingExpansion.length>0||policy.partial||rendered.partial,...advancedPolicy(host,v.settings.advancedFilteringEnabled,v.documentMode,sourceExempt?[]:enabledSourceIds)}};
         }
         if(r.type==='REFRESH_SUPPLEMENTAL'){
           const current=await control.status();if(!current.ok)return current;
           const settings=(current.value as {settings:SettingsV1}).settings;
           if(!settings.supplemental.enabled||settings.revision!==r.expectedRevision)return fail('opt_in_or_revision_required');
           try{const download=await downloadSupplemental();const changed=await control.mutate({type:'REPLACE_SUPPLEMENTAL',download,expectedRevision:r.expectedRevision,requestId:r.requestId});if(!changed.ok)await control.mutate({type:'SUPPLEMENTAL_ERROR',expectedRevision:r.expectedRevision,requestId:r.requestId+':error'});return changed;}
           catch{await control.mutate({type:'SUPPLEMENTAL_ERROR',expectedRevision:r.expectedRevision,requestId:r.requestId});return fail('source_update_failed');}
         }
         if(r.type==='SET_SITE_ALLOWLIST'){
           const popup=new URL(sender.url!).pathname==='/popup.html';
           if(popup&&r.tabId===undefined)return fail('tab_required');
           if(r.tabId!==undefined&&await tabHost(r.tabId)!==canonicalHost(r.hostname))return fail('tab_origin_changed');
         }
         const result=await control.mutate(r);
         if(result.ok&&pickerToClear!==undefined)await clearPicker(pickerToClear).catch(()=>undefined);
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

import { canonicalHost,isAllowed,type SettingsV1,type Language } from '../lib/contracts';
export type RuntimeStatus={
 settings:SettingsV1;actual:{controls:unknown[];enabledRulesets:string[]};matching:boolean;
 sourceDocumentExempt?:boolean;missingExpansion?:string[];documentMode?:'partial'|'paused'|'enabled';advancedWarningCount?:number;sourceMode:'synthetic-fixture'|'local-candidate';effectiveMode:'partial'|'paused'|'enabled';documentStatus:'reload-required';
};
export type TabSite={supported:true;host:string}|{supported:false;reason:'permission'|'scheme'|'host'};
export function locale(setting:Language,browserLocale:string):'en'|'vi'{
 return setting==='system'?(browserLocale.toLowerCase().split('-')[0]==='vi'?'vi':'en'):setting;
}
export function classifyTab(raw?:string):TabSite{
 if(!raw)return{supported:false,reason:'permission'};
 try{
   const url=new URL(raw);
   if(!['http:','https:'].includes(url.protocol)||url.hostname==='chromewebstore.google.com'||url.hostname==='chrome.google.com'&&url.pathname.startsWith('/webstore'))return{supported:false,reason:'scheme'};
   return{supported:true,host:canonicalHost(url.hostname)};
 }catch{return{supported:false,reason:'host'};}
}
export function siteScope(settings:SettingsV1,host:string){
 const exact=settings.sites.find(s=>s.hostname===host);
 const inherited=settings.sites.some(s=>s.includeSubdomains&&s.hostname!==host&&host.endsWith('.'+s.hostname));
 return{allowlisted:isAllowed(host,settings.sites),inherited,exact};
}
export function summary(status:RuntimeStatus,site:TabSite){
 const state=!status.matching||status.effectiveMode==='partial'?'partial':!site.supported?'unsupported':status.effectiveMode==='paused'?'paused':'active';
 return {state,activeSources:status.actual.enabledRulesets.filter(id=>id.endsWith('-core')).length,globalEnabled:status.settings.protectionMode==='enabled'};
}

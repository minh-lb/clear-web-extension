import {useEffect,useState,useRef} from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import {SOURCE_MODE,SOURCE_REGISTRY} from '../lib/static-groups';
import {canonicalHost,readSettings,type Request,type Language,type SourceId} from '../lib/contracts';
import {classifyTab,locale,siteScope,summary,type RuntimeStatus,type TabSite} from './model';
import {en,vi,type Key} from './messages';
import {CustomEditor} from './custom-editor';
import type {PickerTicket} from '../lib/picker-contract';
type Mutation=Extract<Request,{requestId:string}>;
type Payload=Mutation extends infer U?U extends Mutation?Omit<U,'requestId'|'expectedRevision'>:never:never;
function SymbolIcon(){return <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 2 21 6v6c0 5.5-8 9-9 10-1-.7-9-4.5-9-10V6l9-4Z" fill="currentColor" opacity=".2"/><path d="M12 2 21 6v6c0 5.5-8 9-9 10-1-.7-9-4.5-9-10V6l9-4Z" stroke="currentColor" stroke-width="1.7"/><path d="m7.5 12 3 3 6-6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>;}
function Card({children,id}:{children:ComponentChildren;id?:string}){return <section class="card" id={id}>{children}</section>;}
function Switch({label,checked,disabled,onChange}:{label:string;checked:boolean;disabled?:boolean;onChange:(checked:boolean)=>void}){
 return <label class="switch-row"><span>{label}</span><input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={e=>onChange(e.currentTarget.checked)}/></label>;
}
function validateStatus(value:unknown):RuntimeStatus{
 if(!value||typeof value!=='object')throw Error('invalid_status');
 const v=value as RuntimeStatus;
 if(!v.actual||!Array.isArray(v.actual.controls)||!Array.isArray(v.actual.enabledRulesets)||!v.actual.enabledRulesets.every(x=>typeof x==='string')||typeof v.matching!=='boolean'||v.sourceMode!==SOURCE_MODE||!['partial','paused','enabled'].includes(v.effectiveMode))throw Error('invalid_status');
 return {...v,settings:readSettings(v.settings)};
}
export function App({popup}:{popup:boolean}){
 const [status,setStatus]=useState<RuntimeStatus>();
 const [site,setSite]=useState<TabSite>({supported:false,reason:'permission'});
 const [tabId,setTabId]=useState<number>();
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState<Key>();
 const [reload,setReload]=useState(false);
 const [hostname,setHostname]=useState('');
 const [suffix,setSuffix]=useState(false);
 const [query,setQuery]=useState('');
 const [picker,setPicker]=useState<PickerTicket>();
 const inFlight=useRef(false);
 const lang=locale(status?.settings.language??'system',navigator.language);
 const text=(k:Key)=>lang==='vi'?vi[k]:en[k];
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 async function fetchStatus(id?:number){
   const result=await chrome.runtime.sendMessage({type:'GET_STATUS',...(id!==undefined?{tabId:id}:{})});
   if(result?.ok!==true)throw Error('recovery_required');
   const v=validateStatus(result.value);setStatus(v);return v;
 }
 async function load(){
   if(inFlight.current)return;inFlight.current=true;setBusy(true);setError(undefined);
   try{
     let id:number|undefined;
     if(popup){const [tab]=await chrome.tabs.query({active:true,currentWindow:true});id=tab?.id;setTabId(id);setSite(classifyTab(tab?.url));}
     await fetchStatus(id);
     if(popup&&id!==undefined){const r=await chrome.runtime.sendMessage({type:'GET_PICKER',tabId:id});if(r?.ok===true)setPicker(r.value??undefined);}
   }catch{setError('error');}
   finally{inFlight.current=false;setBusy(false);}
 }
 useEffect(()=>{void load();},[]);
 async function change(payload:Payload):Promise<boolean>{
   if(!status||inFlight.current)return false;
   inFlight.current=true;setBusy(true);setError(undefined);
   try{
     const request={...payload,requestId:crypto.randomUUID(),expectedRevision:status.settings.revision};
     const r=await chrome.runtime.sendMessage(request);
     if(r?.ok!==true){setError(r?.error?.code==='revision_conflict'?'revisionConflict':r?.error?.code==='static_quota_exceeded'?'quotaError':'sourceError');await fetchStatus(tabId);return false;}
     if(payload.type!=='SET_LANGUAGE')setReload(true);
     await fetchStatus(tabId);return true;
   }catch{setError('error');return false;}
   finally{inFlight.current=false;setBusy(false);}
 }
 const openOptions=(anchor?:string)=>{if(anchor)void chrome.tabs.create({url:chrome.runtime.getURL('options.html#'+anchor)});else void chrome.runtime.openOptionsPage();};
 async function pickerAction(type:'START_PICKER'|'GET_PICKER'|'CANCEL_PICKER'){if(tabId===undefined||inFlight.current)return;inFlight.current=true;setBusy(true);setError(undefined);try{const r=await chrome.runtime.sendMessage({type,tabId});if(r?.ok!==true)throw Error('picker');setPicker(r.value??undefined);}catch{setError('error');}finally{inFlight.current=false;setBusy(false);}}
 async function reloadTab(){if(tabId===undefined)return;try{await chrome.tabs.reload(tabId);setReload(false);}catch{setError('reloadError');}}
 const setting=status?.settings;
 const scope=setting&&site.supported?siteScope(setting,site.host):undefined;
 const result=status?summary(status,site):undefined;
 const disabled=busy||!status;
 const candidate=SOURCE_MODE==='local-candidate';
 const sourceName=(id:SourceId)=>candidate?({ads:'EasyList',privacy:'EasyPrivacy',vn:'ABPVN'}[id]):text(id);
 const global=setting?.protectionMode==='enabled';
 async function addSite(e:Event){
   e.preventDefault();
   let normalized:string;
   try{normalized=canonicalHost(hostname);}catch{setError('invalidHost');return;}
   if(await change({type:'SET_SITE_ALLOWLIST',hostname:normalized,value:true,includeSubdomains:suffix})){setHostname('');setSuffix(false);}
 }
 function exportDiagnostics(){
   if(!status)return;
   const data={schemaVersion:1,sourceMode:status.sourceMode,revision:status.settings.revision,matching:status.matching,missingExpansion:status.missingExpansion??[],enabledRulesets:status.actual.enabledRulesets,controlRuleCount:status.actual.controls.length,siteExceptionCount:status.settings.sites.length,customRuleCount:status.settings.customRules.length,supplementalRuleCount:status.settings.supplemental.rules.length,supplementalStatus:status.settings.supplemental.status};
   const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='clear-web-diagnostics.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <main class={popup?'popup-shell':'options-shell'}>
   <header class="header"><div class="brand"><span class="logo"><SymbolIcon/></span><div><h1>{text('title')}</h1><p>{text('subtitle')}</p></div></div>{popup&&<button class="secondary" onClick={()=>openOptions()}>{text('settings')}</button>}</header>
   <p class="dev-notice">{text(candidate?'candidateNotice':'development')}</p>
   {busy&&<p class="live" role="status">{text(status?'applying':'loading')}</p>}
   {error&&<div class="error" role="alert"><span>{text(error)}</span> <button onClick={()=>void load()} disabled={busy}>{text('retry')}</button></div>}
   {!status&&!busy&&!error&&<p class="live" role="status">{text('loading')}</p>}
   {status&&setting&&<>
     {popup?<Card>
       <div class="site-head"><span class="host" title={site.supported?site.host:undefined}>{site.supported?site.host:text(site.reason==='permission'?'permission':'unsupported')}</span><span class={'badge '+result?.state}>{text(result?.state==='partial'?(status.missingExpansion?.length&&status.documentMode!=='partial'?'coveragePartial':'partial'):result?.state==='unsupported'?'unsupported':scope?.allowlisted?'siteAllowed':result?.state==='paused'?'paused':status.sourceDocumentExempt?'sourceDocumentExempt':candidate?'candidateActive':'active')}</span></div>
       {site.supported&&scope?<><Switch label={text('site')} checked={!scope.allowlisted} disabled={disabled||scope.inherited} onChange={checked=>void change({type:'SET_SITE_ALLOWLIST',hostname:site.host,value:!checked,includeSubdomains:scope.exact?.includeSubdomains??false,tabId})}/>{scope.inherited&&<p class="muted">{text('inherited')}</p>}</>:<p class="muted">{text('unsupportedHost')}</p>}
       <button class="primary wide" disabled={disabled} onClick={()=>void change({type:'SET_GLOBAL_MODE',mode:global?'paused':'enabled'})}>{text(global?'pause':'resume')}</button>
       {status.sourceDocumentExempt&&<p class="muted">{text('sourceDocumentNote')}</p>}<p class="muted">{text('reloadNotice')}</p>{reload&&tabId!==undefined&&<button class="secondary wide" onClick={()=>void reloadTab()}>{text('reload')}</button>}
       {site.supported&&tabId!==undefined&&<><button class="secondary wide" disabled={disabled} onClick={()=>void pickerAction('START_PICKER')}>{text('pick')}</button>{picker&&<div class="preview"><p>{text('pickerHint')}</p>{picker.candidate?<><strong>{text('pickerSelected')}</strong><code>{picker.candidate.selector}</code><small>{picker.candidate.count}{picker.candidate.truncated?'+':''} {text('matches')}</small><button class="primary" disabled={disabled} onClick={async()=>{if(await change({type:'CONFIRM_PICKER',tabId,token:picker.token}))setPicker(undefined);}}>{text('pickerConfirm')}</button></>:<button class="secondary" disabled={disabled} onClick={()=>void pickerAction('GET_PICKER')}>{text('pickerRefresh')}</button>}<button class="secondary" disabled={disabled} onClick={()=>void pickerAction('CANCEL_PICKER')}>{text('pickerCancel')}</button></div>}</>}
     </Card>:<Card id="general"><h2>{text('general')}</h2>
       <Switch label={text('global')} checked={global} disabled={disabled} onChange={checked=>void change({type:'SET_GLOBAL_MODE',mode:checked?'enabled':'paused'})}/>
       <label class="field">{text('language')}<select aria-label={text('language')} disabled={disabled} value={setting.language} onChange={e=>void change({type:'SET_LANGUAGE',language:e.currentTarget.value as Language})}><option value="system">{text('system')}</option><option value="en">English</option><option value="vi">Tiếng Việt</option></select></label>
       <Switch label={text('advanced')} checked={setting.advancedFilteringEnabled} disabled={disabled} onChange={enabled=>void change({type:'SET_ADVANCED',enabled})}/><p class="muted">{text('advancedNote')}</p>
       <p class="muted">{text('theme')} · {text('reloadNotice')}</p>
     </Card>}
     {popup?<Card><h2>{text('sources')}</h2><div class="metric"><strong>{result?.activeSources??0}/3</strong><span>{text(candidate?'candidateSources':'activeSources')}</span></div><p class="muted">{text('version')}: {candidate?'Pinned local candidate':'fixture-v1'}</p><div class="actions"><button class="secondary" onClick={()=>openOptions('filters')}>{text('manage')}</button><button class="secondary" onClick={()=>openOptions('diagnostics')}>{text('troubleshoot')}</button></div></Card>:<>
       <Card id="sites"><h2>{text('allowlist')}</h2><form onSubmit={e=>void addSite(e)}><label class="field">{text('host')}<input value={hostname} placeholder="example.com" onInput={e=>setHostname(e.currentTarget.value)} required disabled={disabled}/></label><label class="inline"><input type="checkbox" checked={suffix} onChange={e=>setSuffix(e.currentTarget.checked)} disabled={disabled}/>{text('subdomains')}</label><button class="primary" disabled={disabled} type="submit">{text('add')}</button></form>
         <label class="field">{text('search')}<input value={query} onInput={e=>setQuery(e.currentTarget.value)} placeholder="example.com"/></label>
         <ul class="site-list">{setting.sites.filter(s=>s.hostname.includes(query.toLowerCase())).map(s=><li key={s.hostname}><div><strong class="host" title={s.hostname}>{s.hostname}</strong><small>{text(s.includeSubdomains?'subdomains':'exact')}</small></div><label><input type="checkbox" aria-label={text('subdomains')+' '+s.hostname} checked={s.includeSubdomains} disabled={disabled} onChange={e=>void change({type:'SET_SITE_ALLOWLIST',hostname:s.hostname,value:true,includeSubdomains:e.currentTarget.checked})}/></label><button class="secondary" aria-label={text('remove')+' '+s.hostname} disabled={disabled} onClick={()=>void change({type:'SET_SITE_ALLOWLIST',hostname:s.hostname,value:false,includeSubdomains:s.includeSubdomains})}>{text('remove')}</button></li>)}</ul>
         {!setting.sites.length&&<p class="muted">{text('empty')}</p>}
       </Card>
       <Card id="filters"><h2>{text('sources')}</h2>{setting.sources.map(s=><div class="source" key={s.id}><Switch label={sourceName(s.id as SourceId)} checked={s.enabled} disabled={disabled} onChange={enabled=>void change({type:'SET_SOURCE_ENABLED',sourceId:s.id,enabled})}/><small>{candidate?text('candidateList'):text('fixture')} · {SOURCE_REGISTRY.find(r=>r.id===s.id)?.revision.slice(0,12)} · {status.actual.enabledRulesets.includes(s.id+'-core')?text('on'):text('off')}{status.missingExpansion?.includes(s.id+'-optional')?' · '+text('expansionUnavailable'):status.actual.enabledRulesets.includes(s.id+'-optional')?' · '+text('expansion')+': '+text('on'):''}</small></div>)}</Card>
       <Card id="supplemental"><h2>{text('supplemental')}</h2><p class="muted">{text('supplementalNotice')}</p><Switch label={text('supplemental')} checked={setting.supplemental.enabled} disabled={disabled} onChange={enabled=>void change({type:'SET_SUPPLEMENTAL_ENABLED',enabled})}/><p role="status">{text(setting.supplemental.status==='ready'?'sourceReady':setting.supplemental.status==='stale'?'sourceStale':setting.supplemental.status==='error'?'sourceFailed':'notDownloaded')} · {setting.supplemental.rules.length}</p>{setting.supplemental.lastSuccessAt&&<small>{text('lastUpdated')}: {setting.supplemental.lastSuccessAt}</small>}<button class="secondary" disabled={disabled||!setting.supplemental.enabled} onClick={()=>void change({type:'REFRESH_SUPPLEMENTAL'})}>{text('refreshSource')}</button></Card>
       <CustomEditor rules={setting.customRules} text={text} disabled={disabled} add={draft=>change({type:'ADD_CUSTOM_RULE',draft})} remove={id=>change({type:'REMOVE_CUSTOM_RULE',id})}/>
       <Card id="diagnostics"><h2>{text('diagnostics')}</h2><p role="status" class={status.matching?'good':'error'}>{text(status.matching?'match':status.missingExpansion?.length&&status.documentMode!=='partial'?'coveragePartial':'mismatch')}</p><p class="muted">{text('counter')}</p><p>{text('advancedWarnings')}: {status.advancedWarningCount??0}</p><button class="secondary" disabled={disabled} onClick={async()=>{try{await chrome.runtime.sendMessage({type:'CLEAR_DIAGNOSTICS'});await load();}catch{setError('error');}}}>{text('clearWarnings')}</button><p class="muted">{text(candidate?'candidateSources':'activeSources')}: {status.actual.enabledRulesets.filter(id=>id.endsWith('-core')).length} / 3</p><button class="secondary" onClick={exportDiagnostics}>{text('export')}</button></Card>
       <Card id="about"><h2>{text('about')}</h2><p>{text('version')}: {chrome.runtime.getManifest().version}</p><p>{text('privacyNote')}</p><p>{text(candidate?'candidateLicenses':'licenses')}</p><p>{text('permissionNote')}</p></Card>
     </>}
   </>}
 </main>;
}

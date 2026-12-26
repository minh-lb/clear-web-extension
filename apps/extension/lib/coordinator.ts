import { canonicalHost, isAllowed, readSettings, SETTINGS_KEY,JOURNAL_KEY, type Request, type Result, type SettingsV1 } from './contracts';
import { applyDnr, desiredDnr, fingerprint, snapshotDnr, StaticUpdateError, type DnrPort } from './dnr';
import {OPTIONAL_IDS,STATIC_GROUPS,SOURCE_MODE} from './static-groups';
import {readSupplemental,type Download} from './supplemental';
import {validateCustomDraft} from './custom-rules';
const LAST_KEY='clearweb.lastOperation.v1';
type Mutation=Exclude<Extract<Request,{requestId:string}>,{type:'CONFIRM_PICKER'|'REFRESH_SUPPLEMENTAL'}>|({type:'REPLACE_SUPPLEMENTAL';download:Download}|{type:'SUPPLEMENTAL_ERROR'})&{requestId:string;expectedRevision:number};
type Journal={
 transactionId:string;expectedRevision:number;oldSettings:SettingsV1;candidateSettings:SettingsV1;
 oldDnrFingerprint:string;desiredDnrFingerprint:string;phase:'prepared';
};
type Last={id:string;signature:string;revision:number};
export interface StoragePort{
 get(key:string):Promise<unknown>;
 set(values:Record<string,unknown>):Promise<void>;
 remove(key:string):Promise<void>;
}
const failure=(code:string,retryable=true):Result<never>=>({ok:false,error:{code,message:code,retryable}});
function candidateSettings(old:SettingsV1,m:Mutation):SettingsV1{
 const next=structuredClone(old);next.revision++;
 if(m.type==='SET_GLOBAL_MODE')next.protectionMode=m.mode;
 else if(m.type==='SET_SOURCE_ENABLED')next.sources=next.sources.map(s=>s.id===m.sourceId?{...s,enabled:m.enabled}:s);
 else if(m.type==='SET_LANGUAGE')next.language=m.language;
 else if(m.type==='SET_SUPPLEMENTAL_ENABLED')next.supplemental.enabled=m.enabled;
 else if(m.type==='REPLACE_SUPPLEMENTAL'){if(!old.supplemental.enabled)throw Error('opt_in_required');next.supplemental=readSupplemental({enabled:true,status:'ready',...m.download});}
 else if(m.type==='SUPPLEMENTAL_ERROR')next.supplemental.status=next.supplemental.rules.length?'stale':'error';
 else if(m.type==='SET_ADVANCED')next.advancedFilteringEnabled=m.enabled;
 else if(m.type==='REMOVE_CUSTOM_RULE')next.customRules=next.customRules.filter(r=>r.id!==m.id);
 else if(m.type==='ADD_CUSTOM_RULE'){
   if(next.customRules.length>=500)throw Error('custom_limit');
   const ids=new Set(next.customRules.map(r=>r.id));let id=2000;while(ids.has(id))id++;
   next.customRules.push({...validateCustomDraft(m.draft),id});
 }
 else if(m.type==='SET_SITE_ALLOWLIST'){
   const hostname=canonicalHost(m.hostname);
   const existing=next.sites.find(s=>s.hostname===hostname);
   if(!m.value)next.sites=next.sites.filter(s=>s.hostname!==hostname);
   else if(existing)existing.includeSubdomains=m.includeSubdomains;
   else{
     if(next.sites.length>=500)throw new Error('site_limit');
     const ids=new Set(next.sites.map(s=>s.siteRuleId));let id=1000;
     while(ids.has(id))id++;
     next.sites.push({hostname,allowlisted:true,includeSubdomains:m.includeSubdomains,createdAt:new Date().toISOString(),siteRuleId:id});
   }
 }
 return readSettings(next);
}
export class Coordinator{
 private initializing:Promise<void>|undefined;
 private queue:Promise<unknown>=Promise.resolve();
 constructor(private dnr:DnrPort,private store:StoragePort){}
 initialize():Promise<void>{
   if(!this.initializing){
     this.initializing=this.reconcile().catch(e=>{this.initializing=undefined;throw e;});
   }
   return this.initializing;
 }
 private async reconcile():Promise<void>{
   const raw=await this.store.get(SETTINGS_KEY);
   const journal=await this.store.get(JOURNAL_KEY);
   // If settings disappeared but existing controls remain, do not wipe user protections.
   if(raw===undefined&&(await snapshotDnr(this.dnr)).controls.length)throw new Error('settings_missing_controls_preserved');
   const settings=readSettings(raw);
   // Committed settings are authoritative; recovery replaces only the owned subset.
   // A corrupt journal is not replayed as an instruction.
   if(journal!==undefined){
     if(!journal||typeof journal!=='object'||(journal as Journal).phase!=='prepared')throw new Error('journal_corrupt');
     const j=journal as Journal;
     if(j.oldSettings?.revision!==settings.revision&&j.candidateSettings?.revision!==settings.revision)throw new Error('journal_revision_conflict');
   }
   try{await applyDnr(this.dnr,desiredDnr(settings));}
   catch(error){
     if(!(error instanceof StaticUpdateError)||!desiredDnr(settings).enabledRulesets.some(id=>OPTIONAL_IDS.includes(id)))throw error;
     // Optional rules never contain source exceptions. Core-only is a truthful degraded state.
     await applyDnr(this.dnr,desiredDnr(settings,[]));
   }
   if(raw===undefined)await this.store.set({[SETTINGS_KEY]:settings});
   if(journal!==undefined)await this.store.remove(JOURNAL_KEY);
 }
 private serial<T>(operation:()=>Promise<T>):Promise<T>{
   const next=this.queue.then(operation,operation);
   this.queue=next.catch(()=>undefined);
   return next;
 }
 status(hostname?:string):Promise<Result<unknown>>{
   return this.serial(async()=>{
     try{
       await this.initialize();
       const s=readSettings(await this.store.get(SETTINGS_KEY));
       const actual=await snapshotDnr(this.dnr);
       const full=desiredDnr(s);
       const matching=fingerprint(actual)===fingerprint(full);
       const missingExpansion=full.enabledRulesets.filter(id=>OPTIONAL_IDS.includes(id)&&!actual.enabledRulesets.includes(id));
       const coreMatching=fingerprint(actual)===fingerprint(desiredDnr(s,actual.enabledRulesets));
       const documentMode=!coreMatching?'partial':s.protectionMode==='paused'||hostname&&isAllowed(hostname,s.sites)?'paused':'enabled';
       return {ok:true,revision:s.revision,value:{settings:s,actual,matching,sourceMode:SOURCE_MODE,
         effectiveMode:matching?documentMode:'partial',documentMode,missingExpansion,
         documentStatus:'reload-required'}};
     }catch{return failure('recovery_required');}
   });
 }
 mutate(m:Mutation):Promise<Result<SettingsV1>>{
   return this.serial(async()=>{
     let old:SettingsV1;
     try{await this.initialize();old=readSettings(await this.store.get(SETTINGS_KEY));}
     catch{return failure('recovery_required');}
     const signature=JSON.stringify(Object.fromEntries(Object.entries(m).sort(([a],[b])=>a.localeCompare(b))));
     let last:Last|undefined;
     try{last=await this.store.get(LAST_KEY) as Last|undefined;}catch{return failure('storage_read_failed');}
     if(last?.id===m.requestId){
       if(last.signature!==signature)return failure('request_id_conflict',false);
       if(last.revision===old.revision)return{ok:true,revision:old.revision,value:old};
       return failure('revision_conflict');
     }
     if(old.revision!==m.expectedRevision)return failure('revision_conflict');
     let next:SettingsV1;
     try{next=candidateSettings(old,m);}catch{return failure('invalid_candidate',false);}
     let previousOptional:string[];
     try{previousOptional=(await snapshotDnr(this.dnr)).enabledRulesets.filter(id=>OPTIONAL_IDS.includes(id));}
     catch{return failure('recovery_required');}
     const nextOptional=m.type==='SET_SOURCE_ENABLED'&&m.enabled
       ?[...previousOptional,...STATIC_GROUPS.filter(group=>!group.core&&group.source===m.sourceId).map(group=>group.id)]
       :previousOptional;
     const oldDnr=desiredDnr(old,previousOptional),nextDnr=desiredDnr(next,nextOptional);
     const j:Journal={transactionId:m.requestId,expectedRevision:m.expectedRevision,oldSettings:old,candidateSettings:next,
       oldDnrFingerprint:fingerprint(oldDnr),desiredDnrFingerprint:fingerprint(nextDnr),phase:'prepared'};
     try{await this.store.set({[JOURNAL_KEY]:j});}catch{this.initializing=undefined;return failure('journal_write_failed');}
     try{
       await applyDnr(this.dnr,nextDnr);
       await this.store.set({[SETTINGS_KEY]:next,[LAST_KEY]:{id:m.requestId,signature,revision:next.revision}});
     }catch(error){
       // Settings commit may have succeeded before a transport failure. Determine committed
       // revision before rollback; retain journal if state cannot be conclusively read.
       try{
         const committed=readSettings(await this.store.get(SETTINGS_KEY));
         if(committed.revision===next.revision){
           await applyDnr(this.dnr,nextDnr);
           await this.store.remove(JOURNAL_KEY);
           return {ok:true,revision:next.revision,value:next};
         }
         if(committed.revision!==old.revision)throw new Error('revision_conflict');
         await applyDnr(this.dnr,oldDnr);
         await this.store.remove(JOURNAL_KEY);
       }catch{this.initializing=undefined;return failure('partial_recovery_required');}
       return failure(error instanceof StaticUpdateError?error.message:'transaction_failed');
     }
     // Journal cleanup failure is safe: future reconciliation reads committed settings.
     try{await this.store.remove(JOURNAL_KEY);}catch{this.initializing=undefined;}
     return {ok:true,revision:next.revision,value:next};
   });
 }
}

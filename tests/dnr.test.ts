import { expect, test } from 'vitest';
import { defaultSettings, type SettingsV1 } from '../apps/extension/lib/contracts';
import { desiredDnr, applyDnr, snapshotDnr, type DnrPort, type Rule, type DnrSnapshot } from '../apps/extension/lib/dnr';
import { Coordinator, type StoragePort } from '../apps/extension/lib/coordinator';
import { SETTINGS_KEY, JOURNAL_KEY } from '../apps/extension/lib/contracts';

function fixture(){
 let dynamic:Rule[]=[{id:10001,priority:300,action:{type:'block' as Rule['action']['type']},condition:{urlFilter:'||keep.example.test^',resourceTypes:['script' as chrome.declarativeNetRequest.ResourceType]}}];
 let enabled=['ads-core','privacy-core','vn-core'];
 let failDynamic=false, failStorage=false, failStatic=false, invalidRegex=false, failReadback=false;
 const data:Record<string,unknown>={};
 const dnr:DnrPort={
   async getDynamicRules(){return structuredClone(dynamic);},
   async getEnabledRulesets(){return [...enabled];},
   async getAvailableStaticRuleCount(){return 30000;},
   async isRegexSupported(){return !invalidRegex;},
   async updateDynamicRules({removeRuleIds,addRules}){if(failDynamic){failDynamic=false;throw Error('DNR');}dynamic=dynamic.filter(r=>!removeRuleIds.includes(r.id)).concat(structuredClone(addRules));},
   async updateEnabledRulesets({disableRulesetIds,enableRulesetIds}){if(failStatic){failStatic=false;throw Error('quota');}if(failReadback){failReadback=false;return;}enabled=enabled.filter(id=>!disableRulesetIds.includes(id)).concat(enableRulesetIds);},
 };
 const store:StoragePort={
   async get(key){return structuredClone(data[key]);},
   async set(values){if(failStorage && SETTINGS_KEY in values){failStorage=false;throw Error('storage');}Object.assign(data,structuredClone(values));},
   async remove(key){delete data[key];},
 };
 return{dnr,store,data,failDynamic:()=>failDynamic=true,failStorage:()=>failStorage=true,failStatic:()=>failStatic=true,invalidRegex:()=>invalidRegex=true,failReadback:()=>failReadback=true};
}
const pause={type:'SET_GLOBAL_MODE',mode:'paused',expectedRevision:0,requestId:'pause-1'} as const;
test('pause covers all resource types; resume leaves P1 rule and source selections unchanged',async()=>{
 const f=fixture(), c=new Coordinator(f.dnr,f.store);
 expect((await c.mutate(pause)).ok).toBe(true);
 const rules=await f.dnr.getDynamicRules();
 expect(rules.find(r=>r.id===1)).toMatchObject({priority:2000, action:{type:'allow'}});
 expect(rules.find(r=>r.id===1)?.condition.resourceTypes).toContain('main_frame');
 expect(rules.find(r=>r.id===10001)).toBeDefined();
 expect((await c.mutate({...pause,mode:'enabled',expectedRevision:1,requestId:'resume'})).ok).toBe(true);
 expect((await f.dnr.getDynamicRules()).map(r=>r.id)).toEqual([10001]);
});
test('exact and suffix site rules use main-frame exemption only and stable IDs',async()=>{
 const f=fixture(), c=new Coordinator(f.dnr,f.store);
 const request={type:'SET_SITE_ALLOWLIST',hostname:'example.test',value:true,includeSubdomains:false,expectedRevision:0,requestId:'site1'} as const;
 expect((await c.mutate(request)).ok).toBe(true);
 const exact=(await f.dnr.getDynamicRules()).find(r=>r.id===1000);
 expect(exact).toMatchObject({priority:1000,action:{type:'allowAllRequests'},condition:{resourceTypes:['main_frame']}});
 expect(exact?.condition.regexFilter).toContain('example[.]test');
 expect((await c.mutate({...request,includeSubdomains:true,requestId:'site2',expectedRevision:1})).ok).toBe(true);
 expect((await f.dnr.getDynamicRules()).find(r=>r.id===1000)?.condition).toEqual({requestDomains:['example.test'],resourceTypes:['main_frame']});
});
test('two mutations sharing revision produce one success; duplicated request is idempotent',async()=>{
 const f=fixture(),c=new Coordinator(f.dnr,f.store);
 const [a,b]=await Promise.all([c.mutate(pause),c.mutate({...pause,requestId:'other'})]);
 expect(a.ok).toBe(true);expect(b.ok).toBe(false);
 expect(await c.mutate(pause)).toEqual(a);
 expect((await c.mutate({...pause,mode:'enabled'})).ok).toBe(false);
});
test('DNR failure does not commit or remove unrelated rule',async()=>{
 const f=fixture(),c=new Coordinator(f.dnr,f.store);
 await c.initialize();f.failDynamic();
 expect((await c.mutate(pause)).ok).toBe(false);
 expect((f.data[SETTINGS_KEY] as SettingsV1).revision).toBe(0);
 expect((await f.dnr.getDynamicRules()).map(r=>r.id)).toEqual([10001]);
 expect(f.data[JOURNAL_KEY]).toBeUndefined();
});
test('storage commit failure restores prior DNR and revision',async()=>{
 const f=fixture(),c=new Coordinator(f.dnr,f.store);await c.initialize();
 f.failStorage();expect((await c.mutate(pause)).ok).toBe(false);
 expect((f.data[SETTINGS_KEY] as SettingsV1).revision).toBe(0);
 expect((await f.dnr.getDynamicRules()).map(r=>r.id)).toEqual([10001]);
});
test('worker wake reconciles pending journal and preserves committed pause across package change',async()=>{
 const f=fixture(),c=new Coordinator(f.dnr,f.store);await c.initialize();
 const old=structuredClone(f.data[SETTINGS_KEY]) as SettingsV1;
 const next={...old,revision:1,protectionMode:'paused' as const};
 const oldDnr=desiredDnr(old),desired=desiredDnr(next);
 f.data[JOURNAL_KEY]={transactionId:'pending',expectedRevision:0,oldSettings:old,candidateSettings:next,oldDnrFingerprint:JSON.stringify(oldDnr),desiredDnrFingerprint:JSON.stringify(desired),phase:'prepared'};
 await applyDnr(f.dnr,desired);
 await new Coordinator(f.dnr,f.store).initialize();
 expect((await snapshotDnr(f.dnr)).controls).toEqual(oldDnr.controls);
 expect(f.data[JOURNAL_KEY]).toBeUndefined();
 const c2=new Coordinator(f.dnr,f.store);await c2.mutate(pause);
 await f.dnr.updateEnabledRulesets({disableRulesetIds:['privacy-core'],enableRulesetIds:[]});
 await new Coordinator(f.dnr,f.store).initialize();
 expect(await snapshotDnr(f.dnr)).toEqual(desiredDnr({...defaultSettings(),protectionMode:'paused'}));
});
test('source toggles are independent; failed quota does not alter selections',async()=>{
 const f=fixture(),c=new Coordinator(f.dnr,f.store);await c.initialize();
 const turn={type:'SET_SOURCE_ENABLED',sourceId:'privacy',enabled:false,expectedRevision:0,requestId:'source'} as const;
 f.failStatic();expect((await c.mutate(turn)).ok).toBe(false);
 expect(await f.dnr.getEnabledRulesets()).toContain('privacy-core');
 expect((await c.mutate(turn)).ok).toBe(true);
 expect(await f.dnr.getEnabledRulesets()).not.toContain('privacy-core');
 expect(await f.dnr.getEnabledRulesets()).toContain('ads-core');
});
test('unaccepted exact regex and corrupt settings preserve observed rules',async()=>{
 const f=fixture(),c=new Coordinator(f.dnr,f.store);await c.initialize();f.invalidRegex();
 expect((await c.mutate({type:'SET_SITE_ALLOWLIST',hostname:'example.test',value:true,includeSubdomains:false,expectedRevision:0,requestId:'site'})).ok).toBe(false);
 await c.mutate(pause);
 f.data[SETTINGS_KEY]={invalid:true};
 await expect(new Coordinator(f.dnr,f.store).initialize()).rejects.toThrow();
 expect((await f.dnr.getDynamicRules()).some(r=>r.id===1)).toBe(true);
});
test('readback mismatch rolls back source mutation',async()=>{
 const f=fixture(),c=new Coordinator(f.dnr,f.store);await c.initialize();f.failReadback();
 expect((await c.mutate({type:'SET_SOURCE_ENABLED',sourceId:'ads',enabled:false,expectedRevision:0,requestId:'rb'})).ok).toBe(false);
 expect(await f.dnr.getEnabledRulesets()).toContain('ads-core');
});
test('custom add/delete journal owns only custom rules and rollback preserves committed settings',async()=>{
 const f=fixture(),c=new Coordinator(f.dnr,f.store);await c.initialize();
 const draft={kind:'network',pattern:'||custom.example.test^',action:'block',resourceTypes:['script'],initiator:null,confirmGlobal:true} as const;
 const add={type:'ADD_CUSTOM_RULE',draft:{...draft,resourceTypes:['script']},expectedRevision:0,requestId:'custom'} as const;
 f.failDynamic();expect((await c.mutate(add)).ok).toBe(false);
 expect((f.data[SETTINGS_KEY] as SettingsV1).customRules).toEqual([]);
 const r=await c.mutate(add);expect(r.ok).toBe(true);
 if(!r.ok)throw Error('mutation failed');
 const id=r.value.customRules[0]!.id;
 expect((await f.dnr.getDynamicRules()).find(rule=>rule.id===id)).toMatchObject({priority:300});
 expect((await c.mutate({type:'REMOVE_CUSTOM_RULE',id,expectedRevision:1,requestId:'delete'})).ok).toBe(true);
 expect((await f.dnr.getDynamicRules()).map(rule=>rule.id)).toEqual([10001]);
});

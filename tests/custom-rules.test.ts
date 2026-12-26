import {expect,test} from 'vitest';
import {validateCustomDraft,toNetworkRule,selectorsForHost} from '../apps/extension/lib/custom-rules';
import {defaultSettings,readSettings,parseRequest} from '../apps/extension/lib/contracts';
import {desiredDnr} from '../apps/extension/lib/dnr';
const network={kind:'network',action:'block',pattern:'||ads.example.test^',resourceTypes:['script'],initiator:null,confirmGlobal:true} as const;
test('rejects global rule without explicit confirmation and arbitrary source syntax',()=>{
 expect(()=>validateCustomDraft({...network,confirmGlobal:false})).toThrow();
 for(const p of ['||ads.example.test^$script','/.*?/','*','|http://user@foo.test/path|','|https://foo.test/path*|','||com^','||foo.test/bar'])expect(()=>validateCustomDraft({...network,pattern:p})).toThrow();
 expect(()=>validateCustomDraft({...network,resourceTypes:['main_frame']})).toThrow();
 expect(()=>validateCustomDraft({...network,resourceTypes:[]})).toThrow();
});
test('explicit scoped network rules use initiator suffix, priority and subresource types',()=>{
 const rule=toNetworkRule({...validateCustomDraft({...network,initiator:'example.test',confirmGlobal:false,action:'allow'}),id:2000} as never);
 expect(rule).toMatchObject({id:2000,priority:400,action:{type:'allow'},condition:{urlFilter:'||ads.example.test^',resourceTypes:['script'],initiatorDomains:['example.test']}});
});
test('cosmetic rules are exact-host only and reject unsafe selector',()=>{
 expect(()=>validateCustomDraft({kind:'cosmetic',hostname:'example.test',selector:'body'})).toThrow();
 const draft=validateCustomDraft({kind:'cosmetic',hostname:'example.test',selector:'.ad-slot'});
 const s={...defaultSettings(),customRules:[{...draft,id:2000}]};
 expect(selectorsForHost(s.customRules,'example.test')).toEqual(['.ad-slot']);
 expect(selectorsForHost(s.customRules,'sub.example.test')).toEqual([]);
});
test('migration preserves older settings, bounds custom ownership and duplicate IDs',()=>{
 const old={...defaultSettings()};delete (old as Partial<typeof old>).customRules;
 expect(readSettings(old).customRules).toEqual([]);
 const custom={...validateCustomDraft(network),id:2001};
 const s=readSettings({...defaultSettings(),customRules:[custom]});
 expect(desiredDnr(s).controls[0]).toMatchObject({id:2001,priority:300});
 expect(()=>readSettings({...s,customRules:[custom,custom]})).toThrow();
 expect(()=>parseRequest({type:'ADD_CUSTOM_RULE',draft:{...network,resourceTypes:['main_frame']},requestId:'x',expectedRevision:0})).toThrow();
});

test('exact URL rule preserves normalized host and case-sensitive path/query',()=>{
 const rule=toNetworkRule({...validateCustomDraft({...network,pattern:'|https://FOO.test/Path?Key=Value|'}),id:2000} as never);
 expect(rule.condition).toMatchObject({urlFilter:'|https://foo.test/Path?Key=Value|',isUrlFilterCaseSensitive:true});
});

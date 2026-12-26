import {expect,test} from 'vitest';
import { locale, classifyTab, siteScope, summary, type RuntimeStatus } from '../apps/extension/ui/model';
import { defaultSettings } from '../apps/extension/lib/contracts';
test('locale uses saved choice or supported system language',()=>{
 expect(locale('system','vi-VN')).toBe('vi');expect(locale('system','fr-FR')).toBe('en');expect(locale('en','vi')).toBe('en');
});
test('unsupported URL and ungranted permission do not masquerade as protected',()=>{
 expect(classifyTab(undefined)).toEqual({supported:false,reason:'permission'});
 for(const url of ['chrome://extensions/','chrome-extension://abc/options.html','https://chromewebstore.google.com/detail/foo','https://chrome.google.com/webstore/detail/foo','http://127.0.0.1:8080'])expect(classifyTab(url).supported).toBe(false);
 expect(classifyTab('https://BÜCHER.example:8443/x')).toEqual({supported:true,host:'xn--bcher-kva.example'});
});
test('inherited suffix exemption is not editable as an exact child exception',()=>{
 const settings=defaultSettings();settings.sites=[{hostname:'example.test',includeSubdomains:true,allowlisted:true,createdAt:'fixture',siteRuleId:1000}];
 expect(siteScope(settings,'sub.example.test')).toMatchObject({allowlisted:true,inherited:true});
 expect(siteScope(settings,'example.test')).toMatchObject({allowlisted:true,inherited:false});
 expect(siteScope(settings,'notexample.test').allowlisted).toBe(false);
});
test('desired and actual state are independent in summary',()=>{
 const status:RuntimeStatus={settings:defaultSettings(),actual:{controls:[],enabledRulesets:['ads-core','ads-optional']},matching:false,sourceMode:'synthetic-fixture',effectiveMode:'partial',documentStatus:'reload-required'};
 expect(summary(status,{supported:true,host:'example.test'})).toMatchObject({state:'partial',activeSources:1});
 expect(summary({...status,matching:true,effectiveMode:'enabled'},{supported:false,reason:'scheme'}).state).toBe('unsupported');
 expect(summary({...status,matching:true,effectiveMode:'paused'},{supported:true,host:'example.test'}).state).toBe('paused');
});

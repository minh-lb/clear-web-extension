import { expect, test } from 'vitest';
import { canonicalHost, isAllowed, siteRegex, defaultSettings, readSettings, parseRequest, authorize } from '../apps/extension/lib/contracts';
test('canonical DNS hostname handles IDN, uppercase and root dot', () => {
  expect(canonicalHost('BÜCHER.Example.')).toBe('xn--bcher-kva.example');
  expect(canonicalHost('localhost')).toBe('localhost');
});
test.each(['https://example.com','example.com:443','foo@bar.com','*.example.com','127.0.0.1','[::1]','foo..example.com','com','co.uk','github.io','example.com/path','foo%2ecom','-bad.com'])('rejects non-host or unsafe suffix %s', host => expect(() => canonicalHost(host)).toThrow());
test('exact host excludes lookalikes and subdomains unless explicit', () => {
  const sites=[{hostname:'example.com',includeSubdomains:false,allowlisted:true,createdAt:'2026-12-26',siteRuleId:1000}];
  expect(isAllowed('example.com', sites)).toBe(true);
  expect(isAllowed('sub.example.com', sites)).toBe(false);
  expect(isAllowed('notexample.com', sites)).toBe(false);
  expect(isAllowed('sub.example.com', [{...sites[0]!,includeSubdomains:true}])).toBe(true);
  expect(isAllowed('notexample.com', [{...sites[0]!,includeSubdomains:true}])).toBe(false);
});
test('site regex is authority anchored and no credential overmatch', () => {
  const regex = new RegExp(siteRegex('example.com'));
  for (const url of ['https://example.com/','http://example.com.:1234/path','https://example.com']) expect(regex.test(url)).toBe(true);
  for (const url of ['https://example.com.evil.test/','https://user@example.com/','https://example.com@evil.test/','https://sub.example.com/','https://notexample.com/']) expect(regex.test(url)).toBe(false);
});
test('settings defaults and migration preserve state; corrupt settings rejected', () => {
  const defaults=defaultSettings();
  expect(readSettings(undefined)).toEqual(defaults);
  const paused={...defaults,revision:7,protectionMode:'paused' as const};
  expect(readSettings(paused)).toEqual(paused);
  expect(() => readSettings({...defaults,sites:[{hostname:'com'}]})).toThrow();
  expect(() => readSettings({...defaults,revision:-1})).toThrow();
  expect(() => readSettings({...defaults,schemaVersion:2})).toThrow();
});
test('message validator rejects unknown action, invalid revision and arbitrary URLs', () => {
  expect(parseRequest({type:'GET_STATUS'})).toEqual({type:'GET_STATUS'});
  expect(() => parseRequest({type:'FETCH',url:'http://localhost/'})).toThrow();
  expect(() => parseRequest({type:'SET_GLOBAL_MODE',mode:'paused',requestId:'x',expectedRevision:-1})).toThrow();
  expect(() => parseRequest({type:'GET_DOCUMENT_POLICY',hostname:'evil.test'})).toThrow();
});
test('content scripts may request policy but cannot mutate configuration', () => {
  const sender={id:'extensionid',url:'https://example.com/',frameId:0,tab:{id:1,url:'https://example.com/'}};
  expect(authorize({type:'GET_DOCUMENT_POLICY'},sender,'extensionid')).toBe(true);
  expect(authorize({type:'GET_STATUS'},sender,'extensionid')).toBe(false);
  expect(authorize({type:'SET_GLOBAL_MODE',mode:'paused',requestId:'x',expectedRevision:0},sender,'extensionid')).toBe(false);
  expect(authorize({type:'GET_STATUS'},{id:'extensionid',url:'chrome-extension://extensionid/popup.html'},'extensionid')).toBe(true);
  expect(authorize({type:'GET_STATUS'},{id:'extensionid',url:'chrome-extension://extensionid/other.html'},'extensionid')).toBe(false);
  expect(authorize({type:'GET_DOCUMENT_POLICY'},{...sender,frameId:1},'extensionid')).toBe(false);
});

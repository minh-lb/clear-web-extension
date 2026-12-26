import {expect,test} from 'vitest';
import {DocumentExemptions} from '../apps/extension/lib/document-exemptions';
const rules=new DocumentExemptions({ads:['||exempt.example.test^','||example.test/exempt/?id=','||example.test/only/|'],privacy:[],vn:[]});
test('host, path, query and exact end boundaries are scoped to enabled source',()=>{
 for(const url of ['https://exempt.example.test:8443/anything','http://sub.exempt.example.test/','https://example.test/exempt/?id=x','https://example.test/ONLY/#frag'])expect(rules.matches(new URL(url),['ads'])).toBe(true);
 for(const url of ['https://notexempt.example.test/','https://exempt.example.test.attacker.test/','https://example.test/exempt/?other=x','https://example.test/only/?x=1','https://example.test:8443/only/','https://example.test/other/#/only/'])expect(rules.matches(new URL(url),['ads'])).toBe(false);
 expect(rules.matches(new URL('https://exempt.example.test/'),['privacy'])).toBe(false);
});
test('unrecognized packaged rule fails closed for cosmetics rather than silently losing exemption',()=>{
 expect(()=>new DocumentExemptions({ads:['||example.test/*'],privacy:[],vn:[]})).toThrow();
});

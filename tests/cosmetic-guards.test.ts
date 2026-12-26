import {expect,test} from 'vitest';
import {CosmeticGuards} from '../apps/extension/lib/cosmetic-guards';
import {CosmeticIndex} from '../apps/extension/lib/cosmetics';
test('source-owned guards mask only the declared hide class, retain exceptions and do not broaden other sites',()=>{
 const masks=new CosmeticGuards({ads:[{kind:'generic',match:'suffix',values:['example.test']},{kind:'generic',match:'prefix',values:['www.google.']},{kind:'generic',match:'substring',values:['://localhost/']}],vn:[{kind:'all',match:'suffix',values:['exempt.example.test']}],privacy:[]});
 const index=new CosmeticIndex({ads:[{domains:[],excludedDomains:[],selector:'.generic',exception:false},{domains:['example.test'],excludedDomains:[],selector:'.specific',exception:false}],vn:[],privacy:[]});
 const get=(url:string,sources:('ads'|'vn')[])=>index.forDocument(new URL(url).hostname,sources,1,masks.mask(new URL(url),sources)).selectors;
 expect(get('https://example.test/',['ads'])).toEqual(['.specific']);
 expect(get('https://unrelated.test/',['ads'])).toEqual(['.generic']);
 expect(get('https://exempt.example.test/',['ads','vn'])).toEqual([]);
 expect(get('https://exempt.example.test/',['ads'])).toEqual(['.specific']);
 expect(masks.mask(new URL('https://sub.www.google.co.uk/'),['ads']).generic).toBe(true);
 expect(masks.mask(new URL('http://localhost/'),['ads']).generic).toBe(true);
 expect(masks.mask(new URL('https://notexample.test/'),['ads']).generic).toBe(false);
});
test('unsupported or corrupt guard data is rejected, never silently ignored',()=>{
 expect(()=>new CosmeticGuards({ads:[{kind:'all',match:'regex',values:['.*']}],vn:[],privacy:[]})).toThrow();
});

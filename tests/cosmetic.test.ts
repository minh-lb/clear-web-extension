import { expect,test } from 'vitest';
import { CosmeticIndex, safeSelector, buildCss, type CosmeticRule } from '../apps/extension/lib/cosmetics';
const rule=(selector:string,domains:string[]=[],excludedDomains:string[]=[],exception=false):CosmeticRule=>({selector,domains,excludedDomains,exception});
test('generic and scoped selectors honor boundary and exclusions',()=>{
 const index=new CosmeticIndex({ads:[rule('.generic'),rule('.regional',['example.test'],['skip.example.test'])],privacy:[],vn:[]});
 expect(index.forDocument('example.test',['ads'],0).selectors).toEqual(['.regional','.generic']);
 expect(index.forDocument('sub.example.test',['ads'],0).selectors).toEqual(['.regional','.generic']);
 expect(index.forDocument('skip.example.test',['ads'],0).selectors).toEqual(['.generic']);
 expect(index.forDocument('notexample.test',['ads'],0).selectors).toEqual(['.generic']);
});
test('matching exceptions suppress selectors only from enabled sources',()=>{
 const index=new CosmeticIndex({ads:[rule('.ad'),rule('.keep')],privacy:[],vn:[rule('.ad',['example.test'],[],true),rule('.regional')]});
 expect(index.forDocument('example.test',['ads','vn'],0).selectors).toEqual(['.keep','.regional']);
 expect(index.forDocument('example.test',['ads'],1).selectors).toEqual(['.ad','.keep']);
 expect(index.forDocument('other.test',['ads','vn'],1).selectors).toEqual(['.ad','.keep','.regional']);
});
test('renderer never accepts arbitrary CSS, HTML, critical selectors or invalid groups',()=>{
 for(const x of ['body','form','input.foo','div > .ad','.ad{color:red}','.ad;display:none','.ad:has-text(x)','#a</style>','.ad,body','.1abc'])expect(safeSelector(x)).toBe(false);
 expect(safeSelector('div.ad#demo')).toBe(true);
 const r=buildCss(['.ad','body','.foo{background:url(https://evil.test)}','div.keep'],()=>true);
 expect(r.css).toBe('.ad{display:none!important}\ndiv.keep{display:none!important}');
 expect(r.partial).toBe(true);
});
test('bounds CSS and selector count',()=>{
 const r=buildCss(Array.from({length:8100},(_,i)=>'.x'+i.toString(36)),()=>true);
 expect(r.count).toBe(8000);expect(r.partial).toBe(true);
 expect(new TextEncoder().encode(r.css).length).toBeLessThanOrEqual(256*1024);
});
test('long selectors hit byte budget before selector cap',()=>{
 const r=buildCss(Array.from({length:8000},(_,i)=>'.slot'+i+'x'.repeat(100)),()=>true);
 expect(r.count).toBeLessThan(8000);expect(r.partial).toBe(true);
 expect(new TextEncoder().encode(r.css).length).toBeLessThanOrEqual(256*1024);
});
test('invalid packaged rule disables cosmetic effects from all enabled sources',()=>{
 const index=new CosmeticIndex({ads:[rule('.ad')],privacy:[],vn:[{selector:'body',exception:true}]});
 expect(index.forDocument('example.test',['ads','vn'],0)).toEqual({selectors:[],partial:true});
});

test('source IP/public-suffix scopes do not poison unrelated valid cosmetic rules',()=>{
 const index=new CosmeticIndex({ads:[{domains:['192.0.2.1'],excludedDomains:[],selector:'.ip-ad',exception:false},{domains:['co.uk'],excludedDomains:[],selector:'.uk-ad',exception:false},{domains:[],excludedDomains:[],selector:'.generic',exception:false}],privacy:[],vn:[]});
 expect(index.forDocument('example.test',['ads'],0)).toEqual({selectors:['.generic'],partial:false});
 expect(index.forDocument('example.co.uk',['ads'],0).selectors).toEqual(['.uk-ad','.generic']);
});

test('domain-specific hides remain within the per-document budget before generic hides',()=>{
 const generic=Array.from({length:8200},(_,i)=>rule('.a'+i.toString(36)));
 const index=new CosmeticIndex({ads:[...generic,rule('.z-important',['example.test'])],privacy:[],vn:[]});
 const policy=index.forDocument('example.test',['ads'],0);
 expect(policy.selectors[0]).toBe('.z-important');
 expect(policy.selectors.length).toBeLessThanOrEqual(8000);
 expect(policy.partial).toBe(true);
});

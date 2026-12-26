import {expect,test} from 'vitest';
import {advancedPolicy,selectCatalog,normalText,matchPredicate,BoundedQueue} from '../apps/extension/lib/advanced-policy';
test('advanced catalog is opt-in, exact fixture-host and source scoped',()=>{
 expect(advancedPolicy('example.test',true,'enabled',['ads'])).toEqual({proceduralIds:['fixture-text-ad','fixture-attribute-ad'],scriptletIds:['fixture-scroll-unlock']});
 for(const host of ['sub.example.test','notexample.test','example.com'])expect(advancedPolicy(host,true,'enabled',['ads']).proceduralIds).toEqual([]);
 expect(advancedPolicy('example.test',false,'enabled',['ads']).scriptletIds).toEqual([]);
 expect(advancedPolicy('example.test',true,'paused',['ads']).proceduralIds).toEqual([]);
 expect(advancedPolicy('example.test',true,'enabled',['vn']).proceduralIds).toEqual([]);
});
test('never selects unknown or off-site scriptlet IDs',()=>{
 expect(selectCatalog('example.test',['fixture-scroll-unlock','arbitrary-remote'],['fixture-text-ad','unknown']).scriptlets).toEqual(['fixture-scroll-unlock']);
 expect(selectCatalog('evil.test',['fixture-scroll-unlock'],['fixture-text-ad']).procedures).toEqual([]);
});
test('normalized bounded text and exact attribute predicates',()=>{
 expect(normalText('  Sponsored   FIXTURE  ')).toBe('sponsored fixture');
 expect(normalText('x'.repeat(300)).length).toBe(256);
 expect(matchPredicate({kind:'textContains',value:'sponsored fixture'},' SPONSORED    fixture ',null)).toBe(true);
 expect(matchPredicate({kind:'attributeEquals',name:'data-ad-status',value:'fixture-ad'},'', 'fixture-ad')).toBe(true);
 expect(matchPredicate({kind:'attributeEquals',name:'data-ad-status',value:'fixture-ad'},'', 'fixture-ad-other')).toBe(false);
});
test('pending queue enforces cap and FIFO with explicit overflow',()=>{
 const queue=new BoundedQueue<number>(2);expect(queue.push(1)).toBe(true);expect(queue.push(2)).toBe(true);expect(queue.push(3)).toBe(false);expect(queue.shift()).toBe(1);expect(queue.push(3)).toBe(true);expect(queue.shift()).toBe(2);expect(queue.shift()).toBe(3);expect(queue.shift()).toBeUndefined();
});

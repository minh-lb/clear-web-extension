import {expect,test} from 'vitest';
import {SUPPLEMENTAL_URL,downloadSupplemental,compileSupplemental,readSupplemental,defaultSupplemental,MAX_REMOTE_BYTES} from '../apps/extension/lib/supplemental';
import {desiredDnr} from '../apps/extension/lib/dnr';
import {defaultSettings} from '../apps/extension/lib/contracts';
function response(body:string,headers:Record<string,string>={'content-type':'text/plain'},url=SUPPLEMENTAL_URL){
 const r=new Response(body,{headers});
 Object.defineProperty(r,'url',{value:url});return r;
}
test('download sends no credentials, rejects redirects and compiles only data',async()=>{
 const downloaded=await downloadSupplemental(async(url,init)=>{
   expect(url).toBe(SUPPLEMENTAL_URL);expect(init?.credentials).toBe('omit');expect(init?.redirect).toBe('error');
   return response('! fixture\n||supplemental.example.test^$script\n@@||allowed.example.test^$image\n');
 });
 expect(downloaded.rules).toHaveLength(2);expect(downloaded.sha256).toMatch(/^[a-f0-9]{64}$/);
 expect(downloaded.rules.map(r=>r.id)).toEqual([10000,10001]);
 await expect(downloadSupplemental(async()=>response('||a.example.test^',{'content-type':'text/html'}))).rejects.toThrow();
 await expect(downloadSupplemental(async()=>response('||a.example.test^',{'content-type':'text/plain'},'https://evil.test/'))).rejects.toThrow();
 await expect(downloadSupplemental(async()=>response('x',{'content-type':'text/plain','content-length':String(MAX_REMOTE_BYTES+1)}))).rejects.toThrow();
});
test.each(['<script>alert(1)</script>','@@||example.test^$document','!#include evil','||example.test^$redirect=x','||example.test^$main_frame','||com^','||example.test^$badfilter','||example.test^$script,script'])('rejects ambiguous or unsafe supplemental input %s',rule=>expect(()=>compileSupplemental(rule)).toThrow());
test('owned dynamic rules respect opt-in, original static/guard priority and bounded cache',async()=>{
 const c=await downloadSupplemental(async()=>response('||supplemental.example.test^$script\n@@||supplemental.example.test^$image'));
 const state=readSupplemental({...defaultSupplemental(),enabled:true,status:'ready',...c});
 const desired=desiredDnr({...defaultSettings(),supplemental:state,protectionMode:'paused'});
 expect(desired.controls.some(r=>r.id===1&&r.priority===2000)).toBe(true);
 expect(desired.controls.filter(r=>r.id>=10000).map(r=>r.priority).sort()).toEqual([100,200]);
 expect(desiredDnr({...defaultSettings(),supplemental:{...state,enabled:false}}).controls).toEqual([]);
 expect(()=>readSupplemental({...state,rules:[state.rules[0],state.rules[0]]})).toThrow();
});

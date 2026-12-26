import {expect,test} from 'vitest';
import {newPicker,acceptPickerResult,readPicker,chooseSelector} from '../apps/extension/lib/picker-contract';
import {authorize,parseRequest} from '../apps/extension/lib/contracts';
test('picker candidate requires exact tab, origin, token and nonexpired session',()=>{
 const ticket=newPicker(8,'https://example.test','example.test','token',1000);
 const result={type:'PICKER_RESULT',token:'token',selector:'.ad-slot',count:3,truncated:false} as const;
 expect(acceptPickerResult(ticket,result,8,'https://example.test',2000)?.candidate?.selector).toBe('.ad-slot');
 expect(acceptPickerResult(ticket,result,9,'https://example.test',2000)).toBeUndefined();
 expect(acceptPickerResult(ticket,{...result,token:'wrong'},8,'https://example.test',2000)).toBeUndefined();
 expect(acceptPickerResult(ticket,result,8,'https://evil.test',2000)).toBeUndefined();
 expect(acceptPickerResult(ticket,result,8,'https://example.test',999999)).toBeUndefined();
 expect(readPicker(ticket,999999)).toBeUndefined();
});
test('safe picker selection cannot target critical tags or inject CSS',()=>{
 expect(chooseSelector('div','ad-slot',['ad'],false)).toBe('#ad-slot');
 expect(chooseSelector('div','bad:id',['ad'],false)).toBe('div.ad');
 expect(chooseSelector('input','password',['x'],true)).toBeUndefined();
 expect(chooseSelector('form','a',['x'],false)).toBeUndefined();
 expect(chooseSelector('div','',['bad:style'],false)).toBeUndefined();
});
test('content result cannot confirm or mutate a user rule',()=>{
 const sender={id:'ext',url:'https://example.test/',frameId:0,tab:{id:8,url:'https://example.test/'}};
 const result=parseRequest({type:'PICKER_RESULT',token:'token',selector:'.ad',count:1,truncated:false});
 expect(authorize(result,sender,'ext')).toBe(true);
 expect(authorize(parseRequest({type:'CONFIRM_PICKER',tabId:8,token:'token',requestId:'x',expectedRevision:0}),sender,'ext')).toBe(false);
 expect(()=>parseRequest({type:'PICKER_RESULT',token:'token',selector:'body',count:1,truncated:false})).toThrow();
});

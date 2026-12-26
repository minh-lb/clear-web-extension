import {safeSelector} from './selector-css';
export const PICKER_KEY='clearweb.picker.session';
export type PickerResult={type:'PICKER_RESULT';token:string;selector:string|null;count:number;truncated:boolean};
export type PickerTicket={tabId:number;origin:string;hostname:string;token:string;expires:number;candidate?:{selector:string;count:number;truncated:boolean}};
export function newPicker(tabId:number,origin:string,hostname:string,token:string,now=Date.now()):PickerTicket{
 return {tabId,origin,hostname,token,expires:now+120_000};
}
export function readPicker(raw:unknown,now=Date.now()):PickerTicket|undefined{
 if(!raw||typeof raw!=='object')return;
 const t=raw as PickerTicket;
 if(!Number.isSafeInteger(t.tabId)||t.tabId<0||typeof t.origin!=='string'||typeof t.hostname!=='string'||typeof t.token!=='string'||!t.token||t.token.length>128||!Number.isFinite(t.expires)||t.expires<=now||t.expires>now+120_000)return;
 if(t.candidate&&(!safeSelector(t.candidate.selector)||!Number.isSafeInteger(t.candidate.count)||t.candidate.count<1||t.candidate.count>100||typeof t.candidate.truncated!=='boolean'))return;
 return t;
}
export function acceptPickerResult(raw:unknown,result:PickerResult,tabId:number,origin:string,now=Date.now()):PickerTicket|undefined{
 const t=readPicker(raw,now);
 if(!t||t.tabId!==tabId||t.origin!==origin||t.token!==result.token||!safeSelector(result.selector)||!Number.isSafeInteger(result.count)||result.count<1||result.count>100||typeof result.truncated!=='boolean')return;
 return {...t,candidate:{selector:result.selector,count:result.count,truncated:result.truncated}};
}
const tags=new Set(['div','span','aside','section','article','li','ul','ol','img','ins']);
export function chooseSelector(tag:string,id:string,classes:readonly string[],critical:boolean):string|undefined{
 if(critical||!tags.has(tag))return;
 if(id&&safeSelector('#'+id))return '#'+id;
 for(const name of classes.slice(0,20)){const selector=tag+'.'+name;if(safeSelector(selector))return selector;}
}

import {startPicker} from '../lib/picker-dom';
import { buildCss } from '../lib/selector-css';

export default defineContentScript({
 matches:['http://*/*','https://*/*'],
 runAt:'document_start',
 allFrames:false,
 main(){
   let generation=0;
   let latestRevision=-1;
   let style:HTMLStyleElement|undefined;
   const clear=()=>{style?.remove();style=undefined;};
   async function refresh(){
     const requestGeneration=++generation;
     clear();
     let timeout:ReturnType<typeof setTimeout>|undefined;
     try{
       const result=await Promise.race([
         chrome.runtime.sendMessage({type:'GET_DOCUMENT_POLICY'}),
         new Promise<never>((_,reject)=>{timeout=setTimeout(()=>reject(Error('policy_timeout')),2000);})
       ]);
       const policy=result?.value;
       if(requestGeneration!==generation||result?.ok!==true||!Number.isSafeInteger(policy?.revision)||policy.revision<latestRevision)return;
       latestRevision=policy.revision;
       if(policy.effectiveMode!=='enabled'||!Array.isArray(policy.cosmeticSelectorGroups)||policy.cosmeticSelectorGroups.length>8000)return;
       const css=buildCss(policy.cosmeticSelectorGroups,s=>CSS.supports('selector('+s+')')).css;
       if(!css)return;
       const insert=()=>{
         if(requestGeneration!==generation||!document.documentElement)return;
         const owned=document.createElement('style');
         owned.setAttribute('data-clearweb-owned','cosmetic');
         owned.textContent=css;
         document.documentElement.append(owned);style=owned;
       };
       if(document.documentElement)insert();else document.addEventListener('DOMContentLoaded',insert,{once:true});
     }catch{/* No confirmed policy: no CSS. */}
     finally{if(timeout!==undefined)clearTimeout(timeout);}
   }
   let stopPicker:(()=>void)|undefined;
   let selectedToken:string|undefined;
   chrome.runtime.onMessage.addListener((message,sender,respond)=>{
     if(sender.id!==chrome.runtime.id)return;
     if(message?.type==='START_PICKER'&&typeof message.token==='string'&&message.token.length<=128&&document.documentElement){
       stopPicker?.();selectedToken=undefined;stopPicker=startPicker(message.token,r=>{selectedToken=r.selector!==null?r.token:undefined;void chrome.runtime.sendMessage(r).catch(()=>undefined);});respond({ok:true});return;
     }
     if(message?.type==='PICKER_VERIFY'){respond({ok:typeof message.token==='string'&&message.token===selectedToken});return;}
     if(message?.type==='CANCEL_PICKER'){stopPicker?.();stopPicker=undefined;selectedToken=undefined;return;}
     if(message?.type!=='POLICY_INVALIDATE'||!Number.isSafeInteger(message.revision)||message.revision<latestRevision)return;
     latestRevision=message.revision;void refresh();
   });
   window.addEventListener('pageshow',event=>{if(event.persisted)void refresh();});
   void refresh();
 }
});

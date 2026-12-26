import {chooseSelector,type PickerResult} from './picker-contract';
const CRITICAL='form,input,button,textarea,select,label,a,[contenteditable],[role="button"],[role="textbox"]';
function critical(el:Element){return Boolean(el.closest(CRITICAL)||el.querySelector(CRITICAL));}
export function startPicker(token:string,report:(r:PickerResult)=>void):()=>void{
 const overlay=document.createElement('div');overlay.dataset.clearwebPicker='true';
 Object.assign(overlay.style,{position:'fixed',border:'2px solid #16a34a',background:'rgba(22,163,74,.12)',pointerEvents:'none',zIndex:'2147483647',display:'none',boxSizing:'border-box'});
 document.documentElement.append(overlay);
 let active=true,frame:number|undefined,target:Element|undefined;
 const finish=(result?:Omit<PickerResult,'type'|'token'>)=>{
   if(!active)return;active=false;overlay.remove();if(frame!==undefined)cancelAnimationFrame(frame);
   document.removeEventListener('pointermove',move,true);document.removeEventListener('click',click,true);document.removeEventListener('keydown',key,true);window.removeEventListener('pagehide',cancel);clearTimeout(timer);
   if(result)report({type:'PICKER_RESULT',token,...result});
 };
 const cancel=()=>finish({selector:null,count:0,truncated:false});
 const timer=setTimeout(cancel,120_000);
 function move(e:PointerEvent){
   target=e.target instanceof Element?e.target:undefined;
   if(frame!==undefined)return;
   frame=requestAnimationFrame(()=>{
     frame=undefined;
     if(!target||!chooseSelector(target.localName,target.id,[...target.classList],!!target.closest(CRITICAL))){overlay.style.display='none';return;}
     const rect=target.getBoundingClientRect();
     Object.assign(overlay.style,{display:'block',left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'});
   });
 }
 function click(e:MouseEvent){
   const el=e.target instanceof Element?e.target:undefined;
   if(!el)return;
   const selector=chooseSelector(el.localName,el.id,[...el.classList],critical(el));
   if(!selector)return;
   let count=0,visited=0,truncated=false;
   const walker=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_ELEMENT);
   while(walker.nextNode()){
     if(++visited>2000){truncated=true;break;}
     const candidate=walker.currentNode as Element;
     if(candidate.matches(selector)){
       if(critical(candidate))return;
       if(++count===100){truncated=true;break;}
     }
   }
   if(!count)return;
   e.preventDefault();e.stopImmediatePropagation();finish({selector,count,truncated});
 }
 function key(e:KeyboardEvent){if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancel();}}
 document.addEventListener('pointermove',move,true);document.addEventListener('click',click,true);document.addEventListener('keydown',key,true);window.addEventListener('pagehide',cancel,{once:true});
 return cancel;
}

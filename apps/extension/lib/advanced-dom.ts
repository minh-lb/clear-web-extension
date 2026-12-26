import {BoundedQueue,matchPredicate,type Procedure} from './advanced-policy';
const INTERACTIVE='form,input,button,textarea,select,label,a,[contenteditable],[role="button"],[role="textbox"]';
function safeTarget(node:Element,deadline:number):boolean{
 if(node.matches('html,body')||node.closest(INTERACTIVE))return false;
 const walker=document.createTreeWalker(node,NodeFilter.SHOW_ELEMENT);let visited=0;
 while(walker.nextNode()){if(++visited>64||performance.now()>=deadline||(walker.currentNode as Element).matches(INTERACTIVE))return false;}
 return true;
}
function sampleText(el:Element):string{
 const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let value='',n=0;
 while(value.length<256&&n++<32&&walker.nextNode())value+=((walker.currentNode as Text).data).slice(0,256-value.length);
 return value;
}
type Work={walker:TreeWalker;root:Element;first:boolean};
export function runProcedures(rules:readonly Procedure[],warn:()=>void):()=>void{
 if(!rules.length||!document.documentElement)return()=>undefined;
 const queue=new BoundedQueue<Work>(2000);
 const hidden=new Set<Element>();let active=true;let pending:number|undefined;
 const marker='clearweb-procedure-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
 const style=document.createElement('style');style.textContent='.'+marker+'{display:none!important}';document.documentElement.append(style);
 let observer:MutationObserver|undefined;
 function stop(){
   if(!active)return;active=false;observer?.disconnect();if(pending!==undefined)window.cancelIdleCallback(pending);queue.clear();style.remove();
   for(const node of hidden)node.classList.remove(marker);hidden.clear();
 }
 function overflow(){stop();warn();}
 function enqueue(element:Element){
   if(!active)return;
   if(!queue.push({root:element,walker:document.createTreeWalker(element,NodeFilter.SHOW_ELEMENT),first:true})){overflow();return;}
   schedule();
 }
 function schedule(){if(active&&pending===undefined&&queue.length)pending=window.requestIdleCallback(turn,{timeout:250});}
 function turn(){
   pending=undefined;const end=performance.now()+5;let visited=0;
   while(active&&queue.length&&visited<200&&performance.now()<end){
     const work=queue.shift()!;
     const node=work.first?work.root:work.walker.nextNode() as Element|null;work.first=false;
     if(!node)continue;
     if(!work.root.isConnected)continue;
     if(!queue.push(work)){overflow();return;}visited++;
     if(!node.isConnected)continue;
     let shouldHide=false;
     for(const r of rules){
       if(!node.matches(r.selector)||!safeTarget(node,end))continue;
       const predicate=r.predicate;
       if(matchPredicate(predicate,predicate.kind==='textContains'?sampleText(node):'',predicate.kind==='attributeEquals'?node.getAttribute(predicate.name):null)){shouldHide=true;break;}
     }
     if(shouldHide&&!hidden.has(node)){if(hidden.size>=2000){overflow();return;}node.classList.add(marker);hidden.add(node);}
     else if(!shouldHide&&hidden.delete(node))node.classList.remove(marker);
   }
   schedule();
 }
 observer=new MutationObserver(records=>{
   for(const record of records){
     if(record.type==='attributes'&&record.target instanceof Element){enqueue(record.target);continue;}
     if(record.type==='characterData'&&record.target.parentElement){enqueue(record.target.parentElement);continue;}
     if(record.target instanceof Element&&rules.some(rule=>record.target instanceof Element&&record.target.matches(rule.selector)))enqueue(record.target);
     for(const node of record.addedNodes){
       if(node instanceof Element)enqueue(node);
       else if(node.nodeType===Node.TEXT_NODE&&node.parentElement)enqueue(node.parentElement);
       if(!active)return;
     }
   }
 });
 observer.observe(document.documentElement,{childList:true,subtree:true,characterData:rules.some(r=>r.predicate.kind==='textContains'),...(rules.some(r=>r.predicate.kind==='attributeEquals')?{attributes:true,attributeFilter:['data-ad-status']}:{} )});
 enqueue(document.documentElement);
 return stop;
}
// Only a fixed, versioned, fixture-only isolated-world behavior is available.
export class ScriptletSession{
 private seen=new Set<string>();
 private cleanup=new Map<string,()=>void>();
 apply(ids:readonly string[]){
   for(const [id,undo] of this.cleanup)if(!ids.includes(id)){undo();this.cleanup.delete(id);}
   for(const id of ids){
     if(this.seen.has(id)||id!=='fixture-scroll-unlock'||location.hostname!=='example.test'||!document.documentElement)continue;
     this.seen.add(id);
     const root=document.documentElement;
     if(root.classList.contains('fixture-ad-lock')){root.classList.remove('fixture-ad-lock');this.cleanup.set(id,()=>root.classList.add('fixture-ad-lock'));}
   }
 }
 stop(){this.apply([]);}
}

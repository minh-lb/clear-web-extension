const MAX_SELECTORS=8000,MAX_BYTES=256*1024;
const TAGS=new Set(['div','span','aside','section','article','li','ul','ol','img','iframe','ins']);
export function safeSelector(value:unknown):value is string{
 if(typeof value!=='string'||value.length>1024||!value)return false;
 const parts=value.split(/[.#]/);
 const tag=parts.shift();
 return !!parts.length&&(!tag||TAGS.has(tag))&&parts.every(part=>/^[A-Za-z_-][A-Za-z0-9_-]*$/.test(part)&&part!=='-');
}

export function buildCss(selectors:readonly unknown[],supported:(value:string)=>boolean):{css:string;count:number;partial:boolean}{
 let count=0,bytes=0,partial=false;
 const lines:string[]=[];const enc=new TextEncoder();const seen=new Set<string>();
 for(const selector of selectors){
   if(!safeSelector(selector)||!supported(selector)){partial=true;continue;}
   if(seen.has(selector))continue;
   const line=selector+'{display:none!important}';
   const size=enc.encode(line).length+(lines.length?1:0);
   if(count>=MAX_SELECTORS||bytes+size>MAX_BYTES){partial=true;break;}
   seen.add(selector);lines.push(line);bytes+=size;count++;
 }
 return {css:lines.join('\n'),count,partial};
}

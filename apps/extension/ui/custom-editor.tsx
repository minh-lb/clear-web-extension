import {useState} from 'preact/hooks';
import {RESOURCE_TYPES} from '../lib/contracts';
import type {CustomDraft,CustomRule} from '../lib/custom-rules';
import type {Key} from './messages';
export function CustomEditor({rules,text,disabled,add,remove}:{rules:CustomRule[];text:(k:Key)=>string;disabled:boolean;add:(draft:CustomDraft)=>Promise<boolean>;remove:(id:number)=>Promise<boolean>}){
 const [kind,setKind]=useState<'network'|'cosmetic'>('network');
 const [pattern,setPattern]=useState('');
 const [action,setAction]=useState<'block'|'allow'>('block');
 const [host,setHost]=useState('');
 const [global,setGlobal]=useState(false);
 const [resource,setResource]=useState('all');
 const [selector,setSelector]=useState('');
 const [preview,setPreview]=useState<CustomDraft>();
 const [error,setError]=useState(false);
 const [validating,setValidating]=useState(false);
 const reset=()=>{setPreview(undefined);setError(false);};
 async function validate(e:Event){
   e.preventDefault();setValidating(true);reset();
   try{
     const draft=kind==='network'?{kind,pattern,action,initiator:host||null,confirmGlobal:global,resourceTypes:resource==='all'?[...RESOURCE_TYPES]:[resource]}:{kind,hostname:host,selector};
     const result=await chrome.runtime.sendMessage({type:'VALIDATE_CUSTOM_RULE',draft});
     if(result?.ok!==true)throw Error('invalid');setPreview(result.value);
   }catch{setError(true);}finally{setValidating(false);}
 }
 const busy=disabled||validating;
 return <section class="card" id="custom"><h2>{text('custom')}</h2><form onSubmit={e=>void validate(e)}>
   <label class="field">{text('kind')}<select value={kind} disabled={busy} onChange={e=>{setKind(e.currentTarget.value as typeof kind);reset();}}><option value="network">{text('network')}</option><option value="cosmetic">{text('cosmetic')}</option></select></label>
   {kind==='network'?<>
     <label class="field">{text('pattern')}<input placeholder="||ads.example.com^" required value={pattern} disabled={busy} onInput={e=>{setPattern(e.currentTarget.value);reset();}}/></label>
     <label class="field">{text('action')}<select value={action} disabled={busy} onChange={e=>{setAction(e.currentTarget.value as typeof action);reset();}}><option value="block">{text('block')}</option><option value="allow">{text('allow')}</option></select></label>
     <label class="field">{text('types')}<select disabled={busy} value={resource} onChange={e=>{setResource(e.currentTarget.value);reset();}}><option value="all">{text('allTypes')}</option>{RESOURCE_TYPES.map(t=><option key={t} value={t}>{t}</option>)}</select></label>
     <label class="field">{text('initiator')}<input value={host} placeholder="example.com" disabled={busy} onInput={e=>{setHost(e.currentTarget.value);reset();}}/></label>
     {!host&&<label class="inline"><input type="checkbox" checked={global} disabled={busy} onChange={e=>{setGlobal(e.currentTarget.checked);reset();}}/>{text('confirmGlobal')}</label>}
   </>:<>
     <label class="field">{text('host')}<input required value={host} placeholder="example.com" disabled={busy} onInput={e=>{setHost(e.currentTarget.value);reset();}}/></label>
     <label class="field">{text('selector')}<input required value={selector} placeholder=".ad-slot" disabled={busy} onInput={e=>{setSelector(e.currentTarget.value);reset();}}/></label>
   </>}
   <button class="secondary" type="submit" disabled={busy}>{text('preview')}</button>
 </form>
 {error&&<p class="error" role="alert">{text('invalidRule')}</p>}
 {preview&&<div class="preview"><p>{text('previewScope')}</p><code>{preview.kind==='network'?preview.pattern:preview.selector}</code><p class="muted">{preview.kind==='network'?text(preview.action)+' · '+(preview.initiator??text('allSites'))+' · '+preview.resourceTypes.join(', '):preview.hostname}</p><button class="primary" disabled={busy} onClick={async()=>{if(await add(preview)){setPattern('');setSelector('');setPreview(undefined);}}}>{text('confirmAdd')}</button></div>}
 <ul class="site-list">{rules.map(rule=><li key={rule.id}><div><strong class="host">{rule.kind==='network'?rule.pattern:rule.selector}</strong><small>{rule.kind==='network'?text(rule.action)+' · '+(rule.initiator??text('allSites')):rule.hostname}</small></div><button class="secondary" disabled={busy} aria-label={text('remove')+' '+rule.id} onClick={()=>void remove(rule.id)}>{text('remove')}</button></li>)}</ul>
 {!rules.length&&<p class="muted">{text('customEmpty')}</p>}
 </section>;
}

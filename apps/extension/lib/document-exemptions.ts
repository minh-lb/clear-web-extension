import type {SourceId} from './contracts';
type Pattern={host:string;tail:string|null;exact:boolean};
function parsePattern(raw:unknown):Pattern{
 if(typeof raw!=='string'||raw.length>2048||!raw.startsWith('||'))throw Error('invalid_document_exception');
 const body=raw.slice(2),boundary=body.endsWith('^');
 const slash=body.indexOf('/');
 const host=(boundary?body.slice(0,-1):slash<0?'':body.slice(0,slash)).toLowerCase();
 if(host.length>253||!host.includes('.')||!host.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))throw Error('invalid_document_exception');
 if(boundary)return{host,tail:null,exact:false};
 const exact=body.endsWith('|'),tail=body.slice(slash,exact?-1:undefined).toLowerCase();
 if(!/^\/[a-z0-9/?=&_.%:\-]*$/.test(tail))throw Error('invalid_document_exception');
 return{host,tail,exact};
}
export const networkDocumentUrl=(url:URL)=>url.href.split('#',1)[0]!;
export class DocumentExemptions{
 private rules=new Map<SourceId,Pattern[]>();
 constructor(data:Record<SourceId,unknown>){
   for(const [id,list] of Object.entries(data) as [SourceId,unknown][]){
     if(!Array.isArray(list)||list.length>30000)throw Error('invalid_document_exception_index');
     this.rules.set(id,list.map(parsePattern));
   }
 }
 matches(url:URL,enabled:readonly SourceId[]):boolean{
   if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return false;
   const hostname=url.hostname.toLowerCase(),tail=networkDocumentUrl(url).slice(url.origin.length).toLowerCase();
   return enabled.some(id=>this.rules.get(id)?.some(rule=>
     (hostname===rule.host||hostname.endsWith('.'+rule.host))&&
     (rule.tail===null||!url.port&&(rule.exact?tail===rule.tail:tail.startsWith(rule.tail)))
   ));
 }
}

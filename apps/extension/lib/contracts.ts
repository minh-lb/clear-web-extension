import { parse } from 'tldts';
import {safeSelector} from './selector-css';
import type {PickerResult} from './picker-contract';
import {readSupplemental,defaultSupplemental,type Supplemental} from './supplemental';
import {readCustomRules,validateCustomDraft,type CustomRule,type CustomDraft} from './custom-rules';

export const SETTINGS_KEY = 'clearweb.settings.v1';
export const JOURNAL_KEY = 'clearweb.journal.v1';
export const SOURCE_IDS = ['ads', 'privacy', 'vn'] as const;
export type SourceId = typeof SOURCE_IDS[number];
export type ProtectionMode = 'enabled' | 'paused';
export type Language = 'vi' | 'en' | 'system';
export type SiteRule = { hostname: string; includeSubdomains: boolean; allowlisted: true; createdAt: string; siteRuleId: number };
export type FilterSource = { id: SourceId; enabled: boolean; kind: 'bundled'; version: string; status: 'ready' | 'stale' | 'error' };
export type SettingsV1 = {
  schemaVersion: 1; revision: number; protectionMode: ProtectionMode;
  sites: SiteRule[]; sources: FilterSource[]; customRules: CustomRule[]; supplemental: Supplemental; advancedFilteringEnabled: boolean; language: Language;
};
type Mutation = {requestId: string; expectedRevision: number};
export type Request =
  | {type:'GET_STATUS'; tabId?:number}
  | {type:'GET_DOCUMENT_POLICY'}
  | {type:'GET_DIAGNOSTICS'}
  | {type:'VALIDATE_CUSTOM_RULE';draft:CustomDraft}
  | {type:'START_PICKER';tabId:number}
  | {type:'GET_PICKER';tabId:number}
  | {type:'CANCEL_PICKER';tabId:number}
  | {type:'ADVANCED_REPORT';code:'procedural_budget'|'scriptlet_error'}
  | {type:'CLEAR_DIAGNOSTICS'}
  | PickerResult
  | ({type:'CONFIRM_PICKER';tabId:number;token:string}&Mutation)
  | ({type:'ADD_CUSTOM_RULE';draft:CustomDraft}&Mutation)
  | ({type:'REMOVE_CUSTOM_RULE';id:number}&Mutation)
  | ({type:'SET_ADVANCED';enabled:boolean}&Mutation)
  | ({type:'SET_SUPPLEMENTAL_ENABLED';enabled:boolean}&Mutation)
  | ({type:'REFRESH_SUPPLEMENTAL'}&Mutation)
  | ({type:'SET_GLOBAL_MODE';mode:ProtectionMode}&Mutation)
  | ({type:'SET_SITE_ALLOWLIST';hostname:string;tabId?:number;value:boolean;includeSubdomains:boolean}&Mutation)
  | ({type:'SET_SOURCE_ENABLED';sourceId:SourceId;enabled:boolean}&Mutation)
  | ({type:'SET_LANGUAGE';language:Language}&Mutation);
export type Result<T> = {ok:true;value:T;revision:number} | {ok:false;error:{code:string;message:string;retryable:boolean}};
export const RESOURCE_TYPES = ['sub_frame','stylesheet','script','image','font','object','xmlhttprequest','ping','media','websocket','webtransport','webbundle','other'] as const;
export const PRIORITY = {block:100,allow:200,customBlock:300,customAllow:400,site:1000,pause:2000} as const;

export function canonicalHost(value: string): string {
  if (!value || value.length > 254 || /[\s/:@*?#[\]\\%]/u.test(value)) throw new Error('invalid_hostname');
  const host = new URL('https://' + value).hostname.toLowerCase().replace(/\.$/, '');
  if (host === 'localhost') return host;
  if (host.length > 253 || !host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) throw new Error('invalid_hostname');
  const suffix = parse(host, {allowPrivateDomains: true});
  if (suffix.isIp || !suffix.domain || !host.includes('.')) throw new Error('unsupported_hostname');
  return host;
}

export function isAllowed(host: string, sites: readonly SiteRule[]): boolean {
  return sites.some(s => s.allowlisted && (s.hostname === host || (s.includeSubdomains && host.endsWith('.' + s.hostname))));
}

export function siteRegex(input: string): string {
  const host = canonicalHost(input).replaceAll('.', '[.]');
  return '^https?://' + host + '[.]?(:[0-9]+)?(/|$)';
}

export function defaultSettings(): SettingsV1 {
  return {schemaVersion:1,revision:0,protectionMode:'enabled',sites:[],sources:SOURCE_IDS.map(id=>({id,enabled:true,kind:'bundled',version:'unbundled',status:'error'})),customRules:[],supplemental:defaultSupplemental(),advancedFilteringEnabled:false,language:'system'};
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid_object');
  return value as Record<string,unknown>;
}
const int = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const bool = (x: unknown): x is boolean => typeof x === 'boolean';
const mode = (x: unknown): x is ProtectionMode => x === 'enabled' || x === 'paused';
const lang = (x: unknown): x is Language => x === 'vi' || x === 'en' || x === 'system';
const source = (x: unknown): x is SourceId => SOURCE_IDS.some(s => s === x);
export function readSettings(value: unknown): SettingsV1 {
  if (value === undefined) return defaultSettings();
  const s = object(value);
  if (s.schemaVersion !== 1 || !int(s.revision) || !mode(s.protectionMode) || !lang(s.language) || !bool(s.advancedFilteringEnabled) || !Array.isArray(s.sites) || s.sites.length > 500 || !Array.isArray(s.sources) || s.sources.length !== SOURCE_IDS.length) throw new Error('migration_failed');
  const ids = new Set<number>(), hosts = new Set<string>();
  const sites = s.sites.map(entry => {
    const e = object(entry);
    if (typeof e.hostname !== 'string' || canonicalHost(e.hostname) !== e.hostname || !bool(e.includeSubdomains) || e.allowlisted !== true || typeof e.createdAt !== 'string' || !int(e.siteRuleId) || e.siteRuleId < 1000 || e.siteRuleId > 1999 || hosts.has(e.hostname) || ids.has(e.siteRuleId)) throw new Error('migration_failed');
    ids.add(e.siteRuleId); hosts.add(e.hostname);
    return {hostname:e.hostname,includeSubdomains:e.includeSubdomains,allowlisted:true as const,createdAt:e.createdAt,siteRuleId:e.siteRuleId};
  });
  const sources = s.sources.map(entry => {
    const e = object(entry);
    if (!source(e.id) || !bool(e.enabled) || e.kind !== 'bundled' || typeof e.version !== 'string' || !['ready','stale','error'].includes(String(e.status))) throw new Error('migration_failed');
    return {id:e.id, enabled:e.enabled, kind:'bundled' as const, version:e.version,status:e.status as FilterSource['status']};
  });
  if (new Set(sources.map(e => e.id)).size !== SOURCE_IDS.length) throw new Error('migration_failed');
  return {schemaVersion:1,revision:s.revision,protectionMode:s.protectionMode,sites,sources,customRules:readCustomRules(s.customRules),supplemental:readSupplemental(s.supplemental),advancedFilteringEnabled:s.advancedFilteringEnabled,language:s.language};
}
function exactKeys(o:Record<string,unknown>, allow:readonly string[]) {
  if (Object.keys(o).some(key=>!allow.includes(key))) throw new Error('invalid_message');
}
export function parseRequest(value:unknown): Request {
  const r=object(value);
  const keys=['type','requestId','expectedRevision'];
  const tab = () => {if(r.tabId !== undefined && !int(r.tabId)) throw new Error('invalid_message');};
  if(r.type==='GET_STATUS'){exactKeys(r,['type','tabId']);tab(); return r as Request;}
  if(r.type==='ADVANCED_REPORT'){exactKeys(r,['type','code']);if(r.code!=='procedural_budget'&&r.code!=='scriptlet_error')throw Error('invalid_message');return r as Request;}
  if(r.type==='GET_DOCUMENT_POLICY'||r.type==='GET_DIAGNOSTICS'||r.type==='CLEAR_DIAGNOSTICS'){exactKeys(r,['type']);return r as Request;}
  if(r.type==='START_PICKER'||r.type==='GET_PICKER'||r.type==='CANCEL_PICKER'){exactKeys(r,['type','tabId']);if(!int(r.tabId))throw Error('invalid_message');return r as Request;}
  if(r.type==='PICKER_RESULT'){exactKeys(r,['type','token','selector','count','truncated']);if(typeof r.token!=='string'||!r.token||r.token.length>128||!int(r.count)||r.count>100||!bool(r.truncated)||!(r.selector===null?r.count===0:safeSelector(r.selector)&&r.count>0))throw Error('invalid_message');return r as Request;}
  if(r.type==='VALIDATE_CUSTOM_RULE'){exactKeys(r,['type','draft']);validateCustomDraft(r.draft);return r as Request;}
  if(typeof r.requestId !== 'string' || !r.requestId || r.requestId.length>128 || !int(r.expectedRevision)) throw new Error('invalid_message');
  switch(r.type){
    case 'SET_GLOBAL_MODE': exactKeys(r,[...keys,'mode']); if(!mode(r.mode))throw new Error('invalid_message');break;
    case 'SET_SITE_ALLOWLIST': exactKeys(r,[...keys,'hostname','tabId','value','includeSubdomains']);tab();if(typeof r.hostname!=='string'||!bool(r.value)||!bool(r.includeSubdomains))throw new Error('invalid_message');canonicalHost(r.hostname);break;
    case 'SET_SOURCE_ENABLED': exactKeys(r,[...keys,'sourceId','enabled']);if(!source(r.sourceId)||!bool(r.enabled))throw new Error('invalid_message');break;
    case 'CONFIRM_PICKER': exactKeys(r,[...keys,'tabId','token']);if(!int(r.tabId)||typeof r.token!=='string'||!r.token||r.token.length>128)throw Error('invalid_message');break;
    case 'ADD_CUSTOM_RULE': exactKeys(r,[...keys,'draft']);validateCustomDraft(r.draft);break;
    case 'REMOVE_CUSTOM_RULE': exactKeys(r,[...keys,'id']);if(!int(r.id)||r.id<2000||r.id>2999)throw new Error('invalid_message');break;
    case 'REFRESH_SUPPLEMENTAL': exactKeys(r,keys);break;
    case 'SET_SUPPLEMENTAL_ENABLED': exactKeys(r,[...keys,'enabled']);if(!bool(r.enabled))throw Error('invalid_message');break;
    case 'SET_ADVANCED': exactKeys(r,[...keys,'enabled']);if(!bool(r.enabled))throw new Error('invalid_message');break;
    case 'SET_LANGUAGE': exactKeys(r,[...keys,'language']);if(!lang(r.language))throw new Error('invalid_message');break;
    default:throw new Error('invalid_message');
  }
  return r as Request;
}

export type Sender = {id?:string;url?:string;frameId?:number;tab?:{id?:number;url?:string}};
export function authorize(request: Request,sender:Sender,id:string):boolean{
  if(sender.id!==id||!sender.url)return false;
  try{
    const url=new URL(sender.url), own=url.protocol==='chrome-extension:' && url.hostname===id && ['/popup.html','/options.html'].includes(url.pathname);
    if(request.type==='GET_DOCUMENT_POLICY'||request.type==='PICKER_RESULT'||request.type==='ADVANCED_REPORT'){
      if(sender.frameId!==0||sender.tab?.id===undefined||!sender.tab.url)return false;
      const top=new URL(sender.tab.url);
      return ['http:','https:'].includes(url.protocol)&&url.origin===top.origin;
    }
    return own;
  }catch{return false;}
}

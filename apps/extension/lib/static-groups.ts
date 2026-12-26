// Build manifest and runtime quota accounting share compiler-produced counts.
import report from '../public/rules/source-registry.json';
if(!['fixture','local-candidate'].includes(report.mode))throw Error('unsupported_source_mode');
export const SOURCE_MODE=report.mode==='local-candidate'?'local-candidate':'synthetic-fixture';
export const SOURCE_REGISTRY=report.sources;
export const STATIC_GROUPS=report.sources.flatMap(source=>[
 {source:source.id,id:source.id+'-core',count:source.core,core:true},
 ...(source.optional?[{source:source.id,id:source.id+'-optional',count:source.optional,core:false}]:[])
]);
export const STATIC_IDS=STATIC_GROUPS.map(group=>group.id);
export const CORE_IDS=STATIC_GROUPS.filter(group=>group.core).map(group=>group.id);
export const OPTIONAL_IDS=STATIC_GROUPS.filter(group=>!group.core).map(group=>group.id);
export const STATIC_COUNTS=Object.fromEntries(STATIC_GROUPS.map(group=>[group.id,group.count]));

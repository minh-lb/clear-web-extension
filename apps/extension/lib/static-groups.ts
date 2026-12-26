// Build manifest and runtime quota accounting share compiler-produced counts.
import report from '../public/rules/compilation-report.json';
export const STATIC_GROUPS=report.sources.flatMap(source=>[
 {source:source.id,id:source.id+'-core',count:source.counts.core,core:true},
 ...(source.counts.optional?[{source:source.id,id:source.id+'-optional',count:source.counts.optional,core:false}]:[])
]);
export const STATIC_IDS=STATIC_GROUPS.map(group=>group.id);
export const CORE_IDS=STATIC_GROUPS.filter(group=>group.core).map(group=>group.id);
export const OPTIONAL_IDS=STATIC_GROUPS.filter(group=>!group.core).map(group=>group.id);
export const STATIC_COUNTS=Object.fromEntries(STATIC_GROUPS.map(group=>[group.id,group.count]));

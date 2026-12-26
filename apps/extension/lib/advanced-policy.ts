import {safeSelector} from './selector-css';
export type Predicate={kind:'textContains';value:string}|{kind:'attributeEquals';name:'data-ad-status';value:string};
export type Procedure={id:string;selector:string;predicate:Predicate};
const HOST='example.test';
const CATALOG:readonly Procedure[]=[
 {id:'fixture-text-ad',selector:'.fixture-sponsored',predicate:{kind:'textContains',value:'sponsored fixture'}},
 {id:'fixture-attribute-ad',selector:'.fixture-promo',predicate:{kind:'attributeEquals',name:'data-ad-status',value:'fixture-ad'}}
];
const SCRIPT='fixture-scroll-unlock';
export function advancedPolicy(host:string,optIn:boolean,mode:string,sources:readonly string[]){
 const enabled=host===HOST&&optIn&&mode==='enabled'&&sources.includes('ads');
 return{proceduralIds:enabled?CATALOG.map(p=>p.id):[],scriptletIds:enabled?[SCRIPT]:[]};
}
export function selectCatalog(host:string,scripts:unknown,procedures:unknown){
 if(host!==HOST||!Array.isArray(scripts)||!Array.isArray(procedures))return{scriptlets:[],procedures:[]};
 return{scriptlets:scripts.includes(SCRIPT)?[SCRIPT]:[],procedures:CATALOG.filter(p=>procedures.includes(p.id)&&safeSelector(p.selector))};
}
export function normalText(value:string):string{return value.slice(0,256).normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase().slice(0,256);}
export function matchPredicate(predicate:Predicate,text:string,attr:string|null):boolean{
 return predicate.kind==='textContains'?normalText(text).includes(predicate.value):attr===predicate.value;
}
// Fixed-size queue: avoids Array.shift() cost for each mutation node.
export class BoundedQueue<T>{
 private values:Array<T|undefined>;private head=0;private size=0;
 constructor(private capacity:number){if(capacity<1)throw Error('invalid_capacity');this.values=new Array(capacity);}
 get length(){return this.size;}
 push(value:T):boolean{if(this.size===this.capacity)return false;this.values[(this.head+this.size)%this.capacity]=value;this.size++;return true;}
 shift():T|undefined{if(!this.size)return;const value=this.values[this.head];this.values[this.head]=undefined;this.head=(this.head+1)%this.capacity;this.size--;return value;}
 clear(){this.values.fill(undefined);this.head=0;this.size=0;}
}

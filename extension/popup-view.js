const key='einer-popup-view';
export function readView(storage=localStorage) {
 try {
  const state=JSON.parse(storage.getItem(key)||'{}');
  return {tab:['application','profile','settings'].includes(state.tab)?state.tab:null,
   expanded:Array.isArray(state.expanded)?state.expanded.filter(id=>typeof id==='string').slice(0,100):[],
   scroll:Object.fromEntries(['application','profile','settings'].map(id=>[id,Math.min(1e6,Math.max(0,Number(state.scroll?.[id])||0))]))};
 }catch{return {tab:null,expanded:[],scroll:{}};}
}
export function saveView(state,storage=localStorage){try{storage.setItem(key,JSON.stringify(state));}catch{}}

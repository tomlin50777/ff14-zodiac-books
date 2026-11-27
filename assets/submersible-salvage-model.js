(function (root) {
'use strict';
const D=root.SubSalvageData, V=root.SubVoyageData;
const seaNames={deep:'溺沒海',ash:'灰海',jade:'翠浪海',siren:'妖歌海',lilac:'紫礁海',south:'南蒼茫洋'};
const seaAlias={siren:'賽蓮海'};
const nodes=new Map(Object.entries(V.maps).flatMap(([map,v])=>v.nodes.map(n=>[n.id,{map,code:n.code,rank:n.rank,sea:seaNames[map],id:n.id}])));
const fold=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").trim();
const items=D.items.map(([id,name,en,group,rows])=>({id:String(id),name,en,group,material:D.materials[id],search:fold([name,en,...(D.aliases[id]||[])].join(' ')),sources:rows.map(([key,threshold])=>({...nodes.get(key),threshold}))}));
const byId=new Map(items.map(item=>[item.id,item]));
const openSource=(opened,s)=>opened?.[s.map]?.[s.code]===true;
function find({query='',group='',map='',node='',opened=null}={}){
 const tokens=fold(query).split(/\s+/u).filter(Boolean);
 return items.filter(i=>(!group||i.group===group)&&tokens.every(t=>i.search.includes(t))&&i.sources.some(s=>(!map||s.map===map)&&(!node||s.code===node)&&(!opened||openSource(opened,s)))).sort((a,b)=>a.name.localeCompare(b.name,'zh-Hant'));
}
function evaluate(item,ship,opened,E){
 if(!item)return [];
 return item.sources.filter(s=>openSource(opened,s)).map(s=>{
  const voyage=E.calculate(ship,s.map,[s.code],opened);
  const reasons=[];
  if(!voyage.ability.valid)reasons.push('配裝未完成');
  if(!ship.enabled)reasons.push('船隻未啟用');
  if(ship.rank<s.rank)reasons.push('等級不足（需要 R'+s.rank+'）');
  if(voyage.ability.valid&&voyage.range>voyage.ability.range)reasons.push('航距不足（需要 '+voyage.range+'）');
  if(s.threshold!==null&&voyage.ability.valid&&voyage.ability.surveillance<s.threshold)reasons.push('探查不足（目前 '+voyage.ability.surveillance+'）');
  return {...s,reasons,seconds:voyage.ability.valid?voyage.seconds:null,canReach:voyage.valid,eligible:voyage.valid&&!reasons.length&&s.threshold!==null};
 });
}
root.SubSalvage={nodes,seaNames,seaAlias,items,find,byId,evaluate,openSource};
})(window);

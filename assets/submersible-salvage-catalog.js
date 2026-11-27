(() => {
'use strict';
const M=window.SubSalvage,$=id=>document.getElementById(id);
const query=$('catalog-query'),group=$('catalog-group'),map=$('catalog-map'),node=$('catalog-node'),list=$('catalog-items'),more=$('catalog-more'),back=$('catalog-return'),clear=$('catalog-clear');
const limitStep=30;let limit=limitStep, expanded=new Set(), jump=null, restoring=false;
const make=(tag,text,cls)=>{const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;};
const options=(el,entries)=>el.replaceChildren(...entries.map(([id,title])=>new Option(title,id)));
const seas=Object.entries(M.seaNames);
options(group,[['','全部類別'],...['樂譜','家具','寵物','素材','其他'].map(x=>[x,x])]);
options(map,[['','全部海域'],...seas]);
function setNodes(point=''){
 options(node,[['',map.value?'全部航點':'先選海域'],...[...M.nodes.values()].filter(n=>n.map===map.value).map(n=>[n.code,n.code+' · R'+n.rank])]);
 node.disabled=!map.value;if([...node.options].some(o=>o.value===point))node.value=point;
}
const values=()=>({q:query.value,g:group.value,sea:map.value,point:node.value});
function apply(v){
 query.value=v.q||'';group.value=v.g||'';if(!group.value)group.value='';
 map.value=v.sea||'';if(!map.value)map.value='';setNodes(v.point);
}
function write(kind='replaceState',saved={}){
 const v=values(),p=new URLSearchParams();
 for(const [key,val] of Object.entries(v))if(val)p.set(key,val);
 const url=location.href.split(/[?#]/)[0]+(p.size?'?'+p.toString():'');
 try{history[kind]({...history.state,compactCatalog:{v,jump,limit,expanded:[...expanded],...saved}},'',url);}catch(_){}
}
function gotoPoint(src,trigger){
 const focus=trigger.dataset.pointLink;
 write('replaceState',{scroll:window.scrollY,focus});
 jump={fromPoint:true};
 apply({sea:src.map,point:src.code});limit=limitStep;expanded=new Set();
 write('pushState');render(false);
 window.scrollTo(0,0);back.focus({preventScroll:true});
}
function rowDetails(item){
 const tr=make('tr','','compact-detail-row'),td=make('td');td.colSpan=2;
 td.append(make('span',item.en,'compact-muted'));
 if(item.material)td.append(make('span',' · '+item.material,'compact-muted'));
 tr.append(td);return tr;
}
function render(save=true){
 const rows=M.find({query:query.value,group:group.value,map:map.value,node:node.value});
 const frag=document.createDocumentFragment();
 for(const item of rows.slice(0,limit)){
  const sources=item.sources.filter(s=>(!map.value||s.map===map.value)&&(!node.value||s.code===node.value));
  const row=make('tr','','compact-loot-row');row.dataset.itemId=item.id;
  const title=make('th');title.scope='row';
  const btn=make('button','','compact-text compact-item-trigger');btn.type='button';btn.dataset.item=item.id;
  btn.append(make('span',expanded.has(item.id)?'▾':'▸','compact-disclosure'),make('span',item.name));
  btn.setAttribute('aria-expanded',String(expanded.has(item.id)));
  title.append(btn,make('small',item.material?'樂譜素材':item.group,'compact-type'));
  const dest=make('td','','compact-loot-dest');
  if(node.value){
   const s=sources[0];dest.append(make('span','R'+s.rank+' · '+(s.threshold===null?'探查待確認':'探查 ≥ '+s.threshold),'compact-muted'));
  }else{
   const groups=new Map();
   for(const src of sources){if(!groups.has(src.sea))groups.set(src.sea,[]);groups.get(src.sea).push(src);}
   for(const [sea,points] of groups){
    const g=make('span','','compact-sea');g.append(make('span',sea,'compact-muted'));
    for(const s of points){
     const link=make('button','','compact-point');link.type='button';link.dataset.pointLink=item.id+':'+s.id;
     link.append(make('b',s.code));
     if(s.threshold!==null)link.append(make('small','R'+s.rank+' · 探查 ≥ '+s.threshold,'compact-point-stat'));
     else if(sources.some(x=>x.threshold!==null))link.append(make('small','？','compact-point-stat'));
     link.setAttribute('aria-label','查看'+s.sea+' '+s.code+'的掉落');link.onclick=()=>gotoPoint(s,link);g.append(link);
    }
    dest.append(g);
   }
   if(sources.some(s=>s.threshold===null))dest.append(make('span',sources.some(s=>s.threshold!==null)?'？探查待確認':'探查待確認','compact-unverified'));
  }
  row.append(title,dest);frag.append(row);
  if(expanded.has(item.id))frag.append(rowDetails(item));
 }
 list.replaceChildren(frag);
 $('catalog-source-heading').textContent=node.value?'航點條件':'打撈航點';
 const where=node.value?M.seaNames[map.value]+' '+node.value+' · ':'';
 $('catalog-count').textContent=where+rows.length+' 件道具';
 $('catalog-empty').hidden=!!rows.length;$('catalog-table').hidden=!rows.length;
 more.hidden=rows.length<=limit;back.hidden=!jump;clear.hidden=!(query.value||group.value||map.value||node.value);
 if(save&&!restoring)write();
}
function restore(event){
 restoring=true;
 const saved=event?.state?.compactCatalog??history.state?.compactCatalog;
 const p=new URLSearchParams(location.search);
 const v=saved?.v??{q:p.get('q'),g:p.get('g')??p.get('group'),sea:p.get('sea'),point:p.get('point')};
 jump=saved?.jump||null;limit=saved?.limit||limitStep;expanded=new Set(saved?.expanded||[]);
 apply(v);render(false);
 if(event&&saved?.scroll!==undefined){
  requestAnimationFrame(()=>{window.scrollTo(0,saved.scroll); if(saved.focus)list.querySelector('[data-point-link="'+CSS.escape(saved.focus)+'"]')?.focus({preventScroll:true});});
 }
 restoring=false;
}
function filtered(){limit=limitStep;expanded.clear();render();}
query.addEventListener('input',e=>{if(!e.isComposing)filtered();});query.addEventListener('compositionend',filtered);
group.onchange=node.onchange=filtered;map.onchange=()=>{setNodes();filtered();};
clear.onclick=()=>{apply({});filtered();query.focus();};
back.onclick=()=>history.back();
more.onclick=()=>{const prior=limit;limit+=limitStep;render();list.querySelectorAll('[data-item]')[prior]?.focus({preventScroll:false});};
list.addEventListener('click',e=>{
 const b=e.target.closest('[data-item]');if(!b)return;
 const id=b.dataset.item;expanded.has(id)?expanded.delete(id):expanded.add(id);render();
 list.querySelector('[data-item="'+CSS.escape(id)+'"]')?.focus({preventScroll:true});
});
if('scrollRestoration'in history)history.scrollRestoration='manual';
addEventListener('popstate',restore);restore();write();
})();

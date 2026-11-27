(() => {
'use strict';
const M=window.SubSalvage,E=window.SubVoyageEngine;
let context=null,picked=null,limit=18;
const make=(tag,text,cls)=>{const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;};
const duration=s=>Number.isFinite(s)?Math.floor(s/3600)+' 小時 '+Math.floor(s%3600/60)+' 分':'—';
const dialog=document.createElement('dialog');
dialog.className='salvage-picker salvage-picker-inline';dialog.setAttribute('aria-labelledby','salvage-picker-title');
dialog.innerHTML='<div class="salvage-picker-head"><h2 id="salvage-picker-title">選擇打撈道具</h2><button type="button" class="salvage-close" aria-label="關閉選擇打撈道具">×</button></div><div class="salvage-toolbar"><label>道具<input type="search" placeholder="搜尋道具或樂譜" autofocus></label><label>類別<select class="salvage-picker-group"></select></label><label>海域<select class="salvage-picker-sea"></select></label></div><p class="salvage-result-title" role="status"></p><section class="salvage-picker-scroll" aria-label="可選打撈道具"><div class="salvage-inline-results"></div><button type="button" class="salvage-more" hidden>顯示更多</button></section><div class="salvage-picker-actions"><span class="salvage-pick-name"></span><button type="button" class="salvage-dismiss">取消</button><button type="button" class="salvage-confirm">設為打撈目標</button></div>';
document.body.append(dialog);
const $=s=>dialog.querySelector(s),q=$('input'),grp=$('.salvage-picker-group'),sea=$('.salvage-picker-sea'),list=$('.salvage-inline-results'),confirm=$('.salvage-confirm'),more=$('.salvage-more');
grp.replaceChildren(new Option('全部類別',''),...['樂譜','家具','寵物','素材','其他'].map(v=>new Option(v,v)));
sea.replaceChildren(new Option('全部海域',''),...Object.entries(M.seaNames).map(([id,n])=>new Option(n,id)));
function selectItem(id){
 picked=id;confirm.disabled=!id;
 $('.salvage-pick-name').textContent=M.byId.get(id)?.name||'';
 for(const b of list.querySelectorAll('[data-item]')){
  const on=b.dataset.item===id;b.setAttribute('aria-pressed',String(on));b.closest('article').classList.toggle('salvage-inline-selected',on);
 }
}
function render(reset=true){
 const found=M.find({query:q.value,group:grp.value,map:sea.value,opened:context.opened});
 if(!found.some(x=>x.id===picked))picked=null;
 const frag=document.createDocumentFragment();
 for(const i of found.slice(0,limit)){
  const rows=M.evaluate(i,context.ship,context.opened,E).filter(r=>!sea.value||r.map===sea.value).sort((a,b)=>Number(b.eligible)-Number(a.eligible)||Number(b.canReach)-Number(a.canReach));
  const article=make('article','','salvage-inline-card');
  const btn=make('button','','salvage-inline-title salvage-inline-choice');btn.type='button';btn.dataset.item=i.id;
  btn.append(make('strong',i.name),make('span','可跑 '+rows.filter(r=>r.eligible).length+'／已開 '+rows.length,'salvage-muted'));
  article.append(btn);
  if(i.material)article.append(make('small','打撈製作素材','salvage-chip'));
  const entries=make('div','','salvage-inline-sources');
  for(const r of rows){
   const entry=make('div','','salvage-inline-source'),status=r.reasons.join('、')||(r.eligible?'本艇可跑':'可到達，探查待確認');
   entry.append(make('strong',r.sea+' '+r.code),make('span',status,'salvage-chip '+(r.eligible?'salvage-good':r.reasons.length?'salvage-blocked':'salvage-unknown')),
    make('small','R'+r.rank+' · '+(r.threshold===null?'探查待確認':'觀測探查 ≥ '+r.threshold)+' · 往返 '+duration(r.seconds),'salvage-muted'));
   entries.append(entry);
  }
  if(rows.length>3&&found.length>1){const d=make('details');d.append(make('summary','展開 '+rows.length+' 個航點'),entries);article.append(d);}
  else article.append(entries);
  frag.append(article);
 }
 list.replaceChildren(frag);selectItem(picked);
 more.hidden=found.length<=limit;
 if(reset)$('.salvage-picker-scroll').scrollTop=0;
 $('.salvage-result-title').textContent=found.length?found.length+' 件道具':q.value||grp.value||sea.value?'沒有符合的道具':'目前工房沒有已開航點的打撈紀錄';
}
function filter(){limit=18;render();}
q.oninput=e=>{if(!e.isComposing)filter();};q.addEventListener('compositionend',filter);
grp.onchange=sea.onchange=filter;
list.onclick=e=>{const b=e.target.closest('[data-item]');if(b)selectItem(b.dataset.item);};
more.onclick=()=>{const prior=limit;limit+=18;render(false);list.querySelectorAll('[data-item]')[prior]?.focus();};
function finish(){
 const trigger=context?.trigger;context=null;picked=null;
 if(dialog.open)dialog.close();
 if(trigger?.isConnected&&!trigger.closest('[hidden]'))trigger.focus({preventScroll:true});
}
$('.salvage-close').onclick=$('.salvage-dismiss').onclick=finish;
dialog.addEventListener('cancel',e=>{e.preventDefault();finish();});
dialog.addEventListener('close',()=>{if(!dialog.open&&context)finish();});
confirm.onclick=()=>{const item=M.byId.get(picked);if(item&&context?.commit(item.id)===true)finish();};
window.SubSalvagePicker={
 open(config){
  if(dialog.open)return;
  context=config;picked=config.id||null;q.value='';grp.value='';sea.value='';
  if(picked&&M.byId.get(picked))q.value=M.byId.get(picked).name;
  filter();dialog.showModal();q.focus({preventScroll:true});q.select();
 },
 invalidate(key){if(dialog.open&&context?.key!==key)finish();}
};
})();

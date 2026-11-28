(() => {
  "use strict";
  const script=document.currentScript;
  const dir=new URL(".",script.src);
  const fileVersion=new URL(script.src).searchParams.get("v")||"130";
  const load=(names)=>names.reduce((wait,name)=>wait.then(()=>new Promise((resolve,reject)=>{
    const s=document.createElement("script");
    s.src=new URL(name+".js?v="+fileVersion,dir);
    s.onload=resolve;
    s.onerror=()=>{s.remove();reject(new Error("辨識元件載入失敗，請重試。"));};
    document.head.append(s);
  })),Promise.resolve());
  let readerPromise;
  const getReader=()=>readerPromise ||= load(["submarine-inventory-digit-data","submarine-inventory-icon-data","submarine-inventory-reader"])
    .then(()=>window.FF14InventoryReader).catch(e=>{readerPromise=null;throw e;});
  const $=id=>document.getElementById(id);
  const node=(tag,text,className)=>{
    const e=document.createElement(tag);
    if(text!=null)e.textContent=text;
    if(className)e.className=className;
    return e;
  };
  const button=(label,action,className)=>{
    const b=node("button",label,className);b.type="button";b.onclick=action;return b;
  };
  const nformat=new Intl.NumberFormat("zh-TW");
  window.bindFF14InventoryImport=({items,preferredItems,readHoldings,applyHoldings,onApplied})=>{
    const open=$("craft-inventory-open"),dialog=$("craft-inventory-import"),file=$("craft-inventory-file");
    const problem=$("craft-inventory-review"), list=$("craft-inventory-preview"), pages=$("craft-inventory-pages");
    const status=$("craft-inventory-status"), apply=$("craft-inventory-apply"), pending=$("craft-inventory-pending");
    const source=$("craft-inventory-page"), selectFile=$("craft-inventory-choose"), close=$("craft-inventory-close");
    const labels=Object.entries(items).sort((a,b)=>a[1].name.localeCompare(b[1].name,"zh-TW"));
    let views=new Map(), choices=new Map(), token=0, running=false, active=null, ambiguousPage=null;
    const tell=(msg,error=false)=>{status.textContent=msg;status.classList.toggle("has-error",error);};
    function reset(){
      token++;running=false;views=new Map();choices=new Map();active=null;ambiguousPage=null;file.value="";
      source.value="";pending.hidden=true;
    }
    open.onclick=()=>{reset();tell("貼上或選擇同一位僱員的背包截圖。");render();dialog.showModal();};
    close.onclick=()=>dialog.close();
    dialog.addEventListener("close",()=>{reset();open.focus({preventScroll:true});});
    selectFile.onclick=()=>file.click();
    file.addEventListener("change",()=>{
      const img=file.files?.[0];file.value="";
      if(img)void ingest(img);
    });
    document.addEventListener("paste",event=>{
      if(!dialog.open)return;
      const img=Array.from(event.clipboardData?.files||[]).find(f=>f.type.startsWith("image/"));
      if(img){event.preventDefault();void ingest(img);}
    });
    source.addEventListener("change",()=>{
      if(ambiguousPage&&source.value)add(ambiguousPage,Number(source.value));
    });
    $("craft-inventory-skip-page").onclick=()=>{
      ambiguousPage=null;source.value="";pending.hidden=true;
      tell("已略過這張截圖。");render();
    };
    async function ingest(img){
      if(running||ambiguousPage)return;
      const current=++token;running=true;tell("正在辨識…");render();
      // Let native controls repaint before processing.
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      try{
        const r=await (await getReader()).read(img);
        if(current!==token||!dialog.open)return;
        running=false;
        if(r.page){add(r,r.page);return;}
        ambiguousPage=r;pending.hidden=false;source.value="";source.focus();
        tell("辨識不到分頁，請選擇這張圖的頁碼。");
      }catch(e){
        if(current!==token||!dialog.open)return;
        running=false;tell(e.message||"這張圖無法辨識。",true);
      }
      render();
    }
    function add(r,index){
      const old=views.get(index);
      if(old&&old.slots.length>r.slots.length){
        // A sparse recapture may have omitted items. Keep the old snapshot
        // unless the player explicitly removes it before importing again.
        ambiguousPage=null;pending.hidden=true;
        tell("這張同頁截圖的有料格數較少，已保留原頁。若確定要換，先移除原頁再貼。",true);
        render();return;
      }
      if(old&&old.hash===r.hash){
        ambiguousPage=null;pending.hidden=true;active=index;
        tell("這張已匯入，沒有重複計算。");render();return;
      }
      const before=summary().totals;
      for(const s of r.slots){
        s.candidates=[...new Set(s.candidates.filter(id=>Object.hasOwn(items,id)))];
        s.suggestion=s.id?null:s.candidates.length===1?s.candidates[0]:null;
        s.accepted=false;
        s.id=s.id||s.suggestion;
        s.group=s.suggestion?"suggested":!s.id&&!s.candidates.length?"unmatched":s.id&&s.quantity!=null?"known":"other";
      }
      views.set(index,r);active=index;ambiguousPage=null;invalidateChoices(before);
      pending.hidden=true;source.value="";
      tell(old?"已換成本頁的新截圖。":"已讀取第 "+index+" 頁。");
      render();
    }
    const skipValue="skip";
    function summary(){
      const totals=new Map();
      let unresolved=0;
      for(const v of views.values())for(const s of v.slots){
        if(s.skip)continue;
        if(!eligible(s)){unresolved++;continue;}
        totals.set(s.id,(totals.get(s.id)||0)+s.quantity);
      }
      return {totals,unresolved};
    }
    const eligible=s=>!s.skip&&s.id&&s.quantity!=null&&(!s.suggestion||s.accepted);
    function invalidateChoices(before){
      const after=summary().totals;
      for(const id of choices.keys())if(before.get(id)!==after.get(id))choices.delete(id);
    }
    function renderReview(){
      problem.replaceChildren();
      const group=views.get(active);
      if(!group){problem.hidden=true;return;}
      problem.hidden=false;
      const preferred=new Set(preferredItems?.()||[]);
      const suggested=group.slots.filter(s=>s.group==="suggested");
      const rowsBySlot=new Map();
      const heading=node("div",null,"craft-import-review-head");
      const count=node("h3",null,"craft-import-subtitle");
      heading.append(count);
      const batch=button("全選推測項目",()=>{
        const batchable=suggested.filter(s=>!s.skip&&s.id===s.suggestion&&s.quantity!=null);
        const target=batchable.some(s=>!s.accepted);
        const before=summary().totals;
        for(const s of batchable){s.accepted=target;rowsBySlot.get(s)?.();}
        invalidateChoices(before);updateReviewCount();renderSummary();renderTabs();
      });
      if(suggested.length)heading.append(batch);
      problem.append(heading);
      const edit=(s)=>{
        const row=node("div",null,"craft-import-slot");
        const position=(s.r+1)+" 列 "+(s.c+1)+" 格";
        row.dataset.slot=(s.r*10+s.c).toString();
        row.dataset.bucket=s.group;
        const photo=group.crop(s.r,s.c);
        photo.setAttribute("role","img");photo.setAttribute("aria-label",position);
        const title=node("span",position,"craft-import-position");
        const visual=node("div",null,"craft-import-slot-image");visual.append(photo,title);
        const controls=node("div",null,"craft-import-slot-fields");
        const selector=node("select");
        const prompt=node("option","選品名");prompt.value="";selector.append(prompt);
        const skip=node("option","不匯入這格");skip.value=skipValue;selector.append(skip);
        const candidates=new Set(s.candidates);
        const choicesInOrder=[...candidates].sort((a,b)=>Number(preferred.has(b))-Number(preferred.has(a)));
        const opts=(entries,groupName)=>{
          if(!entries.length)return;
          const optgroup=node("optgroup");optgroup.label=groupName;
          for(const id of entries){const opt=node("option",items[id].name);opt.value=id;optgroup.append(opt);}
          selector.append(optgroup);
        };
        opts(choicesInOrder,"可能是");
        opts(labels.filter(([id])=>!candidates.has(id)&&preferred.has(id)).map(([id])=>id),"本次備料");
        opts(labels.filter(([id])=>!candidates.has(id)&&!preferred.has(id)).map(([id])=>id),"其他製作素材");
        selector.setAttribute("aria-label",position+"品名");
        selector.value=s.skip?skipValue:s.id||"";
        const qty=node("input");qty.type="text";qty.inputMode="numeric";qty.maxLength=3;
        qty.setAttribute("aria-label",position+"數量");
        qty.value=s.quantity??"";qty.placeholder="數量";
        const notes=node("div",null,"craft-import-match");
        let check,label;
        if(s.suggestion){
          label=node("label",null,"craft-import-guess");
          check=node("input");check.type="checkbox";check.setAttribute("aria-label","採用 "+position+" 品名");
          const badge=node("span");
          label.append(check,badge);notes.append(label);
          check.onchange=()=>change(()=>{s.accepted=check.checked;});
        }
        function change(action){
          const before=summary().totals;
          action();mark();invalidateChoices(before);updateReviewCount();renderSummary();renderTabs();
        }
        const storeChoice=value=>change(()=>{
          s.skip=value===skipValue;s.id=value&&!s.skip?value:null;
          if(s.suggestion)s.accepted=!!s.id&&s.id!==s.suggestion;
        });
        selector.onchange=()=>storeChoice(selector.value);
        qty.oninput=()=>change(()=>{
          qty.value=qty.value.replace(/[^0-9]/g,"");
          s.quantity=/^[1-9][0-9]{0,2}$/.test(qty.value)?Number(qty.value):null;
        });
        const chips=[];
        if(!s.suggestion&&s.candidates.length>1)for(const id of choicesInOrder){
          const chip=button(items[id].name,()=>{selector.value=id;storeChoice(id);selector.focus({preventScroll:true});},"craft-import-chip");
          chips.push([id,chip]);notes.append(chip);
        }
        function mark(){
          row.dataset.reviewed=s.skip?"skipped":eligible(s)?"confirmed":"";
          qty.disabled=!!s.skip;
          if(check){
            check.checked=s.accepted;check.disabled=!!s.skip||!s.id||s.quantity==null;
            label.querySelector("span").textContent=s.id&&s.id!==s.suggestion?"已更正":"推測";
          }
          for(const [id,chip] of chips)chip.setAttribute("aria-pressed",String(id===s.id));
        }
        rowsBySlot.set(s,mark);mark();
        controls.append(selector,qty);
        row.append(visual,controls);
        if(notes.childElementCount)row.append(notes);
        return row;
      };
      const mount=(slots,parent)=>{
        if(!slots.length)return;
        const rows=node("div",null,"craft-import-review-list");rows.append(...slots.map(edit));parent.append(rows);
      };
      mount(suggested,problem);
      const other=group.slots.filter(s=>s.group==="other");
      if(other.length){
        problem.append(node("h4","多個候選或數量待補","craft-import-group"));
        mount(other,problem);
      }
      for(const [key,title] of [["unmatched","未辨識"],["known","已辨識"]]){
        const slots=group.slots.filter(s=>s.group===key);
        if(!slots.length)continue;
        const details=node("details",null,"craft-import-reviewed");details.dataset.bucket=key;
        details.append(node("summary",title+" · "+slots.length+" 格"));problem.append(details);
        details.addEventListener("toggle",()=>{
          if(details.open&&!details.querySelector(".craft-import-review-list"))mount(slots,details);
        });
      }
      if(!group.slots.length)problem.append(node("p","這頁沒有素材。","craft-import-empty"));
      function refreshControls(){
        const countWaiting=group.slots.filter(s=>!s.skip&&!eligible(s)).length;
        count.textContent=suggested.length?"推測 "+suggested.length+" 格":"待確認 "+countWaiting+" 格";
        const batchable=suggested.filter(s=>!s.skip&&s.id===s.suggestion&&s.quantity!=null);
        batch.disabled=!batchable.length;
        batch.textContent=batchable.length&&batchable.every(s=>s.accepted)?"取消全選":"全選推測項目";
      }
      heading.refreshControls=refreshControls;
      refreshControls();
    }
    function updateReviewCount(){problem.querySelector(".craft-import-review-head")?.refreshControls();}
    function renderTabs(){
      pages.replaceChildren();
      for(const [index,v] of [...views.entries()].sort((a,b)=>a[0]-b[0])){
        const group=node("span",null,"craft-import-tab");
        const un=v.slots.filter(s=>!s.skip&&!eligible(s)).length;
        const tab=button("第 "+index+" 頁"+(un?" · "+un+" 格待確認":""),()=>{active=index;render();pages.querySelector('[aria-pressed="true"]')?.focus();});
        tab.setAttribute("aria-pressed",String(active===index));group.append(tab);
        const remove=button("×",()=>{
          const before=summary().totals;views.delete(index);invalidateChoices(before);
          if(active===index)active=[...views.keys()][0]??null;
          tell("已移除第 "+index+" 頁。"); render();selectFile.focus();
        });
        remove.setAttribute("aria-label","移除第 "+index+" 頁");group.append(remove);pages.append(group);
      }
    }
    function renderSummary(){
      const {totals,unresolved}=summary(), current=readHoldings();
      const rows=[...totals.entries()].filter(([id,n])=>n!==(current[id]||0))
        .sort((a,b)=>items[a[0]].name.localeCompare(items[b[0]].name,"zh-TW"));
      const picked=(id,n)=>choices.has(id)?choices.get(id):n>=(current[id]||0);
      list.replaceChildren();
      list.hidden=!views.size;
      if(views.size){
        list.append(node("h3","持有量變更","craft-import-subtitle"));
        if(unresolved)list.append(node("p","尚有 "+unresolved+" 格未納入合計。","craft-import-empty"));
        if(!rows.length)list.append(node("p","尚無可套用的數量變更。","craft-import-empty"));
        else{
          const table=node("table",null,"craft-import-table");
          const head=node("thead"),tr=node("tr");
          for(const name of ["套用","品名","目前持有","截圖合計"]){const th=node("th",name);th.scope="col";tr.append(th);}
          head.append(tr);const body=node("tbody");
          for(const [id,n] of rows){
            const row=node("tr"),cb=node("input"),check=node("td");
            cb.type="checkbox";cb.checked=picked(id,n);
            cb.setAttribute("aria-label","套用 "+items[id].name);
            cb.onchange=()=>{choices.set(id,cb.checked);refreshApply();};
            check.append(cb);row.append(check,node("th",items[id].name),node("td",nformat.format(current[id]||0)),node("td",nformat.format(n)));
            if(n<(current[id]||0))row.dataset.decrease="true";
            row.querySelector("th").scope="row";
            body.append(row);
          }
          table.append(head,body);list.append(table);
        }
      }
      function refreshApply(){
        const length=rows.filter(([id,n])=>picked(id,n)).length;
        apply.disabled=running||!!ambiguousPage||!length;
        apply.textContent=length?"套用 "+length+" 筆":"套用持有量";
      }
      apply.onclick=()=>{
        const updates=rows.filter(([id,n])=>picked(id,n)).map(([id,n])=>[id,current[id]||0,n]);
        if(!updates.length)return;
        if(!applyHoldings(updates)){
          choices.clear();renderSummary();tell("未能儲存，請核對目前數量後再試。",true);return;
        }
        dialog.close();onApplied(updates.length,unresolved);
      };
      refreshApply();
    }
    function render(){
      selectFile.disabled=running||!!ambiguousPage;
      renderTabs();renderReview();renderSummary();
    }
  };
})();

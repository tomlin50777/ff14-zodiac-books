(function () {
  "use strict";

  const data = window.FF14_SUBMARINE_CRAFTING;
  const engine = window.SubCraftEngine;
  const byId = (id) => document.getElementById(id);
  const ui = {
    parts: byId("craft-parts"), prefill: byId("craft-prefill"),
    count: byId("craft-plan-count"), unsupported: byId("craft-unsupported"),
    intermediates:byId("craft-intermediates"),
    handins:byId("craft-handins"), phases: byId("craft-phases"), materials: byId("craft-materials"),
    credits: byId("craft-credits")
  };
  if (!ui.parts) return;
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const empty = (text) => el("p", text, "sub-craft-empty");
  if (!data || !engine) {
    ui.parts.append(empty("製作資料未載入。"));
    return;
  }

  const slots = ["船體", "船尾", "船首", "艦橋"];
  const models = ["", "鯊魚", "甲鱟", "鬚鯨", "腔棘魚", "希爾德拉"];
  const quantities = Object.create(null);
  const direct = new Set();
  const unsupportedSelections = new Set();
  const partBodies = [], partOptions = [];
  let onlyNeeded=true,lastCover=null,lastSelection=null,unsupportedCleared=false;
  let selectionTimer=0;
  const clearButton=byId("craft-clear"),undoCard=byId("craft-clear-undo");
  const undoSeconds=byId("craft-undo-seconds"),clearStatus=byId("craft-clear-status");
  // A shorter page can otherwise clamp the scroll position, even with a fixed toast.
  const clearScrollSpace="--craft-clear-scroll-space";
  const releaseClearScroll=()=>document.body.style.removeProperty(clearScrollSpace);
  window.addEventListener("scroll",()=>{
    if(window.scrollY===0)releaseClearScroll();
  },{passive:true});
  function endClearUndo(){
    const needsFocus=undoCard.contains(document.activeElement);
    clearTimeout(selectionTimer);
    lastSelection=null;
    undoCard.hidden=true;
    if(needsFocus)clearButton.focus({preventScroll:true});
  }
  function tickClearUndo(){
    const remaining=lastSelection?lastSelection.deadline-Date.now():0;
    if(remaining<=0){endClearUndo();return;}
    undoSeconds.textContent=String(Math.ceil(remaining/1000));
    selectionTimer=setTimeout(tickClearUndo,remaining%1000||1000);
  }
  const controls=document.querySelector(".craft-list-controls");
  const setListOffset=()=>controls.parentElement.style.setProperty("--craft-controls-height",Math.ceil(controls.getBoundingClientRect().height)+"px");
  if(typeof ResizeObserver==='function')new ResizeObserver(setListOffset).observe(controls);
  setListOffset();

  const jumpTo = target => {
    target.focus({preventScroll:true});
    target.scrollIntoView({block:"start",behavior:"instant"});
  };
  document.querySelector(".craft-jump").addEventListener("click",event=>{
    const link=event.target.closest("a");
    if(!link)return;
    const heading=document.querySelector(link.getAttribute("href")+" h2");
    if(heading){event.preventDefault();jumpTo(heading);}
  });
  byId("craft-show-needed").onclick=()=>{onlyNeeded=true;refresh();};
  byId("craft-show-all").onclick=()=>{onlyNeeded=false;refresh();};
  byId("craft-undo").onclick=()=>{
    if(!lastCover)return;
    const {group,id,previous}=lastCover;
    if(previous)covered[group][id]=previous;else delete covered[group][id];
    lastCover=null;save();refresh();
    document.querySelector('[data-stock-cover="'+group+':'+CSS.escape(id)+'"]')?.focus({preventScroll:true});
  };
  const maximumQuantity = 9999;
  const maxHeld=999999999;
  const params=new URLSearchParams(location.search), code=params.get("parts")||"", flags=params.get("modified")||"0000";
  const planKey=/^[0-5]{4}$/.test(code)&&/^[01]{4}$/.test(flags)&&code!=="0000"?code+":"+flags:"manual";
  const storageKey="ff14-sub-craft-inventory-v103";
  let stored={};
  try{stored=JSON.parse(localStorage.getItem(storageKey)||"{}")||{};}catch(_){}
  const clean=(values,limit=maxHeld)=>Object.assign(Object.create(null),
    Object.fromEntries(Object.entries(values||{}).filter(([k,v])=>/^[\w-]+$/.test(k)&&Number.isSafeInteger(v)&&v>0&&v<=limit)));
  const stock={parts:clean(stored.stock?.parts),items:clean(stored.stock?.items)};
  const plans=Object.assign(Object.create(null),stored.plans||{});
  const plan=plans[planKey];
  const covered={parts:clean(plan?.covered?.parts),items:clean(plan?.covered?.items),handins:clean(plan?.covered?.handins)};
  const stockGroup=group=>group==="handins"?"items":group;
  function save(){
    plans[planKey]={quantities,direct:[...direct],covered,unsupported:[...unsupportedSelections],unsupportedCleared};
    try{localStorage.setItem(storageKey,JSON.stringify({stock,plans}));}
    catch(_){byId("craft-storage-warning").hidden=false;}
  }
  function have(){
    const result={parts:{...stock.parts},items:{...stock.items}};
    for(const group of ["parts","items","handins"]){
      const dest=result[stockGroup(group)];
      for(const [id,qty] of Object.entries(covered[group]))dest[id]=Math.max(dest[id]||0,qty);
    }
    return result;
  }
  const sortedParts = data.parts.slice().sort((a,b) => a.slot - b.slot || a.model - b.model);
  const format = new Intl.NumberFormat("zh-TW").format;
  const nameFor = (id) => data.items[id]?.name || `物品 #${id}`;
  const safeUrl = (value) => {
    if (!value) return null;
    try {
      const url = new URL(value);
      return url.protocol === "https:" ? url.href : null;
    } catch { return null; }
  };

  function linkedText(label, destination) {
    const href = safeUrl(destination);
    if (!href) return el("span", label);
    const anchor = el("a", label);
    anchor.href = href;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    return anchor;
  }

  function sourcesFor(id) {
    const sources = data.items[id]?.sources || [];
    if (!sources.length) return el("span", "來源待查", "sub-craft-empty");
    const list = el("ul", null, "sub-craft-source-list");
    for (const source of sources) {
      const li = el("li");
      li.append(linkedText(source.label, source.url));
      list.append(li);
    }
    return list;
  }

  function applyPrefill() {
    const params = new URLSearchParams(location.search);
    const code = params.get("parts") || "";
    const flags = params.get("modified") || "0000";
    if (!/^[0-5]{4}$/.test(code) || !/^[01]{4}$/.test(flags) || code === "0000") return;
    ui.prefill.textContent = `配裝差異：${code}`;
    ui.prefill.hidden = false;
    const unsupported = [];
    for (let slot = 0; slot < 4; slot++) {
      const model = Number(code[slot]);
      if (!model) continue;
      const part = sortedParts.find((candidate) => candidate.slot === slot && candidate.model === model);
      if (flags[slot] === "1" || !part) {
        unsupported.push({slot, name:`${models[model]}${slots[slot]}${flags[slot] === "1" ? "（改）" : ""}`});
        unsupportedSelections.add(slot);
        continue;
      }
      quantities[part.id] = 1;
    }
    if (unsupported.length) {
      ui.unsupported.hidden = false;
      ui.unsupported.append(el("b", "未收錄配方"));
      const list = el("ul");
      for (const {slot, name} of unsupported) {
        const li = el("li");
        const label = el("label");
        const control = el("input");
        control.type = "checkbox";
        control.checked = true;
        control.dataset.unsupportedSlot = slot;
        label.append(control, el("span", name));
        li.append(label);
        list.append(li);
        control.addEventListener("change", () => {
          if (control.checked) unsupportedSelections.add(slot);
          else unsupportedSelections.delete(slot);
          save();refresh();
        });
      }
      ui.unsupported.append(list);
    }
  }

  function setQuantity(id,qty){
    if(qty)quantities[id]=qty;else delete quantities[id];
    save();refresh();
  }

  function renderPartChoices(){
    const toggle=byId("craft-matrix-toggle");
    const glyphs=byId("craft-slot-glyphs")?.content.children;
    for(const [slot,label] of slots.entries()){
      const card=el("section",null,"craft-picker");
      const heading=el("h2",null,"craft-picker-title");
      if(glyphs?.[slot])heading.append(glyphs[slot].cloneNode(true));
      heading.append(el("span",label));
      heading.id="craft-slot-"+slot;card.setAttribute("aria-labelledby",heading.id);
      const options=el("div",null,"craft-part-options");
      options.id="craft-add-"+slot;
      options.setAttribute("role","group");
      options.setAttribute("aria-label","新增"+label);
      for(const part of sortedParts.filter(part=>part.slot===slot)){
        const button=el("button",models[part.model],"craft-matrix-option");
        button.type="button";
        button.dataset.addPart=part.id;
        button.setAttribute("aria-label",partName(part.id)+" +1");
        button.onclick=()=>{
          const qty=quantities[part.id]||0;
          if(qty<maximumQuantity)setQuantity(part.id,qty+1);
        };
        options.append(button);
      }
      partOptions.push(options);
      const table=el("table",null,"craft-ledger craft-base-ledger craft-recipe-ledger craft-picked-table");
      table.setAttribute("aria-label",label+"配件");
      const cols=el("colgroup"),headers=el("tr");
      for(const key of ["品名","持有","需求","還缺","備齊"]){
        cols.append(el("col"));
        const th=el("th",key);th.scope="col";headers.append(th);
      }
      const head=el("thead"),body=el("tbody");
      partBodies.push(body);
      head.append(headers);table.append(cols,head,body);
      card.append(heading,options,table);ui.parts.append(card);
    }
    const restore=byId("craft-restore-selection");
    const presets=[...document.querySelectorAll("[data-craft-preset]")];
    for(const button of presets)button.onclick=()=>{
      for(const [slot,digit] of [...button.dataset.craftPreset].entries()){
        if(digit==="0")continue;
        const part=sortedParts.find(p=>p.slot===slot&&p.model===Number(digit));
        if(part)quantities[part.id]=Math.min(maximumQuantity,(quantities[part.id]||0)+1);
      }
      save();refresh();
    };
    clearButton.onclick=()=>{
      if(clearButton.getAttribute("aria-disabled")==="true")return;
      clearTimeout(selectionTimer);
      if(window.scrollY>0)document.body.style.setProperty(clearScrollSpace,Math.ceil(window.innerHeight+window.scrollY)+"px");
      if(!ui.prefill.hidden)ui.prefill.dataset.reserveAfterClear="true";
      ui.count.style.minInlineSize=ui.count.getBoundingClientRect().width+"px";
      lastSelection={quantities:{...quantities},unsupported:[...unsupportedSelections],unsupportedCleared,deadline:Date.now()+15000};
      for(const id of Object.keys(quantities))delete quantities[id];
      unsupportedSelections.clear();unsupportedCleared=true;
      save();refresh();
      undoCard.hidden=false;
      tickClearUndo();
      clearStatus.textContent="已清空配件，15 秒內可以復原。";
    };
    restore.onclick=()=>{
      if(!lastSelection||Date.now()>=lastSelection.deadline){endClearUndo();return;}
      for(const [id,qty] of Object.entries(lastSelection.quantities))
        quantities[id]=Math.min(maximumQuantity,(quantities[id]||0)+qty);
      for(const slot of lastSelection.unsupported)unsupportedSelections.add(slot);
      unsupportedCleared=lastSelection.unsupportedCleared;
      endClearUndo();
      save();refresh();
      releaseClearScroll();
      clearStatus.textContent="已復原清空的配件。";
    };
    toggle.hidden=false;
    toggle.onclick=()=>{
      const open=toggle.getAttribute("aria-expanded")==="false";
      for(const group of partOptions)group.hidden=!open;
      toggle.setAttribute("aria-expanded",String(open));
      toggle.textContent=open?"收合":"＋新增配件";
    };
  }

  function paintSelectedParts(rows){
    const active=document.activeElement;
    const edit=active?.dataset.planQty, raw=edit?active.value:"", pos=edit?active.selectionStart:null;
    for(let slot=0;slot<slots.length;slot++){
      const entries=rows.filter(r=>partsById.get(String(r.id))?.slot===slot);
      const body=partBodies[slot];
      body.closest("table").hidden=!entries.length;
      body.replaceChildren(...entries.map(row=>ledgerRow(row,"parts",false,false)));
    }
    if(edit){
      const field=ui.parts.querySelector('[data-plan-qty="'+edit+'"]');
      if(field){field.value=raw;field.focus({preventScroll:true});field.setSelectionRange(pos,pos);}
    }
  }

  function renderPhases(netParts) {
    const old = new Map(Array.from(ui.phases.querySelectorAll("details"), (d) => [d.dataset.phasePart, d.open]));
    const selected = sortedParts.filter((part) => netParts[part.id] > 0);
    if (!selected.length) {
      ui.phases.replaceChildren(empty("尚未選擇零件。"));
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const part of selected) {
      const details = el("details", null, "sub-craft-detail");
      details.dataset.phasePart = part.id;
      details.open = old.get(String(part.id)) ?? false;
      const summary = el("summary", part.name);
      summary.append(el("span", `× ${format(netParts[part.id])}`));
      details.append(summary);
      const grid = el("div", null, "sub-craft-stage-grid");
      part.phases.forEach((stage, index) => {
        const card = el("div", null, "sub-craft-stage");
        card.append(el("h3", `第 ${index + 1} 階段`));
        const list = el("ul");
        for (const row of stage) {
          const li = el("li");
          const total = row.per * row.count * netParts[part.id];
          li.dataset.itemId = row.id;
          li.append(copyName(nameFor(row.id)), el("span", `${row.per} 個 × ${format(row.count * netParts[part.id])} 次，共 ${format(total)} 個`, "sub-craft-qty"));
          list.append(li);
        }
        card.append(list);
        grid.append(card);
      });
      details.append(grid);
      fragment.append(details);
    }
    const focused = document.activeElement?.closest("[data-phase-part]")?.dataset.phasePart;
    ui.phases.replaceChildren(fragment);
    if (focused) ui.phases.querySelector(`[data-phase-part="${focused}"] summary`)?.focus({preventScroll:true});
  }

  const partsById=new Map(sortedParts.map(p=>[String(p.id),p]));
  const partName=id=>partsById.get(String(id))?.name||id;
  const sourcesForItem=id=>(data.items[id]?.sources||[]).filter(s=>s.label);
  const isMarket=s=>/市場布告欄/.test(s.label);
  const sourceOrder=(a,b)=>Number(isMarket(a))-Number(isMarket(b));
  let copySequence=0, copyTimer, copyTarget;
  function copyName(name){
    const button=el("button",name,"craft-copy-name");
    button.type="button";
    button.title="複製品名："+name;
    button.addEventListener("click",async()=>{
      const sequence=++copySequence;
      let copied=false;
      // Local copies of the site may not support the async Clipboard API.
      const legacy=()=>{
        const field=el("textarea",null,"craft-copy-staging");
        field.value=name;field.readOnly=true;field.tabIndex=-1;
        const before=document.activeElement;
        document.body.append(field);
        field.focus({preventScroll:true});field.select();
        try{return document.execCommand("copy");}
        catch(_){return false;}
        finally{field.remove();before?.focus({preventScroll:true});}
      };
      if(location.protocol==="file:")copied=legacy();
      if(!copied&&navigator.clipboard?.writeText){
        try{await navigator.clipboard.writeText(name);copied=true;}
        catch(_){}
      }
      if(!copied&&location.protocol!=="file:"&&sequence===copySequence)copied=legacy();
      if(sequence!==copySequence)return;
      if(copyTarget)delete copyTarget.dataset.copyFeedback;
      const status=byId("craft-copy-status");
      status.textContent=copied?"已複製："+name:"未能複製："+name;
      copyTarget=button;
      button.dataset.copyFeedback=copied?"已複製":"未能複製";
      clearTimeout(copyTimer);
      copyTimer=setTimeout(()=>{delete button.dataset.copyFeedback;status.textContent="";},1500);
    });
    return button;
  }

  function getHandins(netParts,held){
    const totals=new Map();
    for(const part of sortedParts){
      const count=netParts[part.id];
      if(!count)continue;
      for(const stage of part.phases)for(const entry of stage){
        const id=String(entry.id);
        totals.set(id,(totals.get(id)||0)+entry.per*entry.count*count);
      }
    }
    return [...totals].map(([id,qty])=>({id,qty,short:Math.max(0,qty-(held[id]||0)),recipe:data.items[id]?.recipe}));
  }

  function makeRecipeDetails(row,name){
    const triggerDetail=el("details",null,"craft-recipe-detail");
    triggerDetail.dataset.stockDetails="items:"+row.id;
    const header=el("summary","▾","craft-base-arrow");
    header.dataset.recipeToggle=row.id;
    header.setAttribute("aria-label",name+"：配方");
    const channels=sourcesForItem(row.id).slice().sort(sourceOrder);
    triggerDetail.append(header);
    const content=el("div",null,"craft-recipe-content");
    if(row.batches)content.append(el("p","製作 × "+format(row.batches)+" 次","craft-recipe-batches"));
    if(row.recipe){
      const label=el("label",null,"craft-direct-label"),toggle=el("input");
      toggle.type="checkbox";toggle.checked=row.direct;toggle.dataset.directId=row.id;
      label.append(toggle," 直接取得，不展開素材");content.append(label);
      if(!row.direct){
        const ingredients=el("ul",null,"craft-ingredients");
        for(const ing of row.recipe.ingredients){
          const target="items:"+ing.id;
          const text=nameFor(ing.id)+(row.batches?" × "+format(ing.qty*row.batches):"");
          const li=el("li");
          if(!row.batches){li.textContent=text;ingredients.append(li);continue;}
          const btn=el("button",text,"compact-text");
          btn.type="button";
          btn.addEventListener("click",()=>{
            const sel='[data-stock-row="'+CSS.escape(target)+'"]';
            if(!document.querySelector(sel)&&onlyNeeded){onlyNeeded=false;refresh();}
            const targetRow=document.querySelector(sel);
            if(targetRow)jumpTo(targetRow);
          });
          li.append(btn);ingredients.append(li);
        }
        content.append(ingredients);
      }
    }
    if(channels.length)content.append(sourcesFor(row.id));
    triggerDetail.append(content);
    return triggerDetail;
  }
  // Source category is stable; choosing a display source never duplicates or moves a material.
  const materialGroups=[
    ["botany","園藝"],["mining","採礦"],["fishing","釣魚"],["combat","戰鬥掉落"],
    ["shop","商店／兌換"],["voyage","航行掉落"],["reduce","精選"],["unknown","來源待查"]
  ];
  const crystalOrder=new Map(
    [..."火冰風土雷水"].flatMap(element=>["碎晶","水晶","晶簇"].map(tier=>element+"之"+tier))
      .map((name,index)=>[name,index])
  );
  const channelNames={botany:"園藝",mining:"採礦",fishing:"釣魚",combat:"戰鬥",shop:"商店",voyage:"航行",reduce:"精選",market:"市場"};
  const gatherChannels=new Set(["botany","mining","fishing"]);
  const isGatheringVenture=source=>source.channel==="retainer"&&/^僱員・(?:採掘師|園藝師|漁師) Lv\. /.test(source.text);
  const isCombatVenture=source=>source.channel==="retainer"&&/^僱員・戰鬥職 Lv\. /.test(source.text);
  const recipeJobs=["木工","鍛造","甲冑","金工","皮革","裁縫","鍊金","烹調"];
  const recipeJobFor=row=>row.recipe?.job?.trim()||"職業待查";
  const sourcePrefsKey="ff14-sub-craft-primary-source-v107";
  function readSourcePrefs(){
    try {return new Map(Object.entries(JSON.parse(localStorage.getItem(sourcePrefsKey)||"{}")));}
    catch (_) {return new Map();}
  }
  const sourcePrefs=readSourcePrefs();
  let materialMode="category";
  const modeButtons=document.querySelectorAll("[data-material-mode]");
  const areaOrder=new Intl.Collator("zh-TW");
  for(const button of modeButtons)button.onclick=()=>{
    if(materialMode===button.dataset.materialMode)return;
    materialMode=button.dataset.materialMode;
    for(const option of modeButtons)
      option.setAttribute("aria-pressed",String(option===button));
    refresh();
  };

  const materialMeta=new Map();
  const materialLocations=window.FF14_SUBMARINE_MATERIAL_LOCATIONS||{};
  const timedOnly=new Set(materialLocations.timedOnly||[]);
  // Verified mixtures of regular and timed nodes in the shipped source data.
  const mixedGather=new Set(["8","11"]);
  const locationDialog=byId("craft-location");
  let locationAnchor;
  byId("craft-location-close").addEventListener("click",()=>locationDialog.close());
  locationDialog.addEventListener("click",event=>{
    if(event.target!==locationDialog)return;
    const bounds=locationDialog.getBoundingClientRect();
    if(event.clientX<bounds.left||event.clientX>bounds.right||
       event.clientY<bounds.top||event.clientY>bounds.bottom)locationDialog.close();
  });
  locationDialog.addEventListener("close",()=>{
    const {trigger,key,id}=locationAnchor||{};
    if(trigger?.isConnected){trigger.focus({preventScroll:true});return;}
    const next=key&&document.querySelector('[data-location-trigger="'+CSS.escape(key)+'"]');
    (next||document.querySelector('[data-base-source-toggle="'+CSS.escape(id||"")+'"]')||byId("craft-heading-materials")).focus({preventScroll:true});
  });
  function showMaterialLocation(trigger,info,id,url){
    const body=byId("craft-location-body");
    byId("craft-location-title").textContent=info.name||info.area;
    byId("craft-location-zone").textContent=info.name?info.area:"";
    byId("craft-location-zone").hidden=!info.name;
    body.replaceChildren();
    const map=materialLocations.maps?.[info.map];
    const coordText=p=>"X "+p[0].toFixed(1)+"　Y "+p[1].toFixed(1);
    const points=info.points||[];
    if(info.sub||points.length||info.time||info.hidden){
      const meta=el("div",null,"craft-location-coords");
      if(info.sub)meta.append(el("span",info.sub));
      if(points.length){
        const p=points[0];
        meta.append(el("strong",coordText(p)+(points.length>1?"（其中一處）":info.approx?" 附近":"")));
      }
      if(info.time)meta.append(el("span",info.time));
      if(info.hidden)meta.append(el("span","隱藏採集｜"+info.condition));
      body.append(meta);
    }
    let fallback;
    if(map){
      const frame=el("div",null,"craft-location-map");
      const img=el("img");
      img.alt=info.area+"地圖";
      img.width=img.height=800;
      img.addEventListener("error",()=>{frame.hidden=true;if(fallback)fallback.hidden=false;});
      img.src="assets/submarine-source-maps/"+map+".webp";
      const layer=el("div",null,"craft-location-layer");
      if(points.length&&info.zoom>1){
        const p=points[0],size=info.zoom*100;
        const crop=v=>Math.min(0,Math.max(100-size,50-v*info.zoom));
        layer.style.width=layer.style.height=size+"%";
        layer.style.left=crop(p[2])+"%";layer.style.top=crop(p[3])+"%";
      }
      layer.append(img);frame.append(layer);
      if(points.length){
        const p=points[0],mark=el("span",null,"craft-location-pin");
        mark.setAttribute("aria-hidden","true");
        mark.style.left=p[2]+"%";mark.style.top=p[3]+"%";layer.append(mark);
      }
      body.append(frame);
    }
    if(!points.length||!map){
      fallback=el("p",!points.length&&map?"僅標示所在區域，無已核對的座標。":!map&&points.length?"暫無可對照的小地圖。":"目前只有區域資料。","craft-location-note");
      body.append(fallback);
    }else{
      fallback=el("p","小地圖無法載入，可依座標尋找。","craft-location-note");fallback.hidden=true;body.append(fallback);
    }
    if(safeUrl(info.url||url))body.append(linkedText("來源資料 ↗",info.url||url));
    locationAnchor={trigger,key:trigger.dataset.locationTrigger,id};
    locationDialog.showModal();
  }
  function sourceInfo(label){
    if(/^園藝：/.test(label))return ["botany","園藝",label.slice(3)];
    if(/^(限時採礦|採礦)：/.test(label))return ["mining","採礦",label.split("：").slice(1).join("：")];
    if(/^釣魚：/.test(label))return ["fishing","釣魚",label.slice(3)];
    if(/^怪物掉落：/.test(label))return ["combat","怪物",label.slice(5)];
    if(/^副本寶箱：/.test(label))return ["combat","副本寶箱",label.slice(5)+"・寶箱"];
    if(/^NPC 商店：/.test(label))return ["shop","商店",label.slice(7)];
    const tickets=label.match(/^軍票兌換（(.+)）$/);
    if(tickets)return ["shop","兌換",tickets[1]];
    if(label.includes("兌換"))return ["shop","兌換",label.replace(/^[^：]+：/,"")];
    if(/航行掉落/.test(label))return ["voyage","航行",label.replace(/航行掉落(?:：)?/,"")];
    if(/^精選：/.test(label))return ["reduce","精選",label.slice(3)];
    if(label==="市場布告欄")return ["market","市場",label];
    return ["unknown","",label];
  }
  function getMaterialMeta(id){
    if(materialMeta.has(id))return materialMeta.get(id);
    const choices=[], extra=[];
    for(const source of sourcesForItem(id).slice().sort(sourceOrder)){
      const [channel,method,detail]=sourceInfo(source.label);
      const vendors=detail.replace(/等$/,"").split("、");
      const known=materialLocations.bySource?.[id]||{};
      const splitVendors=method==="商店"&&vendors.length>1&&vendors.every(s=>/（[^）]+）$/.test(s)||known[channel+"|"+s]);
      const [regions,omitted]=gatherChannels.has(channel)
        ?[detail.replace(/等\s*\d+\s*個區域$/,"").split("、"),/等\s*\d+\s*個區域$/.test(detail)]
        :splitVendors?[vendors,/等$/.test(detail)]:[[detail],false];
      for(const [index,text] of regions.entries()){
        const key=JSON.stringify([channel,text,source.url||""]);
        const legacy=splitVendors&&!index&&!vendors.every(s=>/（[^）]+）$/.test(s))
          ?JSON.stringify([channel,detail,source.url||""]):null;
        if(!choices.some(option=>option.key===key))choices.push({channel,method,text,key,legacy,url:source.url});
      }
      if(omitted&&safeUrl(source.url))extra.push({label:method+(splitVendors?"・完整名單":"・完整地點"),url:source.url});
    }
    const crystal=crystalOrder.has(data.items[id]?.name);
    const channel=choices.find(s=>s.channel!=="market")?.channel;
    const group=crystal?"crystal":channel||(choices.length?"shop":"unknown");
    // A documented city vendor is a quick alternative for common low-level ores.
    const vendor=["5106","5111"].includes(id)?choices.find(s=>s.channel==="shop"&&s.method==="商店"):null;
    const previousDefault=vendor||choices[0];
    const added=materialLocations.additions?.[id]||[];
    for(const src of added) {
      const key=JSON.stringify([src.channel,src.key]);
      const marketIndex=choices.findIndex(option=>option.channel==="market");
      choices.splice(marketIndex<0?choices.length:marketIndex,0,{...src,key});
    }
    for(const option of choices){
      const info=option.location||materialLocations.bySource?.[id]?.[option.channel+"|"+option.text];
      if(info)option.location=info;
    }
    const allGatherTimed=timedOnly.has(id);
    const isTimed=o=>["botany","mining"].includes(o.channel)&&(allGatherTimed||!!o.location?.time);
    const eligible=mixedGather.has(id)?choices.filter(o=>!isTimed(o)):choices;
    const gatheringVenture=allGatherTimed?eligible.find(isGatheringVenture):null;
    const combatVenture=group==="combat"?eligible.find(isCombatVenture):null;
    const primary=combatVenture||gatheringVenture||
      (eligible.includes(previousDefault)?previousDefault:eligible.find(o=>["botany","mining"].includes(o.channel)))||eligible[0];
    const meta={choices:eligible,extra,group,primary,timed:eligible.filter(isTimed),allGatherTimed};
    materialMeta.set(id,meta);return meta;
  }
  function materialSourceText(option,group){
    if(option.channel==="retainer")return option.text;
    if(option.location?.name)return option.location.name+"（"+option.location.area+"）";
    const detail=option.location?.area||option.text;
    if(option.channel===group||option.channel==="market"||option.channel==="unknown")return detail;
    return (option.method||channelNames[option.channel])+ "・"+detail;
  }

  function preferredMaterialSource(id,{choices,primary}){
    const pref=sourcePrefs.get(id);
    return (pref&&choices.find(o=>o.key===pref||o.legacy===pref))||primary;
  }
  const knownAreas=new Set(Object.values(materialLocations.bySource||{}).flatMap(s=>
    Object.values(s).map(location=>location.area).filter(Boolean)));
  function materialArea(option){
    if(option?.channel==="retainer")return ["source:retainer","雇員",1];
    if(option?.channel==="market")return ["source:market","市場",2];
    let area=option?.location?.area;
    if(!area&&option){
      const candidate=gatherChannels.has(option.channel)?option.text.split("（")[0].trim():
        ["shop","combat"].includes(option.channel)?option.text.match(/（([^（）]+)）$/)?.[1]:null;
      if(knownAreas.has(candidate))area=candidate;
    }
    return area?["area:"+area,area,0]:["source:unknown","無地區",3];
  }

  // Geography defines the group across expansions. Anchor each region at its
  // earliest position in this list, even if only later maps are selected.
  const materialMapRegions=[
    [2,[
      ["薩納蘭",["烏爾達哈來生回廊","中薩納蘭","西薩納蘭","東薩納蘭","南薩納蘭","北薩納蘭"]],
      ["拉諾西亞",["利姆薩・羅敏薩上層甲板","中拉諾西亞","拉諾西亞低地","西拉諾西亞","東拉諾西亞","拉諾西亞高地","拉諾西亞外地"]],
      ["黑衣森林",["格里達尼亞舊街","黑衣森林中央林區","黑衣森林北部林區","黑衣森林東部林區","黑衣森林南部林區"]],
      ["庫爾札斯",["庫爾札斯中央高地"]],
      ["摩杜納",["摩杜納"]]
    ]],
    [3,[
      ["庫爾札斯",["伊修加爾德上層","庫爾札斯西部高地"]],
      ["阿巴拉提亞",["阿巴拉提亞雲海","魔大陸阿濟茲拉"]],
      ["德拉瓦尼亞",["德拉瓦尼亞山麓地","德拉瓦尼亞雲海","德拉瓦尼亞河谷地","田園郡"]]
    ]],
    [4,[
      ["基拉巴尼亞",["基拉巴尼亞邊區","基拉巴尼亞山區","基拉巴尼亞湖區"]],
      ["奧薩德",["紅玉海","延夏"]]
    ]],
    [5,[
      ["諾弗蘭特",["珂露西亞島","安穆・艾蘭","伊爾美格","拉凱提卡大森林"]]
    ]],
    [6,[
      ["近東",["薩維奈島"]],
      ["月球",["嘆息海"]]
    ]]
  ];
  const materialRegionOrder=new Map(),materialMapOrder=new Map();
  for(const [version,regions] of materialMapRegions){
    for(const [regionIndex,[region,maps]] of regions.entries()){
      if(!materialRegionOrder.has(region))
        materialRegionOrder.set(region,{version,regionIndex,key:version+":"+regionIndex});
      const anchor=materialRegionOrder.get(region);
      for(const [index,area] of maps.entries())
        materialMapOrder.set(area,{version,region,anchor,index});
    }
  }
  function compareMaterialAreas(a,b){
    return a.rank-b.rank||
      (a.map?.anchor.version??Infinity)-(b.map?.anchor.version??Infinity)||
      (a.map?.anchor.regionIndex??Infinity)-(b.map?.anchor.regionIndex??Infinity)||
      (a.map?.version??Infinity)-(b.map?.version??Infinity)||
      (a.map?.index??Infinity)-(b.map?.index??Infinity)||
      areaOrder.compare(a.label,b.label)||(a.method?.rank??0)-(b.method?.rank??0);
  }
  const materialMethods=[
    ["botany","園藝"],["mining","採礦"],["fishing","釣魚"],
    ["shop","NPC／商店"],["combat","怪物／戰鬥"],["voyage","航行"],["reduce","精選"]
  ];
  const materialMethodOrder=new Map(materialMethods.map(([channel,label],rank)=>[channel,{label,rank}]));
  const otherMaterialMethod={label:"其他",rank:materialMethods.length};
  function materialAreaGroup(option){
    const [areaKey,label,rank]=materialArea(option);
    const map=rank===0?materialMapOrder.get(label):null;
    const method=rank===0?(materialMethodOrder.get(option?.channel)||otherMaterialMethod):null;
    return {areaKey,label,rank,map,method,key:method?areaKey+"|"+method.rank:areaKey};
  }
  function paintMaterialAreas(body,rows){
    const buckets=new Map();
    for(const row of rows){
      const area=materialAreaGroup(preferredMaterialSource(row.id,getMaterialMeta(row.id)));
      if(!buckets.has(area.key))buckets.set(area.key,{...area,rows:[]});
      buckets.get(area.key).rows.push(row);
    }
    const sections=[...buckets.values()].sort(compareMaterialAreas);
    function sectionTitle(kind,key,label,aliases={}){
      const tr=el("tr",null,"craft-base-group");
      Object.assign(tr.dataset,aliases,{[kind]:key});
      const th=el("th",label);th.colSpan=6;
      tr.append(th);body.append(tr);
    }
    let lastRegion=null,lastArea=null;
    for(const section of sections){
      if(section.rank===0){
        const region=section.map?.region||"其他地區";
        const regionKey=section.map?.anchor.key??"unknown";
        if(lastRegion!==regionKey){
          const sameName=region===section.label;
          sectionTitle("materialRegion",regionKey,region,sameName?{materialArea:section.areaKey}:{});
          lastRegion=regionKey;
          if(sameName)lastArea=section.areaKey;
        }
      }
      if(lastArea!==section.areaKey){
        sectionTitle("materialArea",section.areaKey,section.label);
        lastArea=section.areaKey;
      }
      if(section.method)sectionTitle("materialMethod",section.method.rank,section.method.label);
      for(const row of section.rows)body.append(ledgerRow(row,"items",true,false));
    }
  }

  function makeMaterialSource(row,name,meta){
    const {group,choices,extra,primary,timed}=meta;
    const cell=el("td",null,"craft-base-acquire");
    if(!primary){cell.textContent="來源待查";cell.classList.add("craft-fulfilled");return cell;}
    const chosen=preferredMaterialSource(row.id,meta);
    const appendTiming=(host,option)=>{
      if(option.location?.time)host.append(el("span",option.location.time,"craft-timed"));
    };
    const sourceView=(option,expanded=false)=>{
      const title=materialSourceText(option,group);
      if(!option.location)return expanded?el("span",title):
        option.channel==="retainer"?el("span",title):linkedText(title,option.url);
      const btn=el("button",null,"craft-location-trigger");
      btn.type="button";
      btn.dataset.locationTrigger=row.id+":"+choices.indexOf(option)+":"+Number(expanded);
      btn.setAttribute("aria-haspopup","dialog");
      const icon=el("span",null,"craft-location-icon");icon.setAttribute("aria-hidden","true");
      btn.append(el("span",title),icon);
      btn.addEventListener("click",()=>showMaterialLocation(btn,option.location,row.id,option.url));
      return btn;
    };
    function renderCurrent(host,option){
      const view=sourceView(option);
      const time=timed.includes(option)?option.location?.time:null;
      if(!time&&!option.location?.hidden){host.replaceChildren(view);return;}
      const line=el("div",null,"craft-inline-location");
      const et=el("span",null,"craft-inline-et");
      for(const [index,part] of (time||"").split("／").filter(Boolean).entries()){
        if(index)et.append(el("wbr"));
        et.append(el("span",(index?"／":"")+part.trim().replace(/\s+/g," ")));
      }
      line.append(view);
      if(time)line.append(et);
      if(option.location?.hidden)line.append(el("span","隱藏","craft-inline-hidden"));
      host.replaceChildren(line);
    }
    if(choices.length===1){renderCurrent(cell,chosen);return cell;}
    const head=el("div",null,"craft-base-source-head"),current=el("div",null,"craft-base-current");
    const arrow=el("button","▾","craft-base-arrow");
    arrow.type="button";
    arrow.dataset.baseSourceToggle=row.id;
    arrow.setAttribute("aria-label",name+"：其他取得方式");
    arrow.setAttribute("aria-expanded","false");
    const list=el("fieldset",null,"craft-base-source-list");
    list.hidden=true;
    list.id="craft-sources-"+row.id;
    list.dataset.stockDetails="items:"+row.id;
    arrow.setAttribute("aria-controls",list.id);
    arrow.addEventListener("click",()=>{
      list.hidden=!list.hidden;
      arrow.setAttribute("aria-expanded",String(!list.hidden));
    });
    renderCurrent(current,chosen);
    head.append(current,arrow);
    list.append(el("legend","主要來源"));
    for(const option of choices){
      const line=el("div",null,"craft-base-source-line");
      const radio=el("input");
      radio.type="radio";radio.name="craft-base-primary-"+row.id;
      radio.checked=option===chosen;
      radio.dataset.materialSource=row.id+":"+choices.indexOf(option);
      const title=materialSourceText(option,group);
      radio.setAttribute("aria-label",title);
      radio.addEventListener("change",()=>{
        if(!radio.checked)return;
        const previousArea=materialAreaGroup(preferredMaterialSource(row.id,meta)).key;
        const latest=readSourcePrefs();
        latest.set(row.id,option.key);
        sourcePrefs.set(row.id,option.key);
        try{localStorage.setItem(sourcePrefsKey,JSON.stringify(Object.fromEntries(latest)));}
        catch(_){byId("craft-storage-warning").hidden=false;}
        renderCurrent(current,option);
        const destination=materialAreaGroup(option);
        if(materialMode==="area"&&previousArea!==destination.key){
          const keyboard=radio.matches(":focus-visible")&&document.activeElement===radio;
          refresh();
          if(keyboard&&document.activeElement?.dataset.materialSource===radio.dataset.materialSource)
            document.activeElement.closest("tr")?.scrollIntoView({block:"nearest"});
          byId("craft-materials-status").textContent=name+"已移到："+destination.label+(destination.method?"・"+destination.method.label:"");
        }
      });
      if(option.location){
        const select=el("label",null,"craft-location-select");
        select.append(radio);
        const view=sourceView(option,true);
        if(timed.includes(option)||option.location.hidden){
          const detail=el("div",null,"craft-timed-source");
          detail.append(view);appendTiming(detail,option);
          if(option.location.hidden)detail.append(el("span","隱藏","craft-inline-hidden"));
          line.append(select,detail);
        }else line.append(select,view);
      }else{
        const label=el("label");
        label.append(radio,el("span",title));line.append(label);
        if(safeUrl(option.url)&&option.channel!=="retainer"){
          const link=linkedText("↗\uFE0E",option.url);
          link.setAttribute("aria-label",title+"（來源資料）");
          line.append(link);
        }
      }
      list.append(line);
    }
    for(const src of extra)list.append(linkedText(src.label,src.url));
    cell.append(head,list);
    return cell;
  }

  function tableFor(host,rows,group,editing){
    const visible=onlyNeeded?rows.filter(r=>r.short>0||editing===group+":"+r.id):rows;
    const lane=host.closest(".craft-lane"), heading=lane.querySelector("h2 span");
    lane.hidden=!visible.length;
    heading.textContent=" · "+format(visible.length)+" 項";
    const body=document.createDocumentFragment();
    const base=host===ui.materials, recipe=host===ui.intermediates;
    const normal=[],crystals=[];
    for(const row of visible){
      (base&&crystalOrder.has(data.items[row.id]?.name)?crystals:normal).push(row);
    }
    function appendCrystals(){
      if(!crystals.length)return;
      const tr=el("tr",null,"craft-base-group"),th=el("th","水晶類");
      tr.dataset.materialGroup="crystal";th.colSpan=6;
      tr.append(th);body.append(tr);
      crystals.sort((a,b)=>crystalOrder.get(data.items[a.id].name)-crystalOrder.get(data.items[b.id].name));
      for(const row of crystals)body.append(ledgerRow(row,group,true,false));
    }
    if(base&&materialMode==="area"){
      paintMaterialAreas(body,normal);
      appendCrystals();
      host.replaceChildren(body);
      return visible.length;
    }
    const groups=base?materialGroups:[...recipeJobs,"職業待查","非製作素材"].map(job=>[job,job]);
    const grouped=new Map(groups.map(([key,label])=>[key,{label,rows:[]}]));
    for(const row of normal){
      const category=base?getMaterialMeta(row.id).group:row.recipe?recipeJobFor(row):"非製作素材";
      if(!grouped.has(category))grouped.set(category,{label:category,rows:[]});
      grouped.get(category).rows.push(row);
    }
    const listed=[...grouped].flatMap(([category,{label,rows}])=>
      rows.map((row,index)=>({row,section:index===0?{category,label}:null})));
    for(const {row,section} of listed){
      if(section){
        const heading=el("tr",null,"craft-base-group");
        heading.dataset[base?"materialGroup":"recipeJob"]=section.category;
        const label=el("th",section.label);
        label.colSpan=base?6:5;
        heading.append(label);body.append(heading);
      }
      body.append(ledgerRow(row,group,base,recipe));
    }
    appendCrystals();
    host.replaceChildren(body);return visible.length;
  }

  function removePart(id,tr){
    const sibling=tr.nextElementSibling||tr.previousElementSibling;
    const focusKey=sibling?.dataset.stockRow;
    const slot=partsById.get(String(id)).slot;
    const group=partOptions[slot];
    setQuantity(id,0);
    const next=focusKey&&ui.parts.querySelector('[data-stock-row="'+CSS.escape(focusKey)+'"] .craft-remove-part');
    const button=!group.hidden&&group.querySelector('[data-add-part="'+CSS.escape(String(id))+'"]');
    (next||button||byId("craft-matrix-toggle")).focus({preventScroll:true});
  }

  function ledgerRow(row,group,base,recipe){
    const parts=group==="parts", key=group+":"+row.id, name=parts?partName(row.id):nameFor(row.id);
    const tr=el("tr",null,"craft-ledger-row");
    tr.dataset.stockRow=key;tr.dataset.needed=row.qty;tr.dataset.short=row.short;
    tr.tabIndex=-1;
    const h=el("th"),title=el("div",null,"craft-row-name");
    h.scope="row";title.append(copyName(name));h.append(title);
    const material=base?getMaterialMeta(row.id):null;
    if(material?.allGatherTimed)title.append(el("span","（自採限時）","craft-timed-name"));
    if(recipe)title.append(makeRecipeDetails(row,name));
    if(parts){
      const remove=el("button","×","craft-remove-part");
      remove.type="button";remove.title="移除 "+name;remove.setAttribute("aria-label",remove.title);
      remove.onclick=()=>removePart(row.id,tr);
      title.append(remove);
    }
    const qty=el("input");
    qty.type="text";qty.inputMode="numeric";qty.maxLength=9;qty.dataset.stockInput=key;
    const manual=stock[stockGroup(group)][row.id]||0, shortcut=covered[group][row.id]||0;
    qty.value=manual?String(manual):"";qty.placeholder="0";
    qty.setAttribute("aria-label",name+" 持有");
    const c=el("td",null,"craft-held");c.append(qty);
    const check=el("input");check.type="checkbox";check.dataset.stockCover=key;
    check.setAttribute("aria-label",name+" 備齊");
    const shared=group==="handins"?covered.items[row.id]||0:group==="items"?covered.handins[row.id]||0:0;
    check.checked=row.short===0;
    check.disabled=Math.max(manual,shared)>=row.qty&&!shortcut;
    check.indeterminate=Math.max(shortcut,shared)>0&&row.short>0;
    const c2=el("td"),hit=el("label",null,"craft-cover-hit");hit.append(check);c2.append(hit);
    const shortageText=row.short?format(row.short):"—";
    const shortage=el("td",parts||!row.short?shortageText:null,row.short?"craft-short":"craft-fulfilled");
    if(!parts&&row.short)shortage.append(el("span",shortageText,"dock-short"));
    const requirement=el("td",parts?null:format(row.qty),"craft-required");
    if(parts){
      const input=el("input");input.type="text";input.inputMode="numeric";input.maxLength=4;
      input.dataset.planQty=row.id;input.value=String(row.qty);
      input.setAttribute("aria-label",name+" 需求");
      input.addEventListener("input",()=>{
        const value=input.value.normalize("NFKC");
        if(/^\d{1,4}$/.test(value)&&Number(value)>0&&Number(value)<=maximumQuantity&&Number(value)!==quantities[row.id])
          setQuantity(row.id,Number(value));
      });
      input.addEventListener("blur",()=>{
        if(!input.isConnected)return;
        input.value=String(quantities[row.id]);
      });
      input.addEventListener("keydown",event=>{
        if(event.key!=="Enter"||event.isComposing)return;
        event.preventDefault();
        if(input.value.normalize("NFKC")==="0"){
          removePart(row.id,tr);
        }else input.value=String(quantities[row.id]);
      });
      requirement.append(input);
    }
    tr.append(h);
    if(base)tr.append(makeMaterialSource(row,name,material));
    tr.append(c,requirement,shortage,c2);
    return tr;
  }

  function refresh() {
    const active=document.activeElement;
    const key=active?.dataset.stockInput, raw=key===undefined?null:active.value;
    const focus=key!==undefined?["stock-input",key]:active?.dataset.stockCover?["stock-cover",active.dataset.stockCover]:active?.dataset.directId?["direct-id",active.dataset.directId]:active?.dataset.recipeToggle?["recipe-toggle",active.dataset.recipeToggle]:active?.dataset.baseSourceToggle?["base-source-toggle",active.dataset.baseSourceToggle]:active?.dataset.materialSource?["material-source",active.dataset.materialSource]:active?.dataset.locationTrigger?["location-trigger",active.dataset.locationTrigger]:null;
    const selection=key===undefined?null:[active.selectionStart,active.selectionEnd,active.selectionDirection];
    const opened=new Set(Array.from(document.querySelectorAll("details[data-stock-details][open],fieldset[data-stock-details]:not([hidden])"),x=>x.dataset.stockDetails));
    const held=have();
    const summary=engine.calculate(data, quantities, direct, held);
    const count=Object.values(quantities).reduce((sum,qty)=>sum+qty,unsupportedSelections.size);
    clearButton.setAttribute("aria-disabled",String(!count));
    if(count)ui.count.style.removeProperty("min-inline-size");
    for(const input of ui.unsupported.querySelectorAll("[data-unsupported-slot]"))
      input.checked=unsupportedSelections.has(Number(input.dataset.unsupportedSlot));
    ui.unsupported.hidden=!ui.unsupported.firstChild||unsupportedCleared;
    if(!unsupportedCleared)delete ui.prefill.dataset.reserveAfterClear;
    ui.prefill.hidden=!ui.prefill.textContent||(unsupportedCleared&&!ui.prefill.dataset.reserveAfterClear);
    ui.prefill.classList.toggle("craft-prefill-reserved",unsupportedCleared);
    ui.count.textContent=count?"已選 "+format(count)+" 件":"";
    paintSelectedParts(summary.finished);
    const shown=tableFor(ui.handins,getHandins(summary.netParts,held.items),"handins",key)+
      tableFor(ui.intermediates,summary.intermediates,"items",key)+
      tableFor(ui.materials,summary.materials,"items",key);
    byId("craft-stock-table").hidden=!shown;
    const nav=document.querySelector(".craft-jump");
    nav.hidden=!shown;
    for(const a of nav.querySelectorAll("a"))a.hidden=document.querySelector(a.getAttribute("href")).hidden;
    byId("craft-show-needed").setAttribute("aria-pressed",String(onlyNeeded));
    byId("craft-show-all").setAttribute("aria-pressed",String(!onlyNeeded));
    byId("craft-undo").hidden=!lastCover;
    const emptyState=byId("craft-empty");
    emptyState.hidden=!!shown;
    emptyState.textContent=summary.finished.length?"這份清單已備齊。":"選好要做的零件，這裡就會列出缺料。";
    byId("craft-unavailable").hidden=!(summary.missing.length||unsupportedSelections.size);
    byId("craft-unavailable").textContent=[...(unsupportedSelections.size?["有 "+unsupportedSelections.size+" 件改型未收錄，不列入缺料。"]:[]),...(summary.missing.length?["資料待確認："+summary.missing.map(nameFor).join("、")]:[])].join(" ");
    byId("craft-show-needed").disabled=byId("craft-show-all").disabled=!summary.finished.length;
    document.querySelector(".craft-turnin").hidden=!summary.finished.some(r=>r.short>0);
    renderPhases(summary.netParts);
    document.querySelectorAll("[data-stock-details]").forEach(d=>{
      const expanded=opened.has(d.dataset.stockDetails);
      if(d.tagName==="DETAILS"){d.open=expanded;return;}
      d.hidden=!expanded;
      d.previousElementSibling?.querySelector("button[data-base-source-toggle]")?.setAttribute("aria-expanded",String(expanded));
    });
    if(focus){
      const next=document.querySelector("[data-"+focus[0]+'="'+CSS.escape(focus[1])+'"]');
      next?.focus({preventScroll:true});
      if(key!==undefined&&next&&raw!==null){next.value=raw;next.setSelectionRange(...selection);}
      if(!next){
        const fallback=focus[0]==="stock-cover"&&!byId("craft-undo").hidden?byId("craft-undo"):document.querySelector(".craft-list-title");
        fallback.tabIndex=-1;fallback.focus({preventScroll:true});
      }
    }
    renderPhases(summary.netParts);
  }

  // Only select on the first click into an editable number, so a later
  // click can still place the caret and dragging can select a custom range.
  const numberFields='input[type="text"][inputmode="numeric"]:not(:disabled):not([readonly])';
  let enteringNumber=null;
  document.addEventListener("pointerdown",event=>{
    const field=event.target.closest(numberFields);
    enteringNumber=event.button===0&&field!==document.activeElement?field:null;
  },true);
  document.addEventListener("click",event=>{
    const field=enteringNumber;
    enteringNumber=null;
    if(event.detail>0&&field===event.target&&document.activeElement===field&&
       field.selectionStart===field.selectionEnd)field.select();
  });
  document.addEventListener("pointercancel",()=>{enteringNumber=null;},true);
  document.addEventListener("keydown",event=>{
    if(event.key!=="Tab"||event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||
       !event.target.matches(numberFields))return;
    const field=event.target;
    const scope=field.closest("dialog[open]")||document;
    const visible=Array.from(scope.querySelectorAll(numberFields)).filter(input=>
      input.getClientRects().length&&getComputedStyle(input).visibility==="visible"&&!input.closest("[inert]"));
    const index=visible.indexOf(field),next=index<0?null:visible[index+(event.shiftKey?-1:1)];
    if(!next)return;
    event.preventDefault();
    next.focus();next.select();
  });


  function clearCover(group,id){
    delete covered[group][id];
    if(group==="items")delete covered.handins[id];
    if(lastCover&&stockGroup(lastCover.group)===group&&lastCover.id===id)lastCover=null;
  }
  function stockEvent(event){
    const input=event.target;
    if(input.dataset.stockInput!==undefined&&event.type==="input"&&!ui.materials.contains(input)){
      const text=input.value.normalize("NFKC");
      if(!/^\d{0,9}$/.test(text))return;
      const [lane,id]=input.dataset.stockInput.split(":");
      const group=stockGroup(lane);
      const amount=Number(text);
      if(amount)stock[group][id]=amount;else delete stock[group][id];
      clearCover(group,id);
      save();refresh();
    }
    if(input.dataset.stockCover!==undefined&&event.type==="change"){
      const [group,id]=input.dataset.stockCover.split(":");
      const needed=Number(input.closest("tr").dataset.needed);
      if(input.checked&&ui.materials.contains(input)&&(stock[group][id]||0)>=needed){refresh();return;}
      if(input.checked){lastCover={group,id,previous:covered[group][id]||0};
        covered[group][id]=Math.max(needed,covered[group][id]||0);
      }else {delete covered[group][id];if(lastCover?.group===group&&lastCover.id===id)lastCover=null;}
      save();refresh();
    }
    if(input.dataset.directId!==undefined&&event.type==="change"){
      if(input.checked)direct.add(input.dataset.directId);else direct.delete(input.dataset.directId);
      save();refresh();
    }
  }
  for(const host of [ui.parts,ui.handins,ui.intermediates,ui.materials]){
    host.addEventListener("input",stockEvent);host.addEventListener("change",stockEvent);
    host.addEventListener("focusout",event=>{
      const input=event.target;
      if(!input.dataset.stockInput||!input.isConnected||host===ui.materials)return;
      const [lane,id]=input.dataset.stockInput.split(":");
      const group=stockGroup(lane);
      input.value=stock[group][id]?String(stock[group][id]):"";
      const row=input.closest("tr");
      if(onlyNeeded&&row?.dataset.short==="0")requestAnimationFrame(()=>{if(input.isConnected&&document.activeElement!==input){
        refresh();
      }});
    });
  }

  // Commit the inline draft without replacing the next pointer target before its click.
  let materialRefresh=false, pointerDown=false;
  function flushMaterialRefresh(){
    if(!materialRefresh||pointerDown)return;
    requestAnimationFrame(()=>{
      if(!materialRefresh||pointerDown)return;
      materialRefresh=false;refresh();
    });
  }
  document.addEventListener("pointerdown",()=>{pointerDown=true;},true);
  for(const type of ["pointerup","pointercancel"])window.addEventListener(type,()=>{
    pointerDown=false;flushMaterialRefresh();
  },true);
  window.addEventListener("blur",()=>{pointerDown=false;flushMaterialRefresh();});
  function commitMaterial(input){
    const [lane,id]=input.dataset.stockInput.split(":");
    const group=stockGroup(lane);
    const previous=stock[group][id]||0;
    const text=input.value.normalize("NFKC");
    const amount=/^\d{0,9}$/.test(text)?Number(text):previous;
    input.value=amount?String(amount):"";
    if(amount===previous)return false;
    if(amount)stock[group][id]=amount;else delete stock[group][id];
    clearCover(group,id);
    save();return true;
  }
  ui.materials.addEventListener("keydown",event=>{
    const input=event.target;
    if(!input.dataset.stockInput||event.isComposing||event.key!=="Enter")return;
    event.preventDefault();
    commitMaterial(input);
    materialRefresh=false;refresh();
  });
  ui.materials.addEventListener("focusout",event=>{
    const input=event.target;
    if(!input.dataset.stockInput||!input.isConnected)return;
    const changed=commitMaterial(input);
    if(changed||onlyNeeded&&input.closest("tr")?.dataset.short==="0"){
      materialRefresh=true;flushMaterialRefresh();
    }
  });

  applyPrefill();
  if(plan){
    for(const key of Object.keys(quantities))delete quantities[key];
    Object.assign(quantities,clean(plan.quantities,maximumQuantity));
    unsupportedCleared=plan.unsupportedCleared===true;
    if(Array.isArray(plan.unsupported)){
      const kept=new Set(plan.unsupported);
      for(const slot of unsupportedSelections)if(!kept.has(slot))unsupportedSelections.delete(slot);
    }
    for(const id of Array.isArray(plan.direct)?plan.direct:[])if(data.items[id]?.recipe)direct.add(String(id));
  }
  renderPartChoices();refresh();
  if(window.bindFF14InventoryImport){
    function inventoryNow(){
      return JSON.parse(localStorage.getItem(storageKey)||"{}")||{};
    }
    window.bindFF14InventoryImport({
      items:data.items,
      preferredItems:()=>{
        const held=have(), needed=engine.calculate(data,quantities,direct,held);
        return [...getHandins(needed.netParts,held.items),...needed.intermediates,...needed.materials].map(r=>String(r.id));
      },
      readHoldings:()=>{
        try{return clean(inventoryNow().stock?.items);}catch{return {...stock.items};}
      },
      applyHoldings:updates=>{
        try{
          const saved=inventoryNow();
          const next={parts:clean(saved.stock?.parts||stock.parts),items:clean(saved.stock?.items||stock.items)};
          for(const [id,previous,count] of updates){
            if(!Object.hasOwn(data.items,id)||(next.items[id]||0)!==previous||
               !Number.isSafeInteger(count)||count<1||count>maxHeld)return false;
            next.items[id]=count;
          }
          const nextPlans={...plans,...saved.plans,[planKey]:{quantities,direct:[...direct],covered,unsupported:[...unsupportedSelections],unsupportedCleared}};
          localStorage.setItem(storageKey,JSON.stringify({stock:next,plans:nextPlans}));
          stock.items=next.items;stock.parts=next.parts;Object.assign(plans,nextPlans);
          return true;
        }catch{return false;}
      },
      onApplied:(count,unresolved)=>{
        refresh();
        showInventoryToast("已更新 "+count+" 筆持有量"+(unresolved?"，"+unresolved+" 格未匯入":"")+"。");
      }
    });
    function showInventoryToast(message){
      const toast=byId("craft-inventory-toast");
      toast.textContent=message;toast.hidden=false;
      clearTimeout(showInventoryToast.timer);
      showInventoryToast.timer=setTimeout(()=>{toast.hidden=true;},3500);
    }
    for(const [label,url] of [
      ["FINAL FANTASY XIV 道具圖示｜SQUARE ENIX，經 XIVAPI 取得","https://v2.xivapi.com/docs/guides/assets/"],
      ["道具圖示共用比對｜XIVAPI 遊戲資料","https://github.com/xivapi/ffxiv-datamining"],
      ["數字辨識字形｜站長提供的遊戲截圖（僅取數字遮罩）",null]
    ]){const li=el("li");li.append(linkedText(label,url));ui.credits.append(li);}
  }
  for (const credit of [...(data.credits||[]),...(materialLocations.credits||[])]) {
    const li=el("li");li.append(linkedText(credit.label,credit.url));ui.credits.append(li);
  }
})();

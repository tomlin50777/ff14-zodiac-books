(function () {
  "use strict";
  const amount = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0;

  // Combine demand from every parent before allocating stock or rounding yields.
  function calculate(data, quantities, directIds = new Set(), held = {}) {
    const demand = new Map(), order = [], visited = new Set(), visiting = new Set();
    const missing = new Set(), materials = [], intermediates = [], finished = [];
    const direct = new Set([...directIds].map(String)), netParts = Object.create(null);
    const items = data.items;
    const add = (id, qty) => { if(qty>0)demand.set(String(id), (demand.get(String(id)) || 0) + qty); };
    function balance(id, qty, group) {
      const have=amount(held[group]?.[id]);
      return {id,qty,have,short:Math.max(0,qty-have)};
    }
    for (const part of data.parts) {
      const qty=amount(quantities[part.id]);if(!qty)continue;
      const row=balance(part.id,qty,"parts");
      finished.push(row);netParts[part.id]=row.short;
      for (const phase of part.phases) for (const entry of phase) add(entry.id,row.short*entry.per*entry.count);
    }
    function visit(id) {
      if(visited.has(id))return;
      if(visiting.has(id))throw new Error("循環配方："+id);
      visiting.add(id);
      const recipe=items[id]?.recipe;
      if(recipe&&!direct.has(id))for(const i of recipe.ingredients)visit(String(i.id));
      visiting.delete(id);visited.add(id);order.push(id);
    }
    for(const id of demand.keys())visit(id);
    for(const id of order.reverse()){
      const qty=demand.get(id)||0;
      if(!qty)continue;
      const recipe=items[id]?.recipe,takeDirect=direct.has(id);
      if(!items[id])missing.add(id);
      const row=balance(id,qty,"items");
      if(!recipe)materials.push(row);
      else {
        const batches=takeDirect?0:Math.ceil(row.short/recipe.yield);
        intermediates.push({...row,batches,produced:batches*recipe.yield,recipe,direct:takeDirect});
        if(!takeDirect)for(const i of recipe.ingredients)add(i.id,batches*i.qty);
      }
    }
    return {finished,netParts,materials,intermediates,missing:[...missing]};
  }
  window.SubCraftEngine={calculate};
})();

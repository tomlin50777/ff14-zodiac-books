(() => {
  "use strict";
  const XS = [19,65,111,157,204,256,302,348,394,441];
  const YS = [75,121,167,213,259,305,351];
  const W=503,H=457;
  function frame(w,h) {
    const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
    return {canvas,ctx:canvas.getContext("2d",{willReadFrequently:true})};
  }
  const pixel=(data,width,x,y)=>(Math.round(y)*width+Math.round(x))*4;
  const lum=(d,i)=>(d[i]+d[i+1]+d[i+2])/3;
  function anchor(d,x,y) {
    const a=pixel(d,W,x+20,y),b=pixel(d,W,x+20,y+3),g=pixel(d,W,x+20,y-2);
    const outside=lum(d,g);
    return outside>=22&&outside<=82&&d[g+2]>d[g]+5&&
      Math.max(lum(d,a),lum(d,b))>outside+7;
  }
  function panelScore(d) {
    let count=0;
    for(const x of XS)for(const y of YS)if(anchor(d,x,y))count++;
    let chrome=0;
    for(const x of [42,125,209,302,395,465]){
      for(let dy=2;dy<=6;dy++) {
        const i=pixel(d,W,x,dy);
        if(d[i]>135&&d[i+1]>d[i]-7&&d[i+1]-d[i+2]>5){chrome++;break;}
      }
    }
    return chrome>=4?count:0;
  }
  // A neutral or unfocused window doesn't have the gold frame. Use the long
  // window rim only to propose crops, and verify the two separate 5×7 blocks.
  function gridCrop(d,width,height){
    const rims=[];
    for(let y=1;y<height-260;y++){
      let start=-1,end=-1;
      const keep=()=>{if(end-start>=315&&end-start<1500)rims.push([start,end+1,y]);};
      for(let x=0;x<width;x++){
        const p=(y*width+x)*4,r=d[p],g=d[p+1],b=d[p+2];
        if(Math.min(r,g,b)>=91&&Math.max(r,g,b)-Math.min(r,g,b)<=45){
          if(start<0)start=x;
          end=x;
        }else if(start>=0&&x-end>2){keep();start=-1;}
      }
      if(start>=0)keep();
    }
    rims.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]));
    let best=null,bestScore=0;
    for(const [left,right,top] of rims.slice(0,40)){
      const approx=(right-left)/484;
      const scales=[approx,approx*.996,approx*1.004,approx*.99,approx*1.01];
      if(Math.abs(approx-1)<.035)scales.unshift(1);
      for(const scale of scales)for(let dy=-3;dy<=3;dy++)for(let dx=-4;dx<=4;dx++){
        const x=Math.round(left-9*scale)+dx,y=Math.round(top-7*scale)+dy;
        if(x<0||y<0||x+W*scale>width||y+H*scale>height)continue;
        const at=(a,b)=>lum(d,(Math.round(y+b*scale)*width+Math.round(x+a*scale))*4);
        const cols=Array(10).fill(0),rows=Array(7).fill(0);
        let hits=0,quality=0;
        for(let r=0;r<YS.length;r++)for(let c=0;c<XS.length;c++){
          const a=XS[c],b=YS[r];
          const outside=at(a+20,b-1),rim=at(a+20,b+1);
          const filled=rim>=100&&at(a+9,b+1)>=98&&at(a+31,b+1)>=98&&rim>outside+52;
          const bottom=at(a+20,b+38);
          const empty=rim<90&&bottom>at(a+20,b+40)+27&&at(a+20,b+4)>outside+10;
          if(filled||empty){
            hits++;cols[c]++;rows[r]++;
            if(filled){
              // Higher scores when the flat top sits on the expected row
              // and the dark gaps sit just outside both sides of the tile.
              quality+=Math.max(0,rim-at(a+20,b))*.16+
                Math.max(0,rim-at(a+20,b+2))*.11+
                Math.max(0,rim-at(a-1,b+1))*.085+
                Math.max(0,rim-at(a+41,b+1))*.085-Math.max(0,outside-65)*.3+
                Math.max(0,at(a,b+4)-at(a-1,b+4))*.40+
                Math.max(0,at(a+39,b+4)-at(a+40,b+4))*.40;
            }else quality+=Math.min(50,bottom-at(a+20,b+40))*.3;
          }
        }
        if(hits<54||cols.some(n=>n<4)||rows.some(n=>n<6))continue;
        const score=hits*100+quality;
        if(score>bestScore){bestScore=score;best=[x,y,W*scale,H*scale];}
      }
    }
    return best;
  }
  function panelOf(image) {
    const {canvas,ctx}=frame(W,H);
    const width=image.width,height=image.height;
    let best=null,score=0;
    const test=(x,y,w,h)=>{
      if(x<0||y<0||x+w>width+1||y+h>height+1||w<350)return;
      ctx.clearRect(0,0,W,H);ctx.drawImage(image,x,y,w,h,0,0,W,H);
      const d=ctx.getImageData(0,0,W,H).data,s=panelScore(d);
      if(s>score){score=s;best=new Uint8ClampedArray(d);}
    };
    if(Math.abs(width/height-W/H)<0.085)test(0,0,width,height);
    if(score<58){
      const result=frame(width,height);
      result.ctx.drawImage(image,0,0);
      const d=result.ctx.getImageData(0,0,width,height).data,runs=[];
      const add=(y,x0,x1)=>{if(x1-x0>=335&&x1-x0<=1455)runs.push([x0,x1,y]);};
      for(let y=2;y<height-260;y++){
        let start=-1,last=-1;
        for(let x=0;x<width;x++){
          const i=(y*width+x)*4,r=d[i],g=d[i+1],b=d[i+2];
          if(r>=138&&r<=245&&g>=r-4&&g<=r+48&&g-b>=7){
            if(start<0)start=x;last=x;
          }else if(start>=0&&x-last>2){add(y,start,last+1);start=-1;}
        }
        if(start>=0)add(y,start,last+1);
      }
      // Verify grid and frame before accepting any window from a full game capture.
      runs.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]));
      for(const [x0,x1,yy] of runs.slice(0,48)){
        const scale=(x1-x0)/485;
        for(const dx of [0,-1,1,-2,2])for(const dy of [0,-1,1,-2,2]){
          test(x0-8*scale+dx, yy-4*scale+dy, W*scale,H*scale);
          if(score>=62)break;
        }
        if(score>=62)break;
      }
      if(score<48){
        const crop=gridCrop(d,width,height);
        if(crop){
          ctx.clearRect(0,0,W,H);ctx.drawImage(image,...crop,0,0,W,H);
          best=ctx.getImageData(0,0,W,H).data;score=48;
        }
      }
    }
    if(score<48)throw new Error("找不到僱員背包格線。請截入完整的僱員視窗，再貼一次。");
    ctx.putImageData(new ImageData(best,W,H),0,0);
    return {canvas,data:best};
  }
  function suggestedPage(d){
    const scores=[17,173,328].map(x=>{
      let n=0;
      for(let y=51;y<=64;y++)for(let xx=x-4;xx<=x+10;xx++){
        const i=pixel(d,W,xx,y);
        if(d[i]>200&&d[i+1]>151&&d[i+2]<100&&d[i]-d[i+2]>105)n++;
      }
      return n;
    });
    const max=Math.max(...scores),i=scores.indexOf(max);
    return max>=5&&scores.filter(s=>s>=5).length===1?i+1:null;
  }
  const digits=Object.entries(window.FF14_INVENTORY_DIGITS||{});
  function digitDistance(g,t){
    const gh=g.length,gw=g[0].length,th=t.length,tw=t[0].length;
    let min=1;
    for(let sx=-1;sx<=1;sx++)for(let sy=-1;sy<=1;sy++){
      let bad=0,total=0;
      for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){
        const a=g[y][x], yy=Math.floor((y+.5)*th/gh)+sy,xx=Math.floor((x+.5)*tw/gw)+sx;
        const b=t[yy]?.[xx]==="1";
        bad+=a!==b?1:0;total+=a||b?1:0;
      }
      min=Math.min(min,bad/Math.max(1,total)+.04*Math.abs(gw-tw)+.025*Math.abs(gh-th)+.017*(Math.abs(sx)+Math.abs(sy)));
    }
    return min;
  }
  function segmentedQuantity(d,x,y){
    const attempts=[];
    for(const [threshold,off] of [[190,0],[162,0],[135,0],[190,1],[162,-1]]){
      const bits=Array.from({length:9},(_,j)=>Array.from({length:34},(_,i)=>{
        const k=pixel(d,W,x+7+i,y+33+j+off);
        return Math.min(d[k],d[k+1],d[k+2])>threshold;
      }));
      const active=Array.from({length:34},(_,i)=>bits.some(row=>row[i]));
      const runs=[];
      for(let a=0;a<34;a++){
        if(!active[a])continue;
        let b=a+1;while(active[b]&&b<34)b++;
        let top=0,bot=8;
        while(top<=bot&&!bits[top].slice(a,b).some(Boolean))top++;
        while(bot>=top&&!bits[bot].slice(a,b).some(Boolean))bot--;
        if(bot>=7&&bot-top>=5&&bot-top<=8&&b-a<=9)runs.push({a,b,top,bot,g:bits.slice(top,bot+1).map(r=>r.slice(a,b))});
        a=b-1;
      }
      // Read the group touching the right edge, not highlights on the icon.
      if(!runs.length||runs.at(-1).b<30)continue;
      let first=runs.length-1,last=runs[first];
      while(first>0&&last.a-runs[first-1].b<=6&&Math.abs(runs[first-1].bot-last.bot)<=2){first--;last=runs[first];}
      const group=runs.slice(first);if(group.length<1||group.length>3)continue;
      let number="",risk=0,margin=1;
      for(const {g} of group){
        const ranks=digits.map(([n,ts])=>[n,Math.min(...ts.map(t=>digitDistance(g,t)))]).sort((a,b)=>a[1]-b[1]);
        if(ranks.length<2)return {quantity:null,suggested:null};
        number+=ranks[0][0];risk=Math.max(risk,ranks[0][1]);margin=Math.min(margin,ranks[1][1]-ranks[0][1]);
      }
      if(!/^([1-9][0-9]{0,2})$/.test(number))continue;
      attempts.push({number:Number(number),risk,margin});
    }
    if(!attempts.length)return {quantity:null,suggested:null};
    const a=attempts[0],consistent=attempts.slice(1,3).some(b=>a.number===b.number);
    return {quantity:a.risk<=.24&&a.margin>=.04&&(consistent||a.risk<=.08)&&!attempts.slice(1,3).some(b=>b.number!==a.number&&b.risk+.06<a.risk)?a.number:null,suggested:a.number};
  }
  const tileStart=[34,34,34,34,33,35,35,35,35,34];
  const tileMasks=Object.entries(window.FF14_INVENTORY_DIGIT_TILES||{}).map(([n,templates])=>
    [n,templates.map(rows=>rows.join("").split("").map(Number))]);
  function tileQuantity(d,x,y,c){
    const guesses=new Map();
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      const groups=[];
      for(let place=0;place<3;place++){
        const coord=x+tileStart[c]-8*place-1+dx;
        const values=Array.from({length:72},(_,j)=>{
          const k=pixel(d,W,coord+j%8,y+33+Math.floor(j/8)+dy);
          return Math.min(d[k],d[k+1],d[k+2]);
        });
        const ranks=tileMasks.map(([n,templates])=>[n,Math.min(...templates.map(mask=>{
          let light=0,lights=0,back=0,backs=0,errOn=0,errOff=0;
          for(let j=0;j<72;j++){
            if(mask[j]){light+=values[j];lights++;errOn+=Math.max(0,195-values[j]);}
            else{back+=values[j];backs++;errOff+=Math.max(0,values[j]-136);}
          }
          if(light/lights-back/backs<34)return 200;
          return errOn/lights+2.3*errOff/backs;
        }))]).sort((a,b)=>a[1]-b[1]);
        const bright=values.reduce((n,v)=>n+(v>160),0);
        groups.push({ranks,bright});
      }
      let number="",sum=0,minMargin=Infinity,max=0;
      for(let i=0;i<groups.length;i++){
        const g=groups[i], [a,b]=g.ranks;
        if(!a||a[1]>30||g.bright<5){break;}
        number=a[0]+number;sum+=a[1];max=Math.max(max,a[1]);minMargin=Math.min(minMargin,b[1]-a[1]);
        if(number[0]==="0")continue;
        // A bright unparsed group at the left means the number might have been truncated.
        if(groups[i+1]?.bright>8&&groups[i+1].ranks[0][1]<61)continue;
        const score=sum/(i+1)+1.8*(Math.abs(dx)+Math.abs(dy));
        const old=guesses.get(number);
        if(!old||old.score>score)guesses.set(number,{score,max,minMargin});
      }
    }
    const [[key,a]=[],[,b]=[]]=[...guesses].sort((x,y)=>x[1].score-y[1].score);
    return a&&a.score<=19&&a.max<25&&a.minMargin>2.6&&(!b||b.score-a.score>3)?Number(key):null;
  }
  function emptySlot(d,x,y){
    let n=0;
    for(const j of [6,10,15,20,25,30])for(const i of [5,10,15,20,25,30,35]){
      const k=pixel(d,W,x+i,y+j);
      if(d[k]>=42&&d[k]<=78&&d[k+1]>=46&&d[k+1]<=83&&d[k+2]>=52&&d[k+2]<=92&&d[k+2]-d[k]>=3&&d[k+2]-d[k]<=21)n++;
    }
    return n===42&&lum(d,pixel(d,W,x+20,y+1))<90;
  }
  const points=[];
  for(let y=4;y<28;y+=2)for(let x=4;x<35;x+=2)points.push([x,y]);
  let atlas;
  function getAtlas(){
    return atlas ||= new Promise((resolve,reject)=>{
      const img=new Image();
      img.onload=()=>{
        try{
        const {ctx}=frame(img.width,img.height);ctx.drawImage(img,0,0);
        const d=ctx.getImageData(0,0,img.width,img.height).data;
        resolve((window.FF14_INVENTORY_ICONS||[]).map(([icon,ids,shared],i)=>{
          const x0=i%12*40,y0=Math.floor(i/12)*40;
          const samples=points.map(([x,y])=>{const k=pixel(d,img.width,x0+x,y0+y);return [d[k],d[k+1],d[k+2],d[k+3]];});
          return {icon,ids,shared,samples};
        }));
        }catch(error){atlas=null;reject(error);}
      };
      img.onerror=()=>{atlas=null;reject(new Error("素材圖庫載入失敗，請重試。"));};
      img.src=window.FF14_INVENTORY_ICON_ATLAS;
    });
  }
  function match(d,x,y,models){
    const samples=[];
    for(const [dx,dy] of [[0,0],[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]]){
      samples.push(points.map(([i,j])=>pixel(d,W,x+i+dx,y+j+dy)));
    }
    const ranks=models.map(m=>{
      let best=Infinity;
      for(const shifts of samples){
        let diff=0,n=0;
        for(let j=0;j<shifts.length;j++){
          const [r,g,b,a]=m.samples[j],k=shifts[j];if(a<205)continue;
          const sr=d[k]-r,sg=d[k+1]-g,sb=d[k+2]-b;
          diff+=sr*sr+sg*sg+sb*sb;n+=3;
        }
        if(n>=120)best=Math.min(best,Math.sqrt(diff/n));
      }
      return {icon:m.icon,ids:m.ids,shared:m.shared,score:best};
    }).sort((a,b)=>a.score-b.score);
    const [a,b]=ranks;
    const good=a?.score<=12&&b.score-a.score>=7;
    return {
      id:good&&!a.shared&&a.ids.length===1?String(a.ids[0]):null,
      candidates:a?.score<39?[...new Set(ranks.filter(r=>r.score<Math.min(39,a.score+8)).slice(0,4).flatMap(r=>r.ids))].map(String):[],
      debug:[a?.icon,a?.score,b?.score,a?.shared]
    };
  }
  async function bitmap(file){
    if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>24*1024*1024)throw new Error("請使用 24 MB 以下的 PNG、JPEG 或 WebP 截圖。");
    let img;
    try{img=await createImageBitmap(file);}catch{throw new Error("讀不到這張圖片，請重新選擇。");}
    if(img.width*img.height>30000000){img.close();throw new Error("圖片太大，請用遊戲原始截圖。");}
    return img;
  }
  async function read(file){
    const img=await bitmap(file);
    let panel;
    try{panel=panelOf(img);}finally{img.close();}
    const {canvas,data}=panel;
    let hash=2166136261;
    for(const v of data)hash=Math.imul(hash^v,16777619);
    const models=await getAtlas(),slots=[];
    for(const [r,y] of YS.entries())for(const [c,x] of XS.entries()){
      if(emptySlot(data,x,y))continue;
      const icon=match(data,x,y,models),qty=segmentedQuantity(data,x,y);
      const tile=tileQuantity(data,x,y,c);
      if(tile!=null&&qty.quantity==null)qty.quantity=tile;
      if(tile!=null&&qty.quantity!==tile)qty.quantity=null;
      // A partial suffix is unsafe when a second method cannot corroborate it.
      if(tile==null&&qty.quantity!=null&&String(qty.quantity).length===1){
        const left=Array.from({length:15},(_,i)=>Array.from({length:9},(_,j)=>{
          const k=pixel(data,W,x+tileStart[c]-16+i,y+33+j);
          return Math.min(data[k],data[k+1],data[k+2])>164;
        }).filter(Boolean).length).filter(h=>h>=3).length;
        if(left>=3)qty.quantity=null;
      }
      slots.push({r,c,...icon,...qty});
    }
    const crop=(r,c)=>{
      const f=frame(84,84);f.ctx.imageSmoothingEnabled=false;
      f.ctx.drawImage(canvas,XS[c],YS[r],42,42,0,0,84,84);
      return f.canvas;
    };
    return {page:suggestedPage(data),slots,crop,hash};
  }
  window.FF14InventoryReader=Object.freeze({read});
})();

window.startStarterPreview = function(ROUTE_DATA) {
'use strict';
/* Original MPC walkability; local A*, including the native no-corner-cut rule. */
const AgoGrid = (() => {
  const allowed=(m,x,y)=>x>=0&&y>=0&&x<m.cols&&y<m.rows&&m.walkableRows[y][x]==='1';
  const components=new WeakMap();
  // Visit every crossed cell, checking both side cells at exact corner crossings.
  // Sampling only the segment endpoints would let long straight paths cross walls.
  function clearSegment(m,start,end){
    if(![start.x,start.y,end.x,end.y].every(Number.isFinite))return false;
    const size=m.cellSize,dx=end.x-start.x,dy=end.y-start.y;
    let x=Math.floor(start.x/size),y=Math.floor(start.y/size);
    const ex=Math.floor(end.x/size),ey=Math.floor(end.y/size);
    if(!allowed(m,x,y)||!allowed(m,ex,ey))return false;
    const sx=Math.sign(dx),sy=Math.sign(dy),stepX=dx?size/Math.abs(dx):Infinity,stepY=dy?size/Math.abs(dy):Infinity;
    let tx=dx?((sx>0?(x+1)*size:x*size)-start.x)/dx:Infinity;
    let ty=dy?((sy>0?(y+1)*size:y*size)-start.y)/dy:Infinity;
    for(let n=0;n<=m.cols+m.rows+2;n++){
      if(x===ex&&y===ey)return true;
      if(Math.abs(tx-ty)<1e-10){
        if(!allowed(m,x+sx,y)||!allowed(m,x,y+sy))return false;
        x+=sx;y+=sy;tx+=stepX;ty+=stepY;
      }else if(tx<ty){x+=sx;tx+=stepX}else{y+=sy;ty+=stepY}
      if(!allowed(m,x,y))return false;
    }
    return false;
  }
  function smooth(m,start,nodes){
    const result=[];let anchor=start,at=0;
    while(at<nodes.length){
      let far=nodes.length-1;
      while(far>at&&!clearSegment(m,anchor,nodes[far]))far--;
      if(!clearSegment(m,anchor,nodes[far]))return null;
      result.push(nodes[far]);anchor=nodes[far];at=far+1;
    }
    return result;
  }
  function componentMap(m){
    if(components.has(m))return components.get(m);
    const labels=new Int32Array(m.cols*m.rows);labels.fill(-1);
    const groups=[],queue=new Int32Array(labels.length);
    for(let y=0;y<m.rows;y++)for(let x=0;x<m.cols;x++){
      const first=y*m.cols+x;if(!allowed(m,x,y)||labels[first]>=0)continue;
      const id=groups.length,group=[];let head=0,tail=0;queue[tail++]=first;labels[first]=id;
      while(head<tail){const at=queue[head++],cx=at%m.cols,cy=Math.floor(at/m.cols);group.push(at);
        for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=cx+dx,ny=cy+dy,next=ny*m.cols+nx;if(allowed(m,nx,ny)&&labels[next]<0){labels[next]=id;queue[tail++]=next}}
      }
      groups.push(group);
    }
    const result={labels,groups};components.set(m,result);return result;
  }
  function plan(m,start,requested,{maxSnapDistance=m.cellSize*8}={}){
    if(!Number.isFinite(requested.x)||!Number.isFinite(requested.y)||requested.x<0||requested.y<0||requested.x>=m.cols*m.cellSize||requested.y>=m.rows*m.cellSize)return null;
    const sx=Math.floor(start.x/m.cellSize),sy=Math.floor(start.y/m.cellSize);
    if(!allowed(m,sx,sy))return null;
    const info=componentMap(m),component=info.labels[sy*m.cols+sx],ex=Math.floor(requested.x/m.cellSize),ey=Math.floor(requested.y/m.cellSize);
    let target={...requested},snapped=!allowed(m,ex,ey)||info.labels[ey*m.cols+ex]!==component;
    if(snapped){
      let bestDistance=Infinity,bestTravel=Infinity,best=null;
      for(const index of info.groups[component]){
        const x=index%m.cols,y=Math.floor(index/m.cols),size=m.cellSize;
        const point={x:Math.max(x*size+1,Math.min((x+1)*size-1,requested.x)),y:Math.max(y*size+1,Math.min((y+1)*size-1,requested.y))};
        const distance=(point.x-requested.x)**2+(point.y-requested.y)**2,travel=(point.x-start.x)**2+(point.y-start.y)**2;
        if(distance<bestDistance-1e-8||(Math.abs(distance-bestDistance)<1e-8&&travel<bestTravel)){bestDistance=distance;bestTravel=travel;best=point}
      }
      if(!best||bestDistance>maxSnapDistance**2)return null;
      target=best;
    }
    const raw=clearSegment(m,start,target)?[target]:path(m,start,target);
    const route=raw&&smooth(m,start,raw);
    return route?{path:route,target,requested:{...requested},snapped}:null;
  }
  function nearest(m,point,max=10){
    const x=Math.floor(point.x/m.cellSize),y=Math.floor(point.y/m.cellSize);
    let best=null,score=Infinity;
    for(let r=0;r<=max;r++){
      for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
        if(r&&Math.max(Math.abs(dx),Math.abs(dy))!==r)continue;
        if(!allowed(m,x+dx,y+dy))continue;
        const p={x:(x+dx+.5)*m.cellSize,y:(y+dy+.5)*m.cellSize};
        const d=Math.hypot(p.x-point.x,p.y-point.y);
        if(d<score){score=d;best=p}
      }
      if(best&&r>1)break;
    }
    return best;
  }
  function path(m,start,end){
    const sx=Math.floor(start.x/m.cellSize),sy=Math.floor(start.y/m.cellSize),ex=Math.floor(end.x/m.cellSize),ey=Math.floor(end.y/m.cellSize);
    if(!allowed(m,sx,sy)||!allowed(m,ex,ey))return null;
    const n=m.cols*m.rows,s=sy*m.cols+sx,t=ey*m.cols+ex,g=new Float64Array(n),parent=new Int32Array(n),closed=new Uint8Array(n),heap=[];
    g.fill(Infinity);parent.fill(-1);g[s]=0;
    const heuristic=(x,y)=>{const dx=Math.abs(ex-x),dy=Math.abs(ey-y);return Math.max(dx,dy)+(Math.SQRT2-1)*Math.min(dx,dy)};
    function push(i,f){let k=heap.length;heap.push({i,f});while(k){const p=(k-1)>>1;if(heap[p].f<=f)break;heap[k]=heap[p];k=p}heap[k]={i,f}}
    function pop(){const first=heap[0],last=heap.pop();if(heap.length){let k=0;while(true){let c=k*2+1;if(c>=heap.length)break;if(c+1<heap.length&&heap[c+1].f<heap[c].f)c++;if(heap[c].f>=last.f)break;heap[k]=heap[c];k=c}heap[k]=last}return first.i}
    push(s,heuristic(sx,sy));
    while(heap.length){
      const at=pop();if(closed[at])continue;if(at===t){const result=[];for(let p=t;p!==s;p=parent[p])result.push({x:(p%m.cols+.5)*m.cellSize,y:(Math.floor(p/m.cols)+.5)*m.cellSize});result.reverse();if(!result.length||Math.hypot(result[result.length-1].x-end.x,result[result.length-1].y-end.y)>1)result.push({...end});return result}
      closed[at]=1;const x=at%m.cols,y=Math.floor(at/m.cols);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        if(!dx&&!dy||!allowed(m,x+dx,y+dy))continue;
        if(dx&&dy&&(!allowed(m,x+dx,y)||!allowed(m,x,y+dy)))continue;
        const next=(y+dy)*m.cols+x+dx,score=g[at]+(dx&&dy?Math.SQRT2:1);
        if(!closed[next]&&score<g[next]){g[next]=score;parent[next]=at;push(next,score+heuristic(x+dx,y+dy))}
      }
    }
    return null;
  }
  function sameComponent(m,start,end){
    const sx=Math.floor(start.x/m.cellSize),sy=Math.floor(start.y/m.cellSize),ex=Math.floor(end.x/m.cellSize),ey=Math.floor(end.y/m.cellSize);
    if(!allowed(m,sx,sy)||!allowed(m,ex,ey))return false;
    const info=componentMap(m);return info.labels[sy*m.cols+sx]===info.labels[ey*m.cols+ex];
  }
  return {allowed,nearest,path,plan,clearSegment,smooth,sameComponent};
})();
if(typeof module!=='undefined')module.exports=AgoGrid;

// Presentation defaults survive removal of the old debug form. They are local
// view state, not hidden DOM controls or recovered server parameters.
const explorerSettings={spawn:true,'monster-roam':true,grid:false,'motion-ranges':false,'coordinate-grid':false,
  'source-markers':false,'source-tags':false};
function explorerFlag(id){const node=document.getElementById(id);return node?!!node.checked:!!explorerSettings[id]}
function setExplorerFlag(id,value){explorerSettings[id]=!!value;const node=document.getElementById(id);if(node)node.checked=!!value;return !!value}

// Native player-visible map cells; retain continuous raw/top-origin positions.
(function(root){
  'use strict';
  function describe(m){
    if(!m||!Number.isInteger(m.cols)||!Number.isInteger(m.rows)||m.cols<1||m.rows<1||!Number.isFinite(m.cellSize)||m.cellSize<=0)return null;
    return {origin:'bottom-left',rawOrigin:'top-left',xDirection:'right',yDirection:'up',
      cellSize:m.cellSize,cols:m.cols,rows:m.rows,minX:0,minY:0,maxX:m.cols-1,maxY:m.rows-1};
  }
  const point=p=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
  function validCell(m,c){const d=describe(m);return !!d&&point(c)&&Number.isInteger(c.x)&&Number.isInteger(c.y)&&c.x>=0&&c.y>=0&&c.x<=d.maxX&&c.y<=d.maxY}
  function fromWorld(m,p){
    const d=describe(m);if(!d||!point(p)||p.x<0||p.y<0||p.x>=d.cols*d.cellSize||p.y>=d.rows*d.cellSize)return null;
    return {x:Math.floor(p.x/d.cellSize),y:d.rows-1-Math.floor(p.y/d.cellSize)};
  }
  function cellBounds(m,c){
    if(!validCell(m,c))return null;
    return {left:c.x*m.cellSize,top:(m.rows-1-c.y)*m.cellSize,width:m.cellSize,height:m.cellSize};
  }
  function toWorld(m,c){const r=cellBounds(m,c);return r?{x:r.left+r.width/2,y:r.top+r.height/2}:null}
  function transformValid(m,p,camera,zoom){return !!describe(m)&&point(p)&&point(camera)&&Number.isFinite(zoom)&&zoom>0}
  function screenToWorld(m,p,camera,zoom){return transformValid(m,p,camera,zoom)?{x:camera.x+p.x/zoom,y:camera.y+p.y/zoom}:null}
  function worldToScreen(m,p,camera,zoom){return transformValid(m,p,camera,zoom)?{x:(p.x-camera.x)*zoom,y:(p.y-camera.y)*zoom}:null}
  function format(c){return point(c)&&Number.isInteger(c.x)&&Number.isInteger(c.y)?'('+c.x+', '+c.y+')':'—'}
  const api={describe,validCell,fromWorld,cellBounds,toWorld,screenToWorld,worldToScreen,format};
  root.AgoCoordinates=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

// Replaceable, map-coordinate reference rules. No screen pixels or sprite bounds.
(function(root){
  'use strict';
  const finite=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
  function contains(m,source,target,rule){
    if(!m||!finite(source)||!finite(target)||!rule||!(rule.range>0)||!(m.cellSize>0))return false;
    const dx=Math.abs(target.x-source.x)/m.cellSize,dy=Math.abs(target.y-source.y)/m.cellSize;
    if(dx<1e-9&&dy<1e-9)return false;
    if(rule.mode==='FIXED_X')return dx>1e-9&&dy*m.cellSize<=(rule.alignmentToleranceWorld??1)&&dx<=rule.range+1e-9;
    return rule.mode==='FREE_SQUARE'&&Math.max(dx,dy)<=rule.range+1e-9;
  }
  function inForwardRectangle(m,source,target,area,facing){
    if(!finite(source)||!finite(target)||!(m?.cellSize>0)||!area||![1,-1].includes(facing))return false;
    const dx=(target.x-source.x)*facing/m.cellSize,dy=Math.abs(target.y-source.y)/m.cellSize;
    return dx>=-(area.backward??0)&&dx<=area.forward&&dy<=area.halfHeight;
  }
  function planApproach(m,source,target,rule,grid){
    if(!rule||!finite(source)||!finite(target))return null;
    const size=m.cellSize,reach=rule.range*size,points=[],seen=new Set();
    function add(p){
      const key=p.x+':'+p.y;if(seen.has(key))return;seen.add(key);
      if(contains(m,p,target,rule)&&grid.allowed(m,Math.floor(p.x/size),Math.floor(p.y/size))&&grid.sameComponent(m,source,p)&&grid.clearSegment(m,p,target))points.push(p);
    }
    const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
    if(rule.mode==='FIXED_X'){
      // Approach at the target's exact Y; never substitute an above/below tile.
      // One cell is a comfortable arrival separation, not a minimum attack range.
      for(const side of [-1,1]){
        add({x:target.x+side*clamp((source.x-target.x)*side,size,reach),y:target.y});
        for(let d=1;d<=rule.range;d++)add({x:target.x+side*d*size,y:target.y});
      }
      for(let col=Math.floor((target.x-reach)/size);col<=Math.floor((target.x+reach)/size);col++)add({x:(col+.5)*size,y:target.y});
    }else if(rule.mode==='FREE_SQUARE'){
      add({x:clamp(source.x,target.x-reach,target.x+reach),y:clamp(source.y,target.y-reach,target.y+reach)});
      for(let row=Math.floor((target.y-reach)/size);row<=Math.floor((target.y+reach)/size);row++)
        for(let col=Math.floor((target.x-reach)/size);col<=Math.floor((target.x+reach)/size);col++)add({x:(col+.5)*size,y:(row+.5)*size});
    }
    points.sort((a,b)=>Math.hypot(a.x-source.x,a.y-source.y)-Math.hypot(b.x-source.x,b.y-source.y));
    for(const p of points){const plan=grid.plan(m,source,p,{maxSnapDistance:0});if(plan&&!plan.snapped)return plan}
    return null;
  }
  const api={contains,inForwardRectangle,planApproach};root.AgoAttackGeometry=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

// Local license state. Native placement/rules and reference formulas are versioned separately.
(function(root){
  'use strict';
  const keys=['strength','vitality','intelligence','faith','agility','dexterity'];
  const sum=obj=>keys.reduce((v,k)=>v+(obj[k]||0),0);
  const statCaps=[99,120,140,170];
  const formulaVersions={
    '2010_jp':{name:'2010 歷史參考（現行後段成長／上限未核實）',source:'https://wikiwiki.jp/lecielbleu/ステータス',thresholds:true,currentServiceVerified:false},
    agodata_legacy:{name:'先前百科參考',source:'https://www.agodata.fun/',thresholds:false}
  };
  const spiritAttributes={'彌賽亞':'faith','梅希雅':'vitality','晴末':'dexterity','雨未':'agility'};
  const zeroAttributes=()=>Object.fromEntries(keys.map(k=>[k,0]));
  function create(level=50,options={}){
    if(!Number.isInteger(level)||level<1||level>150)throw new Error('Invalid local demonstration level');
    const formulaVersion=options.formulaVersion||'2010_jp',unlockedStatCap=options.unlockedStatCap||99;
    if(!formulaVersions[formulaVersion]||!statCaps.includes(unlockedStatCap))throw new Error('Unknown formula version or attribute unlock stage');
    if(options.creation&&level!==1)throw new Error('Creation allocation is only available at level 1');
    return {version:2,level,formulaVersion,unlockedStatCap,allocationMode:options.creation?'creation':'growth',
      sourceEnabled:{equipment:true,job:true,title:true,buff:true,spirit:true,...options.sourceEnabled},
      base:Object.fromEntries(keys.map(k=>[k,1])),pending:zeroAttributes(),
      jobs:[{id:1,level:1,earned:0,learned:{}}],currentJob:1};
  }
  function reserve(s){return 33+2*(s.level-1)-sum(s.base)}
  function available(s){return reserve(s)-sum(s.pending)}
  function statCap(s){return statCaps.includes(s.unlockedStatCap)?s.unlockedStatCap:99}
  function allocationCap(s){return s.allocationMode==='creation'?Math.min(10,statCap(s)):statCap(s)}
  function setUnlockedStatCap(s,cap){
    if(!statCaps.includes(cap)||keys.some(k=>s.base[k]+s.pending[k]>cap))return false;
    s.unlockedStatCap=cap;return true;
  }
  function finishCreation(s){if(s.allocationMode!=='creation')return false;s.allocationMode='growth';return true}
  function setFormulaVersion(s,id){if(!formulaVersions[id])return false;s.formulaVersion=id;return true}
  function setSourceEnabled(s,kind,enabled){
    if(!['equipment','job','title','buff','spirit'].includes(kind)||typeof enabled!=='boolean')return false;
    s.sourceEnabled={...s.sourceEnabled,[kind]:enabled};return true;
  }
  function plan(s,key,delta){
    if(!keys.includes(key)||![1,-1].includes(delta))return false;
    if(delta>0&&(available(s)<=0||s.base[key]+s.pending[key]>=allocationCap(s)))return false;
    if(delta<0&&s.pending[key]<=0)return false;
    s.pending[key]+=delta;return true;
  }
  function commit(s){
    if(available(s)<0||keys.some(k=>!Number.isInteger(s.pending[k])||s.pending[k]<0||s.base[k]+s.pending[k]>allocationCap(s)))return false;
    if(!sum(s.pending))return false;
    for(const k of keys){s.base[k]+=s.pending[k];s.pending[k]=0}return true;
  }
  function cancel(s){for(const k of keys)s.pending[k]=0}
  function levelUp(s){if(s.level>=150||s.allocationMode==='creation')return false;s.level++;return true}
  function jobUp(s,id,catalog){const j=s.jobs.find(j=>j.id===id),d=catalog.find(j=>j.id===id);if(!j||!d||j.level>=d.maxLevel)return false;j.level++;j.earned++;return true}
  function jobPoints(j){return j.earned-Object.values(j.learned).reduce((a,b)=>a+b,0)}
  function nextSkill(s,id,group,catalog){
    const job=s.jobs.find(j=>j.id===id),definition=catalog.find(j=>j.id===id),g=definition?.groups.find(g=>g.id===group);
    if(!job||!g)return {ok:false,reason:'未登錄此職業'};
    const current=job.learned[group]||0,target=g.levels.find(l=>l.rank===current+1);
    if(g.locked)return {ok:false,reason:'轉生／特殊資格尚未接入'};
    if(!target)return {ok:false,reason:'已達原設定上限'};
    if(target.review)return {ok:false,reason:'額外學習條件尚待核對'};
    if(target.prerequisite&&!definition.groups.some(other=>other.levels.some(l=>l.id===target.prerequisite&&(job.learned[other.id]||0)>=l.rank)))return {ok:false,reason:'尚未學會前置技能'};
    if(current>0&&target.replaces&&target.replaces!==g.levels.find(l=>l.rank===current)?.id)return {ok:false,reason:'技能覆蓋前置尚待核對'};
    if(job.level<target.jobLevel)return {ok:false,reason:'職業等級不足'};
    if(jobPoints(job)<1)return {ok:false,reason:'此職業進化點不足'};
    return {ok:true,target};
  }
  function learn(s,id,group,catalog){const n=nextSkill(s,id,group,catalog);if(!n.ok)return false;const j=s.jobs.find(j=>j.id===id);j.learned[group]=n.target.rank;return true}
  function switchJob(s,id){if(!s.jobs.some(j=>j.id===id))return false;s.currentJob=id;return true}
  function stats(s,modifiers=[],options={}){
    const version=options.formulaVersion||s.formulaVersion||'2010_jp';
    if(!formulaVersions[version])throw new Error('Unknown attribute formula version');
    const enabled={...s.sourceEnabled,...options.sourceEnabled};
    const active=modifiers.filter(m=>m.enabled!==false&&enabled[m.kind||'equipment']!==false);
    const ordinaryBonus=zeroAttributes(),spiritPercent=zeroAttributes(),flat={},percent={};
    for(const m of active){
      for(const k of keys){ordinaryBonus[k]+=Number(m.attributes?.[k]||0);spiritPercent[k]+=Number(m.attributePercent?.[k]||0)}
      if(m.kind==='spirit'&&spiritAttributes[m.spirit])spiritPercent[spiritAttributes[m.spirit]]+=20;
      for(const [k,v]of Object.entries(m.flatStats||{}))flat[k]=(flat[k]||0)+Number(v);
      for(const [k,v]of Object.entries(m.percentStats||{}))percent[k]=(percent[k]||0)+Number(v);
    }
    const spiritBonus=zeroAttributes(),thresholdBonus=zeroAttributes(),effectiveAttributes=zeroAttributes(),bonus=zeroAttributes();
    for(const k of keys){
      const ordinary=s.base[k]+ordinaryBonus[k];
      const withSpirit=Math.floor(ordinary*(1+spiritPercent[k]/100));
      spiritBonus[k]=withSpirit-ordinary;
      // Each threshold is applied once, after spirit rounding. Its own bonus cannot trigger another threshold.
      if(formulaVersions[version].thresholds&&['agility','dexterity'].includes(k))thresholdBonus[k]=Math.floor(withSpirit/4);
      effectiveAttributes[k]=withSpirit+thresholdBonus[k];bonus[k]=effectiveAttributes[k]-s.base[k];
    }
    const b=s.base,a=bonus,e=effectiveAttributes,zero=zeroAttributes(),bow=options.weaponFamily==='W04'||options.weaponCategory==='弓箭';
    const atk=(base,add)=>Math.floor(base.strength*1.8)+Math.floor(add.strength*1.8)+Math.floor((base.strength+add.strength)/10)**2+
      (bow?Math.floor(base.dexterity*.55)+Math.floor(add.dexterity*.6):0);
    const matk=(base,add)=>Math.floor(base.intelligence*1.8)+Math.floor(add.intelligence*1.8)+Math.floor((base.intelligence+add.intelligence)/10)*5;
    const def=(base,add)=>Math.floor(base.vitality*1.8)+Math.floor(add.vitality*1.8)+Math.floor((base.vitality+add.vitality)/4)*3;
    const mdef=(base,add)=>Math.floor(base.faith*1.8)+Math.floor(add.faith*1.8)+Math.floor((base.faith+add.faith)/7)*3;
    let base,withAttributes;
    if(version==='agodata_legacy'){
      const oldAtk=(base,add)=>Math.floor(1.8*(base.strength+add.strength)+Math.floor((base.strength+add.strength)/10)**2+Math.floor(.55*base.dexterity)+Math.floor(.6*add.dexterity));
      const oldMatk=(base,add)=>Math.floor(1.5*(base.intelligence+add.intelligence)+Math.floor((base.intelligence+add.intelligence)/10)*(5+Math.floor(s.level/7)));
      base={attack:oldAtk(b,zero),magicAttack:oldMatk(b,zero)};
      withAttributes={attack:oldAtk(b,a),magicAttack:oldMatk(b,a)};
    }else{
      // Native/reference 素ATK/素MATK/素DEF/素MDEF contain only black-stat
      // growth. Thresholds belong to 仮 values and therefore the additional
      // column; putting them in base made equal attributes look inconsistent.
      base={attack:Math.floor(b.strength*1.8),magicAttack:Math.floor(b.intelligence*1.8),
        defense:Math.floor(b.vitality*1.8),magicDefense:Math.floor(b.faith*1.8),
        dodge:b.agility+s.level,hit:b.dexterity+s.level,critical:Math.floor(b.dexterity/3),weight:2000+b.strength*25};
      withAttributes={attack:atk(b,a),magicAttack:matk(b,a),defense:def(b,a),magicDefense:mdef(b,a),
        dodge:e.agility+s.level,hit:e.dexterity+s.level,critical:Math.floor(b.dexterity/3)+Math.floor(a.dexterity/7),weight:base.weight};
    }
    const mapped={};
    for(const k of Object.keys(base)){
      const final=Math.floor((withAttributes[k]+(flat[k]||0))*(1+(percent[k]||0)/100));
      mapped[k]={base:base[k],attributeDelta:withAttributes[k]-base[k],flat:flat[k]||0,percent:percent[k]||0,final,additional:final-base[k]};
    }
    if(version==='agodata_legacy')for(const k of ['defense','magicDefense','dodge','hit','critical','weight'])mapped[k]={base:null,final:null,additional:flat[k]||0};
    const effects=version==='2010_jp'?{
      hpItemBonusRate:Math.floor(e.vitality/3)*.01,spItemBonusRate:Math.floor(e.faith/3)*.01,
      castTimeReductionReferenceRate:Math.floor(e.dexterity/10)*.05,
      attackSpeed:null,hpNaturalRecovery:null,spNaturalRecovery:null,criticalChance:null,
      castTimePolicy:'Historical approximate reference only; no animation, cooldown or cast-time mutation.'
    }:{hpItemBonusRate:null,spItemBonusRate:null,castTimeReductionReferenceRate:null,attackSpeed:null,hpNaturalRecovery:null,spNaturalRecovery:null,criticalChance:null};
    return {formulaVersion:version,formula:formulaVersions[version],attributeBonus:bonus,ordinaryBonus,spiritBonus,thresholdBonus,effectiveAttributes,mapped,effects,modifiers:active};
  }
  const api={keys,statCaps,formulaVersions,spiritAttributes,create,reserve,available,statCap,allocationCap,setUnlockedStatCap,finishCreation,setFormulaVersion,setSourceEnabled,
    plan,commit,cancel,levelUp,jobUp,jobPoints,nextSkill,learn,switchJob,stats};
  root.AgoCharacter=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

// HP, the versioned SP reference formula, and OCP are separate resource rules.
(function(root){
  'use strict';
  const OCP_MAX=1000;
  const policies={
    sp:{id:'2010_jp',source:'https://wikiwiki.jp/lecielbleu/ステータス',
      rounding:'floor_at_end_local_policy',nativeRoundingVerified:false},
    ocp:{max:OCP_MAX,hitRecovery:10,hitRecoverySource:'user_confirmed_2026-10-29',healRecovery:10,healRecoverySource:'user_version_memory',jpWikiHealRecovery:20}
  };
  function finite(value,name){if(!Number.isFinite(value))throw new Error('Invalid '+name);return value}
  // One replaceable rounding boundary; preserve the unrounded reference result.
  function roundMaximum(raw){return Math.max(0,Math.floor(finite(raw,'resource maximum')))}
  function calculateHP(inputs={}){
    return {known:false,max:null,raw:null,inputs:{...inputs},reason:'complete_hp_formula_unknown'};
  }
  function calculateSP({level,intelligence,faith,flatSPBonus=0,spBonusRate=0,jobSPMultiplier=1}){
    if(!Number.isInteger(level)||level<1)throw new Error('Invalid BaseLv');
    for(const [name,value]of Object.entries({intelligence,faith,flatSPBonus,spBonusRate,jobSPMultiplier}))finite(value,name);
    if(jobSPMultiplier<0)throw new Error('Invalid job SP multiplier');
    const temp=154+level*10+intelligence*4+faith*2+4*Math.floor(intelligence/10)**2+flatSPBonus;
    const raw=(temp+temp*spBonusRate)*jobSPMultiplier;
    return {known:true,temp,raw,max:roundMaximum(raw),formulaVersion:policies.sp.id,
      rounding:policies.sp.rounding,nativeRoundingVerified:false,
      inputs:{level,intelligence,faith,flatSPBonus,spBonusRate,jobSPMultiplier}};
  }
  function create(){return {hp:{current:null,max:null},sp:{current:null,max:null},ocp:{current:OCP_MAX,max:OCP_MAX}}}
  function sync(state,calculated){
    for(const key of ['hp','sp']){
      const maximum=calculated[key]?.max??null,resource=state[key];
      if(maximum===null){resource.max=null;resource.current=null;continue}
      resource.max=maximum;resource.current=resource.current===null?maximum:Math.min(maximum,Math.max(0,resource.current));
    }
    state.ocp.max=OCP_MAX;state.ocp.current=Math.min(OCP_MAX,Math.max(0,finite(state.ocp.current,'current OCP')));
    return state;
  }
  function spendOcp(state,amount){
    if(!Number.isFinite(amount)||amount<0||amount>state.ocp.current)return false;
    state.ocp.max=OCP_MAX;state.ocp.current-=amount;return true;
  }
  function restoreOcp(state,amount){
    if(!Number.isFinite(amount)||amount<0)return false;
    state.ocp.max=OCP_MAX;state.ocp.current=Math.min(OCP_MAX,state.ocp.current+amount);return true;
  }
  function healingOcp(state,settings=policies.ocp){return restoreOcp(state,settings.healRecovery)}
  function hitOcp(state){return restoreOcp(state,policies.ocp.hitRecovery)}
  const api={policies,OCP_MAX,roundMaximum,calculateHP,calculateSP,create,sync,spendOcp,restoreOcp,healingOcp,hitOcp};
  root.AgoResources=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

// Versioned numeric probe, not a full combat/official-server implementation.
// Source: saved https://www.agodata.fun/game-tools/damageCalculator window.dmgdsp.
// Workspace snapshot: ago_local_preview/starter_research/damage_reference/original_dmgdsp.js
// Snapshot SHA256: a55ea2b1eacb0e816e34b3874016e195065430a4b8b7493af88943a6018f4c69
// Its physical skill multiplier is fixed to100%, magical skill bonus to0;
// training/race/analysis/combo/other modifiers are all0. No MAGIC formula-code
// semantics, random weapon variation, criticals, HIT/AVOID or regeneration here.
(function(root){
  'use strict';
  const provenance=Object.freeze({
    page:'https://www.agodata.fun/game-tools/damageCalculator',
    snapshot:'ago_local_preview/starter_research/damage_reference/original_dmgdsp.js',
    sha256:'a55ea2b1eacb0e816e34b3874016e195065430a4b8b7493af88943a6018f4c69',
    authority:'saved_public_fan_calculator_not_official_server',
    physicalSkillPercent:100,magicalSkillBonus:0,auxiliaryBonuses:0
  });
  function referenceBase({channel,attack,defense,resistance=0,elementAttack=0,flatDamageReduction=0}={}){
    if(channel!=='physical'&&channel!=='spell')throw new TypeError('Unknown practice damage channel');
    for(const [name,value]of Object.entries({attack,defense,resistance,elementAttack,flatDamageReduction})){
      if(!Number.isFinite(value))throw new TypeError('Practice damage requires finite '+name);
    }
    if(flatDamageReduction<0)throw new RangeError('Flat damage reduction must be nonnegative');
    // Under the fixed reference inputs above both channels reduce to this base.
    // Preserve source rounding order: floor attack-minus-defense, clamp that
    // intermediate base to1, then floor again AFTER the element factor.
    const postDefenseBase=Math.max(1,Math.floor(attack-defense));
    const elementFactor=(100+elementAttack*(100-resistance)/100-resistance)/100;
    const raw=Math.floor(postDefenseBase*elementFactor);
    if(!Number.isFinite(raw))throw new RangeError('Practice damage result is not finite');
    // User-confirmed game display/application rule, deliberately separate from
    // the preserved fan-calculator raw result. A percentage resistance does
    // not bypass the physical minimum; an explicit fixed reduction can.
    const minimum=channel==='physical'?1:0,beforeFlatReduction=Math.max(minimum,raw);
    return {raw,display:Math.max(0,beforeFlatReduction-Math.floor(flatDamageReduction)),
      minimumPolicy:channel==='physical'?'physical_one_before_flat_reduction':'spell_zero_floor',
      minimum,beforeFlatReduction,flatDamageReduction,minimumSource:'user_gameplay_correction_2026-10-28',accuracyChance:null,
      source:'agodata_saved_reference_base',channel,postDefenseBase,elementFactor,provenance};
  }
  const api=Object.freeze({referenceBase,provenance});
  root.AgoPracticeDamage=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

// Resource pulses use elapsed seconds, never sprite frames. Unknown rates are
// disabled instead of borrowing an unrelated skill's tick or guessing a rate.
(function(root){
  'use strict';
  const clock=()=>({elapsedMs:0,signature:null});
  function step(resource,timer,dt,rule,{dead=false,amountBonus=0}={}){
    if(!Number.isFinite(dt*1000)||typeof dt!=='number'||dt<0)throw new TypeError('Invalid recovery elapsed time');
    const configured=rule?.enabled===true&&Number.isFinite(rule.intervalMs)&&rule.intervalMs>0&&
      (Number.isFinite(rule.flatAmount)||Number.isFinite(rule.percentMaximum));
    if(!configured||!Number.isFinite(resource?.current)||!Number.isFinite(resource?.max)||resource.max<=0||dead){
      timer.elapsedMs=0;timer.signature=null;return {configured:!!configured,pulses:0,restored:0};
    }
    const flat=rule.flatAmount??0,percent=rule.percentMaximum??0;
    if(!Number.isFinite(flat)||!Number.isFinite(percent))throw new TypeError('Invalid recovery amount');
    if(flat<0||percent<0)throw new RangeError('Recovery amounts must be nonnegative');
    const signature=JSON.stringify([rule.intervalMs,flat,percent,rule.source||'']);
    if(timer.signature!==signature){timer.elapsedMs=0;timer.signature=signature}
    timer.elapsedMs+=dt*1000;
    const pulses=Math.floor((timer.elapsedMs+1e-7)/rule.intervalMs);
    timer.elapsedMs=Math.max(0,timer.elapsedMs-pulses*rule.intervalMs);
    // Amount bonuses do not reset the interval or modify the tick clock.
    const amount=Math.floor((flat+resource.max*percent/100)*(1+amountBonus)),before=resource.current;
    resource.current=Math.min(resource.max,Math.max(0,before)+pulses*amount);
    return {configured:true,pulses,restored:resource.current-before};
  }
  const api={clock,step};root.AgoRecovery=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

// update5/setting/big5/MAGIC.XML, six base jobs, 19 friendly status groups.
// 持續時間 is in seconds. 後置時間 is already skill.recoveryMs in the preview.
// Neither the cast animation nor cooldown sets a status's lifetime. Excludes
// traps, hostile effects, instant heals/cleanses and 隱藏狀態 movement locks.
(function(root){
  'use strict';
  // Group -> first skill ID, rank count, duration (seconds or per-rank list).
  const durations={
    9:   [10046,5,[20,30,40,50,60]],                // 魔物偽裝
    12:  [10066,5,[12,24,36,48,60]],                // 忘卻痛覺
    15:  [10091,5,30],                              // 鬥志燃燒
    16:  [10101,5,[20,30,40,50,60]],                // 全心全力
    17:  [10111,5,60],                              // 活氧呼吸
    18:  [10121,5,60],                              // 鼓舞士氣
    21:  [10421,5,30],                              // 順流格檔
    22:  [10426,10,15],                             // 逆流斬切
    29:  [10491,10,[15,20,25,30,35,40,45,50,55,60]],// 殘影劍技
    30:  [10501,10,60],                             // 滴血開鋒
    34:  [10831,10,[30,30,60,60,90,90,120,120,150,150]], // 心神集中
    63:  [11636,5,180],                             // 輕靈術
    65:  [11703,10,60],                             // 痊癒賜福
    67:  [11652,5,300],                             // 威力賜福
    68:  [11657,5,300],                             // 鐵壁賜福
    69:  [11662,5,300],                             // 精巧賜福
    72:  [11673,10,60],                             // 背德之勢
    79:  [12041,5,[20,30,40,50,60]],                // 潛伏
    190: [11723,5,60]                               // 信念賜福
  };
  function get(skill){
    if(!skill||skill.passive)return null;
    const {groupId,rank}=skill,entry=durations[groupId];
    if(!Number.isInteger(groupId)||!entry||!Number.isInteger(rank)||rank<1||rank>entry[1])return null;
    if(skill.id!=null&&skill.id!==entry[0]+rank-1)return null;
    const seconds=Array.isArray(entry[2])?entry[2][rank-1]:entry[2];
    const rule={durationMs:seconds*1000,trigger:null};
    const buff={kind:'buff',source:skill.name};
    switch(groupId){
      case 9:rule.breakOnHit=true;break;
      case 12:rule.preventStagger=true;break;
      case 15:rule.ocpPerHitBonus=2*rank;break;
      case 16:rule.maxBasicDamage=true;break;
      case 17:rule.hpRecoveryRate=rank/5;break;
      case 18:rule.spRecoveryRate=rank/10;break;
      // Both active buffs react only to an incoming physical attack. The
      // linked action for 22 is 16541..16550, applying stun status 17684.
      case 21:
        return {...rule,trigger:'block',chance:(20+10*rank)/100,once:false};
      case 22:
        return {...rule,trigger:'counter',chance:1,once:true,linkedId:16540+rank,
          counterRange:4,counterHitMs:284,counterActionMs:334,stunMs:2000,
          counterDamagePercent:170+33*rank};
      // 29 has no confirmed per-rank ASPD multiplier.
      case 30:
        rule.modifierWeaponFamilies=['W02','W03','W14','W07','W17'];
        rule.modifier={...buff,percentStats:{attack:rank}};
        rule.intervalMs=1000;rule.hpPerTick=-rank;break;
      case 34:{
        const value=Math.ceil(rank/2);
        rule.moveSpeedPercent=-30;
        rule.modifier={...buff,percentStats:{attack:rank,hit:rank},
          resources:{HP:value,HP定義:'最大值百分比',MP:value,MP定義:'最大值百分比'}};
        break;
      }
      case 63:rule.moveSpeedPercent=5+5*rank;break;
      // 作用間隔 is in tenths of a second. Formula 1 also depends on FAI.
      case 65:rule.intervalMs=1500;rule.baseHeal=4*rank;break;
      case 67:rule.modifier={...buff,attributes:{strength:2*rank,intelligence:2*rank}};break;
      case 68:rule.modifier={...buff,attributes:{vitality:2*rank,faith:2*rank}};break;
      case 69:rule.modifier={...buff,attributes:{dexterity:2*rank,agility:2*rank}};break;
      // Applies only to basic attacks, separate from the panel CRITICAL.
      case 72:rule.basicCriticalBonusPercent=5*rank;break;
      case 79:rule.moveSpeedPercent=-25;rule.breakOnHit=true;rule.breakOnAction=true;break;
      // Lower ranks have a chance to avoid stagger. Its exact roll is unknown.
      case 190:if(rank===5)rule.preventStagger=true;break;
    }
    return rule;
  }
  const api={get};root.AgoBuffRules=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

// Per-character timers. The simulation advances these once per tick. The HUD
// can be rebuilt, the player can move or switch jobs, and the timers survive.
const skillStatus=(()=>{
  const buffs=new Map(),cooldowns=new Map(),badges=new Map();
  let now=0,host,trial;
  const seconds=ms=>Math.ceil(ms/1000);
  const name=s=>s.name.replace(/\s*LV\s*\d+$/i,'');
  const remaining=s=>Math.max(0,(cooldowns.get(s?.groupId)||0)-now);
  const cooldownSeconds=s=>{
    const ms=remaining(s);
    return ms<1000?Math.ceil(ms/100)/10:seconds(ms);
  };
  function reason(s){
    const rest=cooldownSeconds(s);
    if(rest>0)return name(s)+' 冷卻中，剩 '+rest+' 秒。';
    return '';
  }
  function begin(s,delayMs){
    // Skill ranks share their group's cooldown. An active body animation
    // occupies the caster, but its long cooldown never occupies the caster.
    if(s.recoveryMs>0)cooldowns.set(s.groupId,now+delayMs+s.recoveryMs);
    // Keep a previous application until the replacement actually lands.
    breakOn('breakOnAction',s.groupId);
  }
  function usable(b){
    if(!b)return false;
    const families=b.rule.modifierWeaponFamilies||(b.rule.trigger?b.skill.weaponFamilies:null);
    return !families?.length||families.includes(playerWeapon?.actionFamily);
  }
  function sum(field){
    let value=0;
    for(const b of buffs.values())if(usable(b))value+=b.rule[field]||0;
    return value;
  }
  function armed(){return usable(buffs.get(21))||usable(buffs.get(22))}
  function modifiers(){
    const result=[];
    for(const b of buffs.values())if(b.rule.modifier&&usable(b))result.push(b.rule.modifier);
    return result;
  }
  function changed(){
    refresh();
    refreshEquipmentDisplay();
    refreshSkillHotbar();
  }
  function activate(skill,late=0){
    const rule=AgoBuffRules.get(skill);
    if(!rule||late>=rule.durationMs)return false;
    buffs.set(skill.groupId,{skill,rule,end:now+rule.durationMs-Math.max(0,late)});
    changed();return true;
  }
  function breakOn(field,exceptGroup){
    let dirty=false;
    for(const [key,b] of buffs)if(key!==exceptGroup&&b.rule[field]){buffs.delete(key);dirty=true}
    if(dirty)changed();
  }
  function step(dt){
    now+=dt*1000;
    let dirty=false;
    for(const [id,end] of cooldowns)if(end<=now+1e-6)cooldowns.delete(id);
    for(const [id,b] of buffs)if(b.end<=now+1e-6){buffs.delete(id);dirty=true}
    if(dirty)changed();
  }
  function receive(source,kind,roll=Math.random){
    if(!source?.practice||source!==practiceEnemy()||!isTestCombatTarget(source)||
      !explorerFlag('spawn')||!AgoGrid.clearSegment(map,actor,source))return null;
    // Only new hit checks. A held pose or trailing shadow grants no protection.
    if((kind==='physical'||kind==='magic')&&slideInProgress())return 'immune';
    if(kind!=='physical')return null;
    const counter=buffs.get(22),guard=buffs.get(21);
    const range=Math.max(Math.abs(source.x-actor.x),Math.abs(source.y-actor.y))/map.cellSize;
    // A one-shot counter has priority in this local test when both are armed.
    // Never consume it on a miss, a spell or an out-of-reach attacker.
    const reply=usable(counter)&&range<=counter.rule.counterRange?counter:null;
    const block=!reply&&usable(guard)&&roll()<guard.rule.chance?guard:null;
    const reaction=reply||block;
    if(reaction){
      if(reaction.rule.once){buffs.delete(reaction.skill.groupId);changed()}
      skillScenes.respond(reaction,source);
    }
    if(!block)breakOn('breakOnHit');
    return reply?'counter':block?'block':'hit';
  }
  function setup(){
    host=$('active-buffs');if(!host)return;
    trial=document.createElement('button');trial.type='button';trial.id='test-incoming';
    trial.textContent='受擊測試';trial.hidden=true;
    trial.addEventListener('click',()=>{testPhysicalStrike();canvas.focus({preventScroll:true})});
    host.append(trial);
  }
  function createBadge(id,b){
    const item=document.createElement('span'),img=document.createElement('img');
    item.className='effect-badge';item.tabIndex=0;item.dataset.groupId=String(id);
    img.alt='';img.src=b.skill.icon?.image||b.skill.icon;
    const time=document.createElement('b'),hint=document.createElement('span');
    hint.className='effect-detail';hint.setAttribute('role','tooltip');
    item.append(img,time,hint);host.append(item);
    function fit(){
      const rect=item.getBoundingClientRect(),viewport=host.parentElement.getBoundingClientRect();
      hint.style.left=Math.min(0,viewport.right-rect.left-hint.offsetWidth-6)+'px';
      hint.style.top=rect.bottom+hint.offsetHeight+8>viewport.bottom?(-hint.offsetHeight-5)+'px':'41px';
    }
    item.addEventListener('pointerenter',fit);item.addEventListener('focus',fit);
    return {item,time,hint,skill:b.skill};
  }
  function refresh(){
    if(!host)return;
    for(const [id,node] of badges)if(node.skill!==buffs.get(id)?.skill){
      node.item.remove();badges.delete(id);
    }
    for(const [id,b] of buffs){
      let node=badges.get(id);
      if(!node){node=createBadge(id,b);badges.set(id,node)}
      const left=seconds(b.end-now),active=usable(b);
      if(node.left===left&&node.active===active)continue;
      node.left=left;node.active=active;node.item.dataset.inactive=String(!active);
      node.time.textContent=left+'s';
      const timedOnly=[9,12,16,17,29,65,72,190].includes(id);
      const status=!active?'武器不符，暫停生效':b.rule.trigger?'等待物理受擊':timedOnly?'僅顯示時效':'持續中';
      const info=name(b.skill)+' Lv.'+b.skill.rank+' · '+left+' 秒';
      node.hint.textContent=info+'\n'+status+'\n'+b.skill.description;
      node.item.setAttribute('aria-label',info);
    }
    trial.hidden=!(inTestArena()&&canTestIncoming());
    if(!trial.hidden){
      const title=practiceEnemy()?'讓練習魔物對你發動一次物理攻擊':'在身旁放入嗥並測試一次物理攻擊';
      if(trial.title!==title)trial.title=title;
      trial.disabled=busy||crossOutBodyLocked()||!!practiceState.incoming;
    }
  }
  return {begin,activate,breakOn,step,receive,remaining,cooldownSeconds,reason,sum,modifiers,armed,setup,refresh,get:id=>buffs.get(id)};
})();

// Observation only: effective HP deltas, never inferred damage or game rules.
// A fixed 101-bucket ring keeps ten seconds of samples at 100ms resolution.
(function(root){
  'use strict';
  const WINDOW_MS=10000,BIN_MS=100,SIZE=101;
  const empty=()=>({damage:0,enemyHealing:0,selfHealing:0,hits:0,unknownHits:0,knownHits:0});
  function create(){return {nowMs:0,total:empty(),buckets:Array.from({length:SIZE},()=>({epoch:-1,...empty()}))}}
  function reset(state){state.nowMs=0;state.total=empty();for(const b of state.buckets)Object.assign(b,{epoch:-1,...empty()})}
  function advance(state,seconds){if(Number.isFinite(seconds)&&seconds>0)state.nowMs+=seconds*1000}
  function add(state,key,amount){
    if(!Object.hasOwn(state.total,key)||!Number.isFinite(amount)||amount<0)return false;
    const epoch=Math.floor(state.nowMs/BIN_MS),b=state.buckets[epoch%SIZE];
    if(b.epoch!==epoch)Object.assign(b,{epoch,...empty()});
    b[key]+=amount;state.total[key]+=amount;return true;
  }
  function contact(state,{beforeHP,afterHP,damageKnown=false}={}){
    add(state,'hits',1);
    const known=damageKnown&&Number.isFinite(beforeHP)&&Number.isFinite(afterHP);
    add(state,known?'knownHits':'unknownHits',1);
    if(known)add(state,'damage',Math.max(0,beforeHP-afterHP));
  }
  function snapshot(state){
    const recent=empty(),epoch=Math.floor(state.nowMs/BIN_MS);
    for(const b of state.buckets)if(b.epoch>=0&&b.epoch<=epoch&&b.epoch>epoch-WINDOW_MS/BIN_MS)
      for(const key of Object.keys(recent))recent[key]+=b[key];
    return {windowSeconds:10,precisionMs:BIN_MS,elapsedSeconds:state.nowMs/1000,
      dps:recent.damage/10,enemyHps:recent.enemyHealing/10,selfHps:recent.selfHealing/10,
      recent,total:{...state.total}};
  }
  const api={create,reset,advance,add,contact,snapshot};root.AgoCombatStatistics=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

const combatStatistics={meter:AgoCombatStatistics.create(),mapId:null,ready:false,nodes:{}};
function syncCombatStatisticsMap(){if(combatStatistics.mapId!==map.id){AgoCombatStatistics.reset(combatStatistics.meter);combatStatistics.mapId=map.id}}
function noteCombatContact(target,result,context,beforeHP){
  syncCombatStatisticsMap();
  AgoCombatStatistics.contact(combatStatistics.meter,{beforeHP,afterHP:target.hp,
    damageKnown:result?.damageKnown===true});
}
function noteCombatRecovery(kind,restored){
  syncCombatStatisticsMap();
  if(kind==='player')AgoCombatStatistics.add(combatStatistics.meter,'selfHealing',restored);
  else if(kind==='enemy')AgoCombatStatistics.add(combatStatistics.meter,'enemyHealing',restored);
}
function stepCombatStatistics(seconds){
  if(busy)return;
  syncCombatStatisticsMap();
  AgoCombatStatistics.advance(combatStatistics.meter,seconds);
}
function refreshCombatStatistics(){
  const state=combatStatistics;if(!state.ready)return;
  const s=AgoCombatStatistics.snapshot(state.meter),format=value=>value.toLocaleString('zh-TW',{maximumFractionDigits:1,minimumFractionDigits:1});
  const damage=s.total.knownHits?format(s.dps):s.total.hits?'—':'0.0';
  const ownHP=Number.isFinite(characterResources.hp.max)?format(s.selfHps):'—';
  const fps=attackInspector.frameMs?format(1000/attackInspector.frameMs):'—';
  const pose=attackInspectorSnapshot(),tick=pose?format(pose.rate):'—';
  const text='對敵 DPS '+damage+'（已結算）\n魔物 HPS '+format(s.enemyHps)+' · 自身 HPS '+ownHP+
    '\n總傷 '+s.total.damage.toLocaleString('zh-TW')+' · 魔物回血 '+s.total.enemyHealing.toLocaleString('zh-TW')+
    '\nHIT '+s.total.hits+' · 未計傷 '+s.total.unknownHits+'\n'+fps+' FPS · '+tick+' tick/s';
  if(state.nodes.values.textContent!==text)state.nodes.values.textContent=text;
}
function setupCombatStatistics(){
  const state=combatStatistics,host=$('combat-statistics');if(state.ready||!host)return;
  const style=document.createElement('style');style.textContent=`
#combat-statistics{position:absolute;left:12px;bottom:88px;z-index:4;min-width:245px;max-width:calc(100% - 24px);padding:8px 10px;background:#101f2ce8;border:1px solid #466474;border-radius:6px;color:#e5f2f2;font:11px/1.6 Consolas,"Microsoft JhengHei",monospace;pointer-events:none;user-select:text;font-variant-numeric:tabular-nums}
#combat-statistics strong{font:inherit;color:#e6c68b}#combat-statistics button{pointer-events:auto;float:right;padding:0 5px;margin-left:10px;min-height:20px;font:11px/18px "Microsoft JhengHei",sans-serif}#combat-statistics pre{font:inherit;white-space:pre-wrap;margin:4px 0 0}
`;
  const title=document.createElement('strong');title.textContent='測試統計 · 近10秒';
  const reset=document.createElement('button');reset.type='button';reset.textContent='重置';reset.setAttribute('aria-label','重置本次DPS、HPS與HIT統計');
  reset.addEventListener('click',()=>{AgoCombatStatistics.reset(state.meter);refreshCombatStatistics();canvas.focus({preventScroll:true})});
  const values=document.createElement('pre');
  host.title='近10秒的實際HP變化，每100毫秒彙總；累計自重置或換圖起算。SP不計入HPS；溢補、過量傷害不列入。普攻目前為本機基準傷害，技能與稻草人只有HIT時列為未計傷。';
  host.append(style,title,reset,values);state.nodes={values,reset};state.ready=true;refreshCombatStatistics();
}

// User-specified temporary minimum: every10s HP2% / SP5%, before bonuses.
const naturalRecoveryRules=ROUTE_DATA.resourceRules.naturalRecovery;
const resourceRecoveryState={hp:AgoRecovery.clock(),sp:AgoRecovery.clock(),enemyId:null,enemy:AgoRecovery.clock()};
function stepResourceRecovery(dt){
  if(busy)return;
  const playerRecovery=AgoRecovery.step(characterResources.hp,resourceRecoveryState.hp,dt,naturalRecoveryRules?.playerHP,{dead:characterResources.hp.current===0,amountBonus:skillStatus.sum('hpRecoveryRate')});
  if(typeof noteCombatRecovery==='function')noteCombatRecovery('player',playerRecovery.restored);
  AgoRecovery.step(characterResources.sp,resourceRecoveryState.sp,dt,naturalRecoveryRules?.playerSP,{dead:characterResources.hp.current===0,amountBonus:skillStatus.sum('spRecoveryRate')});
  const enemy=practiceEnemy();
  if(resourceRecoveryState.enemyId!==enemy?.id){resourceRecoveryState.enemyId=enemy?.id||null;resourceRecoveryState.enemy=AgoRecovery.clock()}
  if(enemy){const hp={current:enemy.hp,max:enemy.maxHp};
    const enemyRecovery=AgoRecovery.step(hp,resourceRecoveryState.enemy,dt,enemy.definition.recovery?.hp||naturalRecoveryRules?.monsterHP,{dead:enemy.dead||enemy.hp<=0});enemy.hp=hp.current;
    if(typeof noteCombatRecovery==='function')noteCombatRecovery('enemy',enemyRecovery.restored);
  }
}
function refreshResourceRecovery(){
  const note='暫定無加成恢復：每10秒HP 2%／SP 5%；魔物HP同2%。OCP每有效HIT +10，上限1000。'+
    (!Number.isFinite(characterResources.hp.max)?'玩家最大HP公式仍未知，HP恢復待有最大值後生效。':'');
  const node=$('resource-recovery-status');if(node)node.textContent=note;
  if($('resource-hud'))$('resource-hud').title=note;
}

// WINDOW1061 source art; MP/SP is one magic pool, OCP is the third pool.
const resourceHud={ready:false,variant:null,bars:new Map(),fields:new Map()};
function hudRect(node,rect){
  const [x,y,width,height]=Array.isArray(rect)?rect:[rect.x,rect.y,rect.width,rect.height];
  Object.assign(node.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'});
}
function buildResourceHud(variant){
  const layout=ROUTE_DATA.resourceHud.variants[variant],panel=$('resource-hud');
  resourceHud.variant=variant;resourceHud.bars.clear();resourceHud.fields.clear();panel.replaceChildren();
  panel.style.width=layout.width+'px';panel.style.height=layout.height+'px';panel.dataset.variant=variant;
  const frame=document.createElement('img');frame.src=layout.frame.image;frame.alt='原版HP、魔力SP及OCP狀態框';frame.className='resource-hud-frame';panel.append(frame);
  for(const bar of layout.bars){
    const clip=document.createElement('div');clip.className='resource-hud-clip';hudRect(clip,bar);
    const fill=document.createElement('img');fill.src=bar.image;fill.alt='';fill.style.width=bar.width+'px';fill.style.height=bar.height+'px';clip.append(fill);
    const value=document.createElement('span');value.className='resource-hud-value';hudRect(value,bar.text);
    value.style.lineHeight=bar.text.height+'px';value.style.fontSize=variant==='small'?'9px':'11px';value.setAttribute('role','progressbar');
    value.setAttribute('aria-label',{hp:'HP血量',sp:'魔力，MP與SP為同一資源',ocp:'OCP氣力'}[bar.key]);
    panel.append(clip,value);resourceHud.bars.set(bar.key,{clip,value,bar});
  }
  for(const key of ['name','level','jobLevel']){
    const def=layout.fields[key];if(!def)continue;
    const node=document.createElement('span');node.className='resource-hud-field';hudRect(node,def.rect);
    node.style.lineHeight=def.rect[3]+'px';if(key!=='name')node.style.textAlign='right';
    panel.append(node);resourceHud.fields.set(key,node);
  }
  const legend=$('movement-legend');legend.style.top=(layout.height+18)+'px';
  const effects=$('active-buffs');if(effects)effects.style.top=(layout.height+12)+'px';
}
function refreshResourceHud(){
  if(!resourceHud.ready)return;
  for(const [key,{clip,value,bar}]of resourceHud.bars){
    const resource=characterResources[key],known=Number.isFinite(resource.max)&&Number.isFinite(resource.current);
    const ratio=known&&resource.max>0?Math.min(1,Math.max(0,resource.current/resource.max)):0;
    clip.style.width=(bar.width*ratio)+'px';value.textContent=known?resource.current+' / '+resource.max:'— / —';
    value.setAttribute('aria-valuemin','0');
    if(known){value.setAttribute('aria-valuemax',String(resource.max));value.setAttribute('aria-valuenow',String(resource.current));value.setAttribute('aria-valuetext',value.textContent)}
    else{value.removeAttribute('aria-valuemax');value.removeAttribute('aria-valuenow');value.setAttribute('aria-valuetext','HP公式待確認');}
    value.title=known?({hp:'血量',sp:'魔力（MP／SP）',ocp:'氣力（OCP）'}[key])+' '+value.textContent:'HP最大值公式尚未確認';
  }
  const job=licenseState.jobs.find(j=>j.id===licenseState.currentJob);
  resourceHud.fields.get('name').textContent=localCharacterName.replace('（測試角色）','').replace('（本機試裝）','');
  resourceHud.fields.get('level').textContent=licenseState.level;resourceHud.fields.get('jobLevel').textContent=job?.level??'—';
  refreshResourceRecovery();
}
function setupResourceHud(){
  if(!ROUTE_DATA.resourceHud)return;
  const resize=()=>{const variant=(window.innerHeight||900)<720?'small':'normal';
    if(resourceHud.variant!==variant)buildResourceHud(variant);refreshResourceHud();};
  resourceHud.ready=true;resize();window.addEventListener('resize',resize);
}

// Native license layout with local point accounting. No account or server commands.
const licenseDefinition=ROUTE_DATA.characterFoundation;
let licenseState=AgoCharacter.create(licenseDefinition.policy.defaultLevel);
const licenseNodes={ready:false,attributes:new Map(),stats:new Map(),jobs:[],tabs:[]};
const licenseUiState={skillJobId:null,lastCurrent:null,skillStart:0,selectedSkill:null,cards:[],picker:null,pickerButtons:[],drag:null,ready:false};
const characterResources=AgoResources.create();
let activeSpirit='';
function licenseDeltaColor(node,value){node.style.color=value>0?'#b8f4b5':value<0?'#f29b9b':'';node.style.textShadow=value?'0 1px 1px #263d32':''}
function licensePlaced(tag,rect,parent,className='license-value'){
  const node=document.createElement(tag);node.className=className;
  Object.assign(node.style,{left:rect.globalX+'px',top:rect.globalY+'px',
    width:Math.max(rect.width,1)+'px',height:Math.max(rect.height,1)+'px'});
  parent.append(node);return node;
}
function licenseModifiers(){
  const mapping={'力量':'strength','體質':'vitality','智力':'intelligence','信仰':'faith','速度':'agility','靈巧':'dexterity'};
  const result=[];
  for(const [slot,id]of Object.entries(equipment)){
    const item=ROUTE_DATA.items.items.find(i=>i.id===id);if(!item||item.levelRequirement>licenseState.level)continue;
    const raw=item.nativeAttributes,attributes={};
    for(const [field,key]of Object.entries(mapping))if(raw[field]!==undefined)attributes[key]=Number(raw[field]);
    if(item.slot==='weapon'&&!weaponEligibility(id).ok)continue;
    result.push({kind:'equipment',source:slot+':'+item.name,attributes,resources:ROUTE_DATA.resourceRules.items[String(id)]||{},
      flatStats:{defense:Number(raw['防禦']||0),magicDefense:Number(raw['魔防']||0),attack:Number(raw['平均攻擊']||0),magicAttack:Number(raw['平均魔攻']||0),
      hit:Number(raw['命中']||0),dodge:Number(raw['閃躲']||0)}});
  }
  const job=licenseState.jobs.find(j=>j.id===licenseState.currentJob);
  const row=ROUTE_DATA.resourceRules.jobRows[String(job?.id)]?.[String(job?.level)];
  if(row)result.push({kind:'job',source:'JOBATTRIB '+job.id+'/'+job.level,attributes:row.attributes,resources:row});
  if(activeSpirit)result.push({kind:'spirit',spirit:activeSpirit,source:'聖靈：'+activeSpirit});
  result.push(...skillStatus.modifiers());
  return result;
}
function licenseStatSnapshot(){
  const item=weaponItem(equipment.mainhand);
  return AgoCharacter.stats(licenseState,licenseModifiers(),{weaponFamily:item?weaponData.families[item.category]:null});
}
function licenseResourceSnapshot(stats=licenseStatSnapshot()){
  let flatSPBonus=0,spBonusRate=0,jobSPMultiplier=1,flatHPBonus=0,hpBonusRate=0,jobHPMultiplier=1;
  for(const m of stats.modifiers){
    const r=m.resources||{};
    for(const [field,kind]of [['MP','sp'],['HP','hp']]){
      const value=Number(r[field]||0),definition=r[field+'定義'];
      if(!Number.isFinite(value))continue;
      if(m.kind==='job'&&definition==='最大值百分比'){
        if(kind==='sp')jobSPMultiplier=1+value/100;else jobHPMultiplier=1+value/100;
      }else if(definition==='最大值'){
        if(kind==='sp')flatSPBonus+=value;else flatHPBonus+=value;
      }else if(definition==='最大值百分比'){
        if(kind==='sp')spBonusRate+=value/100;else hpBonusRate+=value/100;
      }
    }
  }
  const a=stats.effectiveAttributes;
  const calculated={hp:AgoResources.calculateHP({level:licenseState.level,vitality:a.vitality,flatHPBonus,hpBonusRate,jobHPMultiplier}),
    sp:AgoResources.calculateSP({level:licenseState.level,intelligence:a.intelligence,faith:a.faith,flatSPBonus,spBonusRate,jobSPMultiplier})};
  return {calculated,state:characterResources};
}
function renderLicenseResources(stats){
  const resources=licenseResourceSnapshot(stats),sp=resources.calculated.sp;
  AgoResources.sync(resources.state,resources.calculated);
  if(typeof updateNativeInventoryWeightLimit==='function')updateNativeInventoryWeightLimit(stats.mapped.weight.final);
  $('license-resources').textContent='HP：待公式　魔力（MP／SP）：'+resources.state.sp.current+' / '+sp.max+
    '　OCP：'+resources.state.ocp.current+' / '+resources.state.ocp.max+'　負重上限 WEI：'+(stats.mapped.weight.final??'未套公式');
  $('license-resources').title='SP：2010日版參考。暫定SP '+sp.temp+'，職業倍率 '+sp.inputs.jobSPMultiplier+
    '，未取整 '+sp.raw+'；本機僅在最後向下取整，原版取整時機未確認。HP未套公式。';
  $('license-formula').value=licenseState.formulaVersion;$('license-spirit').value=activeSpirit;
  for(const kind of ['equipment','job'])$('license-source-'+kind).checked=licenseState.sourceEnabled[kind]!==false;
  if(typeof refreshResourceHud==='function')refreshResourceHud();
}
function renderLicense(){
  if(!licenseNodes.ready)return;
  enforceWeaponEligibility();
  refreshWeaponChoices();
  const s=licenseState,stats=licenseStatSnapshot(),job=s.jobs.find(j=>j.id===s.currentJob);
  renderLicenseResources(stats);
  licenseNodes.level.textContent=s.level;licenseNodes.jobLevel.textContent=job.level;
  const currentName=typeof professionCurrentJob==='function'?professionCurrentJob()?.name||'旅人':'旅人';
  licenseNodes.skillName.textContent=currentName;licenseNodes.skillLevel.textContent=job.level;licenseNodes.skillPoints.textContent=AgoCharacter.jobPoints(job);
  licenseNodes.name.textContent=localCharacterName==='旅人（測試角色）'?'旅人（本機示範）':localCharacterName.replace('（本機試裝）','');licenseNodes.jobName.textContent=currentName;licenseNodes.currentJobName.textContent=currentName;
  $('license-job-up').textContent='模擬'+currentName+'升1級（+1進化點）';
  renderNativeLicenseJobs();
  for(const [key,n]of licenseNodes.attributes){
    n.base.textContent=s.base[key];const bonus=stats.attributeBonus[key];n.bonus.textContent=bonus?(bonus>0?'+':'')+bonus:'';
    licenseDeltaColor(n.bonus,bonus);licenseDeltaColor(n.planned,s.pending[key]);
    n.planned.textContent=s.pending[key]?'+'+s.pending[key]:'0';
    n.minus.disabled=s.pending[key]===0;n.plus.disabled=AgoCharacter.available(s)<=0||s.base[key]+s.pending[key]>=AgoCharacter.allocationCap(s);
  }
  for(const [key,n]of licenseNodes.stats){const value=stats.mapped[key];n.base.textContent=value.base===null?'1':value.base;
    if(n.bonus){n.bonus.textContent=value.additional?(value.additional>0?'+':'')+value.additional:'0';licenseDeltaColor(n.bonus,value.additional)}
    n.base.title=value.base===null?'依你的要求暫顯示起始值1；此欄公式尚未接入，不參與戰鬥計算':(s.formulaVersion+'參考試算；基本 '+value.base+'，附加 '+value.additional+'，合計 '+value.final+'。攻防基本欄僅黑字屬性×1.8取整；門檻獎勵、弓DEX與其他加成都列入附加。');
  }
  licenseNodes.points.textContent=AgoCharacter.available(s);licenseNodes.confirm.disabled=!Object.values(s.pending).some(Boolean);
  $('license-point-summary').textContent='角色 Lv.'+s.level+' · 未分配 '+AgoCharacter.reserve(s)+' · 預定 '+Object.values(s.pending).reduce((a,b)=>a+b,0)+' · '+currentName+' JLv.'+job.level+' · 進化點 '+AgoCharacter.jobPoints(job);
  $('license-status').textContent='本機示範：六項從1開始，創角27點與每角色等級+2點全部保留未分配。預定成長按確認才生效。'+
    (s.level<45?'神行足未達45級，暫不列入屬性；地圖旅行加速仍沿用探索預覽。':'右下兩件神行足的敏捷+2各自列入黑框。')+
    ' 攻防目前仍為歷史參考；你記得後段成長／上限是攻擊與魔攻一組、防禦與魔防另一組，尚未取得現行版換算及封頂規則，未猜新倍率。';
  if(licenseUiState.lastCurrent!==s.currentJob){licenseUiState.skillJobId=s.currentJob;licenseUiState.skillStart=0;licenseUiState.lastCurrent=s.currentJob}
  renderNativeLicenseSkills();
}
function setupCharacterLicense(){
  const panel=$('license-native'),bg=document.createElement('img');bg.src=licenseDefinition.image;bg.alt='原版七職業冒險執照';bg.className='license-background';panel.append(bg);
  const header=licenseDefinition.header;
  for(const [key,rect]of Object.entries(header)){
    const node=licensePlaced('span',rect,panel);Object.assign(node.style,{width:key==='name'?'145px':key==='currentJobName'?'70px':key==='jobName'?'145px':'45px',height:'15px'});
    node.style.textAlign=key==='currentJobName'?'center':'left';
    licenseNodes[key==='characterLevel'?'level':key]=node;
    if(key==='currentJobName')node.style.color='#f9ecc9';
  }
  for(const row of licenseDefinition.attributes){
    const nodes={};
    for(const kind of ['base','bonus','planned']){
      nodes[kind]=licensePlaced('span',row[kind],panel,'license-value '+(kind==='bonus'?'license-black':''));
      if(kind==='bonus')Object.assign(nodes[kind].style,{left:(row[kind].globalX-29)+'px',width:'30px',height:'13px'});
      nodes[kind].title=row.name+'：'+row.tooltip;
    }
    for(const [kind,delta]of[['minus',-1],['plus',1]]){
      const button=licensePlaced('button',row[kind],panel,'license-adjust');button.type='button';button.textContent=delta>0?'+':'−';
      button.setAttribute('aria-label',(delta>0?'預定增加':'撤回預定')+row.name+'1點');
      button.addEventListener('click',()=>{if(AgoCharacter.plan(licenseState,row.key,delta))renderLicense()});nodes[kind]=button;
    }
    licenseNodes.attributes.set(row.key,nodes);
  }
  for(const row of licenseDefinition.derived){
    const base=licensePlaced('span',row.base,panel);Object.assign(base.style,{left:(row.base.globalX-40)+'px',width:'42px',height:'14px'});
    let bonus=null;if(row.bonus){bonus=licensePlaced('span',row.bonus,panel);Object.assign(bonus.style,{left:(row.bonus.globalX-36)+'px',width:'36px',height:'14px'})}
    licenseNodes.stats.set(row.key,{base,bonus});
  }
  licenseNodes.points=licensePlaced('span',licenseDefinition.points,panel);Object.assign(licenseNodes.points.style,{left:'373px',width:'44px',height:'16px'});
  licenseNodes.confirm=licensePlaced('button',licenseDefinition.confirm,panel,'license-confirm');licenseNodes.confirm.type='button';licenseNodes.confirm.textContent='確認';
  licenseNodes.confirm.addEventListener('click',()=>{if(AgoCharacter.commit(licenseState))renderLicense()});
  for(const [i,rect]of licenseDefinition.registeredControls.entries()){
    const button=licensePlaced('button',rect,panel,'license-job');button.type='button';
    button.textContent=i===0?'I · 旅人':'未登錄';button.title=i===0?'目前登錄的旅人；技能依登錄順序顯示':'原帳號職業與執照位階未匯入';
    button.setAttribute('aria-label',i===0?'I・目前職業：旅人':'未登錄的職業槽');
    if(i===0&&licenseDefinition.jobs[0].image){const icon=document.createElement('img');icon.src=licenseDefinition.jobs[0].image;icon.alt='旅人';button.textContent='';button.append(icon);button.style.background='transparent'}
    button.disabled=false;button.addEventListener('click',()=>{const record=nativeLicenseVisibleJobs()[i];if(record&&record.id!==licenseState.currentJob)void switchNativeLicenseJob(record.id);else openNativeJobPicker()});licenseNodes.jobs.push(button);
  }
  for(const [key,rect]of Object.entries(licenseDefinition.skillHeader)){
    const node=licensePlaced('span',rect,panel);node.style.textAlign='center';
    licenseNodes['skill'+key[0].toUpperCase()+key.slice(1)]=node;
  }
  for(const [i,rect]of licenseDefinition.skillTabs.entries()){
    const tab=licensePlaced('button',rect,panel,'license-job');tab.type='button';tab.textContent=['I','II','III','IV','V','VI','VII'][i];tab.disabled=i!==0;
    tab.title=i===0?'第I個登錄職業：旅人':'尚未登錄此職業';
    tab.addEventListener('click',()=>{const record=nativeLicenseTabJobs()[i];if(record){licenseUiState.skillJobId=record.id;licenseUiState.skillStart=0;renderNativeLicenseSkills()}});licenseNodes.tabs.push(tab);
  }
  const list=$('license-skills'),rect=licenseDefinition.skillListRect;list.className='license-native-skills';
  Object.assign(list.style,{position:'absolute',left:rect.globalX+'px',top:rect.globalY+'px',width:rect.width+'px',height:rect.height+'px'});panel.append(list);
  $('license-level-up').addEventListener('click',()=>{if(AgoCharacter.levelUp(licenseState))renderLicense()});
  $('license-job-up').addEventListener('click',()=>{if(AgoCharacter.jobUp(licenseState,licenseState.currentJob,ROUTE_DATA.professionSkills.jobs))renderLicense()});
  $('license-cancel-plan').addEventListener('click',()=>{AgoCharacter.cancel(licenseState);renderLicense()});
  $('license-reset-one').addEventListener('click',()=>{licenseState=AgoCharacter.create(1);renderLicense()});
  $('license-reset-fifty').addEventListener('click',()=>{licenseState=AgoCharacter.create(50);renderLicense()});
  $('license-formula').addEventListener('change',()=>{AgoCharacter.setFormulaVersion(licenseState,$('license-formula').value);renderLicense()});
  $('license-spirit').addEventListener('change',()=>{activeSpirit=$('license-spirit').value;renderLicense()});
  for(const kind of ['equipment','job'])$('license-source-'+kind).addEventListener('change',()=>{AgoCharacter.setSourceEnabled(licenseState,kind,$('license-source-'+kind).checked);renderLicense()});
  $('license-open')?.addEventListener('click',openCharacterLicense);
  $('license-switch-profession')?.addEventListener('click',()=>openLicenseProfession());
  $('license-close').addEventListener('click',()=>{$('license-dialog').close();canvas.focus({preventScroll:true})});
  licenseNodes.ready=true;setupNativeLicenseSurface();renderLicense();
}
function openCharacterLicense(){
  if(busy||crossOutBodyLocked())return false;
  cancelStrawAttack();cancelPlayerAction();cancelNpcInteraction();keys.clear();path=[];walkGoal=null;walking=false;
  if(licenseUiState.picker)licenseUiState.picker.hidden=true;
  renderLicense();const dialog=$('license-dialog');if(typeof dialog.show==='function')dialog.show();else dialog.open=true;
  fitNativeLicense();return true;
}
function openLicenseProfession(id=licenseState.currentJob){
  if(busy||crossOutBodyLocked())return false;
  openCharacterLicense();return openNativeJobPicker(id||licenseState.currentJob);
}
function nativeLicenseIcon(id,state='normal'){
  const icon=ROUTE_DATA.nativeInterface?.icons?.[String(id)];return icon?.states?.[state]||icon?.states?.normal||icon?.normal||null;
}
function nativeLicenseSkin(node,id,{text=false}={}){
  node.dataset.nativeIcon=String(id);const art=nativeLicenseIcon(id);if(art?.image){node.style.backgroundImage='url("'+art.image+'")';node.style.backgroundSize='100% 100%';if(!text)node.textContent=''}
  if(node.nativeLicenseSkinned)return;node.nativeLicenseSkinned=true;
  node.addEventListener('pointerenter',()=>{const art=nativeLicenseIcon(node.dataset.nativeIcon,'focus');if(art?.image)node.style.backgroundImage='url("'+art.image+'")'});
  node.addEventListener('pointerleave',()=>{const art=nativeLicenseIcon(node.dataset.nativeIcon);if(art?.image)node.style.backgroundImage='url("'+art.image+'")'});
}
function nativeLicenseJobArt(id){
  const direct=ROUTE_DATA.nativeInterface?.jobIcons?.[String(id)];if(direct?.image)return direct;
  const record=licenseDefinition.jobs.find(job=>Number(job.id)===Number(id));return record?.image?{image:record.image,width:77,height:73}:null;
}
function nativeLicenseVisibleJobs(){
  const current=licenseState.jobs.find(job=>job.id===licenseState.currentJob);return [current,...licenseState.jobs.filter(job=>job.id!==licenseState.currentJob)].filter(Boolean).slice(0,7);
}
function nativeLicenseTabJobs(){
  const selected=licenseUiState.skillJobId||licenseState.currentJob,rows=licenseState.jobs.slice(0,7);
  if(!rows.some(job=>job.id===selected)){const current=licenseState.jobs.find(job=>job.id===selected);if(current)rows[rows.length<7?rows.length:6]=current}return rows;
}
function renderNativeLicenseJobs(){
  const visible=nativeLicenseVisibleJobs();
  for(const [index,button]of licenseNodes.jobs.entries()){
    const record=visible[index],job=record&&professionJobDefinition(record.id),art=job&&nativeLicenseJobArt(job.id);button.replaceChildren();
    nativeLicenseSkin(button,'9011');button.style.backgroundColor='transparent';button.style.border='0';
    if(art){const icon=document.createElement('img');icon.src=art.image;icon.alt=job.name;icon.draggable=false;Object.assign(icon.style,{width:'77px',height:'73px'});button.append(icon)}
    else if(job)button.textContent=job.name;
    button.disabled=false;button.title=job?(record.id===licenseState.currentJob?'目前職業：':'切換為 ')+job.name+' · JLv.'+record.level:'選擇本機試玩職業';
    button.setAttribute('aria-label',button.title);button.setAttribute('aria-pressed',String(record?.id===licenseState.currentJob));button.dataset.jobId=record?String(record.id):'';
  }
}
function fitNativeLicense(){
  const dialog=$('license-dialog');
  if(!dialog.open||!window.innerWidth)return;
  // Scale only the original bitmap and its controls. Keep the text card at
  // screen size, outside the clipped five-row list.
  const zoom=Math.min(1,(window.innerWidth-16)/783,(window.innerHeight-16)/469);
  $('license-native').parentElement.style.zoom=String(zoom);
  dialog.style.width=783*zoom+'px';dialog.style.height=469*zoom+'px';
  const bounds=dialog.getBoundingClientRect();
  if(bounds.right>window.innerWidth-8)dialog.style.left=Math.max(8,window.innerWidth-bounds.width-8)+'px';
  if(bounds.bottom>window.innerHeight-8)dialog.style.top=Math.max(8,window.innerHeight-bounds.height-8)+'px';
}
function hideLicenseSkillInfo(){
  licenseUiState.selectedSkill=null;
  if(licenseNodes.skillInfo)licenseNodes.skillInfo.hidden=true;
}
function showLicenseSkillInfo(row,skill,jobId){
  const info=licenseNodes.skillInfo;
  if(!$('license-dialog').open||!row.isConnected||licenseUiState.picker?.hidden===false)return;
  licenseUiState.selectedSkill=skill.id;
  const title=document.createElement('strong'),description=document.createElement('div'),requirements=document.createElement('div');
  title.textContent=skill.name.replace(/LV(\d+)$/i,' Lv.$1')+(skill.passive?' · 被動':'');
  description.textContent=skill.description;
  requirements.className='skill-requirements';requirements.textContent=professionPanelRequirements(skill,jobId);
  info.replaceChildren(title,description);
  if(!skill.passive){
    const numbers=document.createElement('div'),values=['SP '+skill.spCost,'OCP '+skill.ocpCost];
    const duration=typeof AgoBuffRules!=='undefined'?AgoBuffRules.get(skill)?.durationMs:null;
    if(skill.hpCost>0)values.push('HP '+skill.hpCost);
    if(duration>0)values.push('持續 '+duration/1000+' 秒');
    if(skill.recoveryMs>0)values.push('本招冷卻 '+Number((skill.recoveryMs/1000).toFixed(3))+' 秒');
    numbers.className='skill-numbers';numbers.textContent=values.join(' · ');info.append(numbers);
  }
  info.append(requirements);
  if(!skill.passive){
    const hint=document.createElement('small');hint.textContent='雙擊施放　拖曳或右鍵加入快捷列';info.append(hint);
  }
  const a=row.getBoundingClientRect(),w=window.innerWidth,h=window.innerHeight;
  info.style.maxWidth=a.left>=300?a.left-18+'px':'';
  info.hidden=false;
  const b=info.getBoundingClientRect();
  let x=a.left-b.width-10,y=a.top;
  if(x<8){
    x=a.right+10;
    if(x+b.width>w-8){
      x=(w-b.width)/2;
      y=a.top>h-a.bottom?a.top-b.height-8:a.bottom+8;
    }
  }
  info.style.left=Math.max(8,Math.min(x,w-b.width-8))+'px';
  info.style.top=Math.max(8,Math.min(y,h-b.height-8))+'px';
}
function setupNativeLicenseSurface(){
  if(licenseUiState.ready)return;const dialog=$('license-dialog'),panel=$('license-native'),style=document.createElement('style');
  dialog.dataset.nativeNonmodal='true';dialog.setAttribute('aria-label','冒險執照');
  style.textContent='#license-dialog{position:fixed;left:max(8px,calc(50vw - 392px));top:75px;margin:0;padding:0;width:783px;max-width:none;height:469px;border:0;border-radius:0;background:transparent;overflow:visible;box-shadow:none;z-index:35}#license-dialog>*{display:none}#license-dialog>.license-scroll{display:block;background:transparent;border-radius:0;overflow:visible;max-width:none}#license-dialog::backdrop{background:transparent}.license-native{width:783px;height:469px}.license-native .license-job{background-color:transparent;border:0;border-radius:0;color:#fff7df;text-shadow:1px 1px #1c100a}.license-native .license-adjust,.license-native .license-confirm{background-color:transparent;border:0;border-radius:0;color:#2b1b10}.license-native .license-native-close{position:absolute;left:742px;top:13px;width:15px;height:15px;padding:0;border:0;border-radius:0;background-color:transparent;color:#f5e7c7;z-index:5}.license-native .license-skill-row{position:absolute;left:0;width:261px;height:36px;min-height:0;padding:0;border:0;box-sizing:border-box;color:#231b15;background:transparent}.license-native .native-license-skill-icon{position:absolute;left:1px;top:0;width:35px;height:35px;padding:0;border:0;border-radius:0;background:transparent}.native-license-skill-icon img{display:block;width:35px;height:35px;image-rendering:pixelated}.license-native .native-license-skill-name{position:absolute;left:102px;top:2px;width:153px;font:11px/13px "Microsoft JhengHei",sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#1f160e}.license-native .native-license-skill-level{position:absolute;left:43px;top:20px;width:37px;font:10px/11px Arial,sans-serif;color:#f9e6bb;text-align:center}.license-native .native-license-skill-cost{position:absolute;left:102px;top:20px;width:153px;font:10px/11px Arial,sans-serif;color:#1f160e;white-space:nowrap}.license-native .native-license-row-control{position:absolute;padding:0;border:0;border-radius:0;background-color:transparent;color:#1f160e;min-width:0;line-height:10px}.license-native .native-license-row-control:disabled{opacity:.35}.license-native .license-native-skills{background:transparent!important;overflow:hidden!important}#native-license-job-picker{position:absolute;left:61px;top:63px;width:652px;height:279px;padding:30px 12px 12px;box-sizing:border-box;background:#1b160feb;border:1px solid #b69a66;z-index:12;color:#f2dfb4;box-shadow:0 2px 10px #000b}#native-license-job-picker[hidden]{display:none}.native-license-job-picker-title{position:absolute;left:12px;top:8px;font:12px "Microsoft JhengHei";margin:0}.native-license-job-grid{display:grid;grid-template-columns:repeat(8,77px);grid-auto-rows:73px;gap:3px}.native-license-job-grid button{width:77px;height:73px;margin:0;padding:0;border:0;background:transparent;image-rendering:pixelated}.native-license-job-grid button img{display:block;width:77px;height:73px;pointer-events:none}.native-license-job-grid button:focus-visible,.native-license-job-grid button:hover{outline:1px solid #fff3b8;outline-offset:-1px}.native-license-job-grid button[aria-pressed=true]{filter:brightness(1.25)}';
  style.textContent+=`
#license-dialog{max-height:none;top:clamp(8px,calc(100vh - 477px),75px)}
#license-skills.license-native-skills .license-skill-row{min-height:0;padding:0;border:0;background:linear-gradient(90deg,#1b0e06ab,#1b0e06e0);text-shadow:0 1px 2px #000;user-select:none}
#license-skills.license-native-skills .license-skill-row:is(:hover,:focus-within){background:#563515eb;box-shadow:inset 0 0 0 1px #ffdb85}
#license-skills.license-native-skills button{padding:0}
#license-skills.license-native-skills .native-license-skill-name{color:#fff3d6;font:bold 13px/16px "Microsoft JhengHei",sans-serif}
#license-skills.license-native-skills .native-license-skill-level{left:37px;width:34px;color:#ffdc8a;font:12px/13px Arial,sans-serif}
#license-skills.license-native-skills .native-license-skill-cost{color:#ffe0a9;font:12px/14px "Microsoft JhengHei",sans-serif}
#license-dialog>.native-skill-info{position:fixed;z-index:11;pointer-events:none;width:min(344px,calc(100vw - 16px));padding:11px 13px;border:1px solid #e0b881;border-radius:5px;box-shadow:0 3px 12px #0008;background:#1b120df7;color:#fffbef;font:14px/1.55 "Microsoft JhengHei",sans-serif;white-space:pre-line;overflow-wrap:anywhere}
#license-dialog>.native-skill-info:not([hidden]){display:block}
.native-skill-info strong{display:block;font-size:16px;color:#ffdd92;border-bottom:1px solid #816341;margin-bottom:6px;padding-bottom:4px}
.native-skill-info .skill-numbers{margin-top:5px;color:#a5eaea;font-size:13px}
.native-skill-info .skill-requirements{color:#eac997;margin-top:4px;font-size:13px}
.native-skill-info small{display:block;border-top:1px solid #816341;margin-top:5px;padding-top:4px;color:#d7caba}
@media(max-height:480px),(max-width:440px){#license-dialog>.native-skill-info{font-size:13px;line-height:1.4;padding:7px 10px}}
`;
  const info=document.createElement('div');info.className='native-skill-info';info.id='license-skill-info';
  info.setAttribute('role','tooltip');info.hidden=true;dialog.append(info);licenseNodes.skillInfo=info;
  dialog.addEventListener('close',hideLicenseSkillInfo);
  dialog.addEventListener('pointerdown',event=>{if(!event.target.closest('.license-skill-row'))hideLicenseSkillInfo()});
  window.addEventListener('resize',()=>{hideLicenseSkillInfo();fitNativeLicense()});
  document.body.append(style);const close=document.createElement('button');close.className='license-native-close';close.type='button';close.textContent='×';close.setAttribute('aria-label','關閉冒險執照');close.addEventListener('click',()=>dialog.close());nativeLicenseSkin(close,'9018');panel.append(close);licenseNodes.nativeClose=close;
  for(const [key,nodes]of licenseNodes.attributes){nativeLicenseSkin(nodes.minus,'9051');nativeLicenseSkin(nodes.plus,'9052')}
  nativeLicenseSkin(licenseNodes.confirm,'9053');
  for(const [index,tab]of licenseNodes.tabs.entries()){nativeLicenseSkin(tab,String(9094+index*2));tab.style.backgroundSize='19px 37px'}
  const avatar=licensePlaced('button',{globalX:29,globalY:20,width:80,height:80},panel,'license-job');avatar.type='button';avatar.title='選擇本機試玩職業';avatar.setAttribute('aria-label',avatar.title);avatar.style.background='transparent';avatar.addEventListener('click',()=>openNativeJobPicker());licenseNodes.jobPickerTrigger=avatar;
  const list=$('license-skills');list.addEventListener('wheel',event=>{event.preventDefault();scrollNativeLicenseSkills(Math.sign(event.deltaY))},{passive:false});
  const background=panel.children[0];background.addEventListener('pointerdown',event=>{if(event.button!==0)return;const rect=dialog.getBoundingClientRect();licenseUiState.drag={x:event.clientX,y:event.clientY,left:rect.left,top:rect.top};event.preventDefault()});
  window.addEventListener('pointermove',event=>{const drag=licenseUiState.drag;if(!drag)return;hideLicenseSkillInfo();Object.assign(dialog.style,{left:Math.max(0,Math.min(window.innerWidth-dialog.offsetWidth,drag.left+event.clientX-drag.x))+'px',top:Math.max(0,Math.min(window.innerHeight-dialog.offsetHeight,drag.top+event.clientY-drag.y))+'px'})});window.addEventListener('pointerup',()=>{licenseUiState.drag=null});
  licenseUiState.ready=true;
}
function openNativeJobPicker(selected=licenseState.currentJob){
  if(busy||crossOutBodyLocked())return false;if(!$('license-dialog').open&&!openCharacterLicense())return false;
  hideLicenseSkillInfo();
  const panel=$('license-native');if(!licenseUiState.picker){
    const picker=document.createElement('div');picker.id='native-license-job-picker';const title=document.createElement('p');title.className='native-license-job-picker-title';title.textContent='職業選擇（本機試玩）';
    const close=document.createElement('button');close.className='license-native-close';Object.assign(close.style,{left:'auto',right:'9px',top:'7px'});close.textContent='×';close.setAttribute('aria-label','關閉職業選擇');close.addEventListener('click',()=>picker.hidden=true);nativeLicenseSkin(close,'9018');
    const grid=document.createElement('div');grid.className='native-license-job-grid';picker.append(title,close,grid);panel.append(picker);licenseUiState.picker=picker;licenseUiState.pickerGrid=grid;
  }
  const picker=licenseUiState.picker,grid=licenseUiState.pickerGrid;grid.replaceChildren();licenseUiState.pickerButtons=[];
  for(const job of professionPanelJobs().filter(job=>job.available!==false&&job.groupIds?.length)){
    const button=document.createElement('button');button.type='button';button.dataset.jobId=String(job.id);const art=nativeLicenseJobArt(job.id);
    if(art){const icon=document.createElement('img');icon.src=art.image;icon.alt=job.name;icon.draggable=false;button.append(icon)}else button.textContent=job.name;
    button.title=job.name;button.setAttribute('aria-label','切換為'+job.name);button.setAttribute('aria-pressed',String(Number(selected)===Number(job.id)));button.addEventListener('click',()=>void switchNativeLicenseJob(job.id));grid.append(button);licenseUiState.pickerButtons.push(button);
  }
  picker.hidden=false;return true;
}
async function switchNativeLicenseJob(id){
  if(busy||crossOutBodyLocked())return false;if(licenseUiState.picker)licenseUiState.picker.hidden=true;
  const result=await switchLocalProfession(id);if(!result)return false;
  licenseUiState.skillJobId=Number(id);licenseUiState.skillStart=0;professionPanelState.selectedJobId=Number(id);renderLicense();return true;
}
function openNativeLicenseSkills(jobId=licenseState.currentJob){
  if(!openCharacterLicense())return false;const known=licenseState.jobs.find(job=>job.id===Number(jobId));
  if(known){licenseUiState.skillJobId=known.id;licenseUiState.skillStart=0;renderNativeLicenseSkills()}else if(jobId!==undefined)openNativeJobPicker(jobId);
  return true;
}
function nativeLicenseGroups(jobId){return professionPanelGroups(jobId)}
function changeNativeLicenseRank(groupId,delta){
  if(busy||crossOutBodyLocked())return false;const jobId=licenseUiState.skillJobId||licenseState.currentJob,group=nativeLicenseGroups(jobId).find(group=>group.id===Number(groupId));if(!group)return false;
  const {levels,index}=professionPanelRank(group,jobId),next=index+delta;if(next<0||next>=levels.length)return false;
  professionPanelState.ranks.set(jobId+':'+group.id,next);renderNativeLicenseSkills();
  const entry=licenseUiState.cards.find(item=>item.group.id===group.id);
  if(entry&&$('license-dialog').open){
    const button=delta>0?entry.more:entry.less;
    (button.disabled?entry.button:button).focus({preventScroll:true});
  }
  return true;
}
function scrollNativeLicenseSkills(delta){const groups=nativeLicenseGroups(licenseUiState.skillJobId||licenseState.currentJob);licenseUiState.skillStart=Math.max(0,Math.min(Math.max(0,groups.length-5),licenseUiState.skillStart+delta));renderNativeLicenseSkills()}
async function useNativeLicenseSkill(id){
  const skill=professionPanelSkill(id);if(!skill||busy||crossOutBodyLocked())return false;
  const access=professionSkillAccess(skill);if(!access.ok){say(access.reason);return false}
  const target=skill.targetMode==='ENTITY'&&!professionPanelFriendlySelection(skill)?professionPanelTarget():null;
  const result=skill.targetMode==='SELF'||target?await castProfessionSkill(id,target):await prepareProfessionSkill(id);
  if(result)canvas.focus({preventScroll:true});return !!result;
}
function renderNativeLicenseSkills(){
  if(!licenseNodes.ready)return;const jobId=licenseUiState.skillJobId||licenseState.currentJob,job=professionJobDefinition(jobId),record=licenseState.jobs.find(record=>record.id===jobId)||licenseState.jobs.find(record=>record.id===licenseState.currentJob);
  licenseNodes.skillName.textContent=job?.name||'';licenseNodes.skillLevel.textContent=record?.level||1;licenseNodes.skillPoints.textContent=record?AgoCharacter.jobPoints(record):0;
  const tabs=nativeLicenseTabJobs();for(const [index,tab]of licenseNodes.tabs.entries()){const entry=tabs[index];tab.disabled=!entry;tab.title=entry?(professionJobDefinition(entry.id)?.name||''):'尚未登錄';tab.setAttribute('aria-pressed',String(entry?.id===jobId));tab.dataset.jobId=entry?String(entry.id):'';nativeLicenseSkin(tab,String(9094+index*2+(entry?.id===jobId?1:0)))}
  const groups=nativeLicenseGroups(jobId),start=Math.max(0,Math.min(licenseUiState.skillStart,Math.max(0,groups.length-5)));licenseUiState.skillStart=start;licenseUiState.cards=[];professionPanelState.cards=[];
  const list=$('license-skills');hideLicenseSkillInfo();list.replaceChildren();
  groups.slice(start,start+5).forEach((group,index)=>{
    const {levels,index:rankIndex}=professionPanelRank(group,jobId),skill=levels[rankIndex];if(!skill)return;
    const row=document.createElement('div');row.className='license-skill-row';row.style.top=(index*41)+'px';row.dataset.skillId=String(skill.id);row.draggable=!skill.passive;
    const describe=()=>showLicenseSkillInfo(row,skill,jobId);
    row.addEventListener('pointerenter',describe);row.addEventListener('focusin',describe);
    row.addEventListener('pointerleave',()=>{if(!row.matches(':focus-within'))hideLicenseSkillInfo()});
    row.addEventListener('focusout',event=>{if(!row.contains(event.relatedTarget))hideLicenseSkillInfo()});
    row.addEventListener('dragstart',event=>{
      if(skill.passive){event.preventDefault();return}
      hideLicenseSkillInfo();
      event.dataTransfer?.setData('application/x-ago-skill',String(skill.id));
      event.dataTransfer?.setData('text/plain',String(skill.id));
      if(event.dataTransfer)event.dataTransfer.effectAllowed='copy';
    });
    row.addEventListener('dblclick',event=>{if(!skill.passive&&!event.target.closest('.native-license-row-control'))void useNativeLicenseSkill(skill.id)});
    row.addEventListener('contextmenu',event=>{event.preventDefault();if(!skill.passive)assignSkillToHotbar(skill.id)});
    const icon=document.createElement('button');icon.type='button';icon.className='native-license-skill-icon';icon.setAttribute('aria-label',skill.name+(skill.passive?'，被動技能':'，雙擊施放，拖曳或右鍵加入快捷列'));
    icon.setAttribute('aria-describedby','license-skill-info');
    if(skill.icon?.image){const image=document.createElement('img');image.src=skill.icon.image;image.alt=skill.name;image.draggable=false;icon.append(image)}
    row.addEventListener('click',event=>{
      if(event.target.closest('.native-license-row-control'))return;
      icon.focus({preventScroll:true});describe();
    });
    const name=document.createElement('span');name.className='native-license-skill-name';name.textContent=group.name||skill.name.replace(/LV\d+$/i,'');const rank=document.createElement('span');rank.className='native-license-skill-level';rank.textContent='Lv.'+skill.rank;
    const costs=document.createElement('span');costs.className='native-license-skill-cost';costs.textContent=skill.passive?'被動技能':'SP '+skill.spCost+' · OCP '+skill.ocpCost;
    const minus=document.createElement('button'),plus=document.createElement('button');for(const [button,delta,id,x]of [[minus,-1,'9113',70],[plus,1,'9114',84]]){button.type='button';button.className='native-license-row-control';button.textContent=delta<0?'‹':'›';Object.assign(button.style,{left:x+'px',top:'20px',width:'10px',height:'11px'});button.setAttribute('aria-label',(delta<0?'降低':'提高')+name.textContent+'試用等級');nativeLicenseSkin(button,id);button.disabled=delta<0?rankIndex===0:rankIndex===levels.length-1;button.addEventListener('click',()=>changeNativeLicenseRank(group.id,delta))}
    row.append(icon,name,rank,costs,minus,plus);list.append(row);const entry={skill,group,index:rankIndex,levels,button:icon,less:minus,more:plus,row};licenseUiState.cards.push(entry);professionPanelState.cards.push(entry);
  });
  for(const [delta,id,y,label]of [[-1,'9108',0,'往上捲動技能'],[1,'9109',190,'往下捲動技能']]){const button=document.createElement('button');button.className='native-license-row-control';button.type='button';button.textContent=delta<0?'▲':'▼';Object.assign(button.style,{left:'261px',top:y+'px',width:'12px',height:'11px'});button.setAttribute('aria-label',label);nativeLicenseSkin(button,id);button.disabled=delta<0?start===0:start>=groups.length-5;button.addEventListener('click',()=>scrollNativeLicenseSkills(delta));list.append(button)}
}

/* Local movement preview over native points. No combat, server timers or AI. */
(function(root){
  'use strict';
  const finitePoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const valid=(m,p,g)=>finitePoint(p)&&g.allowed(m,Math.floor(p.x/m.cellSize),Math.floor(p.y/m.cellSize));
  function random(actor){
    let value=actor.seed>>>0;value^=value<<13;value^=value>>>17;value^=value<<5;
    actor.seed=value>>>0;return actor.seed/4294967296;
  }
  function wait(actor){return 1+random(actor)*3}
  function seeded(map,index,sequence,instance=0){
    return (((Number(map.id)||0)*2654435761)^(index*2246822519)^(sequence*3266489917)^((instance+1)*668265263))>>>0||1;
  }
  function spawnPosition(map,source,occupied,grid,actor){
    const size=map.cellSize,cx=Math.floor(source.x/size),cy=Math.floor(source.y/size);
    const candidates=[{x:source.x,y:source.y}];
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
      const point={x:(cx+dx+.5)*size,y:(cy+dy+.5)*size};
      if(distance(point,source)<=size*2&&valid(map,point,grid)&&grid.clearSegment(map,source,point))candidates.push(point);
    }
    const tie=random(actor);
    candidates.sort((a,b)=>distance(a,source)-distance(b,source)||((a.x+a.y*3)*tie)-((b.x+b.y*3)*tie));
    const free=candidates.find(p=>occupied.every(q=>distance(p,q)>=18));
    return {...(free||source)};
  }
  function create(map,spec={},grid){
    if(!grid||!map.cellSize)throw new Error('A native grid map and grid helper are required');
    const world={mapId:map.id,clock:0,monsters:[],npcs:[],planningCursor:0,lastPlans:0,skipped:[],
      policy:{previewSpeedPixelsPerSecond:60,spawnSpreadCells:2,maxRoamCells:4,
        idleSeconds:[1,4],maxPlansPerStep:8,nativeSpeedAndRangeUnitsVerified:false,
        nativeSpawnTimersExecuted:false,combatExecuted:false}};
    const occupied=[];
    for(const group of spec.monsterGroups||[]){
      const points=(group.points||[]).filter(p=>valid(map,p,grid));
      const count=Math.max(0,Math.floor(Number(group.count)||0));
      if(count>500)throw new Error('Local movement preview is limited to500 actors per group');
      if(!points.length){world.skipped.push({kind:'monster_group',object_index:group.object_index,reason:'no_walkable_native_tag_points',count});continue}
      for(let i=0;i<count;i++){
        const actor={id:'monster:'+group.object_index+':'+i,kind:'monster',object_index:group.object_index,
          sequence:group.sequence,monsterId:group.monsterId,tag:group.tag,
          seed:seeded(map,group.object_index,group.sequence,i),clock:0,walking:false,facing:1,path:[],
          nativeMoveSpeed:Number(group.moveSpeed)||0,nativeMoveRange:Number(group.movementRange)||0};
        const source=points[i%points.length];actor.sourceTagPoint={x:source.x,y:source.y};
        const point=spawnPosition(map,source,occupied,grid,actor);occupied.push(point);
        actor.x=point.x;actor.y=point.y;actor.home={...point};
        actor.radius=Math.min(Math.max(0,actor.nativeMoveRange),4)*map.cellSize;
        actor.speed=actor.nativeMoveSpeed>0&&actor.radius>0?60:0;
        actor.wait=wait(actor);world.monsters.push(actor);
      }
    }
    for(const route of spec.npcPaths||[]){
      const npc=(map.npcs||[]).find(n=>n.object_index===route.object_index&&(route.sequence===undefined||n.sequence===route.sequence));
      if(!npc||!Array.isArray(route.points)||route.points.length<2)continue;
      const points=route.points.filter(finitePoint).map(p=>({x:p.x,y:p.y}));
      if(points.length<2)continue;
      let nearest=0;
      for(let i=1;i<points.length;i++)if(distance(npc,points[i])<distance(npc,points[nearest]))nearest=i;
      const actor={id:'npc:'+npc.object_index,kind:'npc',object_index:npc.object_index,sequence:npc.sequence,
        x:npc.x,y:npc.y,home:{x:npc.x,y:npc.y},waypoints:points,
        waypointIndex:distance(npc,points[nearest])<=map.cellSize/2?(nearest+1)%points.length:nearest,
        seed:seeded(map,npc.object_index,npc.sequence),clock:0,walking:false,facing:1,path:[],speed:60,radius:null};
      actor.wait=wait(actor);
      if(!valid(map,actor,grid)){actor.speed=0;actor.blockedReason='native_anchor_not_walkable'}
      world.npcs.push(actor);
    }
    return world;
  }
  function monsterPath(actor,map,grid){
    for(let attempt=0;attempt<6;attempt++){
      const angle=random(actor)*Math.PI*2,radius=actor.radius*Math.sqrt(random(actor));
      const x=actor.home.x+Math.cos(angle)*radius,y=actor.home.y+Math.sin(angle)*radius;
      const target={x:(Math.floor(x/map.cellSize)+.5)*map.cellSize,y:(Math.floor(y/map.cellSize)+.5)*map.cellSize};
      if(!valid(map,target,grid)||distance(target,actor.home)>actor.radius+1e-8||distance(target,actor)<8)continue;
      const route=grid.plan(map,actor,target,{maxSnapDistance:0});
      if(route&&!route.snapped&&route.path.length&&route.path.every(p=>distance(p,actor.home)<=actor.radius+1e-8))return route.path.map(p=>({...p}));
    }
    return null;
  }
  function npcPath(actor,map,grid){
    const target=actor.waypoints[actor.waypointIndex];
    actor.waypointIndex=(actor.waypointIndex+1)%actor.waypoints.length;
    if(!valid(map,target,grid)||distance(actor,target)<1)return null;
    const route=grid.plan(map,actor,target,{maxSnapDistance:0});
    return route&&!route.snapped&&route.path.length?route.path.map(p=>({...p})):null;
  }
  function advance(actor,map,dt,grid){
    let budget=actor.speed*dt;
    while(budget>0&&actor.path.length){
      const target=actor.path[0],dx=target.x-actor.x,dy=target.y-actor.y,d=Math.hypot(dx,dy);
      if(d<.001){actor.path.shift();continue}
      const amount=Math.min(d,budget),next={x:actor.x+dx/d*amount,y:actor.y+dy/d*amount};
      if((actor.kind==='monster'&&distance(next,actor.home)>actor.radius+1e-7)||!grid.clearSegment(map,actor,next)){
        actor.path=[];actor.wait=wait(actor);actor.blockedReason='movement_segment_rejected';return;
      }
      actor.x=next.x;actor.y=next.y;actor.walking=true;actor.hasMoved=true;
      if(Math.abs(dx)>.01)actor.facing=dx<0?-1:1;
      budget-=amount;if(amount>=d-.001)actor.path.shift();
    }
    if(!actor.path.length)actor.wait=wait(actor);
  }
  function step(world,map,dt,grid,options={}){
    if(!world||world.mapId!==map.id||!Number.isFinite(dt)||dt<=0)return world;
    dt=Math.min(dt,.1);world.clock+=dt;
    const actors=[...world.monsters,...world.npcs],frozen=options.frozenNpcIndices||new Set();
    const maximum=Number.isInteger(options.maxPlans)?Math.max(0,options.maxPlans):8;
    let plans=0;
    for(const actor of actors){actor.clock+=dt;actor.walking=false}
    for(let i=0;i<actors.length;i++){
      const actor=actors[(i+world.planningCursor)%actors.length];
      if(actor.speed<=0||(actor.kind==='monster'&&options.monsterRoam===false)||(actor.kind==='npc'&&frozen.has(actor.object_index)))continue;
      if(actor.path.length){advance(actor,map,dt,grid);continue}
      actor.wait=Math.max(0,actor.wait-dt);if(actor.wait>0||plans>=maximum)continue;
      plans++;
      const path=actor.kind==='monster'?monsterPath(actor,map,grid):npcPath(actor,map,grid);
      if(path){actor.path=path;advance(actor,map,dt,grid)}else actor.wait=wait(actor);
    }
    world.lastPlans=plans;world.planningCursor=actors.length?(world.planningCursor+Math.max(1,plans))%actors.length:0;
    return world;
  }
  const api={create,step};root.AgoEcology=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

// Original poses loaded for the current map only. Movement remains a local preview.
const motionData=ROUTE_DATA.actorMotion,motionImages=new Map(),motionPending=new Set(),motionActiveAssets=new Set();
let motionWorld=null,motionClock=0;
function motionDefinition(kind,sequence){return motionData?.[kind]?.[String(sequence)]||null}
function motionAction(def,moving){return moving&&def?.actions.Run?def.actions.Run:def?.actions[def.idleAction]||def?.actions.Wait}
function motionFrame(action,time){
  if(!action?.sequence.length)return null;
  let tick=((time*action.ticksPerSecond)%action.totalTicks+action.totalTicks)%action.totalTicks;
  for(const step of action.sequence){if(tick<step.ticks)return step.frame;tick-=step.ticks}
  return action.sequence[0].frame;
}
function requestMotionAsset(key){
  if(motionImages.has(key)||motionPending.has(key))return;
  const asset=motionData.assets[key];if(!asset)return;
  motionPending.add(key);image(asset.image).then(im=>{if(motionActiveAssets.has(key))motionImages.set(key,im)}).catch(()=>{}).finally(()=>motionPending.delete(key));
}
function prepareActorMotion(m){
  const spec=ROUTE_DATA.motionSpec?.maps?.[String(m.id)]||{monsterGroups:[],npcPaths:[]};
  motionWorld=AgoEcology.create(m,spec,AgoGrid);motionClock=0;motionActiveAssets.clear();
  const add=(kind,seq,run=false)=>{const def=motionDefinition(kind,seq);if(!def)return;const idle=motionAction(def,false);
    if(idle)motionActiveAssets.add(idle.asset);if(run&&def.actions.Run)motionActiveAssets.add(def.actions.Run.asset)};
  for(const npc of m.npcs)add('npcs',npc.sequence,motionWorld.npcs.some(n=>n.object_index===npc.object_index));
  for(const gen of m.generators)if(gen.previewMode!=='marker_only'&&gen.role==='monster')add('monsters',gen.sequence,motionWorld.monsters.some(n=>n.object_index===gen.object_index));
  for(const [key]of motionImages)if(!motionActiveAssets.has(key))motionImages.delete(key);
  for(const key of motionActiveAssets)requestMotionAsset(key);
  if($('monster-roam'))$('monster-roam').disabled=!motionWorld.monsters.length;
  if($('motion-summary'))$('motion-summary').textContent=map.id===41?'本機測試場：3具不死稻草人，位置為測試配置。':motionWorld.monsters.length?
    '本區游走預覽：毛毛60、稻草人10；分布仍為本機近似。點稻草人可依武器射程試打，尚無傷害與重生。':
    (motionWorld.npcs.length?'NPC待機動畫與原始路徑巡邏；走近交談時會停下。':'NPC與一般魔物顯示原始動作；服務人員保留駐點。');
}
function npcMotionState(npc){return motionWorld?.mapId===map.id?motionWorld.npcs.find(n=>n.object_index===npc.object_index):null}
function npcMotionPosition(npc){return npcMotionState(npc)||npc}
function motionPose(kind,sequence,moving,time){
  const def=motionDefinition(kind,sequence),action=motionAction(def,moving);if(!action)return null;
  const asset=motionData.assets[action.asset],im=motionImages.get(action.asset),index=motionFrame(action,time);
  if(!asset||!im||index===null)return null;
  return {asset,im,frame:asset.frames[index],zx:def.zoomX||1,zy:def.zoomY||1};
}
function drawMotionPose(kind,sequence,x,y,time,moving=false,facing=0){
  const pose=motionPose(kind,sequence,moving,time);if(!pose)return null;
  const {asset,im,frame,zx,zy}=pose;
  // Source orientation stays unchanged for stationary actors. Horizontal
  // facing while roaming is a local display policy, not recovered direction AI.
  const flip=facing>0;
  const bounds={left:x-(flip?asset.width-1-asset.origin_x:asset.origin_x)*zx,top:y-asset.origin_y*zy,width:asset.width*zx,height:asset.height*zy};
  if(!visible(bounds))return {top:bounds.top};
  ctx.save();ctx.translate(x,y);ctx.scale(flip?-zx:zx,zy);
  ctx.drawImage(im,frame.sx,frame.sy,frame.width,frame.height,-asset.origin_x,-asset.origin_y,frame.width,frame.height);ctx.restore();
  return {top:bounds.top};
}
function stepActorMotion(dt){
  if(!motionWorld||motionWorld.mapId!==map.id)return;
  motionClock+=dt;
  const frozen=new Set();if(pendingNpc?.npc)frozen.add(pendingNpc.npc.object_index);if(conversationNpc?.npc)frozen.add(conversationNpc.npc.object_index);
  AgoEcology.step(motionWorld,map,dt,AgoGrid,{monsterRoam:explorerFlag('monster-roam'),frozenNpcIndices:frozen});
}
function hasLiveGenerator(gen){return motionWorld?.mapId===map.id&&motionWorld.monsters.some(m=>m.object_index===gen.object_index)}
function motionMonsterAt(point){
  if(!motionWorld||motionWorld.mapId!==map.id)return null;
  return motionWorld.monsters.filter(m=>{
    const def=m.practice?practiceModel(m):motionDefinition('monsters',m.sequence),action=motionAction(def,m.walking),asset=action&&motionData.assets[action.asset];
    if(!asset)return Math.hypot(point.x-m.x,point.y-m.y)<30;
    const zx=def.zoomX||1,zy=def.zoomY||1,flip=m.hasMoved&&m.facing>0;
    const left=m.x-(flip?asset.width-1-asset.origin_x:asset.origin_x)*zx,top=m.y-asset.origin_y*zy;
    return point.x>=left&&point.x<=left+asset.width*zx&&point.y>=top&&point.y<=top+asset.height*zy;
  }).sort((a,b)=>Math.hypot(point.x-a.x,point.y-a.y)-Math.hypot(point.x-b.x,point.y-b.y))[0]||null;
}
function drawLiveMonster(monster){
  ctx.save();const lift=skillScenes.lift(monster);if(lift)ctx.translate(0,-lift);if(impactVisualFlashing(monster))ctx.filter='brightness(2)';
  try{
  if(monster.practice&&drawPracticeEnemy(monster))return;
  if(monster.monsterId===189&&drawStrawReaction(monster))return;
  const def=markerDefs.get(monster.sequence);
  const pose=drawMotionPose('monsters',monster.sequence,monster.x,monster.y,monster.clock,monster.walking,monster.hasMoved?monster.facing:0);
  if(!pose&&def){const im=markerImages.get(monster.sequence);if(im)ctx.drawImage(im,monster.x-def.origin_x,monster.y-def.origin_y)}
  // The local preview is for movement; names appear on hover instead of filling
  // the screen with sixty overlapping labels.
  }finally{ctx.restore()}
}
function drawMotionRanges(){
  if(!explorerFlag('motion-ranges')||!motionWorld?.monsters.length)return;
  const spec=ROUTE_DATA.motionSpec.maps[String(map.id)];
  ctx.strokeStyle='#bfe99899';ctx.lineWidth=1/zoom;
  for(const group of spec.monsterGroups)for(const point of group.points){ctx.beginPath();ctx.ellipse(point.x,point.y,7,4,0,0,Math.PI*2);ctx.stroke()}
  ctx.strokeStyle='#a7cfeb33';ctx.setLineDash([4/zoom,4/zoom]);
  for(const mob of motionWorld.monsters)if(mob.radius){ctx.beginPath();ctx.arc(mob.home.x,mob.home.y,mob.radius,0,Math.PI*2);ctx.stroke()}
  ctx.setLineDash([]);
}

// Locally authored test services; all rewards are local instances only.
const arenaData=ROUTE_DATA.testArena;
let arenaCatalog=new Map((arenaData?.catalog||[]).map(item=>[item.id,item])),arenaCatalogLoad=null,arenaCatalogInstalled=false;
const registeredItems=new Map(ROUTE_DATA.items.items.map(i=>[i.id,i]));
class TestBag extends Map{
  revision=0;

  constructor(entries){
    super();
    for(const [id,count]of entries)super.set(id,count);
  }

  set(id,count){
    if(!this.has(id)||this.get(id)!==count)this.revision++;
    return super.set(id,count);
  }

  delete(id){
    if(!super.delete(id))return false;
    this.revision++;
    return true;
  }

  clear(){
    if(this.size>0)this.revision++;
    super.clear();
  }
}
const testBag=new TestBag([[57022,1],[58005,1],[102008,2],[5011,1]]);
const arenaState={returnTo:null,context:null,tab:'bag',page:0,pageSize:24};
function inTestArena(){return !!arenaData&&map.id===arenaData.id}
function arenaItem(id){return arenaCatalog.get(Number(id))||null}
function arenaCatalogAvailable(){return arenaCatalogInstalled||typeof loadPreviewPart!=='function'}
function ensureArenaCatalog(){
  if(!arenaData||arenaCatalogAvailable())return null;
  if(!arenaCatalogLoad)arenaCatalogLoad=Promise.resolve().then(()=>loadPreviewPart('catalog')).then(rows=>{
    if(!Array.isArray(rows))throw new Error('道具資料格式不正確。');
    arenaCatalog=new Map(rows.map(item=>[item.id,item]));
    arenaData.catalog=rows;
    arenaCatalogInstalled=true;
    return rows;
  }).finally(()=>{arenaCatalogLoad=null});
  return arenaCatalogLoad;
}
function weaponAttackReference(item){
  const fields=item?.nativeAttributes;if(!fields||fields['平均攻擊']===undefined)return null;
  const average=Number(fields['平均攻擊']),variation=Number(fields['攻擊變數']||0);
  if(!Number.isFinite(average)||!Number.isFinite(variation)||variation<0)return null;
  return {average,variation,min:average-variation,max:average+variation,policy:'local_avg_plus_minus_variation; native random distribution unverified'};
}
function weaponAttackReferenceText(item){
  const r=weaponAttackReference(item);return r?'攻擊參考 '+r.min+'–'+r.max+'（平均'+r.average+'／變數'+r.variation+'）':'';
}
function registerArenaItem(id){
  const existing=registeredItems.get(Number(id));if(existing)return existing;
  const row=arenaItem(id);if(!row)return null;
  const item={...row,slot:row.slot==='mainhand'?'weapon':row.slot,moveSpeedRaw:row.moveSpeedPercent||0};
  ROUTE_DATA.items.items.push(item);registeredItems.set(item.id,item);return item;
}
function setupArenaItems(){
  for(const id of new Set((ROUTE_DATA.playerWeapons?.presets||[]).map(p=>p.itemId))){registerArenaItem(id);testBag.set(id,Math.max(1,testBag.get(id)||0))}
}
function testServiceReady(kind){
  const c=arenaState.context;return inTestArena()&&!busy&&c?.map===map.id&&c.npc?.testService===kind&&
    map.npcs.includes(c.npc)&&nearNpc(c.npc)&&$('arena-dialog').open;
}
async function enterTestArena(){
  if(!arenaData||busy)return false;
  if(!inTestArena())arenaState.returnTo={map:map.id,point:{...actor},route:corridor.id};
  await visit(arenaData.id);say('本機測試場：可找道具供應員、造型管理員、命運之書或試打記錄員交談。');return !busy;
}
async function leaveTestArena(){
  if(!inTestArena()||busy)return false;
  const back=arenaState.returnTo||{map:10,point:byId.get(10).spawn};arenaState.returnTo=null;
  await visit(back.map,back.point);if(!busy)say('已返回進入測試場前的位置。');return !busy;
}
function openArenaService(npc){
  if(!inTestArena()||!npcReady()||conversationNpc.npc!==npc||!npc.testService)return false;
  const context={map:map.id,npc},dialog=$('arena-dialog');arenaState.context=context;$('npc-dialog').close();
  arenaState.tab=npc.testService==='items'?'catalog':npc.testService==='wardrobe'?'wardrobe':npc.testService==='skills'?'skills':'analysis';
  arenaState.page=0;$('arena-search').value='';$('arena-category').value='';
  const load=npc.testService==='items'?ensureArenaCatalog():null;
  renderArenaPanel();dialog.showModal();renderArenaPanel();
  if(load){
    const notice=$('arena-notice'),loadingMessage='正在載入全部道具…';notice.textContent=loadingMessage;
    void load.then(()=>{
      if(arenaState.context!==context||!dialog.open)return;
      if(notice.textContent===loadingMessage)notice.textContent='';
      renderArenaPanel();
    },()=>{
      if(arenaState.context===context&&dialog.open)notice.textContent='無法載入全部道具。請重新開啟供應視窗後再試。';
    });
  }
  return true;
}
function openTestBag(){
  if(typeof nativeInventoryUiState!=='undefined'&&nativeInventoryUiState.ready)return openNativeBag();
  if(busy||crossOutBodyLocked())return false;
  cancelStrawAttack();cancelPlayerAction();cancelNpcInteraction();path=[];walkGoal=null;keys.clear();walking=false;
  arenaState.context=null;arenaState.tab='bag';arenaState.page=0;$('arena-search').value='';$('arena-category').value='';
  renderArenaPanel();$('arena-dialog').showModal();return true;
}
function redeemTestItem(id,quantity=1){
  if(!testServiceReady('items')||!arenaCatalogAvailable())return false;
  const item=arenaItem(id);if(!item||!Number.isInteger(quantity)||quantity<1||quantity>9999)return false;
  testBag.set(item.id,Math.min(9999,(testBag.get(item.id)||0)+quantity));registerArenaItem(item.id);
  $('arena-notice').textContent='已加入測試背包：'+item.name+' × '+quantity+'。';return true;
}
function equipFromTestBag(id){
  if(crossOutBodyLocked())return false;
  if(!(testBag.get(Number(id))>0))return false;
  const item=registerArenaItem(id);if(!item)return false;
  if(item.slot==='weapon'){
    const check=weaponEligibility(item.id);if(!check.ok){$('arena-notice').textContent=check.reason;return false}
    refreshMainhandPicker();$('equip-mainhand').value=String(item.id);if(!updateEquipment())return false;
    const visual=assemblePlayerWeapon(item).visualAvailable;
    $('arena-notice').textContent='已裝備：'+item.name+(visual?'':'。原始資料缺少這件武器的持武圖，保留職業姿勢。');return true;
  }
  if(item.slot==='accessory'&&ROUTE_DATA.items.equipment.accessoryItemIds.includes(item.id)){
    const slot=equipment.accessory1===0?'accessory1':'accessory2';$('equip-'+slot).value=String(item.id);updateEquipment();return true;
  }
  $('arena-notice').textContent='已在測試背包。這類道具的使用效果或外觀尚未接入。';return false;
}
async function applyArenaLook(profileId,itemId){
  if(crossOutBodyLocked()||!testServiceReady('wardrobe'))return false;
  const profile=weaponData.profiles.find(p=>p.id===profileId);if(!profile)return false;
  const item=weaponItem(itemId);if(!item||!weaponData.families[item.category])return false;
  cancelStrawAttack();cancelPlayerAction();activePlayerProfile=profileId;
  testBag.set(item.id,Math.max(1,testBag.get(item.id)||0));
  equipment.mainhand=item.id;refreshMainhandPicker();refreshPlayerActionGroups();
  await loadPlayerWeapon(item.id);await requestPlayerPose(profile.base.image);
  refreshEquipmentDisplay();$('arena-notice').textContent='已試穿 '+profile.name+'，持用 '+item.name+'。職業與能力配點保留。';return true;
}
function renderArenaWardrobe(){
  const block=$('arena-wardrobe');block.replaceChildren();
  for(const profile of weaponData.profiles){
    const row=document.createElement('div');row.className='arena-look-row';
    const label=document.createElement('strong');label.textContent=profile.name;
    const select=document.createElement('select');select.setAttribute('aria-label',profile.name+'的武器套組');
    for(const id of new Set(weaponData.presets.map(p=>p.itemId))){
      const item=weaponItem(id),option=document.createElement('option');option.value=String(id);
      option.textContent=playerFamilyLabel(weaponData.families[item.category])+' · '+item.name;select.append(option);
    }
    select.value=String(weaponData.presets.find(p=>p.profileId===profile.id)?.itemId||'');
    const button=document.createElement('button');button.textContent='試穿套組';button.disabled=!testServiceReady('wardrobe');
    button.addEventListener('click',()=>void applyArenaLook(profile.id,select.value));row.append(label,select,button);block.append(row);
  }
}
function renderArenaPanel(){
  const tab=arenaState.tab,isCatalog=tab==='catalog',isBag=tab==='bag';
  $('arena-title').textContent={catalog:'道具供應・免費測試品',bag:'測試背包',wardrobe:'角色與服裝套組',skills:'命運之書・技能字典',analysis:'試打記錄'}[tab];
  $('arena-filter').hidden=!(isCatalog||isBag);$('arena-list').hidden=!(isCatalog||isBag);
  $('arena-pagination').hidden=!(isCatalog||isBag);$('arena-wardrobe').hidden=tab!=='wardrobe';$('arena-analysis').hidden=tab!=='analysis';
  $('arena-skills').hidden=tab!=='skills';
  $('arena-all-items').hidden=!isCatalog;$('arena-to-bag').hidden=!isCatalog;
  if(tab==='wardrobe'){renderArenaWardrobe();return}
  if(tab==='skills'){renderSkillDictionary();return}
  if(tab==='analysis'){
    const hits=[...strawExercise.contacts.values()].reduce((a,b)=>a+b,0),stats=licenseStatSnapshot().mapped;
    $('arena-analysis').textContent='本次試打 HIT：'+hits+'。目前武器：'+(weaponItem(equipment.mainhand)?.name||'未裝備')+
      '。面板攻擊 '+stats.attack.final+'／魔攻 '+stats.magicAttack.final+'（既有參考值）。傷害公式、命中機率與回血待後續核對，現在只記錄動作命中次數。';return;
  }
  const query=$('arena-search').value.trim().toLowerCase(),category=$('arena-category').value;
  const catalogAvailable=arenaCatalogAvailable(),items=isCatalog&&!catalogAvailable?[]:arenaData.catalog;
  const rows=items.filter(i=>(!isBag||testBag.has(i.id))&&(!category||i.category===category)&&
    (!query||(i.id+' '+i.name+' '+i.category).toLowerCase().includes(query)));
  const pages=Math.max(1,Math.ceil(rows.length/arenaState.pageSize));arenaState.page=Math.max(0,Math.min(pages-1,arenaState.page));
  $('arena-page').textContent=(arenaState.page+1)+' / '+pages+' · '+rows.length+' 種道具';
  $('arena-prev').disabled=arenaState.page===0;$('arena-next').disabled=arenaState.page+1>=pages;
  $('arena-all-items').disabled=!catalogAvailable||!testServiceReady('items');$('arena-list').replaceChildren();
  for(const item of rows.slice(arenaState.page*arenaState.pageSize,(arenaState.page+1)*arenaState.pageSize)){
    const card=document.createElement('article');card.className='arena-item';
    if(item.icon){const img=document.createElement('img');img.src=item.icon;img.alt=item.name;img.width=37;img.height=37;card.append(img)}
    const body=document.createElement('div'),name=document.createElement('strong');name.textContent=item.name;
    const detail=document.createElement('small'),attack=weaponAttackReferenceText(item);detail.textContent='#'+item.id+' · '+item.category+' · Lv.'+item.levelRequirement+(isBag?' · 持有 '+testBag.get(item.id):'')+(attack?' · '+attack:'');
    const button=document.createElement('button'),check=isBag&&item.slot==='mainhand'?weaponEligibility(item.id):null,equipped=isBag&&equipment.mainhand===item.id;
    button.textContent=isCatalog?'領取 ×1':equipped?'已裝備':item.slot==='mainhand'?'裝備':'裝備／使用';
    button.disabled=isCatalog?!testServiceReady('items'):equipped||!!check&&!check.ok||!['mainhand','accessory'].includes(item.slot);
    button.title=check&&!check.ok?check.reason:item.description||'本機測試道具';button.addEventListener('click',()=>{if(isCatalog)redeemTestItem(item.id);else if(equipFromTestBag(item.id))renderArenaPanel()});
    body.append(name,detail,button);card.append(body);$('arena-list').append(card);
  }
}
function setupTestArena(){
  if(!arenaData)return;
  setupSkillDictionary();
  const category=$('arena-category'),all=document.createElement('option');all.value='';all.textContent='全部類別';category.append(all);
  for(const name of Object.keys(arenaData.categories)){const option=document.createElement('option');option.value=name;option.textContent=name;category.append(option)}category.value='';
  $('arena-open').addEventListener('click',()=>void enterTestArena());$('arena-return').addEventListener('click',()=>void leaveTestArena());
  $('test-bag-open')?.addEventListener('click',openTestBag);
  $('arena-close').addEventListener('click',()=>{$('arena-dialog').close();arenaState.context=null;cancelNpcInteraction();canvas.focus({preventScroll:true})});
  for(const element of [$('arena-search'),category])element.addEventListener(element===category?'change':'input',()=>{arenaState.page=0;renderArenaPanel()});
  $('arena-prev').addEventListener('click',()=>{arenaState.page--;renderArenaPanel()});$('arena-next').addEventListener('click',()=>{arenaState.page++;renderArenaPanel()});
  $('arena-to-bag').addEventListener('click',()=>{arenaState.tab='bag';arenaState.page=0;renderArenaPanel()});
  $('arena-all-items').addEventListener('click',()=>{if(!testServiceReady('items')||!arenaCatalogAvailable())return;for(const item of arenaData.catalog)testBag.set(item.id,Math.max(1,testBag.get(item.id)||0));
    $('arena-notice').textContent='已把 '+arenaData.catalogCount+' 種道具各一份加入測試背包。';});
}
const dictionaryState={page:0,pageSize:12};
function renderSkillDictionary(){
  const book=ROUTE_DATA.skillDictionary,jobId=Number($('dictionary-job').value),job=book.jobs.find(j=>j.id===jobId);
  const query=$('dictionary-search').value.trim().toLowerCase();
  let groups=(job?job.groups:Object.keys(book.groups)).map(id=>book.groups[String(id)]).filter(Boolean);
  groups=groups.filter(group=>!query||[group.name,...Object.values(group.levelsByJob).flat().map(s=>s.id+' '+s.name+' '+s.description)].join(' ').toLowerCase().includes(query));
  const pages=Math.max(1,Math.ceil(groups.length/dictionaryState.pageSize));dictionaryState.page=Math.max(0,Math.min(pages-1,dictionaryState.page));
  $('dictionary-intro').textContent=job?job.name+'：'+job.description:'按職業或技能名稱查閱原始技能資料；選擇技能等級可查看該級說明與需求。';
  $('dictionary-page').textContent=(dictionaryState.page+1)+' / '+pages+' · '+groups.length+' 組技能';
  $('dictionary-prev').disabled=dictionaryState.page===0;$('dictionary-next').disabled=dictionaryState.page+1>=pages;
  const list=$('dictionary-list');list.replaceChildren();
  for(const group of groups.slice(dictionaryState.page*dictionaryState.pageSize,(dictionaryState.page+1)*dictionaryState.pageSize)){
    const owner=jobId||group.jobs[0],levels=group.levelsByJob[String(owner)]||[];if(!levels.length)continue;
    const card=document.createElement('article');card.className='dictionary-skill';
    const title=document.createElement('strong');title.textContent=group.name;
    const select=document.createElement('select');select.setAttribute('aria-label',group.name+'的等級');
    for(const level of levels){const option=document.createElement('option');option.value=String(level.id);option.textContent='Lv.'+level.rank;select.append(option)}select.value=String(levels[0].id);
    const details=document.createElement('small'),description=document.createElement('p'),combat=document.createElement('small');
    const refresh=()=>{const skill=levels.find(s=>s.id===Number(select.value))||levels[0];
      details.textContent='職業：'+book.jobs.find(j=>j.id===owner).name+' · JLv.'+skill.jobLevel+' · 魔力 '+skill.mp+' · OCP '+skill.ocp+
        (skill.passive?' · 被動':'')+(skill.equipment.length?' · 武器：'+skill.equipment.join('／'):'')+(skill.prerequisite!=='0'?' · 前置 #'+skill.prerequisite:'');
      description.textContent=skill.description.replace(/\\n/g,'\n').replace(/\/c#[0-9a-f]{6}|\/c\*/gi,'');};
    const showCombat=()=>{const skill=levels.find(s=>s.id===Number(select.value))||levels[0],raw=skill.combatNative||{};
      const fields=['傷害','公式','連擊次數','連擊間隔',...Object.keys(raw).filter(k=>k.endsWith('屬攻擊'))];
      combat.textContent=fields.filter(k=>raw[k]!==undefined).map(k=>(k==='傷害'?'原始傷害參數':k==='公式'?'公式代碼':k)+' '+raw[k]).join(' · ');
      combat.title='各公式的參數意義不同；不將原始傷害值一律視為百分比倍率。';};
    select.addEventListener('change',()=>{refresh();showCombat()});refresh();showCombat();card.append(title,select,details,description,combat);list.append(card);
  }
}
function setupSkillDictionary(){
  const select=$('dictionary-job'),all=document.createElement('option');all.value='0';all.textContent='全部職業';select.append(all);
  for(const job of ROUTE_DATA.skillDictionary.jobs.filter(j=>j.groups.length)){
    const option=document.createElement('option');option.value=String(job.id);option.textContent=job.name;select.append(option);
  }
  select.value=String(licenseState.currentJob);
  select.addEventListener('change',()=>{dictionaryState.page=0;renderSkillDictionary()});
  $('dictionary-search').addEventListener('input',()=>{dictionaryState.page=0;renderSkillDictionary()});
  $('dictionary-prev').addEventListener('click',()=>{dictionaryState.page--;renderSkillDictionary()});
  $('dictionary-next').addEventListener('click',()=>{dictionaryState.page++;renderSkillDictionary()});
}

// Native arrow art, local flight timing. Lock target ID after release, not its position.
const attackRules=ROUTE_DATA.attackRules,attackArt=new Map(),attackFlights=[];
function basicAttackRule(){return attackRules?.weapons[playerWeapon?.actionFamily]||null}
function setupAttackArt(){
  for(const [key,asset]of Object.entries(attackRules?.assets||{}))image(asset.image).then(im=>attackArt.set(key,im)).catch(()=>{});
}
function attackHoverCursor(monster){
  const asset=attackRules?.assets.attack_cursor;
  return isTestCombatTarget(monster)&&asset&&attackArt.has('attack_cursor')?'url("'+asset.image+'") 0 0, pointer':monster?'pointer':null;
}
function recordStrawContact(target,visualFacing=facing,context={}){
  if(!isTestCombatTarget(target))return false;
  const beforeHP=target.hp;
  const result=applyPracticeContact(target,context);if(result?.accepted===false)return false;
  if(typeof noteCombatContact==='function')noteCombatContact(target,result,context,beforeHP);
  AgoResources.hitOcp(characterResources);
  AgoResources.restoreOcp(characterResources,skillStatus.sum('ocpPerHitBonus'));
  const count=(strawExercise.contacts.get(target.id)||0)+1;strawExercise.contacts.set(target.id,count);
  strawExercise.feedback.set(target.id,{time:0,count,detail:result?.label});updateStrawStatus();
  if(!context.scene)beginImpactVisual(target,visualFacing);
  return true;
}
function releaseBasicProjectile(target,metadata={}){
  attackFlights.push({mapId:map.id,targetId:target.id,x:actor.x,y:actor.y,time:0,facing:target.x<actor.x?-1:target.x>actor.x?1:facing,...metadata});
}
function stepAttackFlights(dt){
  for(let i=attackFlights.length-1;i>=0;i--){
    const p=attackFlights[i],target=motionWorld?.mapId===p.mapId&&map.id===p.mapId&&explorerFlag('spawn')?motionWorld.monsters.find(m=>m.id===p.targetId):null;
    if(p.deferStep){p.deferStep=false;continue}
    p.time+=dt;
    if(!target||p.time>attackRules.projectileLifetimeSeconds){attackFlights.splice(i,1);continue}
    const dx=target.x-p.x,dy=target.y-p.y,distance=Math.hypot(dx,dy),travel=map.cellSize*(p.cellsPerSecond||attackRules.projectileCellsPerSecond)*dt;
    // The position follows the target. The source art stays horizontal even
    // for vertical/diagonal travel; its left/right facing is captured at release.
    if(distance<=travel){const accepted=recordStrawContact(target,p.facing,{skillId:p.skillId});if(accepted&&p.skillId)beginSkillImpactEffects(p.impactEffects,target,p.facing);attackFlights.splice(i,1)}
    else {p.x+=dx/distance*travel;p.y+=dy/distance*travel}
  }
}
function drawAttackFlights(){
  const asset=attackRules?.assets.bow_arrow,im=attackArt.get('bow_arrow');if(!asset||!im)return;
  const [ox,oy]=asset.nativeOrigin;
  for(const p of attackFlights)if(p.mapId===map.id){
    if(p.effect){
      const effect=combatVisualData.effects[p.effect],sheet=effect&&combatVisualData.assets[effect.asset],sprite=effect&&combatVisualArt.get(effect.asset);
      if(!sheet||!sprite)continue;
      const fx={action:effect.actions.wait,time:p.time%(effect.actions.wait.totalTicks/60),rate:60},index=combatVisualFrame(fx),f=sheet.frames[index];
      const scale=p.effect==='41040'?.25:1;
      ctx.save();ctx.translate(p.x,p.y-(p.effect==='41040'?60:0));ctx.scale(-p.facing*scale,scale);
      if(effect.flags.some(s=>s.includes('SP_ATTRIB_WHITELIGHT')))ctx.globalCompositeOperation='lighter';
      ctx.drawImage(sprite,f.sx,f.sy,f.width,f.height,-sheet.origin_x,-sheet.origin_y,f.width,f.height);ctx.restore();continue;
    }
    ctx.save();ctx.translate(p.x,p.y-oy+asset.height/2);ctx.scale(p.facing>0?-1:1,1);
    ctx.drawImage(im,-ox,-asset.height/2);ctx.restore();
  }
}

// Read actual playback state. Preview speed is separate from AGI/ASPD and movement.
const playerPlayback={attackMultiplier:1};
const attackInspector={enabled:true,lastTimestamp:null,frameMs:null,simulationMs:0};
function isPlayerAttackAction(action){return /^(?:w\d+at\d+|attack\d+)$/i.test(action?.nativeAction||action?.action||'')}
function setAttackPreviewMultiplier(value){
  const next=Number(value);if(![1,1.2,1.5,2,3].includes(next))return false;
  const previous=playerPlayback.attackMultiplier;
  // Keep the same tick/frame when changing speed mid-strike. Do not reset its HIT.
  if(strawExercise.phase==='swing')strawExercise.elapsed*=previous/next;
  const manual=playerActionState.key&&resolvedPlayerAction(playerActionState.key)?.action;
  if(manual&&isPlayerAttackAction(manual)&&!skillDemoState.active&&!playerActionState.previewRate)playerActionState.time*=previous/next;
  playerPlayback.attackMultiplier=next;if($('attack-preview-speed'))$('attack-preview-speed').value=String(next);
  if(typeof rescaleCombatVisuals==='function')rescaleCombatVisuals(previous,next);
  refreshAttackInspector();return true;
}
function noteAnimationFrame(timestamp,dt){
  if(attackInspector.lastTimestamp!==null){const raw=timestamp-attackInspector.lastTimestamp;
    if(raw>0)attackInspector.frameMs=attackInspector.frameMs===null?raw:attackInspector.frameMs*.85+raw*.15;
  }
  attackInspector.lastTimestamp=timestamp;attackInspector.simulationMs=dt*1000;
}
function attackInspectorSnapshot(){
  const pose=playerPose();if(!pose)return null;
  const action=pose.action,rate=playerActionTickRate(action),sequence=action.sequence||[];
  const total=sequence.length?sequence.reduce((sum,s)=>sum+s.ticks,0):action.frame_count;
  const manual=!!playerActionState.key,attacking=playerIsSwinging();
  const elapsed=manual?playerActionState.time:attacking?strawExercise.elapsed:walking?anim:strawExercise.stanceTime;
  const loop=manual?playerActionState.loop:!attacking;
  const tick=loop?((elapsed*rate)%total+total)%total:Math.max(0,Math.min(total-.0001,elapsed*rate));
  let start=0,index=0;for(;index<sequence.length-1;index++){if(tick<start+sequence[index].ticks)break;start+=sequence[index].ticks}
  const weight=sequence[index]?.ticks||1;
  return {nativeAction:action.nativeAction||action.action,kind:skillDemoState.active?.phase==='preparing'?'詠唱：'+skillDemoState.active.skill.name:skillDemoState.active?.phase==='casting'?'技能：'+skillDemoState.active.skill.name:isPlayerAttackAction(action)?'攻擊':action.action==='run'?'走路':'待機／其他',
    rate,tickMs:1000/rate,tick,totalTicks:total,sequenceIndex:index,sequenceLength:sequence.length||action.frame_count,
    frame:pose.frame,imageCount:action.frame_count,frameWeight:weight,frameMs:weight/rate*1000,durationMs:total/rate*1000,
    nativeDelayUnit:action.delayUnit??null,attackMultiplier:playerPlayback.attackMultiplier,
    renderFps:attackInspector.frameMs?1000/attackInspector.frameMs:null,simulationMs:attackInspector.simulationMs};
}
function refreshAttackInspector(){
  const node=$('attack-inspector');if(!node)return;node.hidden=!attackInspector.enabled;
  const s=attackInspectorSnapshot();if(!s){node.textContent='動作載入中…';return}
  Object.assign(canvas.dataset,{animationAction:s.nativeAction,animationTick:s.tick.toFixed(3),animationTickRate:String(s.rate),animationFrame:String(s.frame),animationDurationMs:String(s.durationMs),attackPreviewMultiplier:String(s.attackMultiplier)});
  if(!attackInspector.enabled)return;
  const fps=s.renderFps===null?'—':s.renderFps.toFixed(1);
  node.textContent=s.nativeAction+' · '+s.kind+'\n'+s.rate.toFixed(2)+' tick/s · '+s.tickMs.toFixed(2)+' ms/tick\n'+
    'tick '+s.tick.toFixed(2)+' / '+s.totalTicks+' · 播放步 '+(s.sequenceIndex+1)+'/'+s.sequenceLength+'\n'+
    '圖片編號 '+s.frame+'（共'+s.imageCount+'張，可重用）\n'+
    '本步 #'+s.frameWeight+' = '+s.frameMs.toFixed(0)+'ms · 整段 '+s.durationMs.toFixed(0)+'ms\n'+
    '畫面 '+fps+' FPS · 模擬 dt '+s.simulationMs.toFixed(1)+'ms';
}
function setupAttackInspector(){
  if(!$('attack-inspector-toggle'))return;
  $('attack-inspector-toggle').checked=true;
  $('attack-inspector-toggle').addEventListener('change',()=>{attackInspector.enabled=$('attack-inspector-toggle').checked;refreshAttackInspector()});
  $('attack-preview-speed').value='1';
  $('attack-preview-speed').addEventListener('change',()=>setAttackPreviewMultiplier($('attack-preview-speed').value));
}
function targetLockBounds(target){
  const def=target.practice?practiceModel(target):motionDefinition('monsters',target.sequence),action=motionAction(def,target.walking),asset=action&&motionData.assets[action.asset];
  if(asset){const zx=def.zoomX||1,zy=def.zoomY||1,flip=target.hasMoved&&target.facing>0;
    return {left:target.x-(flip?asset.width-1-asset.origin_x:asset.origin_x)*zx,top:target.y-asset.origin_y*zy,width:asset.width*zx,height:asset.height*zy};
  }
  const marker=markerDefs.get(target.sequence);
  return marker?{left:target.x-marker.origin_x,top:target.y-marker.origin_y,width:marker.width,height:marker.height}:{left:target.x-30,top:target.y-100,width:60,height:100};
}
function targetLockDecoration(){
  const target=selectedStraw();if(!target||!explorerFlag('spawn'))return null;
  const definition=attackRules?.targetMarker,bounds=targetLockBounds(target),sequence=definition?.sequence||[];
  const total=sequence.reduce((sum,s)=>sum+s.ticks,0);let assetKey=null,tick=total?(effectTime*(definition.localTicksPerSecond||60))%total:0;
  for(const step of sequence){if(tick<step.ticks){assetKey=step.asset;break}tick-=step.ticks}
  return {target,bounds,asset:attackRules?.assets[assetKey],image:attackArt.get(assetKey)};
}
function drawTargetLock(){
  const lock=targetLockDecoration();if(!lock)return;
  const {target,bounds:b,asset,image}=lock,pad=5/zoom,len=12/zoom,x=b.left-pad,y=b.top-pad,w=b.width+pad*2,h=b.height+pad*2;
  ctx.save();ctx.strokeStyle='#c1f2ff';ctx.lineWidth=2/zoom;ctx.beginPath();
  for(const [cx,cy,sx,sy]of [[x,y,1,1],[x+w,y,-1,1],[x,y+h,1,-1],[x+w,y+h,-1,-1]]){
    ctx.moveTo(cx+sx*len,cy);ctx.lineTo(cx,cy);ctx.lineTo(cx,cy+sy*len);
  }
  ctx.stroke();if(asset&&image)ctx.drawImage(image,target.x-asset.width/2,b.top-asset.height-8);ctx.restore();
}

// Original slash/impact sprites plus local weapon-pose trails. No hitstop or damage.
const combatVisualData=ROUTE_DATA.combatVisuals||{assets:{},effects:{},bindings:{},localPolicy:{}};
const combatVisualState={enabled:true,serial:0,flights:[],trails:[],sample:null},combatVisualArt=new Map();
function setupCombatVisuals(){
  for(const [key,asset]of Object.entries(combatVisualData.assets))image(asset.image).then(im=>combatVisualArt.set(key,im)).catch(()=>{});
  if($('combat-visuals-toggle')){
    $('combat-visuals-toggle').checked=true;
    $('combat-visuals-toggle').addEventListener('change',()=>{combatVisualState.enabled=$('combat-visuals-toggle').checked;if(!combatVisualState.enabled)clearCombatVisuals()});
  }
}
function clearCombatVisuals(){combatVisualState.flights.length=0;combatVisualState.trails.length=0;combatVisualState.sample=null}
function cancelCombatActionVisuals(owner){
  // Body-attached slash tails disappear on cancel. Impacts already delivered
  // and projectiles in attackFlights are independent of the interrupted body.
  combatVisualState.flights=combatVisualState.flights.filter(f=>f.kind!=='slash'||f.owner!==owner);
  combatVisualState.trails.length=0;combatVisualState.sample=null;
}
function slashVisualDefinition(action){
  const native=(action?.nativeAction||'').toLowerCase(),family=native.match(/^w\d+/)?.[0]?.toUpperCase();
  const key=combatVisualData.bindings[(currentPlayerProfile()?.gender||'male')+':'+family],effect=combatVisualData.effects[key];
  return effect?.actions[native]?{effect,action:effect.actions[native]}:null;
}
function beginCombatAction(action,owner){
  const token=++combatVisualState.serial,source=slashVisualDefinition(action);
  if(combatVisualState.enabled&&source)combatVisualState.flights.push({token,kind:'slash',owner,epoch:playerActionState.epoch,
    nativeAction:action.nativeAction.toLowerCase(),effect:source.effect,action:source.action,
    x:actor.x,y:actor.y,facing,rate:playerActionTickRate(action),time:owner==='straw'?strawExercise.elapsed:playerActionState.time,justCreated:true});
  return token;
}
function beginImpactVisual(target,visualFacing){
  if(!combatVisualState.enabled)return;
  const effect=combatVisualData.effects[combatVisualData.impactEffect];if(!effect)return;
  const bounds=targetLockBounds(target);
  combatVisualState.flights.push({kind:'impact',effect,action:effect.actions.wait,x:target.x,y:bounds.top+bounds.height*.5,
    facing:visualFacing,time:0,rate:combatVisualData.localPolicy.impactTicksPerSecond,justCreated:true});
}
function beginSkillImpactEffects(ids,target,visualFacing){
  if(!combatVisualState.enabled)return;
  for(const id of ids||[]){const effect=combatVisualData.effects[id];if(!effect)continue;
    combatVisualState.flights.push({kind:'impact',effect,action:effect.actions.wait,x:target.x,y:target.y-(id==='41041'?60:0),
      facing:visualFacing,time:0,rate:60,scale:id==='41041'?.25:1,justCreated:true});
  }
}
function rescaleCombatVisuals(previous,next){
  for(const fx of combatVisualState.flights)if(fx.kind==='slash'&&fx.owner==='straw'){fx.time*=previous/next;fx.rate*=next/previous}
}
function impactVisualFlashing(target){
  return combatVisualState.enabled&&(strawExercise.feedback.get(target.id)?.time??Infinity)<(combatVisualData.localPolicy.impactFlashSeconds||0);
}
function stepCombatVisuals(dt){
  const state=combatVisualState,policy=combatVisualData.localPolicy;
  if(!state.enabled)return;
  for(const fx of state.flights){
    if(fx.justCreated)fx.justCreated=false;else fx.time+=dt;
    if(fx.kind==='slash'&&fx.owner==='straw'&&strawExercise.phase==='swing'&&strawExercise.visualToken===fx.token)fx.time=strawExercise.elapsed;
    if(fx.kind==='slash'&&fx.owner==='manual'&&playerActionState.key&&playerActionState.epoch===fx.epoch)fx.time=playerActionState.time;
    if(fx.kind==='slash'&&fx.owner==='skill'&&skillDemoState.active?.phase==='casting')fx.time=playerActionState.time;
  }
  state.flights=state.flights.filter(fx=>fx.time*fx.rate<fx.action.totalTicks);
  for(const trail of state.trails)trail.time+=dt;
  state.trails=state.trails.filter(t=>t.time<policy.weaponTrailSeconds);
  const pose=playerPose(),active=playerIsSwinging()||playerActionState.key&&isPlayerAttackAction(pose?.action);
  const family=(pose?.action.nativeAction||'').match(/^w\d+/i)?.[0]?.toUpperCase();
  const token=playerIsSwinging()?strawExercise.visualToken:'manual:'+playerActionState.epoch;
  if(active&&pose?.weapon&&!['W04','W16'].includes(family)){
    const sample=state.sample;
    if(sample&&sample.token===token&&sample.frame!==pose.frame)state.trails.push({...sample,time:0});
    state.sample={token,frame:pose.frame,x:actor.x,y:actor.y,facing,weapon:pose.weapon};
  }else state.sample=null;
  if(state.trails.length>3)state.trails.splice(0,state.trails.length-3);
}
function combatVisualFrame(fx){
  let tick=fx.time*fx.rate;for(const step of fx.action.sequence){if(tick<step.ticks)return step.frame;tick-=step.ticks}return null;
}
function drawCombatVisuals(){
  if(!combatVisualState.enabled)return;
  for(const fx of combatVisualState.flights){
    const asset=combatVisualData.assets[fx.effect.asset],im=combatVisualArt.get(fx.effect.asset),index=combatVisualFrame(fx);if(!im||index===null)continue;
    const frame=asset.frames[index];if(!frame.hasPixels)continue;
    ctx.save();ctx.translate(fx.x,fx.y);ctx.scale(-fx.facing*(fx.scale||1),fx.scale||1);
    // 'lighter' approximates WHITELIGHT; native shader binding is not recovered.
    if(fx.effect.flags.some(s=>s.includes('SP_ATTRIB_WHITELIGHT')))ctx.globalCompositeOperation='lighter';
    ctx.drawImage(im,frame.sx,frame.sy,frame.width,frame.height,-asset.origin_x,-asset.origin_y,frame.width,frame.height);ctx.restore();
  }
}
function drawWeaponTrails(){
  if(!combatVisualState.enabled)return;
  const policy=combatVisualData.localPolicy;
  for(const p of combatVisualState.trails){ctx.save();ctx.globalAlpha=(1-p.time/policy.weaponTrailSeconds)*policy.weaponTrailAlpha;
    ctx.translate(p.x,p.y);ctx.scale(-p.facing,1);drawHeldWeapon(p.weapon);ctx.restore();
  }
}

// Selected native enemies in one controlled arena encounter. World ecology is unchanged.
const practiceData=ROUTE_DATA.monsterPractice;
const practiceState={targetId:null,serial:0,pose:null,poseTime:0,attackIndex:0,contactsReceived:0,last:null,definitionKey:null,roam:false};
const practiceElements=[['neutral','無'],['water','水／冰'],['fire','火'],['wind','風／雷'],['earth','土'],['light','光'],['dark','闇']];
function practiceCatalog(){return ROUTE_DATA.monsterBook?.monsters?.length?ROUTE_DATA.monsterBook.monsters:practiceData?.monsters||[]}
function practiceDefinition(key=practiceState.definitionKey||$('practice-enemy-select')?.value){
  return practiceCatalog().find(m=>m.key===String(key))||practiceData?.monsters.find(m=>m.key===String(key))||practiceCatalog()[0];
}
function practiceEnemy(){return motionWorld?.mapId===map.id?motionWorld.monsters.find(m=>m.id===practiceState.targetId)||null:null}
function isTestCombatTarget(target){return !!target&&(target.practice?target.hp>0:target.monsterId===189)}
function practiceModel(target=practiceEnemy()){return target&&(motionData.bookMonsters?.[String(target.sequence)]||motionDefinition('monsters',target.sequence))}
function clearPracticeEncounter(){
  practiceState.incoming=null;practiceState.feedback=null;
  practiceState.targetId=null;practiceState.pose=null;practiceState.poseTime=0;practiceState.contactsReceived=0;practiceState.last=null;
}
function practiceSpawnPoint(){
  const desired={x:880,y:1392},candidates=[];
  for(let y=0;y<map.rows;y++)for(let x=0;x<map.cols;x++)if(AgoGrid.allowed(map,x,y)){
    const p={x:(x+.5)*map.cellSize,y:(y+.5)*map.cellSize};
    if(map.npcs.every(n=>Math.hypot(p.x-n.x,p.y-n.y)>310)&&AgoGrid.sameComponent(map,actor,p))candidates.push(p);
  }
  candidates.sort((a,b)=>Math.hypot(a.x-desired.x,a.y-desired.y)-Math.hypot(b.x-desired.x,b.y-desired.y));
  return candidates[0]||map.spawn;
}
function spawnPracticeEnemy(key){
  if(!inTestArena()||busy||!motionWorld)return false;
  if(crossOutBodyLocked())return false;
  if(key!==undefined)practiceState.definitionKey=String(key);
  clearCommittedSkillFields();
  cancelStrawAttack();cancelPlayerAction();
  motionWorld.monsters=motionWorld.monsters.filter(m=>!m.practice);clearPracticeEncounter();
  const source=practiceDefinition(),point=practiceSpawnPoint(),model=source&&(motionData.bookMonsters?.[String(source.sequence)]||motionDefinition('monsters',source.sequence));
  if(!source||!model){say('這隻魔物的原始動作尚未載入。');return false}
  const target={id:'practice:'+ ++practiceState.serial,kind:'monster',object_index:-4200,practice:true,
    monsterId:source.nativeId,sequence:source.sequence,name:source.displayName,definition:source,
    x:point.x,y:point.y,home:{...point},sourceTagPoint:{...point},seed:source.nativeId+12345,
    clock:0,walking:false,facing:1,hasMoved:false,path:[],wait:2,speed:0,radius:map.cellSize*4,
    nativeMoveSpeed:source.stats.moveSpeed,nativeMoveRange:source.stats.moveRange,hp:source.stats.hp,maxHp:source.stats.hp,dead:false};
  motionWorld.monsters.push(target);practiceState.targetId=target.id;
  for(const action of Object.values(model.actions)){motionActiveAssets.add(action.asset);requestMotionAsset(action.asset)}
  setExplorerFlag('spawn',true);refreshPracticePanel();say('已放入 '+source.displayName+' Lv.'+source.level+'；數值使用指定原始ID '+source.nativeId+'。');return true;
}
function practiceProbe(channel,target=practiceEnemy(),element=$('practice-element')?.value||'neutral'){
  if(!target)return null;
  const mapped=licenseStatSnapshot().mapped,attack=mapped[channel==='physical'?'attack':'magicAttack'].final;
  const defense=target.definition.stats[channel==='physical'?'defense':'magicDefense'];
  return AgoPracticeDamage.referenceBase({channel,attack,defense,resistance:target.definition.resistances[element]??0,elementAttack:0});
}
function practiceCriticalBase(target=practiceEnemy(),element=$('practice-element')?.value||'neutral'){
  if(!target)return null;
  // Japanese player Wiki: physical critical bypasses DEF, still respects
  // resistance. This probe isolates only that verified distinction. It does
  // not invent a critical multiplier, chance, guaranteed hit, or automatic proc.
  const attack=licenseStatSnapshot().mapped.attack.final;
  return {...AgoPracticeDamage.referenceBase({channel:'physical',attack,defense:0,resistance:target.definition.resistances[element]??0,elementAttack:0}),
    criticalMultiplier:null,criticalChance:null,defenseBypassed:true,
    criticalRuleSource:'https://wikiwiki.jp/lecielblue/戦闘の基本#ma946c71'};
}
function applyPracticeContact(target,context={}){
  if(!target?.practice)return null;
  if(target.hp<=0)return {accepted:false};
  // Active skill formula IDs are not universal percentages. Keep their HITs
  // separate until that formula is known; ordinary hits use a labelled fan baseline.
  const result=context.skillId?null:practiceProbe('physical',target,'neutral'),damage=result?.display??0;
  target.hp=Math.max(0,target.hp-damage);practiceState.last={kind:context.skillId?'skill_hit_only':'basic_reference',damage,raw:result?.raw??null};
  practiceState.incoming=null;
  practiceState.pose=target.hp<=0?'Dead':'Hurt';practiceState.poseTime=0;target.path=[];target.walking=false;target.speed=0;target.dead=target.hp<=0;
  return {accepted:true,damage,damageKnown:!context.skillId&&!!result,label:context.skillId?'技能HIT（倍率待接）':damage+' · 基準傷害'};
}
function practiceEnemyAction(){
  const target=practiceEnemy(),model=practiceModel();if(!target||!model)return null;
  if(target.dead)return model.actions.Dead||model.actions.Hurt||motionAction(model,false);
  if(practiceState.pose&&model.actions[practiceState.pose])return model.actions[practiceState.pose];
  return motionAction(model,target.walking);
}
function drawPracticeEnemy(target){
  if(target.id!==practiceState.targetId)return false;
  const model=practiceModel(target),action=practiceEnemyAction(),asset=action&&motionData.assets[action.asset],im=action&&motionImages.get(action.asset);
  if(!asset||!im)return false;
  const time=practiceState.pose?practiceState.poseTime:target.clock;
  const tick=practiceState.pose?Math.min(action.totalTicks-.00001,time*action.ticksPerSecond):time*action.ticksPerSecond%action.totalTicks;
  let remaining=tick,index=action.sequence.at(-1).frame;for(const step of action.sequence){if(remaining<step.ticks){index=step.frame;break}remaining-=step.ticks}
  const frame=asset.frames[index],flip=target.hasMoved&&target.facing>0;
  ctx.save();ctx.translate(target.x,target.y);ctx.scale(flip?-(model.zoomX||1):model.zoomX||1,model.zoomY||1);
  ctx.drawImage(im,frame.sx,frame.sy,frame.width,frame.height,-asset.origin_x,-asset.origin_y,frame.width,frame.height);ctx.restore();
  text(target.name+' · Lv.'+target.definition.level,target.x,target.y-asset.origin_y*(model.zoomY||1)-13,'#ffe6a5');
  if(target.stunSeconds>0)text('昏迷',target.x,target.y-asset.origin_y*(model.zoomY||1)-34,'#ffe690');
  const w=120;ctx.fillStyle='#121820';ctx.fillRect(target.x-w/2,target.y+10,w,8);ctx.fillStyle=target.dead?'#777':'#e87975';ctx.fillRect(target.x-w/2,target.y+10,w*target.hp/target.maxHp,8);
  return true;
}
function stepPracticeEnemy(dt){
  const target=practiceEnemy();if(!target)return;
  if(target.stunSeconds>0)target.stunSeconds=Math.max(0,target.stunSeconds-dt);
  if(practiceState.feedback)practiceState.feedback.left-=dt;
  if(practiceState.pose){
    practiceState.poseTime+=dt;const action=practiceEnemyAction();
    const incoming=practiceState.incoming;
    if(incoming&&practiceState.poseTime>=incoming.contact){
      practiceState.incoming=null;
      if(target.id===incoming.id&&practiceState.pose===incoming.pose&&!target.dead){
        const result=practiceInReach(target)?skillStatus.receive(target,'physical'):null;
        const message=({immune:'神行滑步 · 無敵',block:'格檔成功',counter:'逆流反擊',hit:'受到物理攻擊'})[result]||'未接觸';
        practiceState.feedback={message,left:1.1};
        skillDemoState.message='受擊測試 · '+message;
        say('受擊測試 · '+message);
      }
    }
    if(practiceState.pose!=='Dead'&&(!action||practiceState.poseTime>=action.totalTicks/action.ticksPerSecond)){practiceState.pose=null;practiceState.poseTime=0}
  }
  target.speed=!target.dead&&!practiceState.pose&&!(target.stunSeconds>0)&&($('practice-roam')?.checked??practiceState.roam)?60:0;
  if(!target.speed){target.path=[];target.walking=false}
}
// Deliberately opt-in: the practice enemy only attacks once per test.
// No player HP is deducted while the player's max HP is unknown.
function practiceInReach(target){
  return Math.max(Math.abs(target.x-actor.x),Math.abs(target.y-actor.y))<=map.cellSize*4&&AgoGrid.clearSegment(map,actor,target);
}
function canTestIncoming(){
  return skillStatus.armed()||playerWeapon?.actionFamily==='W07';
}
function testPhysicalStrike(){
  if(!inTestArena()||busy||crossOutBodyLocked()||practiceState.incoming||!canTestIncoming())return false;
  if(!slideInProgress()&&(skillDemoState.active||playerIsSwinging())){say('請等目前動作結束再試。');return false}
  let target=practiceEnemy();
  if(!target){
    if(slideInProgress()){say('請先放入練習魔物再測試滑步。');return false}
    const point=[3,-3,2,-2,1,-1].map(n=>({x:actor.x+n*map.cellSize,y:actor.y}))
      .find(p=>AgoGrid.clearSegment(map,actor,p));
    if(!point){say('請到較空曠的地方測試。');return false}
    if(!spawnPracticeEnemy('21'))return false;
    target=practiceEnemy();Object.assign(target,point,{home:{...point},sourceTagPoint:{...point}});
  }
  if(target.dead){say('練習魔物已倒下，請先在圖鑑重置魔物。');return false}
  if(!practiceInReach(target)){say('請靠近 '+target.name+' 到四格內，並避開障礙。');return false}
  return showPracticePose('attack');
}
function showPracticePose(kind){
  const target=practiceEnemy(),model=practiceModel();if(!target||!model)return false;
  if(kind==='attack'&&target.stunSeconds>0){say('魔物昏迷中，暫時無法攻擊。');return false}
  const attacks=Object.keys(model.actions).filter(k=>/^at\d+$/i.test(k));
  if(kind==='attack'&&!attacks.length){say('這隻魔物沒有可用的攻擊動作。');return false}
  const testingSlide=kind==='attack'&&(slideInProgress()||professionCastState.nextSlide||professionCastSkill(professionCastState.preparedId)?.groupId===84);
  if(!testingSlide){cancelStrawAttack();cancelPlayerAction()}
  target.path=[];target.speed=0;target.walking=false;
  practiceState.pose=kind==='attack'?attacks[practiceState.attackIndex++%attacks.length]:kind;
  practiceState.incoming=null;
  if(kind==='attack'&&canTestIncoming()&&!target.dead){
    const pose=practiceState.pose,a=model.actions[pose];
    target.hasMoved=true;target.facing=actor.x<target.x?-1:1;
    // No per-monster hit frames in this pack. Test the midpoint explicitly.
    practiceState.incoming={id:target.id,pose,contact:a.totalTicks/a.ticksPerSecond/2};
    skillStatus.refresh();
  }
  practiceState.poseTime=0;return true;
}
function refreshPracticePanel(){
  if(!practiceData)return;
  const selected=practiceDefinition(),target=practiceEnemy(),source=target?.definition||selected;
  const bar=$('practice-boss-hud');
  if(bar){bar.hidden=!target||!source?.nativeBossHpBar||!explorerFlag('spawn');
    if(!bar.hidden){$('practice-boss-name').textContent=source.displayName+' Lv.'+source.level+' · '+target.hp+' / '+target.maxHp;$('practice-boss-fill').style.width=(target.hp/target.maxHp*100)+'%'}
  }
  if(!$('practice-enemy-details'))return;
  for(const id of ['practice-enemy-spawn','practice-enemy-reset'])$(id).disabled=!inTestArena()||busy;
  for(const id of ['practice-pose-attack','practice-pose-hurt','practice-pose-dead','practice-probe-physical','practice-probe-spell','practice-probe-critical'])$(id).disabled=!target;
  const s=source.stats;
  $('practice-enemy-details').textContent=source.displayName+' · 原始ID '+source.nativeId+'／圖號 '+source.sequence+' · Lv.'+source.level+' · '+source.userRole.label+
    '\nHP '+s.hp+' · ATK '+s.attack+'（浮動 '+s.attackVariation+'） · MATK '+s.magicAttack+' · DEF '+s.defense+' · MDEF '+s.magicDefense+' · HIT '+s.hit+' · AVOID '+s.avoid+
    '\n抗性：'+practiceElements.map(([key,label])=>label+' '+source.resistances[key]).join('／')+
    '\nEXP '+s.experience+'／JOB EXP '+s.jobExperience+' · '+source.location+' · 同名資料另有 '+source.sameNameVariantIds.length+' 筆，未自動換成其他副本版本。'+
    (source.userRole.observation?'\n你的用途／印象：'+source.userRole.observation:'');
  $('practice-enemy-status').textContent=target?'目前HP '+target.hp+' / '+target.maxHp+(target.dead?' · 已倒下，按重置重新測試。':''):
    '進入競技場後按「放入敵方」。原有三具稻草人保留，這裡一次放一隻指定魔物。';
  const probes=target?['physical','spell'].map(channel=>{const p=practiceProbe(channel);return (channel==='physical'?'物理':'法術')+'基準 '+p.display+'（raw '+p.raw+'）'}):[];
  if(target){const p=practiceCriticalBase();probes.push('暴擊無視DEF基底 '+p.display+'（未含倍率／機率）')}
  const player=licenseStatSnapshot().mapped;
  $('practice-probe-result').textContent='目前角色 ATK '+player.attack.final+'／MATK '+player.magicAttack.final+'／HIT '+player.hit.final+
    (target?' · HIT−AVOID '+(player.hit.final-target.definition.stats.avoid)+'（差值不等於機率）':'')+' · '+probes.join('／')+
    '。傷害下限：物理1／法術0；固定值減傷另算。使用目前面板，不自動配點。命中率未核實，暫為必中數值對照；技能HIT不套未知倍率。';
}
function setupMonsterPractice(){
  if(!practiceData||!$('practice-enemy-select'))return;
  for(const m of practiceData.monsters){const option=document.createElement('option');option.value=m.key;option.textContent=m.displayName+' · Lv.'+m.level+' · '+m.userRole.label;$('practice-enemy-select').append(option)}
  $('practice-enemy-select').value=practiceData.monsters[0].key;
  for(const [value,label]of practiceElements){const option=document.createElement('option');option.value=value;option.textContent=label;$('practice-element').append(option)}$('practice-element').value='neutral';
  $('practice-enemy-select').addEventListener('change',refreshPracticePanel);$('practice-element').addEventListener('change',refreshPracticePanel);
  $('practice-enemy-spawn').addEventListener('click',()=>{spawnPracticeEnemy();canvas.focus({preventScroll:true})});
  $('practice-enemy-reset').addEventListener('click',()=>{spawnPracticeEnemy();canvas.focus({preventScroll:true})});
  for(const [id,kind]of [['practice-pose-attack','attack'],['practice-pose-hurt','Hurt'],['practice-pose-dead','Dead']])$(id).addEventListener('click',()=>{showPracticePose(kind);canvas.focus({preventScroll:true})});
  for(const [id,channel]of [['practice-probe-physical','physical'],['practice-probe-spell','spell']])$(id).addEventListener('click',()=>{
    const target=practiceEnemy(),result=practiceProbe(channel);if(!target||!result)return;
    $('practice-probe-result').textContent=(channel==='physical'?'物理':'法術')+'基準傷害 '+result.display+'／raw '+result.raw+'；未套技能倍率、暴擊與亂數。此按鈕只比較數值，不扣血。';
  });
  $('practice-probe-critical').addEventListener('click',()=>{
    const p=practiceCriticalBase();if(!p)return;
    $('practice-probe-result').textContent='物理暴擊・無視DEF基底 '+p.display+'／raw '+p.raw+'；仍計所選屬性抗性。沒有套未確認的暴擊倍率／機率，也不代表必中。此探針不扣血。';
  });
  refreshPracticePanel();
}

// Cross Out strikes quickly, then holds its final body frame and locks actions
// until its single fire field disappears. The field owns the five HIT checks.
const committedSkillFields=[];
function crossOutBodyLocked(){return skillDemoState.active?.committed===true}
function clearCommittedSkillFields(){committedSkillFields.length=0;if(skillDemoState.active)skillDemoState.active.committed=false}
function fieldContains(field,target){const dx=(target.x-field.x)*field.facing,dy=Math.abs(target.y-field.y);return dx>=0&&dx<=9*map.cellSize&&dy<=2*map.cellSize&&AgoGrid.clearSegment(map,field,target)}
function commitCrossOut(active){
  active.committed=true;active.bodyDurationMs=467;
  committedSkillFields.push({castId:active.id,mapId:map.id,x:actor.x,y:actor.y,facing:active.facing,elapsed:0,nextHit:0,skill:active.skill,
    watched:new Set([active.targetId,...motionWorld.monsters.filter(m=>isTestCombatTarget(m)&&fieldContains({x:actor.x,y:actor.y,facing:active.facing},m)).map(m=>m.id)])});
}
function stepCommittedSkillFields(dt){
  for(const field of committedSkillFields){
    field.elapsed+=dt;if(field.mapId!==map.id||!explorerFlag('spawn'))continue;
    while(field.nextHit<field.skill.releaseMs.length&&field.elapsed*1000+1e-7>=field.skill.releaseMs[field.nextHit]){
      field.nextHit++;
      for(const target of motionWorld.monsters.filter(isTestCombatTarget)){
        if(fieldContains(field,target)){
          if(recordStrawContact(target,field.facing,{skillId:10471}))field.watched.add(target.id);
        }
        else if(field.watched.has(target.id))strawExercise.feedback.set(target.id,{time:0,count:strawExercise.contacts.get(target.id)||0,label:'MISS · 離開範圍'});
      }
    }
  }
  for(let i=committedSkillFields.length-1;i>=0;i--)if(committedSkillFields[i].mapId!==map.id||committedSkillFields[i].elapsed*1000>=committedSkillFields[i].skill.durationMs)committedSkillFields.splice(i,1);
}
function drawFieldEffect(id,native,x,y,facing,time,rate=60,alpha=1,loop=false,scale=1){
  const effect=combatVisualData.effects[id],action=effect?.actions[native],asset=effect&&combatVisualData.assets[effect.asset],im=effect&&combatVisualArt.get(effect.asset);if(!action||!asset||!im)return;
  if(!loop&&time*rate>=action.totalTicks)return;
  const index=combatVisualFrame({action,time:loop?time%(action.totalTicks/rate):time,rate}),f=asset.frames[index];
  ctx.save();ctx.translate(x,y);ctx.scale(-facing*scale,scale);ctx.globalAlpha=alpha;
  if(effect.flags.some(s=>s.includes('WHITELIGHT')))ctx.globalCompositeOperation='lighter';
  ctx.drawImage(im,f.sx,f.sy,f.width,f.height,-asset.origin_x,-asset.origin_y,f.width,f.height);ctx.restore();
}
function drawCommittedSkillFields(){
  if(!combatVisualState.enabled)return;
  for(const field of committedSkillFields)if(field.mapId===map.id&&field.elapsed>=.467){
    const time=field.elapsed-.467;
    // One enlarged native fire, not a row of repeated fires. Anchor/scale and
    // loop speed remain a local visual fit; they never enlarge the hit area.
    const visual=field.skill.fieldVisual;
    drawFieldEffect('41049','wait',field.x+field.facing*visual.forwardCells*map.cellSize,field.y,field.facing,time,visual.ticksPerSecond,.85,true,visual.scale);
    if(time<.2){drawFieldEffect('41050','wait',field.x+field.facing*4.5*map.cellSize,field.y,field.facing,time);
      drawFieldEffect('41052','wait',field.x+field.facing*4.5*map.cellSize,field.y,field.facing,time);
      drawFieldEffect('41053','wait',field.x+field.facing*4.5*map.cellSize,field.y,field.facing,time)}
  }
}

// Preserved six-skill timing/visual references and the calibrated Cross Out field.
// Profession activation is shared with the complete skill catalogue.
const skillDemoData=ROUTE_DATA.activeSkillDemo;
function selectedDemoSkill(){return skillDemoData.skills.find(s=>s.id===skillDemoState.selectedId)||skillDemoData.skills[0]}
const skillDemoState={selectedId:10051,armed:false,active:null,recovery:0,serial:0,armEpoch:0,message:''};
function demoSkillRule(){const skill=selectedDemoSkill();return {mode:skill.rangeMode,range:skill.range,alignmentToleranceWorld:1}}
function demoSkillTarget(){return skillDemoState.active&&motionWorld?.mapId===map.id?motionWorld.monsters.find(m=>m.id===skillDemoState.active.targetId):null}
function demoSkillInReach(target){return AgoAttackGeometry.contains(map,actor,target,demoSkillRule())&&AgoGrid.clearSegment(map,actor,target)}
function cancelDemoSkill(){
  if(crossOutBodyLocked())return false;
  skillScenes.cancel();
  if(typeof cancelProfessionPreparation==='function')cancelProfessionPreparation();
  const active=skillDemoState.active;skillDemoState.armed=false;skillDemoState.active=null;
  skillDemoState.armEpoch++;cancelCombatActionVisuals('skill');
  if(active){
    skillDemoState.recovery=0;
    playerActionState.epoch++;playerActionState.key=null;playerActionState.nativeAction=null;playerActionState.time=0;playerActionState.queue=[];
    strawExercise.targetId=null;strawExercise.mapId=null;strawExercise.phase='idle';
    if(active.phase==='approach'){path=[];walkGoal=null;walking=false}
    skillDemoState.message='已終止；未發出的攻擊與附著刀光取消，已離手的投射物繼續飛行。';
  }
}
// Compatibility names for old local callers; all user-facing activation now
// goes through the same profession and actual equipment validation.
async function armDemoSkill(){
  return typeof prepareProfessionSkill==='function'&&await prepareProfessionSkill(skillDemoState.selectedId);
}
function startDemoSkill(target){
  if(typeof castProfessionSkill!=='function')return false;
  void castProfessionSkill(skillDemoState.selectedId,target);return true;
}
function beginDemoSkillCast(active,target){
  const demoSkill=active.skill;
  if(!Number.isFinite(characterResources.sp.current)||characterResources.sp.current<demoSkill.spCost||characterResources.ocp.current<demoSkill.ocpCost){
    cancelDemoSkill();say('魔力SP或OCP不足；可在競技場補滿測試資源。');return false;
  }
  characterResources.sp.current-=demoSkill.spCost;AgoResources.spendOcp(characterResources,demoSkill.ocpCost);
  active.phase=demoSkill.prepareMs?'preparing':'casting';active.elapsed=0;active.facing=target.x<actor.x?-1:target.x>actor.x?1:facing;facing=active.facing;
  const duration=demoSkill.prepareMs+demoSkill.durationMs;
  skillDemoState.recovery=duration/1000;
  skillStatus.begin(professionCastSkill(demoSkill.sourceSkillId||demoSkill.id),duration);
  path=[];walkGoal=null;walking=false;
  if(demoSkill.id===10471)commitCrossOut(active);
  setDemoBodyAction(active,active.phase==='preparing');
  skillDemoState.message=demoSkill.id===10471?'大十字快速起手後停在最後一幀；單一藍火消失前不能移動、取消或換招。':demoSkill.name+'：'+(demoSkill.prepareMs?'詠唱'+demoSkill.prepareMs+'ms，':'')+'動作'+demoSkill.durationMs+'ms；移動可中斷後續動作。';return true;
}
function setDemoBodyAction(active,prepare){
  const skill=active.skill,key=(prepare?skill.prepareAction:skill.nativeAction).toLowerCase(),pose=resolvedPlayerAction(key);
  if(!pose)return false;
  active.action=pose.action;
  active.rate=pose.action.sequence.reduce((sum,s)=>sum+s.ticks,0)/((prepare?skill.prepareMs:active.bodyDurationMs||skill.durationMs)/1000);
  Object.assign(playerActionState,{key,nativeAction:pose.action.nativeAction,time:0,queue:[],loop:false,hold:false});
  if(!prepare)beginCombatAction(pose.action,'skill');return true;
}
function releaseDemoSkillHit(active,target){
  const skill=active.skill;
  if(skill.projectile){releaseBasicProjectile(target,{skillId:skill.id,castId:active.id,ocpGain:skill.ocpGain,facing:active.facing,
    art:skill.projectile,effect:skill.projectile==='coin'?'41071':skill.projectile==='fireball'?'41040':null,deferStep:true,
    impactEffects:skill.impactEffects,cellsPerSecond:skill.projectile==='bow_arrow'?attackRules.projectileCellsPerSecond:36});return}
  const targets=skill.hitPolicy==='forward_rectangle'?motionWorld.monsters.filter(m=>isTestCombatTarget(m)&&
    (m.x-actor.x)*active.facing>=0&&(m.x-actor.x)*active.facing<=skill.area.forward*map.cellSize&&
    Math.abs(m.y-actor.y)<=skill.area.halfHeight*map.cellSize&&AgoGrid.clearSegment(map,actor,m)):[target];
  for(const mob of targets)if(recordStrawContact(mob,active.facing,{skillId:skill.id})){
    beginSkillImpactEffects(skill.impactEffects,mob,active.facing);
  }
}
function stepDemoSkill(dt,elapsedSeconds=dt){
  skillStatus.step(elapsedSeconds);
  skillScenes.step(dt);
  stepCommittedSkillFields(dt);
  if(typeof stepProfessionReleased==='function')stepProfessionReleased(dt);
  skillDemoState.recovery=Math.max(0,skillDemoState.recovery-dt);
  if(skillDemoState.recovery<1e-7)skillDemoState.recovery=0;
  const active=skillDemoState.active;if(!active){flushNextSlide();return}
  if(active.scene)return;
  if(active.professionSkill){stepProfessionCast(active,dt);return}
  const skill=active.skill,target=demoSkillTarget();
  if(busy||active.mapId!==map.id||!explorerFlag('spawn')||(!target&&!active.committed)||playerWeapon?.actionFamily!==skill.family){
    if(active.committed){skillDemoState.active=null;cancelPlayerAction({natural:true})}else cancelDemoSkill();return;
  }
  if(active.phase==='approach'){
    if(!demoSkillInReach(target)){
      if(!path.length){cancelDemoSkill();say('尚未到達技能射程，請改從可通行處接近。')}
      return;
    }
    if(!beginDemoSkillCast(active,target))return;
    if(active.committed){const field=committedSkillFields.find(f=>f.castId===active.id);field.elapsed=dt;stepCommittedSkillFields(0)}
  }
  active.elapsed+=dt;
  if(active.phase==='preparing'){
    if(active.elapsed*1000+1e-7<skill.prepareMs){playerActionState.time=active.elapsed;return}
    active.elapsed-=skill.prepareMs/1000;active.phase='casting';setDemoBodyAction(active,false);
  }
  playerActionState.time=active.elapsed;
  if(active.committed){
    playerActionState.time=Math.min(active.elapsed,active.bodyDurationMs/1000);
    playerActionState.hold=active.elapsed*1000+1e-7>=active.bodyDurationMs;
    if(active.elapsed*1000+1e-7>=skill.durationMs){skillDemoState.active=null;skillDemoState.armed=false;cancelPlayerAction({natural:true});strawExercise.phase='idle';
      keys.clear();path=[];walkGoal=null;
      skillDemoState.message='大十字火焰已消失，操作鎖定解除。五段各自檢查敵人當前位置。'}
    return;
  }
  while(active.releaseIndex<skill.releaseMs.length&&active.elapsed*1000+1e-7>=skill.releaseMs[active.releaseIndex]){
    releaseDemoSkillHit(active,target);active.releaseIndex++;
  }
  if(active.elapsed*1000+1e-7>=skill.durationMs){
    skillDemoState.active=null;skillDemoState.armed=false;cancelPlayerAction({natural:true});strawExercise.phase='idle';
    skillDemoState.message=skill.name+' 動作結束；後續投射物繼續飛行。按1可對鎖定稻草人再次試放。';
  }
}
function refreshSkillDemo(){
  if(!skillDemoData||!$('skill-demo-arm'))return;
  $('skill-demo-arm').disabled=!inTestArena()||busy||crossOutBodyLocked();
  $('skill-demo-select').disabled=crossOutBodyLocked();
  $('skill-demo-refill').disabled=!inTestArena()||busy;
  $('skill-demo-cancel').disabled=crossOutBodyLocked()||(!skillDemoState.active&&!skillDemoState.armed&&!playerIsSwinging()&&!playerActionState.key);
  $('skill-demo-status').textContent=(!inTestArena()?'進入競技場後可試放。':skillDemoState.message||'先按準備，再點稻草人或練習魔物。')+
    (skillDemoState.recovery>0?' · 後置 '+skillDemoState.recovery.toFixed(2)+'s':'');
}
function setupSkillDemo(){
  if(!skillDemoData||!$('skill-demo-select'))return;
  for(const skill of skillDemoData.skills){const option=document.createElement('option');option.value=String(skill.id);option.textContent=skill.jobName+' · '+skill.name;$('skill-demo-select').append(option)}
  $('skill-demo-select').value=String(skillDemoState.selectedId);
  $('skill-demo-select').addEventListener('change',()=>{if(crossOutBodyLocked()){$('skill-demo-select').value=String(skillDemoState.selectedId);return}cancelStrawAttack();cancelPlayerAction();skillDemoState.selectedId=Number($('skill-demo-select').value);skillDemoState.message='';refreshSkillRequirements()});
  refreshSkillRequirements();
  $('skill-demo-arm').addEventListener('click',()=>void armDemoSkill());
  $('skill-demo-cancel').addEventListener('click',()=>{cancelStrawAttack();cancelPlayerAction();keys.clear();path=[];walkGoal=null;walking=false;refreshSkillDemo();canvas.focus({preventScroll:true})});
  $('skill-demo-refill').addEventListener('click',()=>{if(!inTestArena()||busy)return;characterResources.sp.current=characterResources.sp.max;characterResources.ocp.current=1000;refreshResourceHud();canvas.focus({preventScroll:true})});
}

function refreshSkillRequirements(){
  if(!$('skill-demo-requirements'))return;
  const s=selectedDemoSkill();
  $('skill-demo-requirements').textContent=s.jobName+' JLv.'+s.jobLevel+' · 前置：'+s.prerequisite.progression.map(p=>p.name).join(' → ')+
    ' · '+playerFamilyLabel(s.family)+' · 射程'+s.range+' · 魔力SP '+s.spCost+'／OCP '+s.ocpCost+' · '+s.releaseMs.length+' HIT'+
    (s.prepareMs?' · 詠唱 '+s.prepareMs+'ms':'')+' · 動作 '+s.durationMs+'ms · 後置 '+s.recoveryMs+'ms。'+
    (s.hitPolicy==='forward_rectangle'?'大十字起手約467ms後保持末幀；本機慢速校準每段400ms，單一藍火至2467ms結束才解鎖，向前9、上下各2逐段檢查；原XML時間另保留。':'本輪僅選定靶驗證動作／HIT，不推定未解析的技能範圍。')+
    (s.id===10051?' 金錢147僅列需求，測試不扣款。':'')+' 競技場免職業資格；不解鎖職業、不計傷害。';
}

// Native weapon layers shared across all body/clothing profiles.
const weaponLayers=ROUTE_DATA.weaponLayers||{models:{},assets:{}};
const assembledWeapons=new Map(),heldWeaponImages=new Map(),heldWeaponPending=new Map();
// Native #N values are frame weights, not a verified universal player clock.
// Keep the already-correct idle clock separate from local locomotion / attack timing.
// User-confirmed reference: the former 1.2x option (50ms/tick) is now 1x.
const PLAYER_TIMING={idleTicksPerSecond:60,walkTicksPerSecond:20,attackTicksPerSecond:20};
function currentPlayerProfile(){return weaponData.profiles?.find(p=>p.id===activePlayerProfile)||weaponData.profiles?.[0]}
function weaponModelFor(item){const gender=currentPlayerProfile()?.gender||'male',appearance=item.appearance??Number(item.nativeAttributes?.['原型外觀']);return weaponLayers.models[gender+':'+appearance]||null}
function assemblePlayerWeapon(item){
  const key=activePlayerProfile+':'+item.id;if(assembledWeapons.has(key))return assembledWeapons.get(key);
  const family=weaponData.families[item.category];if(!family)return null;
  const base=playerBaseDefinition(),model=weaponModelFor(item),actions=[];
  for(const source of base.actions){
    const native=source.nativeAction.toLowerCase(),primary=native.startsWith(family.toLowerCase()),held=model?.actions[native];
    if(source.group!=='common'&&!primary&&!held)continue;
    let action=source.action;
    if(primary)action=native.endsWith('fight')?'fight':'attack'+Number(native.split('at')[1]);
    const basic=attackRules?.weapons[family]?.basicActions||[1];
    actions.push({...source,action,weaponVisible:!!held,basicAttack:primary&&basic.some(n=>action==='attack'+n)});
  }
  const fight=actions.find(a=>a.action==='fight');if(!fight)return null;
  const result={...base,itemId:item.id,name:item.name,profileId:activePlayerProfile,actionFamily:family,
    image:fight.image,canvas:fight.canvas,pivot:fight.pivot,actions,layerModel:model,dynamicLayers:true,
    visualAvailable:!!model?.actions[(family+'Fight').toLowerCase()]};
  assembledWeapons.set(key,result);return result;
}
function requestHeldWeaponAsset(key){
  if(!key||!weaponLayers.assets[key])return Promise.resolve(null);
  if(heldWeaponImages.has(key))return Promise.resolve(heldWeaponImages.get(key));
  if(heldWeaponPending.has(key))return heldWeaponPending.get(key);
  const promise=image(weaponLayers.assets[key].image).then(im=>{heldWeaponImages.set(key,im);return im})
    .catch(error=>{say(error.message);return null}).finally(()=>heldWeaponPending.delete(key));
  heldWeaponPending.set(key,promise);return promise;
}
async function prepareEquippedPoses(definition){
  const selected=definition.actions.filter(a=>a.action==='fight'||a.action==='run'||a.basicAttack);
  const bodyImages=new Set(selected.map(a=>a.image));
  const layers=new Set(selected.map(a=>definition.layerModel?.actions[a.nativeAction.toLowerCase()]?.asset).filter(Boolean));
  await Promise.all([...Array.from(bodyImages,requestPlayerPose),...Array.from(layers,requestHeldWeaponAsset)]);
}
function heldWeaponPose(action,time,loop){
  const layer=playerWeapon?.layerModel?.actions[action.nativeAction.toLowerCase()];if(!layer)return null;
  const asset=weaponLayers.assets[layer.asset],im=heldWeaponImages.get(layer.asset);
  if(!im){void requestHeldWeaponAsset(layer.asset);return null}
  const frame=asset.frames[originalActionFrame(layer,time,loop,playerActionTickRate(action))];return {asset,im,frame};
}
function drawHeldWeapon(pose){
  if(!pose)return;const {asset,im,frame}=pose;
  ctx.drawImage(im,frame.sx,frame.sy,frame.width,frame.height,-asset.origin_x,-asset.origin_y,frame.width,frame.height);
}
function primaryUnarmedFamily(){
  const job=ROUTE_DATA.skillDictionary?.jobs.find(j=>j.id===licenseState.currentJob);
  return job?.primaryFamily||'W02';
}

// Original paper-doll weapon poses; local, invulnerable straw contact exercise.
// No server damage, hit chance, attack speed or account inventory is inferred.
const weaponData=ROUTE_DATA.playerWeapons||{presets:[]};
let playerWeapon=null,playerWeaponImage=null,weaponLoadEpoch=0,strawHurtImage=null;
const playerPoseImages=new Map(),playerPosePending=new Map();
const playerActionState={key:null,nativeAction:null,time:0,queue:[],loop:false,hold:false,previewRate:null,epoch:0};
let playerCombatReady=true,activePlayerProfile='male_default';
function playerBaseDefinition(){return weaponData.profiles?.find(p=>p.id===activePlayerProfile)?.base||weaponData.base}
function playerFamilyLabel(family){return ({W02:'單手劍',W03:'雙手劍',W04:'弓箭',W05:'法杖',W06:'法典',W07:'短劍／小刀',W14:'雙手大劍',W16:'雙槍',W17:'杖／棍',W19:'拳套'})[family]||family}
const strawExercise={targetId:null,mapId:null,phase:'idle',elapsed:0,cooldown:0,
  contact:false,contactIndex:0,swing:0,action:null,stanceTime:0,repathCooldown:0,approachTarget:null,contacts:new Map(),feedback:new Map()};
let localCharacterName='旅人（測試角色）';
function weaponItem(id){
  const existing=registeredItems.get(Number(id));if(existing?.slot==='weapon')return existing;
  const row=arenaItem(id);return row?.slot==='mainhand'?registerArenaItem(id):null;
}
function weaponEligibility(id){
  const item=weaponItem(id);if(!item)return {ok:false,reason:'沒有這件本機測試武器'};
  if(!inTestArena()&&licenseState.level<item.levelRequirement)return {ok:false,reason:'需要角色 Lv.'+item.levelRequirement};
  if(!item.allowedJobs.includes(licenseState.currentJob))return {ok:false,reason:'目前職業無法裝備'};
  if(!assemblePlayerWeapon(item))return {ok:false,reason:'原始資料沒有這類武器的角色動作'};
  return {ok:true,item};
}
function cancelStrawAttack(){
  if(crossOutBodyLocked())return false;
  cancelCombatActionVisuals('straw');
  if(typeof cancelDemoSkill==='function')cancelDemoSkill();
  if(strawExercise.targetId){path=[];walkGoal=null;walking=false}
  strawExercise.targetId=null;strawExercise.mapId=null;strawExercise.phase='idle';
  strawExercise.elapsed=0;strawExercise.cooldown=0;strawExercise.action=null;strawExercise.stanceTime=0;
  strawExercise.swing=0;
  strawExercise.contactIndex=0;
  strawExercise.repathCooldown=0;strawExercise.approachTarget=null;
  updateStrawStatus();
}
function updateStrawStatus(){
  const node=$('straw-status');if(!node)return;
  const target=selectedStraw(),count=target?(strawExercise.contacts.get(target.id)||0):0;
  const rule=basicAttackRule();
  node.textContent=target?(target.practice?target.name:'稻草人')+' '+coordinateLabel(target)+' · '+(rule?.mode==='FIXED_X'?'左右固定':'自由')+'射程 '+(rule?.range||'—')+' · '+(strawExercise.phase==='blocked'?'沒有可達攻擊位置 · ':'')+'HIT × '+count+' · Esc／點地面停止':
    '裝好武器後點稻草人或練習魔物，角色會依武器射程接近並攻擊。';
  Object.assign(canvas.dataset,{strawTarget:target?.id||'',strawContacts:String(count),attackPhase:strawExercise.phase});
}
async function loadPlayerWeapon(id){
  const item=weaponItem(id),selected=item?assemblePlayerWeapon(item):null;
  if(equipment.offhand&&!validPreviewShield(arenaItem(equipment.offhand),item))equipment.offhand=0;
  if(selected===playerWeapon&&selected!==null&&playerWeaponImage)return;
  const epoch=++weaponLoadEpoch;playerWeapon=null;playerWeaponImage=null;cancelStrawAttack();cancelPlayerAction();
  if(!selected){const idle=playerBaseDefinition().actions.find(a=>a.action===primaryUnarmedFamily().toLowerCase()+'fight');
    if(idle)await requestPlayerPose(idle.image);return}
  try{const [im]=await Promise.all([image(selected.image),prepareEquippedPoses(selected)]);if(epoch!==weaponLoadEpoch||equipment.mainhand!==selected.itemId||selected.profileId!==activePlayerProfile)return;
    playerWeapon=selected;playerWeaponImage=im;
    playerCombatReady=true;
  }catch(error){if(epoch===weaponLoadEpoch)say(error.message+'；武器動作尚不可用。')}
}
function enforceWeaponEligibility(){
  if(!equipment.mainhand||weaponEligibility(equipment.mainhand).ok)return;
  equipment.mainhand=0;if($('equip-mainhand'))$('equip-mainhand').value='0';
  void loadPlayerWeapon(0);if(typeof refreshEquipmentDisplay==='function')refreshEquipmentDisplay();
}
function prepareStrawExercise(){
  clearCommittedSkillFields();clearPracticeEncounter();
  cancelStrawAttack();attackFlights.length=0;clearCombatVisuals();strawExercise.contacts.clear();strawExercise.feedback.clear();
  if([14,41].includes(map.id)&&ROUTE_DATA.strawHurt&&!strawHurtImage)image(ROUTE_DATA.strawHurt.asset.image).then(im=>{strawHurtImage=im}).catch(()=>{});
}
function selectedStraw(){
  return strawExercise.mapId===map.id&&motionWorld?.mapId===map.id?
    motionWorld.monsters.find(m=>m.id===strawExercise.targetId&&isTestCombatTarget(m))||null:null;
}
function strawWithinReach(target){return AgoAttackGeometry.contains(map,actor,target,basicAttackRule())&&AgoGrid.clearSegment(map,actor,target)}
function setStrawApproach(target){
  const plan=AgoAttackGeometry.planApproach(map,actor,target,basicAttackRule(),AgoGrid),wasBlocked=strawExercise.phase==='blocked';
  path=plan?.path||[];walkGoal=plan?.target||null;walking=false;
  strawExercise.phase=plan?'approach':'blocked';strawExercise.approachTarget={x:target.x,y:target.y};strawExercise.repathCooldown=.3;
  if(!plan&&!wasBlocked)say('已選定稻草人，但找不到符合武器射程及方向的可達攻擊位置。');
  updateStrawStatus();
  return !!plan;
}
function startStrawAttack(target){
  if(busy||!explorerFlag('spawn')||![14,41].includes(map.id)||!isTestCombatTarget(target)||!motionWorld?.monsters.includes(target))return false;
  if(crossOutBodyLocked())return true;
  if(skillDemoState.armed)return startDemoSkill(target);
  cancelStrawAttack();cancelPlayerAction();cancelNpcInteraction();keys.clear();
  const check=weaponEligibility(equipment.mainhand);
  if(!check.ok){say('請先在裝備欄裝上武器。'+check.reason);return true}
  if(!playerWeapon||!playerWeaponImage){say('武器動作正在載入，請稍後再點稻草人。');return true}
  path=[];walkGoal=null;walking=false;
  strawExercise.targetId=target.id;strawExercise.mapId=map.id;strawExercise.phase='approach';
  if(!strawWithinReach(target)&&!setStrawApproach(target)){updateStrawStatus();return true}
  playerCombatReady=true;
  updateStrawStatus();say('已選定'+(target.practice?target.name:'稻草人')+'，依武器射程接近後連續攻擊；點地面或 Esc 停止。');return true;
}
function playerWeaponAction(name){return playerWeapon?.actions.find(a=>a.action===name)||null}
function playerActionTickRate(action){
  if(['preparing','casting'].includes(skillDemoState.active?.phase)&&skillDemoState.active.action===action)return skillDemoState.active.rate;
  // A one-shot pose preview is not a gameplay attack or an idle loop. Keep
  // its native #N weights on the confirmed 50ms baseline, including Hurt/Cast.
  if(playerActionState.key&&Number.isFinite(playerActionState.previewRate)&&
    action?.nativeAction?.toLowerCase()===playerActionState.nativeAction?.toLowerCase())return playerActionState.previewRate;
  const native=(action?.nativeAction||action?.action||'').toLowerCase();
  if(native==='run')return PLAYER_TIMING.walkTicksPerSecond;
  if(isPlayerAttackAction(action))return PLAYER_TIMING.attackTicksPerSecond*playerPlayback.attackMultiplier;
  return PLAYER_TIMING.idleTicksPerSecond;
}
function originalActionFrame(action,time,loop=true,rate=playerActionTickRate(action)){
  if(!action)return 0;
  const sequence=action.sequence?.length?action.sequence:null;
  if(!sequence){const index=Math.floor(time*rate);return loop?index%action.frame_count:Math.min(action.frame_count-1,index)}
  const total=sequence.reduce((n,s)=>n+s.ticks,0);
  let tick=loop?(time*rate)%total:Math.min(total-.0001,time*rate);
  for(const step of sequence){if(tick<step.ticks)return step.frame;tick-=step.ticks}
  return sequence[sequence.length-1].frame;
}
function originalActionDuration(action){
  return action?.sequence?.length?action.sequence.reduce((n,s)=>n+s.ticks,0)/playerActionTickRate(action):(action?.frame_count||1)/playerActionTickRate(action);
}
function nextStrawSwing(){
  const target=selectedStraw();
  if(!target||!strawWithinReach(target)){strawExercise.elapsed=0;if(target)setStrawApproach(target);else cancelStrawAttack();return false}
  const choices=playerWeapon.actions.filter(a=>a.basicAttack);
  if(!choices.length){cancelStrawAttack();return false}
  skillStatus.breakOn('breakOnAction');
  strawExercise.action=choices[strawExercise.swing++%choices.length];
  strawExercise.contact=false;strawExercise.contactIndex=0;strawExercise.phase='swing';strawExercise.cooldown=0;
  strawExercise.visualToken=beginCombatAction(strawExercise.action,'straw');return true;
}
function basicContactTicks(action){
  const steps=action.sequence||[],total=steps.reduce((sum,s)=>sum+s.ticks,0);
  const indices=basicAttackRule()?.contactSteps?.[action.nativeAction.toLowerCase()];
  // Two hands have two events, tied to preserved native pose boundaries.
  // These step selections are a local calibration from the user's observation.
  return indices?indices.map(index=>steps.slice(0,index).reduce((sum,s)=>sum+s.ticks,0)):[total*.55];
}
function stepStrawAttack(dt){
  for(const [id,f]of strawExercise.feedback){f.time+=dt;if(f.time>1)strawExercise.feedback.delete(id)}
  stepAttackFlights(dt);
  strawExercise.stanceTime+=dt;
  if(skillDemoState.active)return;
  if(!strawExercise.targetId)return;
  const target=selectedStraw();
  if(!target||!explorerFlag('spawn')||!weaponEligibility(equipment.mainhand).ok||playerWeapon?.itemId!==equipment.mainhand){cancelStrawAttack();return}
  if(keys.size){cancelStrawAttack();return}
  if(strawExercise.phase==='approach'||strawExercise.phase==='blocked'){
    if(!strawWithinReach(target)){
      strawExercise.repathCooldown-=dt;
      const moved=!strawExercise.approachTarget||Math.hypot(target.x-strawExercise.approachTarget.x,target.y-strawExercise.approachTarget.y)>1;
      if(strawExercise.repathCooldown<=0&&(!path.length||moved))setStrawApproach(target);
      return;
    }
    path=[];walkGoal=null;walking=false;strawExercise.phase='ready';
  }
  facing=target.x<actor.x?-1:1;
  if(strawExercise.phase==='ready'){
    strawExercise.elapsed=0;if(!nextStrawSwing())return;
  }
  if(strawExercise.phase==='swing'){
    strawExercise.elapsed+=dt;
    // Continue directly through the combo. No rendered 'ready' / idle frame is
    // inserted between strikes; preserve overflow instead of restarting its clock.
    while(strawExercise.phase==='swing'){
      const duration=originalActionDuration(strawExercise.action);
      const contacts=basicContactTicks(strawExercise.action),tick=strawExercise.elapsed*playerActionTickRate(strawExercise.action);
      while(strawExercise.contactIndex<contacts.length&&tick+1e-8>=contacts[strawExercise.contactIndex]){
        strawExercise.contactIndex++;strawExercise.contact=true;
        if(strawWithinReach(target)){
          if(basicAttackRule()?.projectile)releaseBasicProjectile(target);else recordStrawContact(target);
        }
      }
      if(strawExercise.elapsed<duration)break;
      strawExercise.elapsed-=duration;if(!nextStrawSwing())return;
    }
  }
  updateStrawStatus();
}
function playerIsSwinging(){return strawExercise.phase==='swing'&&!!selectedStraw()}
function playerPose(){
  const attack=playerIsSwinging(),manual=!!playerActionState.key;
  const name=attack?strawExercise.action.action:walking?'run':(selectedStraw()||playerCombatReady)&&playerWeapon?'fight':primaryUnarmedFamily().toLowerCase()+'fight';
  const definition=playerWeapon&&playerWeaponImage&&(playerCombatReady||attack||walking||selectedStraw())?playerWeapon:playerBaseDefinition();
  let action=manual?resolvedPlayerAction(playerActionState.key)?.action:definition?.actions.find(a=>a.action===name);
  let owner=manual?resolvedPlayerAction(playerActionState.key)?.definition:definition;
  if(!action||!owner)return null;
  const src=action.image||owner.image,im=src===playerWeapon?.image?playerWeaponImage:playerPoseImages.get(src);
  if(!im){void requestPlayerPose(src);return null}
  const time=manual?playerActionState.time:attack?strawExercise.elapsed:walking?anim:strawExercise.stanceTime,loop=manual?playerActionState.loop:!attack;
  return {definition:owner,image:im,action,canvas:action.canvas||owner.canvas,pivot:action.pivot||owner.pivot,
    weapon:owner===playerWeapon?heldWeaponPose(action,time,loop):null,frame:originalActionFrame(action,time,loop)};
}
function drawStrawReaction(monster){
  const f=strawExercise.feedback.get(monster.id),data=ROUTE_DATA.strawHurt;
  if(!f||!data||!strawHurtImage||f.time>=data.action.totalTicks/data.action.ticksPerSecond)return false;
  const asset=data.asset,index=motionFrame(data.action,f.time),frame=asset.frames[index];
  ctx.save();ctx.translate(monster.x,monster.y);ctx.scale(data.zoomX||1,data.zoomY||1);
  ctx.drawImage(strawHurtImage,frame.sx,frame.sy,frame.width,frame.height,-asset.origin_x,-asset.origin_y,frame.width,frame.height);ctx.restore();return true;
}
function drawStrawExercise(){
  for(const mob of motionWorld?.monsters||[]){const f=strawExercise.feedback.get(mob.id);if(f){
    const top=mob.id===strawExercise.targetId?targetLockBounds(mob).top-(attackRules?.assets.target_01?.height||35)-18:mob.y-145;
    text(f.label||'HIT × '+f.count+(f.detail?' · '+f.detail:''),mob.x,top-f.time*20,f.label?'#d9e8ef':'#ffeab7');
  }}
}
function requestPlayerPose(src){
  if(!src)return Promise.resolve(null);if(playerPoseImages.has(src))return Promise.resolve(playerPoseImages.get(src));
  if(playerPosePending.has(src))return playerPosePending.get(src);
  const pending=image(src).then(im=>{playerPoseImages.set(src,im);return im}).catch(error=>{say(error.message);return null})
    .finally(()=>playerPosePending.delete(src));playerPosePending.set(src,pending);return pending;
}
function resolvedPlayerAction(key){
  const base=playerBaseDefinition()?.actions.find(a=>a.action===key);if(!base)return null;
  const equipped=playerWeapon&&playerWeaponImage?playerWeapon.actions.find(a=>a.nativeAction.toLowerCase()===base.nativeAction.toLowerCase()):null;
  return {action:equipped||base,definition:equipped?playerWeapon:playerBaseDefinition()};
}
function cancelPlayerAction({natural=false}={}){
  if(!natural&&crossOutBodyLocked())return false;
  if(!natural){cancelCombatActionVisuals('manual');if(typeof cancelDemoSkill==='function')cancelDemoSkill()}
  playerActionState.epoch++;playerActionState.key=null;playerActionState.nativeAction=null;
  playerActionState.time=0;playerActionState.queue=[];playerActionState.loop=false;playerActionState.hold=false;playerActionState.previewRate=null;
}
async function playPlayerAction(key,{queue=[]}={}){
  if(busy||crossOutBodyLocked()||!weaponData.base)return false;
  const pose=resolvedPlayerAction(key);if(!pose)return false;
  cancelStrawAttack();cancelNpcInteraction();cancelPlayerAction();path=[];walkGoal=null;keys.clear();walking=false;anim=0;
  const epoch=playerActionState.epoch,src=pose.action.image||pose.definition.image;
  const cached=src===playerWeapon?.image?playerWeaponImage:playerPoseImages.get(src);
  const heldAsset=pose.definition===playerWeapon?playerWeapon.layerModel?.actions[pose.action.nativeAction.toLowerCase()]?.asset:null;
  const [im]=await Promise.all([cached||requestPlayerPose(src),requestHeldWeaponAsset(heldAsset)]);
  if(!im||epoch!==playerActionState.epoch||busy)return false;
  Object.assign(playerActionState,{key,nativeAction:pose.action.nativeAction,time:0,queue:[...queue],
    loop:!!pose.action.loop,hold:false,previewRate:pose.action.loop?null:PLAYER_TIMING.attackTicksPerSecond});
  if(isPlayerAttackAction(pose.action))beginCombatAction(pose.action,'manual');
  say(playerActionLabel(pose.action)+'；點地面、移動或 Esc 返回操作。');return true;
}
function stepPlayerAction(dt){
  if(['preparing','casting'].includes(skillDemoState.active?.phase))return;
  if(!playerActionState.key)return;
  playerActionState.time+=dt;const pose=resolvedPlayerAction(playerActionState.key);if(!pose){cancelPlayerAction();return}
  if(playerActionState.loop)return;
  const duration=originalActionDuration(pose.action);
  if(playerActionState.time<duration&&!playerActionState.hold)return;
  playerActionState.time=duration;
  const next=playerActionState.queue.shift(),queue=[...playerActionState.queue];
  if(next){void playPlayerAction(next,{queue});return}
  playerActionState.hold=true;
}
function playerActionLabel(action){
  const labels={wait:'站立',run:'跑步',sit:'坐下',hurt:'受傷',dead:'倒地',cast_prepare:'施法準備',cast:'施法釋放',cp:'特殊動作 cp'};
  if(labels[action.action])return labels[action.action];
  const m=action.nativeAction.match(/(w\d+)(fight|at(\d+))/i);if(!m)return action.nativeAction;
  const family=m[1].toUpperCase(),name=playerFamilyLabel(family);
  return name+' · '+(m[2].toLowerCase()==='fight'?'戰鬥待機':'動作 '+Number(m[3]));
}
function refreshPlayerActionChoices(){
  const group=$('player-action-group'),select=$('player-action-select');if(!group||!select)return;
  const previous=select.value;select.replaceChildren();
  for(const action of playerBaseDefinition().actions){
    const family=action.group==='common'?'common':action.group;
    if(group.value!=='all'&&group.value!==family)continue;
    const option=document.createElement('option');option.value=action.action;option.textContent=playerActionLabel(action);
    select.append(option);
  }
  if(Array.from(select.children).some(c=>c.value===previous))select.value=previous;
  else select.value=select.children[0]?.value||'';
}
function setupPlayerActions(){
  if(!weaponData.base)return;void requestPlayerPose(weaponData.base.image);
  if(!$('player-actions-dialog')||!$('player-actions-open')||!$('player-action-group')||!$('player-action-select'))return;
  const group=$('player-action-group');refreshPlayerActionGroups();group.addEventListener('change',refreshPlayerActionChoices);
  $('player-actions-open').addEventListener('click',()=>{cancelStrawAttack();cancelNpcInteraction();keys.clear();path=[];walkGoal=null;walking=false;
    $('player-action-total').textContent=playerBaseDefinition().actions.length+' 組原始動作。進階動作只播放姿勢，不學會技能或切換職業。';$('player-actions-dialog').showModal()});
  $('player-actions-close').addEventListener('click',()=>{$('player-actions-dialog').close();canvas.focus({preventScroll:true})});
  const play=key=>{$('player-actions-dialog').close();canvas.focus({preventScroll:true});void playPlayerAction(key)};
  $('player-action-play').addEventListener('click',()=>play($('player-action-select').value));
  $('player-action-stand').addEventListener('click',()=>{cancelStrawAttack();cancelPlayerAction();playerCombatReady=true;
    $('player-actions-dialog').close();canvas.focus({preventScroll:true})});
  $('player-action-sit').addEventListener('click',()=>play('sit'));
  $('player-action-cast').addEventListener('click',()=>{$('player-actions-dialog').close();canvas.focus({preventScroll:true});void playPlayerAction('cast_prepare',{queue:['cast']})});
  $('player-action-hurt').addEventListener('click',()=>play('hurt'));
  $('player-action-dead').addEventListener('click',()=>play('dead'));
  $('player-action-ready').addEventListener('click',()=>{if(!playerWeapon||!weaponEligibility(equipment.mainhand).ok){$('player-action-total').textContent='請先裝上可使用的武器。';return}
    cancelPlayerAction();playerCombatReady=!playerCombatReady;
    $('player-actions-dialog').close();canvas.focus({preventScroll:true});say(playerCombatReady?'已切換持武待機。':'已收武器。')});
}
function refreshPlayerActionGroups(){
  const group=$('player-action-group');if(!group)return;group.replaceChildren();
  for(const [value,label]of [['common','基本動作'],...Array.from(new Set(playerBaseDefinition().actions.filter(a=>a.group!=='common').map(a=>a.group))).map(value=>[value,playerFamilyLabel(value.toUpperCase())+' · '+value.toUpperCase()]),['all','全部原始動作']]){
    const option=document.createElement('option');option.value=value;option.textContent=label;group.append(option);
  }
  group.value='common';refreshPlayerActionChoices();
}
function setupLocalProfileNames(){
  const select=$('local-profile');if(!select)return;
  for(const profile of ROUTE_DATA.localProfiles||[]){const option=document.createElement('option');option.value=profile.profile_id;
    option.textContent=profile.display_name+'（僅名稱）';select.append(option)}
  select.addEventListener('change',()=>{cancelStrawAttack();const p=(ROUTE_DATA.localProfiles||[]).find(p=>p.profile_id===select.value);
    localCharacterName=p?p.display_name+'（本機試裝）':'旅人（測試角色）';renderLicense()});
}

// One local marker per map. Marking never teleports or snaps the actor.
const coordinateState={ready:false,marks:new Map(),hover:null,pointer:null};
function coordinateLabel(point,m=map){return AgoCoordinates.format(AgoCoordinates.fromWorld(m,point))}
function currentCoordinateMark(){return coordinateState.marks.get(map.id)||null}
function setCoordinateMark(coordinate){
  if(busy)return false;
  const world=AgoCoordinates.toWorld(map,coordinate);
  if(!world){say('座標超出本圖範圍，請輸入整數 X、Y。');return false}
  const mark={mapId:map.id,coordinate:{x:coordinate.x,y:coordinate.y},world};
  coordinateState.marks.set(map.id,mark);
  if($('coordinate-x'))$('coordinate-x').value=String(coordinate.x);if($('coordinate-y'))$('coordinate-y').value=String(coordinate.y);
  refreshCoordinateMark();say('已標記 '+map.name+' '+AgoCoordinates.format(coordinate)+'。');return true;
}
function markCoordinateFromInputs(){
  const x=$('coordinate-x').value.trim(),y=$('coordinate-y').value.trim();
  if(!/^\d+$/.test(x)||!/^\d+$/.test(y)){say('請輸入整數 X、Y。');return false}
  return setCoordinateMark({x:Number(x),y:Number(y)});
}
function markWorldCoordinate(point){const c=AgoCoordinates.fromWorld(map,point);return c?setCoordinateMark(c):false}
function walkToCoordinateMark(){
  const mark=currentCoordinateMark();if(busy||!mark||mark.mapId!==map.id)return false;
  if(!requestWalk(mark.world,true))return false;
  const landing=coordinateLabel(walkGoal),requested=AgoCoordinates.format(mark.coordinate);
  say(landing===requested?'正在步行前往 '+requested+'。':'標記 '+requested+'，前往附近可達落點 '+landing+'。');return true;
}
function clearCoordinateMark(){
  if(busy)return false;
  coordinateState.marks.delete(map.id);refreshCoordinateMark();say('已清除本圖標記。');return true;
}
function refreshCoordinateMark(){
  if(!coordinateState.ready)return;
  const mark=currentCoordinateMark();if($('coordinate-walk'))$('coordinate-walk').disabled=busy||!mark;if($('coordinate-clear'))$('coordinate-clear').disabled=busy||!mark;
  if($('coordinate-pin-status'))$('coordinate-pin-status').textContent=mark?'標記 '+AgoCoordinates.format(mark.coordinate):'本圖尚無標記';
  const dot=$('mini-coordinate-pin');dot.hidden=!mark;
  if(mark){dot.style.left=mark.world.x/map.width*100+'%';dot.style.top=mark.world.y/map.height*100+'%';dot.title='標記 '+AgoCoordinates.format(mark.coordinate)}
}
function mapCoordinatesChanged(){
  if(!coordinateState.ready)return;
  const d=AgoCoordinates.describe(map),c=currentCoordinateMark()?.coordinate||AgoCoordinates.fromWorld(map,actor);
  coordinateState.hover=null;coordinateState.pointer=null;
  for(const [key,max]of [['x',d.maxX],['y',d.maxY]]){const input=$('coordinate-'+key);if(input){input.min='0';input.max=String(max);input.step='1';input.value=c?String(c[key]):'';}}
  if($('coordinate-bounds'))$('coordinate-bounds').textContent='X 0–'+d.maxX+' · Y 0–'+d.maxY+' · 左下原點';
  $('hover').textContent='游標座標 —';refreshCoordinateMark();
}
function refreshMapCoordinates(){
  if(!coordinateState.ready)return;
  const coordinate=AgoCoordinates.fromWorld(map,actor),label=AgoCoordinates.format(coordinate);
  $('location').textContent=map.stem+' · 角色 '+label;
  $('mini-position').textContent=label;
  Object.assign(canvas.dataset,{mapCoordinateX:coordinate?String(coordinate.x):'',mapCoordinateY:coordinate?String(coordinate.y):'',coordinateOrigin:'bottom-left'});
  refreshCoordinateHover();
  refreshCoordinateMark();
}
function refreshCoordinateHover(event){
  if(event)coordinateState.pointer={clientX:event.clientX,clientY:event.clientY};
  if(busy||!coordinateState.pointer)return;
  const p=worldPoint(coordinateState.pointer),coordinate=AgoCoordinates.fromWorld(map,p),x=Math.floor(p.x/map.cellSize),y=Math.floor(p.y/map.cellSize);
  const ok=AgoGrid.allowed(map,x,y),entrance=[...map.portals,...map.blockedPortals,...map.conditionalPortals,...(map.guildPortals||[])].find(g=>Math.hypot(p.x-g.x,p.y-g.y)<=g.triggerRadius);
  const npc=npcAt(p),mob=explorerFlag('spawn')?motionMonsterAt(p):null;
  coordinateState.hover=coordinate;
  const detail=npc?(npc.displayName||'NPC')+' '+coordinateLabel(npcMotionPosition(npc))+'・交談':mob?((map.generators.find(g=>g.object_index===mob.object_index)?.name||'魔物')+' '+coordinateLabel(mob)+(mob.monsterId===189?'・點選試打':'・游走預覽，尚無戰鬥')):entrance?'入口：'+(entrance.name||byId.get(entrance.to)?.name||'通行')+' '+coordinateLabel(entrance):coordinate?(ok?'可走':'將尋找附近可達落點'):'地圖外';
  canvas.style.cursor=npc?'pointer':attackHoverCursor(mob)||'crosshair';$('hover').textContent='游標 '+AgoCoordinates.format(coordinate)+' · '+detail;
}
function minimapWorldPoint(event){
  const rect=$('mini-image').getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
  if(rect.width<=0||rect.height<=0||x<0||y<0||x>=rect.width||y>=rect.height)return null;
  return {x:x/rect.width*map.width,y:y/rect.height*map.height};
}
function drawCoordinateGrid(){
  if(!explorerFlag('coordinate-grid'))return;
  const s=map.cellSize,left=Math.max(0,camera.x),right=Math.min(map.width,camera.x+cw/zoom),top=Math.max(0,camera.y),bottom=Math.min(map.height,camera.y+ch/zoom);
  if(right<=left||bottom<=top)return;
  ctx.save();ctx.lineWidth=1/zoom;ctx.strokeStyle='#b8e6e52c';ctx.beginPath();
  for(let x=Math.ceil(left/s)*s;x<=right;x+=s){ctx.moveTo(x,top);ctx.lineTo(x,bottom)}
  for(let y=Math.ceil(top/s)*s;y<=bottom;y+=s){ctx.moveTo(left,y);ctx.lineTo(right,y)}ctx.stroke();
  const step=zoom*s>=65?1:zoom*s>=30?2:5;
  for(let x=Math.floor(left/s);x<Math.ceil(right/s);x++)if(x%step===0)text('X'+x,(x+.5)*s,top+15/zoom,'#c8f3e8');
  for(let row=Math.floor(top/s);row<Math.ceil(bottom/s);row++){
    const y=map.rows-1-row;if(y%step===0)text('Y'+y,left+23/zoom,(row+.5)*s,'#c8f3e8');
  }
  ctx.restore();
}
function drawCoordinateMark(){
  const mark=currentCoordinateMark();if(!mark)return;
  const bounds=AgoCoordinates.cellBounds(map,mark.coordinate),p=mark.world;
  ctx.save();ctx.fillStyle='#f2b95a33';ctx.strokeStyle='#ffce7e';ctx.lineWidth=2/zoom;
  ctx.fillRect(bounds.left,bounds.top,bounds.width,bounds.height);ctx.strokeRect(bounds.left,bounds.top,bounds.width,bounds.height);
  ctx.beginPath();ctx.moveTo(p.x-9/zoom,p.y);ctx.lineTo(p.x+9/zoom,p.y);ctx.moveTo(p.x,p.y-9/zoom);ctx.lineTo(p.x,p.y+9/zoom);ctx.stroke();
  text('標記 '+AgoCoordinates.format(mark.coordinate),p.x,p.y-18/zoom,'#ffe0a3');ctx.restore();
}
function setupMapCoordinates(){
  coordinateState.ready=true;
  $('coordinate-mark')?.addEventListener('click',markCoordinateFromInputs);
  $('coordinate-walk')?.addEventListener('click',walkToCoordinateMark);
  $('coordinate-clear')?.addEventListener('click',clearCoordinateMark);
  for(const id of ['coordinate-x','coordinate-y'])$(id)?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();markCoordinateFromInputs()}});
}

// One map catalogue for the shared world. Filters never move the character.
const quickMapState={mode:'main',filter:'all',query:'',page:0,pageSize:12};
const quickMapTownIds=new Set(ROUTE_DATA.towns.flatMap(t=>t.areas||[t.id]));
const quickMapAlternateIds=new Set(ROUTE_DATA.maps.filter(m=>m.category==='scheduled_event_relic').map(m=>m.id).concat([615,5121]));
const quickMapFilters=[['all','全部'],['town','城鎮'],['field','野外'],['dungeon','迷宮'],['guild','公會']];
function quickMapGroup(m){
  if(quickMapTownIds.has(m.id))return 'town';
  if(['guild_hall','guild_room'].includes(m.category))return 'guild';
  if(['world','outdoor_island'].includes(m.category))return 'field';
  return 'dungeon';
}
function quickMapRows(){
  const q=quickMapState.query.trim().toLocaleLowerCase();
  return maps.filter(m=>(quickMapState.mode==='alternate')===quickMapAlternateIds.has(m.id))
    .filter(m=>quickMapState.filter==='all'||quickMapGroup(m)===quickMapState.filter)
    .filter(m=>!q||(m.name+' '+m.id+' '+m.stem+' '+(m.family||'')).toLocaleLowerCase().includes(q))
    .sort((a,b)=>a.id-b.id);
}
function renderQuickMaps(){
  const list=$('quick-map-list');if(!list)return;
  const rows=quickMapRows(),pages=Math.max(1,Math.ceil(rows.length/quickMapState.pageSize));
  quickMapState.page=Math.max(0,Math.min(quickMapState.page,pages-1));list.replaceChildren();
  const alternate=quickMapState.mode==='alternate';
  for(const m of rows.slice(quickMapState.page*quickMapState.pageSize,(quickMapState.page+1)*quickMapState.pageSize)){
    const button=document.createElement('button'),name=document.createElement('strong'),note=document.createElement('small');
    name.textContent=m.name;note.textContent='No.'+m.id+' · '+(alternate?'其他版本・暫存':m.contentStatus||quickMapFilters.find(f=>f[0]===quickMapGroup(m))?.[1]||'地圖');
    button.append(name,note);button.dataset.mapId=String(m.id);button.setAttribute('aria-current',String(m.id===map.id));
    button.disabled=busy||alternate;button.title=alternate?'此版本獨立保留，暫不列入快速旅行。':'快速前往 '+m.name;
    if(!alternate)button.addEventListener('click',()=>void visit(m.id));list.append(button);
  }
  if(!rows.length){const empty=document.createElement('p');empty.className='quick-note';empty.textContent='沒有符合的地圖。';list.append(empty)}
  $('quick-map-main').setAttribute('aria-selected',String(!alternate));$('quick-map-alternate').setAttribute('aria-selected',String(alternate));
  $('quick-map-summary').textContent=alternate?'活動遺跡與同名另一版本分開保存，之後再使用。':rows.length+' 張地圖 · 搜尋與分類不會移動角色';
  $('quick-map-page').textContent=(quickMapState.page+1)+' / '+pages;
  $('quick-map-prev').disabled=quickMapState.page===0;$('quick-map-next').disabled=quickMapState.page+1>=pages;
  for(const button of $('quick-map-filters').children)button.setAttribute('aria-pressed',String(button.dataset.filter===quickMapState.filter));
}
function renderTownTravel(){
  const block=$('town-buttons');if(!block)return;block.replaceChildren();
  for(const town of ROUTE_DATA.towns){const button=document.createElement('button');button.textContent=town.name;button.dataset.townId=String(town.id);
    button.disabled=busy||town.id===map.id;button.setAttribute('aria-current',String(town.id===map.id));
    button.addEventListener('click',()=>void travelTown(town.id));block.append(button)}
}
function setupQuickMap(){
  for(const [key,label]of quickMapFilters){const button=document.createElement('button');button.textContent=label;button.dataset.filter=key;
    button.addEventListener('click',()=>{quickMapState.filter=key;quickMapState.page=0;renderQuickMaps()});$('quick-map-filters').append(button)}
  $('quick-map-search').addEventListener('input',()=>{quickMapState.query=$('quick-map-search').value;quickMapState.page=0;renderQuickMaps()});
  for(const [id,mode]of [['quick-map-main','main'],['quick-map-alternate','alternate']])$(id).addEventListener('click',()=>{quickMapState.mode=mode;quickMapState.page=0;renderQuickMaps()});
  $('quick-map-prev').addEventListener('click',()=>{quickMapState.page--;renderQuickMaps()});$('quick-map-next').addEventListener('click',()=>{quickMapState.page++;renderQuickMaps()});
  renderQuickMaps();renderTownTravel();
}

// Canonical native identities only. Alternate numeric records remain data,
// never duplicate choices in the main book or automatic world spawns.
const monsterBookData=ROUTE_DATA.monsterBook||{};
const monsterBookState={ready:false,selectedKey:null,query:'',category:'all',page:0,pageSize:18,tab:'data',nodes:{},busy:false,portraits:new Map(),catalogRequest:null,openRequest:0};
function monsterBookEntries(){return monsterBookData.monsters||[]}
function monsterBookEntry(key=monsterBookState.selectedKey){return monsterBookEntries().find(m=>String(m.key)===String(key))||null}
function monsterBookCatalogDeferred(){return !Array.isArray(monsterBookData.monsters)&&typeof loadPreviewPart==='function'}
function monsterBookCategory(entry,category){
  if(category==='all')return true;
  const tags=entry.categoryTags||[],boss=entry.nativeBoss===true||entry.nativeBossHpBar===true||entry.category==='boss'||tags.includes('boss');
  if(category==='boss')return boss;
  if(category==='instance')return entry.flags?.instanceExclusive===true||tags.includes('instance_only');
  if(category==='special')return ['special_object','pet'].includes(entry.category)||tags.includes('special')||tags.includes('pet')||entry.userRole?.id==='special_critical_mechanic';
  return !boss&&!['special_object','pet'].includes(entry.category)&&entry.userRole?.id!=='special_critical_mechanic';
}
function filteredMonsterBook(){
  const q=monsterBookState.query.trim().toLocaleLowerCase();
  return monsterBookEntries().filter(m=>monsterBookCategory(m,monsterBookState.category)&&(!q||
    [m.name,m.displayName,m.nativeId,m.encyclopediaId,m.sequence].some(value=>String(value??'').toLocaleLowerCase().includes(q))));
}
function monsterBookElement(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=String(text);return node}
function monsterBookButton(text,handler,className=''){const node=monsterBookElement('button',className,text);node.type='button';node.addEventListener('click',handler);return node}
function monsterBookSourceText(entry){
  const places=(entry.sourceMaps||[]).map(m=>(m.mapName||m.name||m.mapId)+(m.match==='same_name_and_shared_model_only'?'（同名同造型參考）':''));
  return entry.location||places.join('、')||'原資料未記錄出沒區域';
}
function monsterBookBadges(entry){
  const result=[];if(monsterBookCategory(entry,'boss'))result.push('首領');
  if(monsterBookCategory(entry,'instance'))result.push('副本獨有');
  if(entry.category==='pet')result.push('寵物');else if(monsterBookCategory(entry,'special'))result.push('特殊');
  if(!result.length)result.push('一般');return result.join(' · ');
}
function drawMonsterBookPortrait(canvas,entry){
  const portrait=entry.portrait,context=canvas.getContext('2d');canvas.width=112;canvas.height=100;
  if(!portrait?.image||!portrait.frame){canvas.setAttribute('aria-label','原始圖像尚未匯出');return}
  canvas.setAttribute('aria-label',entry.displayName+'原始造型');
  let pending=monsterBookState.portraits.get(portrait.image);
  if(!pending){pending=image(portrait.image);monsterBookState.portraits.set(portrait.image,pending);
    if(monsterBookState.portraits.size>64)monsterBookState.portraits.delete(monsterBookState.portraits.keys().next().value)}
  pending.then(im=>{const f=portrait.frame,w=f.width,h=f.height,scale=Math.min(100/w,90/h,1);
    context.clearRect(0,0,112,100);context.imageSmoothingEnabled=false;
    context.drawImage(im,f.sx,f.sy,w,h,(112-w*scale)/2,(100-h*scale)/2,w*scale,h*scale);
  }).catch(()=>canvas.setAttribute('aria-label','原始圖像載入失敗'));
}
function setMonsterBookSelection(key){
  if(monsterBookState.busy||!monsterBookEntry(key))return false;
  monsterBookState.selectedKey=String(key);renderMonsterBookList();renderMonsterBookDetail();return true;
}
function renderMonsterBookList(){
  if(!monsterBookState.ready||monsterBookCatalogDeferred())return;
  const state=monsterBookState,n=state.nodes,rows=filteredMonsterBook(),pages=Math.max(1,Math.ceil(rows.length/state.pageSize));
  state.page=Math.min(Math.max(0,state.page),pages-1);n.list.replaceChildren();
  for(const entry of rows.slice(state.page*state.pageSize,(state.page+1)*state.pageSize)){
    const button=monsterBookButton('',()=>setMonsterBookSelection(entry.key),'monster-book-row');
    button.dataset.monsterKey=String(entry.key);button.setAttribute('aria-current',String(String(entry.key)===state.selectedKey));
    const art=monsterBookElement('canvas','monster-book-thumb'),caption=monsterBookElement('span');
    caption.append(monsterBookElement('strong','',entry.displayName||entry.name),monsterBookElement('small','',
      'Lv.'+(entry.level??'—')+' · 圖鑑 '+(entry.encyclopediaId??'—')+' · '+monsterBookBadges(entry)));
    button.append(art,caption);button.disabled=state.busy;n.list.append(button);drawMonsterBookPortrait(art,entry);
  }
  if(!rows.length)n.list.append(monsterBookElement('p','monster-book-empty','沒有符合的魔物。'));
  n.page.textContent=(state.page+1)+' / '+pages+' · '+rows.length+' 種';n.previous.disabled=state.page===0;n.next.disabled=state.page>=pages-1;
  n.count.textContent=monsterBookEntries().length+' 種原始身份；同名替代數值另外保存。';
  for(const [category,button]of n.chips)button.setAttribute('aria-pressed',String(category===state.category));
}
function monsterBookTable(rows){
  const table=monsterBookElement('table','monster-book-table'),body=monsterBookElement('tbody');
  for(const [label,value]of rows){const row=monsterBookElement('tr');row.append(monsterBookElement('th','',label),monsterBookElement('td','',value??'—'));body.append(row)}
  table.append(body);return table;
}
function renderMonsterBookDetail(){
  if(!monsterBookState.ready)return;
  const state=monsterBookState,n=state.nodes,entry=monsterBookEntry();n.data.replaceChildren();
  if(!entry){n.heading.textContent='選擇魔物';n.data.append(monsterBookElement('p','','從左側選擇一隻魔物。'));refreshMonsterBook();return}
  n.heading.textContent=(entry.displayName||entry.name)+' · Lv.'+(entry.level??'—');
  const lead=monsterBookElement('div','monster-book-lead'),portrait=monsterBookElement('canvas','monster-book-portrait'),intro=monsterBookElement('div');
  intro.append(monsterBookElement('p','monster-book-badge',monsterBookBadges(entry)),monsterBookElement('p','',
    '圖鑑 '+(entry.encyclopediaId??'—')+' · 原始ID '+entry.nativeId+' · 圖號 '+entry.sequence),
    monsterBookElement('p','monster-book-muted',entry.race||''));lead.append(portrait,intro);n.data.append(lead);drawMonsterBookPortrait(portrait,entry);
  const s=entry.stats||{};
  n.data.append(monsterBookTable([['HP',s.hp],['攻擊／魔攻',(s.attack??'—')+' / '+(s.magicAttack??'—')],
    ['防禦／魔防',(s.defense??'—')+' / '+(s.magicDefense??'—')],['命中／迴避',(s.hit??'—')+' / '+(s.avoid??'—')],
    ['攻擊浮動',s.attackVariation],['EXP／職業EXP',(s.experience??'—')+' / '+(s.jobExperience??'—')],
    ['移動速度／範圍（原值）',(s.moveSpeed??'—')+' / '+(s.moveRange??'—')],['AI／主動參數（原值）',(entry.aiId??'—')+' / '+(entry.aggressionParameter??'—')]]));
  const resistances=entry.resistances||{};
  n.data.append(monsterBookElement('h3','','七屬抗性'),monsterBookElement('p','monster-book-resist',
    [['neutral','無'],['water','水／冰'],['fire','火'],['wind','風／雷'],['earth','土'],['light','光'],['dark','闇']].map(([key,label])=>label+' '+(resistances[key]??'—')).join('　')));
  n.data.append(monsterBookElement('h3','','原始攻擊技能'));
  const attacks=entry.attackSkills||[];
  if(!attacks.length)n.data.append(monsterBookElement('p','monster-book-muted','原資料沒有可核對的攻擊法術。'));
  for(const skill of attacks)n.data.append(monsterBookElement('p','monster-book-attack',
    (skill.name||skill.native?.名稱||'法術 '+skill.id)+' · #'+skill.id+' · 射程 '+(skill.range??'—')+
    ' · '+(skill.count??skill.hitCount??'—')+' HIT'+(skill.intervalMs?'／間隔 '+skill.intervalMs+'ms':'')));
  n.data.append(monsterBookElement('h3','','出處與版本'),monsterBookElement('p','',monsterBookSourceText(entry)));
  const sourceMaps=(entry.sourceMaps||[]).map(m=>(m.mapName||m.name||String(m.mapId))+
    (m.match==='same_name_and_shared_model_only'?'（同名同造型參考）':''));
  if(sourceMaps.length)n.data.append(monsterBookElement('p','monster-book-muted','可核對地圖：'+Array.from(new Set(sourceMaps)).join('、')));
  const variantCount=entry.sameNameVariantIds?.length??entry.variantIds?.length??0;
  n.data.append(monsterBookElement('p','monster-book-muted','另存 '+variantCount+' 個同名替代數值，未混入此清單。'));
  if(entry.description)n.data.append(monsterBookElement('p','',entry.description));
  if(entry.userRole?.observation)n.data.append(monsterBookElement('p','monster-book-muted','你的用途／觀察：'+entry.userRole.observation));
  const model=practiceModel({sequence:entry.sequence}),missing=['Hurt','Dead'].filter(key=>!model?.actions?.[key]);
  if(entry.playable!==false&&missing.length)n.data.append(monsterBookElement('p','monster-book-muted','部分原始動作未匯出：'+missing.join('／')+'。對應試播按鈕停用。'));
  const source=entry.source?.path||entry.sourcePath||entry.nativeSource;
  if(source)n.data.append(monsterBookElement('p','monster-book-source','來源：'+source));
  if(entry.selectionEvidence?.rule)n.data.append(monsterBookElement('p','monster-book-source','身份選擇依據：'+entry.selectionEvidence.rule));
  const original=monsterBookElement('a','','原始欄位、來源與替代值紀錄');original.href='starter_research/monster_encyclopedia/manifest.json';original.target='_blank';original.rel='noopener';n.data.append(original);
  refreshMonsterBook();
}
function monsterBookTargetMatches(){const target=practiceEnemy();return !!target&&String(target.definition?.key)===monsterBookState.selectedKey}
function closeMonsterBook(){if(monsterBookState.nodes.dialog?.open)monsterBookState.nodes.dialog.close();canvas.focus({preventScroll:true})}
async function putMonsterBookEnemy(){
  const state=monsterBookState,entry=monsterBookEntry();if(!entry||entry.playable===false||state.busy||crossOutBodyLocked())return false;
  state.busy=true;refreshMonsterBook();
  try{
    if(!inTestArena()&&!await enterTestArena())return false;
    if(state.selectedKey!==String(entry.key)||!spawnPracticeEnemy(entry.key))return false;
    state.tab='trial';refreshMonsterBook();closeMonsterBook();return true;
  }finally{state.busy=false;refreshMonsterBook()}
}
function previewMonsterBookPose(kind){
  if(!monsterBookTargetMatches()||crossOutBodyLocked())return false;
  const model=practiceModel(),available=monsterBookPoseAction(kind,model);if(!available)return false;
  if(!showPracticePose(kind==='attack'?'attack':available))return false;closeMonsterBook();return true;
}
function monsterBookPoseAction(kind,model){
  const actions=model?.actions||{};
  if(kind==='attack')return Object.keys(actions).find(key=>/^at\d+$/i.test(key));
  if(kind==='Wait')return actions.Wait?'Wait':actions[model?.idleAction]?model.idleAction:actions.Fight?'Fight':null;
  return actions[kind]?kind:null;
}
async function castMonsterBookSkill(id){
  const state=monsterBookState,target=practiceEnemy();
  if(state.busy||crossOutBodyLocked()||!monsterBookTargetMatches()||target.hp<=0)return false;
  state.busy=true;refreshMonsterBook();
  try{
    skillDemoState.selectedId=id;
    if(!await armDemoSkill()||!monsterBookTargetMatches()||practiceEnemy()?.id!==target.id)return false;
    closeMonsterBook();return startDemoSkill(practiceEnemy());
  }finally{state.busy=false;refreshMonsterBook()}
}
function refreshMonsterBook(){
  const state=monsterBookState;if(!state.ready)return;const n=state.nodes,entry=monsterBookEntry(),target=practiceEnemy(),matches=monsterBookTargetMatches();
  n.data.hidden=state.tab!=='data';n.trial.hidden=state.tab!=='trial';
  n.dataTab.setAttribute('aria-selected',String(state.tab==='data'));n.trialTab.setAttribute('aria-selected',String(state.tab==='trial'));
  n.trialTab.disabled=monsterBookCatalogDeferred();
  const locked=state.busy||busy||crossOutBodyLocked()||n.trialTab.disabled;n.spawn.disabled=locked||!entry||entry.playable===false;
  n.spawn.textContent=inTestArena()?'放入試煉場':'前往試煉場並放入';n.reset.disabled=locked||!matches;
  const model=matches?practiceModel():null;
  for(const button of n.poses)button.disabled=locked||!matches||!monsterBookPoseAction(button.dataset.poseKind,model);
  for(const button of n.skills)button.disabled=locked;
  n.refill.disabled=locked||!inTestArena();
  n.trialStatus.textContent=matches?'目前HP '+target.hp+' / '+target.maxHp+(target.dead?' · 已倒下，可重置。':''):
    '選擇「放入試煉場」建立一隻練習魔物；原世界生成配置保持不變。';
  if(entry?.playable===false)n.trialStatus.textContent+=' 此身份原始動作未備齊，目前僅可查資料。';
  n.resources.textContent='魔力SP '+characterResources.sp.current+' / '+characterResources.sp.max+'　OCP '+characterResources.ocp.current+' / 1000。每個有效HIT +10 OCP。'+
    '\n暫定無加成：每10秒HP 2%／SP 5%；魔物HP同2%。'+
    (Number.isFinite(characterResources.hp?.max)?'':'角色HP上限尚未確認，未自行補造。');
  n.castStatus.textContent=skillDemoState.message||'在職業技能面板選招，或使用下方快捷列；施放需符合目前職業與武器。';
}
function renderOpenMonsterBook(key){
  if(key!==undefined&&monsterBookEntry(key))monsterBookState.selectedKey=String(key);
  if(!monsterBookEntry())monsterBookState.selectedKey=String(monsterBookEntries()[0]?.key??'');
  renderMonsterBookList();renderMonsterBookDetail();
  monsterBookState.nodes.list.setAttribute('aria-busy','false');
}
async function openDeferredMonsterBook(key,request){
  const state=monsterBookState,n=state.nodes;
  n.list.setAttribute('aria-busy','true');
  n.count.textContent='正在載入魔物圖鑑…';n.list.replaceChildren();n.previous.disabled=true;n.next.disabled=true;
  refreshMonsterBook();
  if(!state.catalogRequest){
    state.catalogRequest=Promise.resolve().then(()=>loadPreviewPart('monster-book')).then(entries=>{
      if(!Array.isArray(entries))throw new Error('魔物圖鑑資料不完整。');
      monsterBookData.monsters=entries;
    }).finally(()=>{state.catalogRequest=null});
  }
  try{await state.catalogRequest}
  catch{
    if(request!==state.openRequest||!n.dialog.open)return;
    n.list.setAttribute('aria-busy','false');
    n.count.textContent='魔物圖鑑載入失敗。';
    n.list.replaceChildren(monsterBookButton('重新載入',()=>openMonsterBook(key)));
    return;
  }
  if(request===state.openRequest&&n.dialog.open)renderOpenMonsterBook(key);
}
function openMonsterBook(key){
  const state=monsterBookState;if(!state.ready||crossOutBodyLocked())return false;
  cancelStrawAttack();cancelPlayerAction();cancelNpcInteraction();keys.clear();path=[];walkGoal=null;walking=false;
  const request=++state.openRequest,dialog=state.nodes.dialog;
  if(monsterBookCatalogDeferred()){
    if(!dialog.open)dialog.showModal();
    void openDeferredMonsterBook(key,request);
  }else{
    renderOpenMonsterBook(key);
    if(!dialog.open)dialog.showModal();
  }
  return true;
}
function setupMonsterBook(){
  if(monsterBookState.ready||!$('monster-book-open'))return;
  const state=monsterBookState,n=state.nodes,style=monsterBookElement('style');
  style.textContent='.monster-book-dialog{width:min(1180px,96vw);padding:18px}.monster-book-layout{display:grid;grid-template-columns:minmax(260px,38%) minmax(0,1fr);gap:18px}.monster-book-search{width:100%;padding:10px;background:#11232d;color:var(--text);border:1px solid var(--line);border-radius:6px}.monster-book-chips,.monster-book-tabs,.monster-book-actions,.monster-book-skills{display:flex;flex-wrap:wrap;gap:7px;margin:10px 0}.monster-book-chips button[aria-pressed=true],.monster-book-tabs button[aria-selected=true]{border-color:var(--gold);background:#4a4936}.monster-book-list{max-height:64vh;overflow:auto;display:grid;gap:6px}.monster-book-row{display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:3px 8px}.monster-book-row[aria-current=true]{border-color:var(--gold);background:#35443c}.monster-book-row strong,.monster-book-row small{display:block}.monster-book-row small,.monster-book-muted,.monster-book-source{color:var(--muted);font-size:12px}.monster-book-thumb{width:70px;height:63px;flex:none;image-rendering:pixelated}.monster-book-pagination{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:10px;font-size:12px}.monster-book-heading{font-size:18px;margin:0}.monster-book-detail{max-height:73vh;overflow:auto;padding-right:5px}.monster-book-lead{display:flex;align-items:center;gap:16px}.monster-book-lead p{margin:4px 0}.monster-book-portrait{width:112px;height:100px;flex:none;image-rendering:pixelated}.monster-book-badge{color:var(--gold)}.monster-book-table{width:100%;border-collapse:collapse;font-size:12px}.monster-book-table th,.monster-book-table td{padding:6px 8px;border-bottom:1px solid var(--line);text-align:left}.monster-book-table th{font-weight:normal;color:var(--muted);width:47%}.monster-book-detail h3{font-size:13px;color:var(--gold);margin:17px 0 6px}.monster-book-detail p{font-size:12px;line-height:1.8;white-space:pre-line}.monster-book-attack{border-left:2px solid var(--line);padding-left:9px}.monster-book-source{overflow-wrap:anywhere}.monster-book-skills button{text-align:left;flex:1 1 170px;font-size:12px}.monster-book-skills small{display:block;color:var(--muted)}@media(max-width:760px){.monster-book-layout{grid-template-columns:1fr}.monster-book-list{max-height:29vh;grid-template-columns:repeat(2,minmax(0,1fr))}.monster-book-row{font-size:12px}.monster-book-thumb{width:45px;height:42px}.monster-book-detail{max-height:50vh}.monster-book-pagination{margin-bottom:12px}}';
  n.dialog=monsterBookElement('dialog','monster-book-dialog');n.dialog.id='monster-book-dialog';n.dialog.setAttribute('aria-label','魔物圖鑑');
  const header=monsterBookElement('div','overview-bar');header.append(monsterBookElement('strong','','魔物圖鑑'),monsterBookButton('關閉',closeMonsterBook));n.dialog.append(header);
  const layout=monsterBookElement('div','monster-book-layout'),library=monsterBookElement('section'),detail=monsterBookElement('section','monster-book-detail');
  n.search=monsterBookElement('input','monster-book-search');n.search.type='search';n.search.placeholder='搜尋名稱、圖鑑／原始ID';n.search.setAttribute('aria-label','搜尋魔物');
  n.search.addEventListener('input',()=>{state.query=n.search.value;state.page=0;renderMonsterBookList()});library.append(n.search);
  const chips=monsterBookElement('div','monster-book-chips');n.chips=new Map();
  for(const [key,label]of [['all','全部'],['general','一般'],['boss','首領'],['instance','副本獨有'],['special','特殊／寵物']]){
    const button=monsterBookButton(label,()=>{state.category=key;state.page=0;renderMonsterBookList()});n.chips.set(key,button);chips.append(button);
  }
  n.count=monsterBookElement('p','monster-book-muted');n.count.setAttribute('role','status');n.list=monsterBookElement('div','monster-book-list');n.list.setAttribute('aria-label','魔物清單');library.append(chips,n.count,n.list);
  const pagination=monsterBookElement('div','monster-book-pagination');n.previous=monsterBookButton('上一頁',()=>{state.page--;renderMonsterBookList()});n.next=monsterBookButton('下一頁',()=>{state.page++;renderMonsterBookList()});n.page=monsterBookElement('span');pagination.append(n.previous,n.page,n.next);library.append(pagination);
  n.heading=monsterBookElement('h2','monster-book-heading','選擇魔物');const tabs=monsterBookElement('div','monster-book-tabs');
  n.dataTab=monsterBookButton('資料',()=>{state.tab='data';refreshMonsterBook()});n.trialTab=monsterBookButton('試煉',()=>{state.tab='trial';refreshMonsterBook()});tabs.append(n.dataTab,n.trialTab);
  n.data=monsterBookElement('div');n.trial=monsterBookElement('div');n.trialStatus=monsterBookElement('p');n.resources=monsterBookElement('p','monster-book-muted');
  const actions=monsterBookElement('div','monster-book-actions');n.spawn=monsterBookButton('放入試煉場',()=>void putMonsterBookEnemy());n.reset=monsterBookButton('重置這隻魔物',()=>{if(monsterBookTargetMatches()&&!crossOutBodyLocked())spawnPracticeEnemy(state.selectedKey);refreshMonsterBook()});actions.append(n.spawn,n.reset);
  const poses=monsterBookElement('div','monster-book-actions');n.poses=[];for(const [kind,label]of [['Wait','待機'],['attack','攻擊動作'],['Hurt','受傷'],['Dead','倒下']]){const button=monsterBookButton(label,()=>previewMonsterBookPose(kind));button.dataset.poseKind=kind;n.poses.push(button);poses.append(button)}
  n.trial.append(n.trialStatus,actions,poses,n.resources,monsterBookElement('h3','','角色技能'));
  const skillButtons=monsterBookElement('div','monster-book-skills');n.skills=[];
  const professionButton=monsterBookButton('開啟職業技能',()=>{closeMonsterBook();openProfessionPanel()});n.skills.push(professionButton);skillButtons.append(professionButton);
  n.castStatus=monsterBookElement('p','monster-book-muted');n.refill=monsterBookButton('補滿測試SP／OCP',()=>{if(!inTestArena()||crossOutBodyLocked())return;characterResources.sp.current=characterResources.sp.max;characterResources.ocp.current=1000;refreshResourceHud();refreshMonsterBook()});
  n.trial.append(skillButtons,n.castStatus,n.refill);detail.append(n.heading,tabs,n.data,n.trial);layout.append(library,detail);n.dialog.append(layout);
  document.body.append(style,n.dialog);state.ready=true;$('monster-book-open').addEventListener('click',()=>openMonsterBook());
  // Opening the book, not loading the world, requests page portraits.
  state.selectedKey=String(monsterBookEntries()[0]?.key??'');
}

// Local profession preview controller. Native job/weapon restrictions are kept
// separate from unrecovered account progression and server skill effects.
const professionControllerData=ROUTE_DATA.professionSkills||{};
// Party morale includes the caster in the solo preview, even when the
// optional timeline pack is absent or has not registered yet.
for(const row of Object.values(professionControllerData.skills||{})){
  if(row.groupId===18&&row.targetMode==='PARTY')row.targetMode='SELF';
}
const professionControllerState={changing:false,message:'',weaponCache:new Map()};
function professionJobDefinition(id){
  const rows=professionControllerData.jobs||[];
  return (Array.isArray(rows)?rows:Object.values(rows)).find(job=>Number(job.id)===Number(id))||null;
}
function professionSkillDefinition(id){
  const rows=professionControllerData.skills||{};
  return Array.isArray(rows)?rows.find(skill=>Number(skill.id)===Number(id))||null:rows[String(id)]||null;
}
function professionCurrentJob(){
  const id=typeof licenseState!=='undefined'?Number(licenseState.currentJob):1,definition=professionJobDefinition(id);
  if(!definition)return null;
  const record=licenseState.jobs.find(job=>Number(job.id)===id),level=record?.level??1;
  return {...definition,level,jobLevel:level,localPreview:!!record?.localPreview};
}
function professionControllerLocked(){
  return professionControllerState.changing||!!(typeof busy!=='undefined'&&busy)||
    !!(typeof crossOutBodyLocked==='function'&&crossOutBodyLocked());
}
function professionControllerNotice(message){
  professionControllerState.message=String(message||'');
  if(typeof say==='function')say(professionControllerState.message);
  return false;
}
function professionLastControllerMessage(){return professionControllerState.message}
function professionSkillUsage(skill){
  // usableJobs is MAGIC.XML 可用職業限制. The exporter fills allowedJobIds
  // from learning jobs when this field is empty. Do not use that fallback
  // as a cast restriction. Older rows without usableJobs keep their allow-list.
  const sources=(skill.jobIds??skill.learnJobs?.map(row=>row.jobId)??[]).map(Number);
  const restrictions=Array.isArray(skill.usableJobs)?skill.usableJobs:skill.allowedJobIds??sources;
  const shared=Array.isArray(skill.usableJobs)&&!restrictions.length&&sources.length>0;
  const records=licenseState.jobs.filter(job=>sources.includes(Number(job.id)));
  const learnedRank=Math.max(0,...records.map(job=>Number(job.learned?.[skill.groupId]||0)));
  return {sources,shared,restrictedTo:restrictions.map(Number),registered:records.length>0,
    learnedRank,learned:learnedRank>=Number(skill.rank||1)};
}
function professionJobNames(ids){return ids.map(id=>professionJobDefinition(id)?.name||String(id)).join('／')}
function professionHeldItem(){
  const id=typeof equipment!=='undefined'?Number(equipment.mainhand):0;if(!id)return null;
  return (typeof registeredItems!=='undefined'?registeredItems.get(id):null)||
    (typeof arenaItem==='function'?arenaItem(id):null)||null;
}
function professionItemFamily(item){
  return item?(typeof weaponData!=='undefined'?weaponData.families?.[item.category]:null)||
    ROUTE_DATA.playerWeapons?.families?.[item.category]||null:null;
}
function professionItemAllowed(item,jobId){return !!item&&Array.isArray(item.allowedJobs)&&item.allowedJobs.map(Number).includes(Number(jobId))}
function professionWeaponRestriction(skill){
  const explicit=(skill.weaponFamilies||[]).filter(Boolean),categories=skill.weaponCategories||skill.equipment||[];
  const mapping=typeof weaponData!=='undefined'?weaponData.families||{}:ROUTE_DATA.playerWeapons?.families||{};
  const mapped=categories.map(category=>mapping[category]).filter(Boolean);
  // A shield is an offhand requirement, not an unrestricted mainhand skill.
  const unknown=categories.filter(category=>!mapping[category]);
  return {families:[...new Set(explicit.length?explicit:mapped)],unknown};
}
function professionSkillAccess(input,options={}){
  const skill=typeof input==='object'&&input?professionSkillDefinition(input.id):professionSkillDefinition(input);
  const targetMode=skill?.targetMode||'UNKNOWN',deny=reason=>({ok:false,canPrepare:false,targetMode,reason});
  if(!skill)return deny('原資料沒有這個技能等級');
  if(professionControllerLocked())return deny(typeof crossOutBodyLocked==='function'&&crossOutBodyLocked()?'大十字斬切尚未結束，無法切換或施放':'角色正在切換或載入中');
  if(skill.passive||skill.execution?.kind==='passive')return deny('被動技能尚未套用能力效果，不能主動施放');
  const job=professionCurrentJob(),usage=professionSkillUsage(skill);
  if(!job)return deny('找不到目前職業');
  if(!usage.shared&&!usage.restrictedTo.includes(Number(job.id)))
    return deny(usage.restrictedTo.length?'職業限定 '+professionJobNames(usage.restrictedTo):'目前職業無法施放這個技能');
  // The local demo lets registered jobs try skills without spending points.
  // A stale shortcut alone cannot unlock another skill tree or learned rank.
  if(usage.shared&&!usage.registered)return deny('請先登錄可學習此技能的職業 '+professionJobNames(usage.sources));
  if(usage.shared&&!usage.sources.includes(Number(job.id))&&usage.learnedRank>0&&!usage.learned)
    return deny('目前已學至 Lv.'+usage.learnedRank+'，請選擇已學等級跨職施放');
  if(!skill.execution?.supported)return deny('此技能的原生動作／效果尚未接入，暫不能施放');
  if(!['attack','heal','buff','movement','special'].includes(skill.execution.kind))return deny('此技能的效果類型尚未解析');
  if(!['SELF','ENTITY','GROUND'].includes(targetMode))return deny(targetMode==='PARTY'?'隊伍目標尚未建立':targetMode==='OWNER'?'寵物與主人目標尚未建立':'此技能的施放目標尚未解析');
  const restriction=professionWeaponRestriction(skill);
  if(restriction.unknown.includes('盾')&&!validPreviewShield(arenaItem(equipment.offhand)))return deny('需要裝備副手盾。');
  if(restriction.unknown.some(k=>k!=='盾'))return deny('尚未接入武器限制：'+restriction.unknown.join('／'));
  const item=professionHeldItem();
  if(item&&!professionItemAllowed(item,job.id))return deny('目前職業無法裝備手上的武器，請更換或卸下');
  if(restriction.families.length&&!restriction.families.includes(professionItemFamily(item))){
    const label=restriction.families.map(family=>typeof playerFamilyLabel==='function'?playerFamilyLabel(family):family).join('／');
    return deny('需要裝備 '+label);
  }
  if(typeof professionExecutionSupport==='function'){
    const support=professionExecutionSupport(skill,options);if(support===false||support?.ok===false)return deny(support?.reason||'這個技能的效果尚未接入');
  }
  const kind=skill.execution.kind,note=kind==='buff'||kind==='special'?'施放後可在角色狀態查看持續效果，部分數值尚待驗證':
    kind==='heal'?'治療基值可預覽，完整能力修正仍待核對':kind==='attack'?'依原始時序展示動作與HIT；正式傷害公式仍待核對':'';
  return {ok:true,canPrepare:true,targetMode,reason:'',note};
}
function professionCurrentWeaponLabel(){
  const item=professionHeldItem(),family=professionItemFamily(item);
  return item?item.name+' · '+(typeof playerFamilyLabel==='function'?playerFamilyLabel(family):family||item.category):'未裝備（職業主要武器的待機姿勢）';
}
function professionStopCurrentAction(){
  if(typeof crossOutBodyLocked==='function'&&crossOutBodyLocked())return false;
  if(typeof cancelProfessionPreparation==='function')cancelProfessionPreparation();
  if(typeof cancelStrawAttack==='function')cancelStrawAttack();
  if(typeof cancelPlayerAction==='function')cancelPlayerAction();
  if(typeof cancelNpcInteraction==='function')cancelNpcInteraction();
  if(typeof path!=='undefined')path=[];if(typeof walkGoal!=='undefined')walkGoal=null;if(typeof walking!=='undefined')walking=false;if(typeof keys!=='undefined')keys.clear();
  return true;
}
function refreshProfessionState(){
  if(typeof refreshMainhandPicker==='function')refreshMainhandPicker();
  if(typeof refreshEquipmentDisplay==='function')refreshEquipmentDisplay();else if(typeof renderLicense==='function')renderLicense();
  if(typeof refreshPlayerActionGroups==='function')refreshPlayerActionGroups();
  if(typeof refreshResourceHud==='function')refreshResourceHud();
  if(typeof refreshSkillHotbar==='function')refreshSkillHotbar();
  if(typeof refreshProfessionPanel==='function')refreshProfessionPanel();
}
async function switchLocalProfession(id){
  const job=professionJobDefinition(id);if(professionControllerLocked())return professionControllerNotice('目前動作尚未結束，無法切換職業。');
  if(!job||job.available===false||!(job.groupIds||[]).length)return professionControllerNotice('原資料尚未收錄這個職業的技能，暫不能試玩。');
  if(Number(licenseState.currentJob)===Number(job.id))return true;
  if(!professionStopCurrentAction())return false;
  professionControllerState.changing=true;
  try{
    let record=licenseState.jobs.find(row=>Number(row.id)===Number(job.id));
    if(!record){record={id:Number(job.id),level:1,earned:0,learned:{},localPreview:true};licenseState.jobs.push(record)}
    // Registration is only a local preview record: no Attribute/JLv/skill points
    // are granted, and original account unlocks are not claimed.
    if(typeof AgoCharacter!=='undefined'&&typeof AgoCharacter.switchJob==='function')AgoCharacter.switchJob(licenseState,Number(job.id));
    else licenseState.currentJob=Number(job.id);
    const item=professionHeldItem(),removed=item&&!professionItemAllowed(item,job.id);
    if(removed){equipment.mainhand=0;const picker=typeof $==='function'?$('equip-mainhand'):null;if(picker)picker.value='0'}
    // Reloading a bare hand selects the new profession's original primary pose.
    // Legal equipment stays in place; switching never equips a replacement.
    if(typeof loadPlayerWeapon==='function')await loadPlayerWeapon(equipment.mainhand||0);
    professionControllerState.weaponCache.clear();
    professionControllerState.message='本機職業試玩：'+job.name+'，JLv.'+record.level+(removed?'；已卸下不適用的 '+item.name:'')+'。';
    if(typeof say==='function')say(professionControllerState.message);return true;
  }catch(error){return professionControllerNotice('職業已選定，但動作載入失敗：'+error.message)}
  finally{professionControllerState.changing=false;refreshProfessionState()}
}
function professionWeaponFamilies(job){
  return [...new Set([job?.primaryFamily,...(job?.skillIds||[]).flatMap(id=>professionWeaponRestriction(professionSkillDefinition(id)||{}).families)].filter(Boolean))];
}
function professionWeaponChoices(id=professionCurrentJob()?.id){
  const job=professionJobDefinition(id);if(!job)return [];
  const families=professionWeaponFamilies(job),currentItem=typeof equipment!=='undefined'?Number(equipment.mainhand):0;
  const level=typeof licenseState!=='undefined'?Number(licenseState.level):1,arena=typeof inTestArena==='function'&&inTestArena();
  const profile=typeof activePlayerProfile!=='undefined'?activePlayerProfile:'default',bag=typeof testBag!=='undefined'?testBag:null;
  const catalogSize=typeof arenaCatalog==='undefined'?0:arenaCatalog.size;
  const key=[job.id,level,profile,bag?.size||0,currentItem,arena,catalogSize].join(':');let cached=professionControllerState.weaponCache.get(key);
  if(!cached){
    const catalog=typeof arenaCatalog!=='undefined'?[...arenaCatalog.values()]:ROUTE_DATA.testArena?.catalog||[];
    const registered=typeof registeredItems!=='undefined'?[...registeredItems.values()]:ROUTE_DATA.items?.items||[];
    const all=new Map([...catalog,...registered].map(item=>[Number(item.id),item]));
    const presets=new Set((ROUTE_DATA.playerWeapons?.presets||[]).map(row=>Number(row.itemId))),candidates=new Map(families.map(family=>[family,[]])),best=new Map();
    for(const item of all.values()){
      const family=professionItemFamily(item);if(!['weapon','mainhand'].includes(item.slot)||!families.includes(family)||!professionItemAllowed(item,job.id)||!arena&&Number(item.levelRequirement||0)>level)continue;
      const model=typeof weaponModelFor==='function'?weaponModelFor(item):null,hasHeldArt=typeof weaponModelFor!=='function'||!!model?.actions?.[(family+'Fight').toLowerCase()];
      const score=(Number(item.id)===currentItem?0:1000000)+(bag?.get(Number(item.id))>0?0:100000)+(hasHeldArt?0:10000)+
        (presets.has(Number(item.id))?0:1000)+Number(item.levelRequirement||0)*2+Number(item.id)/1000000;
      candidates.get(family).push({item,score});
    }
    for(const [family,rows]of candidates){
      // Inspect metadata for the catalogue, but only assemble the first usable
      // candidate per family. Browsing never preloads every weapon's images.
      rows.sort((a,b)=>a.score-b.score);
      const candidate=rows.find(row=>typeof assemblePlayerWeapon==='function'&&assemblePlayerWeapon(row.item));
      if(candidate)best.set(family,candidate);
    }
    cached=families.map(family=>{const candidate=best.get(family),label=typeof playerFamilyLabel==='function'?playerFamilyLabel(family):family;
      return {family,label,available:!!candidate,itemId:candidate?.item.id??null,itemName:candidate?.item.name||'',
        reason:candidate?'裝備本機測試品：'+candidate.item.name:'找不到目前職業可裝備、等級符合且具備動作的本機武器'};
    });
    professionControllerState.weaponCache.clear();professionControllerState.weaponCache.set(key,cached);
  }
  return cached.map(choice=>({...choice,equipped:!!currentItem&&professionItemFamily(professionHeldItem())===choice.family}));
}
async function equipProfessionWeapon(family){
  if(professionControllerLocked())return professionControllerNotice('目前動作尚未結束，無法更換武器。');
  const job=professionCurrentJob();
  if(typeof ensureArenaCatalog==='function'){
    const startMap=typeof map==='undefined'?null:map;
    const pending=ensureArenaCatalog();
    if(pending){
      try{await pending}catch(error){return professionControllerNotice('道具載入失敗，請重試。'+error.message)}
      if(professionControllerLocked()||professionCurrentJob()?.id!==job?.id||typeof map!=='undefined'&&map!==startMap)return false;
    }
  }
  const choice=professionWeaponChoices(job?.id).find(row=>row.family===family);
  if(!choice?.available)return professionControllerNotice(choice?.reason||'目前職業沒有這類可用武器。');
  const item=typeof registerArenaItem==='function'?registerArenaItem(choice.itemId):null;
  if(!professionItemAllowed(item,job.id)||professionItemFamily(item)!==family)return professionControllerNotice('原生裝備限制不符合目前職業。');
  if(!professionStopCurrentAction())return false;
  professionControllerState.changing=true;
  try{
    // Explicit player action is the only place the controller adds a native
    // testing item to the local bag and equips it.
    if(typeof testBag!=='undefined')testBag.set(item.id,Math.max(1,testBag.get(item.id)||0));
    equipment.mainhand=item.id;
    if(typeof refreshMainhandPicker==='function')refreshMainhandPicker();
    const picker=typeof $==='function'?$('equip-mainhand'):null;if(picker)picker.value=String(item.id);
    if(typeof loadPlayerWeapon==='function')await loadPlayerWeapon(item.id);
    professionControllerState.weaponCache.clear();professionControllerState.message='已裝備本機測試品：'+item.name+'。';
    if(typeof say==='function')say(professionControllerState.message);return true;
  }catch(error){return professionControllerNotice('武器動作載入失敗：'+error.message)}
  finally{professionControllerState.changing=false;refreshProfessionState()}
}

// Optional offline timelines exported by TUF_Effect_Lab. Map positions are
// absolute, in native pixels. The renderer never stores screen coordinates.
// Simulation time comes exclusively from stepDemoSkill, even for delayed hits.
const skillScenes=(()=>{
  const entries=new Map(),runs=[],sounds=[],tracks=new Map();
  let pack,loading,held=null,audible=false;
  const layerPath='player_assets/skill-scenes/';
  const coords=p=>({x:p.x,y:p.y});
  const distance=(a,b)=>Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y));
  const valid=m=>!!m&&!m.dead&&isTestCombatTarget(m)&&motionWorld?.monsters.includes(m);
  const enemies=()=>explorerFlag('spawn')?(motionWorld?.monsters||[]).filter(valid):[];
  function register(){
    if(pack)return true;
    const next=window.agoScenePack;
    if(!next?.data||!next.sceneLayer)return false;
    pack=next;
    for(const s of pack.data.skills)for(const lv of s.levels){
      const row=professionCastSkill(lv.id);
      if(!row||row.groupId!==s.group)continue;
      entries.set(row.id,{s,lv});
      // Adapt only local targeting. Keep XML source and equipment gates intact.
      const targetMode=s.group===38?'ENTITY':row.targetMode;
      const kind=s.group===70?'buff':row.execution.kind;
      ROUTE_DATA.professionSkills.skills[row.id]={...row,targetMode,execution:{...row.execution,kind,supported:true}};
    }
    const host=$('skill-hotbar');
    if(host&&typeof Audio!=='undefined'){
      const b=skillHotbarButton('技能音效 關',()=>{
        audible=!audible;b.textContent='技能音效 '+(audible?'開':'關');
        b.setAttribute('aria-pressed',String(audible));if(!audible)quiet();
        canvas.focus({preventScroll:true});
      });
      b.id='skill-sound';b.setAttribute('aria-pressed','false');
      b.style.cssText='position:absolute;right:0;bottom:57px;padding:2px 8px;font-size:12px;background:#142129dc;color:#ffe8b7;';
      host.append(b);
    }
    refreshSkillHotbar();
    return true;
  }
  function load(){
    if(register())return Promise.resolve(true);
    // A classic script also works on file://. Older packs retain their native fallback.
    if(!document.baseURI)return Promise.resolve(false);
    return loading??=new Promise(resolve=>{
      const script=document.createElement('script');
      script.src=new URL(layerPath+'scenes.js',document.baseURI).href;
      script.onload=()=>{script.remove();resolve(register())};
      script.onerror=()=>{script.remove();resolve(false)};
      document.head.append(script);
    });
  }
  function quiet(){for(const a of sounds)a.pause();sounds.length=0}
  function play(cue){
    const url=pack.data.sounds[cue.name];if(!audible||!url||typeof Audio==='undefined')return;
    let a=sounds.find(item=>item.paused&&item.dataset.cue===cue.name);
    if(!a){
      if(sounds.length>=10){const i=sounds.findIndex(item=>item.paused);if(i<0)return;sounds.splice(i,1)}
      a=new Audio(url);a.dataset.cue=cue.name;sounds.push(a);
    }
    a.currentTime=0;a.volume=cue.volume;a.play().catch(()=>{});
  }
  function prepareTrack(key){
    if(!key)return;
    const t=pack.data.tracks[key];if(!t||tracks.has(key))return;
    tracks.set(key,t);
    for(const sh of t.sheets){
      if(sh.role==='body'||sh.role==='weapon')continue;
      // Lifetime is bounded by the current map. Do not load the other jobs' sheets.
      sh.ready=image(sh.image).then(im=>{sh.pic=im},()=>{sh.pic=null});
    }
  }
  // A Fight key is the resting stance of the weapon in hand. Named attack
  // actions can cross weapon families, so never rewrite their prefix.
  function modelAction(track){
    let native=track.nativeAction?.toLowerCase();
    if(playerWeapon&&/^w\d+fight$/.test(native))native=playerWeapon.actionFamily.toLowerCase()+'fight';
    return playerBaseDefinition()?.actions.find(a=>a.nativeAction.toLowerCase()===native);
  }
  function preparePose(key){
    const t=pack.data.tracks[key];
    if(!t)return [];
    const source=modelAction(t);
    if(!source){prepareTrack(key);return t.sheets.map(sh=>sh.ready)}
    if(t.sheets.some(sh=>sh.role==='offhand'))prepareTrack(key);
    const weapon=playerWeapon?.layerModel?.actions[source.nativeAction.toLowerCase()];
    return [requestPlayerPose(source.image||playerBaseDefinition().image),requestHeldWeaponAsset(weapon?.asset),...t.sheets.map(sh=>sh.ready)];
  }
  async function prepare(skill){
    const {s,lv}=entries.get(skill.id),point={x:0,y:0};
    const p=pack.compose(s,lv,{self:point,place:{x:96,y:0},enemy:{x:96,y:0}},pack.data.tracks);
    const tasks=[...new Set([s.pose,s.preparePose,lv.prepare?'prepare':null,lv.form,...(s.poses||[])])].filter(Boolean).flatMap(preparePose);
    for(const id of new Set(Object.values(p.channels).flat())){
      const key='fx'+id;prepareTrack(key);
      for(const sh of tracks.get(key)?.sheets||[])tasks.push(sh.ready);
    }
    await Promise.all(tasks);
  }
  function clear(){
    held=null;runs.length=0;quiet();
    for(const t of tracks.values())for(const sh of t.sheets){delete sh.pic;delete sh.ready}
    tracks.clear();pack?.paletteSheets.clear();
  }
  function cancel(){
    held=null;
    const r=skillDemoState.active?.scene;
    if(!r)return;
    // Discard unlaunched actions. Keep the in-flight arrows and their own impact events.
    const p=r.plan,n=p.flight?p.times.filter(t=>t-p.flight<=r.time).length:0;
    if(n){
      const cutoff=p.times[n-1];
      p.times=p.times.slice(0,n);
      p.layers=p.layers.filter(e=>e.anchor==='enemy'?e.start<=cutoff||n===p.count:e.route&&e.start<=r.time);
      r.cues=r.cues.filter(c=>c.at<=cutoff);
      r.cancelled=true;
    }else if(r.time>=p.release&&!p.motion&&r.s.target==='地面'){
      p.layers=p.layers.filter(e=>e.anchor!=='self');r.cancelled=true;
    }else if(runs.includes(r))runs.splice(runs.indexOf(r),1);
  }
  // Normalize the horizontal facing once. Y remains map-down through every transform.
  function start(active){
    const {s,lv}=entries.get(active.skill.id),origin=coords(actor);
    let target=professionCastTarget(active);
    const friendly=['heal','ally','party'].includes(s.role);
    // Approaching can move the caster past the original click position.
    const aim=active.skill.targetMode==='GROUND'?active.point:active.skill.targetMode==='ENTITY'&&!friendly?target:null;
    const dir=aim&&aim.x!==origin.x?Math.sign(aim.x-origin.x):active.facing;
    active.facing=dir;
    const local=v=>({x:(v.x-origin.x)*dir,y:v.y-origin.y});
    const place=s.group===27?{x:128,y:0}:local(active.point);
    if(friendly)target=actor;
    else if(active.skill.targetMode!=='ENTITY'){
      const nearby=enemies().filter(m=>s.target==='地面'||(m.x-origin.x)*dir>=0);
      const at=s.target==='地面'?active.point:origin;
      target=nearby.sort((a,b)=>distance(a,at)-distance(b,at))[0]||null;
    }
    const enemy=target?local(target):{...place};
    enemy.movable=!!target?.practice&&!target.definition?.nativeBossHpBar&&target.movable!==false;
    const world={self:{x:0,y:0},enemy,place};
    // Area effects are fixed at their cast point. Build the impact layers even
    // for empty ground, then select actual occupants separately on each tick.
    const area=s.target==='地面'&&!['move','dash','heal'].includes(s.role);
    const sample=area?{...world,enemy:place}:active.skill.targetMode==='SELF'&&!friendly&&s.group!==28?{...world,enemy:{x:0,y:0}}:world;
    const plan=pack.compose(s,lv,sample,pack.data.tracks);
    if(s.effect===232){
      const sword=playerWeapon?.layerModel?.actions.w03at00012;
      const tip=pack.data.tips?.[sword?.asset];
      if(tip)for(const e of plan.layers)if(e.anchor==='self')[e.x,e.y]=tip;
    }
    const r={active,s,lv,world,origin,dir,plan,time:0,area,target,friendly,targets:[],impacts:[],
      index:0,cueIndex:0,cues:pack.cues(s,plan),place:{x:origin.x+dir*place.x,y:origin.y+place.y}};
    for(const e of plan.layers)prepareTrack('fx'+e.id);
    active.scene=r;active.origin=origin;active.phase=plan.cast?'preparing':'casting';
    active.committed=s.group===27;active.elapsed=0;
    active.bodyMs=plan.poseEnd-plan.cast;active.endMs=plan.end;
    r.lockEnd=Math.max(plan.poseEnd,plan.motion?.end||0);
    if(plan.form)r.lockEnd=plan.end;
    runs.push(r);held=null;
    skillDemoState.recovery=r.lockEnd/1000;
    // Local timing for 神行滑步: its 300 ms recovery overlaps travel, never
    // the wind-up. The body is still occupied until the actual landing.
    skillStatus.begin(active.skill,s.group===84?plan.motion.start:r.lockEnd);
    if(AgoBuffRules.get(active.skill)){
      r.buffAt=plan.buffStart??plan.release;
      if(r.buffAt===0){skillStatus.activate(active.skill);r.buffAt=null}
    }
    path=[];walkGoal=null;keys.clear();walking=false;facing=dir;
    professionCastState.last={skillId:active.skill.id,name:s.name,kind:active.skill.execution.kind,started:true};
    professionCastNotice(s.name+' Lv.'+lv.rank+' · SP −'+active.skill.spCost+'／OCP −'+active.skill.ocpCost+
      (s.role==='party'?' · 單人預覽，僅自身受益':s.missingSounds?.length?' · 原包缺少部分槍聲':''));
    return true;
  }
  // Only a confirmed incoming event may start a reaction. It is independent
  // of player casts, so another action never inherits its time or target.
  function respond(status,source){
    const entry=entries.get(status.skill.id);
    if(!entry||!valid(source))return;
    const {s,lv}=entry,dir=source.x<actor.x?-1:1,origin=coords(actor);
    const enemy={x:(source.x-origin.x)*dir,y:source.y-origin.y};
    const world={self:{x:0,y:0},place:enemy,enemy};
    const plan=pack.compose(s,lv,world,pack.data.tracks);
    for(const e of plan.layers)prepareTrack('fx'+e.id);
    // Skip the lab's simulated lead-in. In Starter the monster already swung.
    const active={mapId:map.id,skill:status.skill};
    runs.push({active,s,lv,world,origin,dir,plan,time:plan.trigger,target:source,
      reaction:status.rule,finished:true,lockEnd:0,targets:[],impacts:[],index:0,
      cueIndex:0,cues:pack.cues(s,plan),place:coords(source)});
  }
  function canHit(r,m){
    const {s,lv,origin,dir,place,plan}=r;
    if(!valid(m))return false;
    if(r.reaction)return m===r.target&&distance(m,origin)<=r.reaction.counterRange*map.cellSize&&AgoGrid.clearSegment(map,origin,m);
    if(r.active.skill.targetMode==='ENTITY')return m===r.target;
    if(s.role==='dash')return m===r.target&&plan.inside&&AgoGrid.clearSegment(map,actor,m);
    const size=map.cellSize,dx=(m.x-origin.x)*dir,dy=Math.abs(m.y-origin.y);
    if(!AgoGrid.clearSegment(map,r.area?place:origin,m))return false;
    if(s.group===27)return fieldContains({x:origin.x,y:origin.y,facing:dir},m);
    if(r.area)return distance(m,place)<=(lv.summon?.range??lv.area??0)*size;
    if(s.group===23)return Math.abs(dx)<=3*size&&dy<=2*size;
    if(s.group===73||s.effect===86)return distance(m,origin)<=lv.area*size;
    return dx>=0&&dx<=(lv.range??lv.area??2)*size&&dy<=Math.floor((lv.area??1)/2)*size;
  }
  function advanceMovement(r){
    const {plan,time,origin,dir,s,world}=r;
    if(!plan.motion||r.cancelled||r.finished)return;
    const a=pack.actor(s,plan,world,time,pack.data.tracks);
    const next={x:origin.x+dir*a.x,y:origin.y+a.y};
    if(plan.motion.mode==='warp')next.y=time>=plan.motion.end/2?r.place.y:origin.y;
    if(AgoGrid.clearSegment(map,actor,next)){Object.assign(actor,next);hasMoved=true}
    const push=pack.pushed(plan,time),mob=r.target;
    if(push&&!r.blocked&&valid(mob)&&world.enemy.movable&&plan.inside){
      const to={x:origin.x+dir*push.x,y:origin.y+push.y};
      if(!AgoGrid.clearSegment(map,mob,to)){r.blocked=true;return}
      mob.path=[];mob.walking=false;Object.assign(mob,to);
    }
  }
  function step(dt){
    for(let i=runs.length-1;i>=0;i--){
      const r=runs[i],{active,s,plan}=r;
      if(active.mapId!==map.id){runs.splice(i,1);continue}
      if(!r.finished&&!r.cancelled){
        if(active!==skillDemoState.active){runs.splice(i,1);continue}
        if(active.jobId!==licenseState.currentJob||active.itemId!==equipment.mainhand){cancelDemoSkill();continue}
        if(active.skill.targetMode==='ENTITY'&&!r.friendly&&!valid(r.target)&&r.time<plan.release){cancelDemoSkill();continue}
        active.elapsed+=dt;
      }
      r.time+=dt*1000;
      if(!r.cancelled&&r.buffAt!=null&&r.time>=r.buffAt){
        skillStatus.activate(active.skill,r.time-r.buffAt);r.buffAt=null;
      }
      if(active.phase==='preparing'&&r.time>=plan.cast)active.phase='casting';
      advanceMovement(r);
      while(r.index<plan.times.length&&plan.times[r.index]<=r.time+1e-6){
        const at=plan.times[r.index++];
        r.targets=enemies().filter(m=>canHit(r,m));
        for(const m of r.targets){
          recordStrawContact(m,r.dir,{skillId:r.reaction?.linkedId??active.skill.id,scene:true});
          if(r.reaction?.stunMs&&m.practice&&!m.definition.nativeBossHpBar)m.stunSeconds=r.reaction.stunMs/1000;
        }
        r.impacts.push({at,targets:r.targets});
      }
      if(!r.healed&&plan.healTimes?.length&&r.time>=plan.healTimes[0]){
        r.healed=true;
        if(s.target!=='地面'||distance(actor,r.place)<=r.lv.area*map.cellSize){
          r.healAt=r.time;AgoResources.healingOcp(characterResources);
        }
      }
      while(r.cueIndex<r.cues.length&&r.cues[r.cueIndex].at<=r.time)play(r.cues[r.cueIndex++]);
      if(!r.finished&&!r.cancelled&&r.time>=r.lockEnd){
        r.finished=true;active.committed=false;skillDemoState.active=null;skillDemoState.armed=false;
        strawExercise.phase='idle';cancelPlayerAction({natural:true});
        if(plan.holdPose)held=r;
      }
      if(r.time>=plan.end&&r.time>=r.lockEnd)runs.splice(i,1);
    }
  }
  function drawSheet(c,tr,i,n,x,y,scale,flip,flash,tint,blend=tr.blend,mask=false){
    const sh=tr.sheets[i],f=sh?.frames[n],im=sh?.pic;
    if(!im||!f)return;
    const source=tint||mask?pack.tintSheet(im,sh.image,tint,mask):im;
    c.save();c.translate(x,y);c.scale(flip*scale,scale);c.globalCompositeOperation=blend||'source-over';
    c.drawImage(source,f.sx,f.sy,f.width,f.height,-sh.pivot[0],-sh.pivot[1],f.width,f.height);c.restore();
  }
  function drawBody(){
    const r=skillDemoState.active?.scene||held||(!walking&&!playerIsSwinging()&&!playerActionState.key&&
      runs.findLast(v=>v.reaction&&v.time<v.plan.poseEnd&&playerWeapon?.actionFamily==='W03'));
    if(!r)return false;
    const {s,plan,time,world,dir}=r;
    const pose=s.role?pack.actor(s,plan,world,time,pack.data.tracks):time<plan.cast?
      {key:'prepare',progress:time/plan.cast}:{key:s.pose,progress:Math.min(1,(time-plan.cast)/Math.max(1,plan.bodyDuration))};
    const track=pack.data.tracks[pose.key];if(!track)return false;
    const a=modelAction(track);
    const im=a&&playerPoseImages.get(a.image||playerBaseDefinition().image);
    if(!im&&!track.sheets.some(sh=>sh.pic))return false;
    const progress=Math.min(.999999,Math.max(0,pose.progress));
    ctx.save();ctx.translate(actor.x,actor.y);
    ctx.scale(-dir*(pose.scale??1),pose.scale??1);ctx.globalAlpha=pose.alpha??1;
    if(im){
      const [w,h]=a.canvas||playerBaseDefinition().canvas,[px,py]=a.pivot||playerBaseDefinition().pivot;
      const frame=originalActionFrame(a,progress,false,a.totalTicks);
      ctx.drawImage(im,frame*w,a.row*h,w,h,-px,-py,w,h);
      for(let j=0;j<track.sheets.length;j++)if(track.sheets[j].role==='offhand'&&equipment.offhand)
        drawSheet(ctx,track,j,track.sequence[pack.visibleFrame(track,progress)].frame,0,0,1,1);
      const layer=playerWeapon?.layerModel?.actions[a.nativeAction.toLowerCase()];
      if(layer)drawHeldWeapon(heldWeaponPose(a,progress*layer.totalTicks/playerActionTickRate(a),false));
    }else{
      const n=track.sequence[pack.visibleFrame(track,progress)].frame;
      for(let j=0;j<track.sheets.length;j++)drawSheet(ctx,track,j,n,0,0,1,1);
    }
    ctx.restore();return true;
  }
  function lift(m){
    for(const r of runs)if(r.s.effect===92&&r.targets.includes(m))return pack.reaction(r.plan,92,r.time).lift;
    return 0;
  }
  function draw(back){
    if(!combatVisualState.enabled)return;
    for(const r of runs){
      const {s,plan,time,origin,dir,place}=r;
      const target=r.friendly?actor:valid(r.target)?r.target:place;
      for(const e of plan.layers){
        if((e.depth<0)!==back||time<e.start||time>=e.end)continue;
        const tr=tracks.get('fx'+e.id);
        const paint=point=>pack.sceneLayer(ctx,e,tr,time,point,origin,target,dir,1,s.effect,true,drawSheet);
        if(e.anchor==='self'){
          if(!r.cancelled)paint(e.originPoint||(r.finished&&!r.friendly&&!plan.solo&&!r.reaction)?origin:actor);
        }else if(e.anchor==='place')paint(place);
        else if(r.friendly){
          if(s.role!=='party'&&(s.target!=='地面'||r.healAt!=null))paint(actor);
        }else if(!plan.count){
          if(valid(r.target))paint(r.target);
        }else{
          const event=r.impacts.findLast(v=>v.at<=e.start+.001);
          if(event)for(const m of event.targets){if(valid(m))paint(m)}
          else if(e.start<plan.first&&valid(r.target)&&!r.area)paint(r.target);
        }
      }
      if(!back&&r.healAt!=null&&time-r.healAt<450)text('治療 HIT',actor.x,actor.y-155,'#b3ffc8');
    }
  }
  return {runs,load,clear,step,start,respond,draw,drawBody,lift,cancel,prepare,has:id=>entries.has(id)};
})();

// Profession casts share the actor's action channel. XML timings and costs are
// preserved; unknown server damage/status/area rules are not fabricated.
const professionCastState={preparedId:null,nextSlide:null,loading:false,epoch:0,pending:[],flights:[],effects:[],art:new Map(),pendingArt:new Map(),last:null};
function professionCastSkill(id){return ROUTE_DATA.professionSkills?.skills?.[String(id)]||null}
function slideInProgress(){
  const active=skillDemoState.active;
  return active?.skill.groupId===84&&active.phase==='casting';
}
function canQueueSlide(skill){
  return skill.groupId===84&&(slideInProgress()||(!skillDemoState.active&&skillStatus.remaining(skill)>0));
}
function flushNextSlide(){
  const next=professionCastState.nextSlide;
  if(!next||skillDemoState.recovery>0||skillStatus.remaining(next.skill)>0)return;
  professionCastState.nextSlide=null;
  if(busy||next.map!==map||next.job!==licenseState.currentJob||next.item!==equipment.mainhand)return;
  // Re-enter the normal cast path, including resource, terrain and range checks.
  void castProfessionSkill(next.skill.id,next.point);
}
function professionExecutionSupport(skill,{ignoreRecovery=false}={}){
  if(!ignoreRecovery&&!canQueueSlide(skill)){
    const reason=skillStatus.reason(skill);
    if(reason)return {ok:false,reason};
  }
  if(skill.execution.kind==='special'&&!skillScenes.has(skill.id))return {ok:false,reason:'此招需要額外的召喚／互動機制，目前僅收錄原始資料。'};
  if([skill.spCost,skill.ocpCost,skill.hpCost].some(value=>!Number.isFinite(value)||value<0))return {ok:false,reason:'此招的資源消耗規則尚未解析。'};
  if(skill.hpCost>0&&!Number.isFinite(characterResources.hp.current))return {ok:false,reason:'此招消耗HP；角色HP規則尚待確認。'};
  if(skillScenes.has(skill.id))return {ok:true};
  // The exporter marks playable effects on the skill before their art data loads.
  const deferredEffect=professionVisualsDeferred()&&(skill.effects?.previewObjectId||skill.effects?.availableObjectIds?.some(Boolean));
  if(!professionCastBody(skill)&&!professionPreviewEffect(skill)&&!deferredEffect&&skill.execution.kind!=='movement')return {ok:false,reason:'原始動作與直接特效尚未找到可播放項目。'};
  return {ok:true};
}
function professionFriendlyTarget(skill){return skill.execution.kind==='heal'||skill.execution.kind==='buff'&&skill.targetMode==='ENTITY'}
function professionCastNotice(message){skillDemoState.message=message;say(message);if(typeof refreshProfessionPanel==='function')refreshProfessionPanel();if(typeof refreshSkillHotbar==='function')refreshSkillHotbar()}
function professionCastRule(skill){
  if(skill.targetMode==='GROUND')return {mode:'FREE_SQUARE',range:skill.range,alignmentToleranceWorld:1};
  const known=skillDemoData.skills.find(row=>row.id===skill.id);
  return {mode:known?.rangeMode||(skill.physical&&skill.range<=4?'FIXED_X':skill.rangeMode||'FREE_SQUARE'),range:skill.range,alignmentToleranceWorld:1};
}
function professionCastTarget(active){return active.targetId==='local-player'?actor:motionWorld?.mapId===active.mapId?motionWorld.monsters.find(m=>m.id===active.targetId&&!m.dead):null}
function professionCastReach(skill,target){return target===actor||skill.targetMode==='GROUND'&&target?.x===actor.x&&target.y===actor.y||skill.targetMode==='SELF'&&!(skill.groupId===27&&target?.id)||AgoAttackGeometry.contains(map,actor,target,professionCastRule(skill))&&AgoGrid.clearSegment(map,actor,target)}
function professionCastBody(skill,prepare=false){
  const candidates=prepare?skill.body?.prepareCandidates:skill.body?.candidates;
  const family=playerWeapon?.actionFamily||primaryUnarmedFamily();
  const matching=(candidates||[]).filter(row=>row.depth===0&&String(row.nativeAction).toUpperCase().startsWith(family)&&!/fight$/i.test(row.nativeAction));
  const keys=[...matching.map(row=>row.nativeAction),prepare?skill.prepareAction:skill.nativeAction];
  for(const native of keys.filter(Boolean)){const pose=resolvedPlayerAction(String(native).toLowerCase());if(pose)return pose}
  return null;
}
function professionVisualsDeferred(){return !ROUTE_DATA.professionSkills?.visuals&&typeof loadPreviewPart==='function'}
function professionVisualDefinition(id){return ROUTE_DATA.professionSkills?.visuals?.effects?.[String(id)]||combatVisualData.effects[String(id)]}
function professionVisualAsset(effect){return ROUTE_DATA.professionSkills?.visuals?.assets?.[effect?.asset]||combatVisualData.assets[effect?.asset]}
function requestProfessionArt(id){
  const effect=professionVisualDefinition(id),asset=professionVisualAsset(effect);if(!asset)return Promise.resolve(null);
  if(professionCastState.art.has(effect.asset))return Promise.resolve(professionCastState.art.get(effect.asset));
  if(professionCastState.pendingArt.has(effect.asset))return professionCastState.pendingArt.get(effect.asset);
  const promise=image(asset.image).then(im=>{professionCastState.art.set(effect.asset,im);return im}).catch(()=>null).finally(()=>professionCastState.pendingArt.delete(effect.asset));
  professionCastState.pendingArt.set(effect.asset,promise);return promise;
}
function professionCastEffectIds(skill){
  return [skill.effects?.previewObjectId,...(skill.effects?.directObjectIds||[]),...(skill.effects?.availableObjectIds||[])].filter(Boolean);
}
function professionPreviewEffect(skill){
  // A single direct script object is a visual preview, never an inferred AoE.
  return professionCastEffectIds(skill).find(id=>professionVisualDefinition(id)?.actions?.wait)||null;
}
async function loadProfessionCastAssets(skill,epoch){
  if(skillScenes.has(skill.id)){await skillScenes.prepare(skill);return epoch===professionCastState.epoch}
  if(professionVisualsDeferred()&&professionCastEffectIds(skill).length){
    try{ROUTE_DATA.professionSkills.visuals=await loadPreviewPart('profession-visuals')}
    catch{
      if(epoch===professionCastState.epoch)professionCastNotice('技能特效資料載入失敗，請再試一次。');
      return false;
    }
    if(epoch!==professionCastState.epoch)return false;
  }
  const poses=[professionCastBody(skill),professionCastBody(skill,true)].filter(Boolean);
  await Promise.all(poses.flatMap(pose=>[requestPlayerPose(pose.action.image||pose.definition.image),requestHeldWeaponAsset(playerWeapon?.layerModel?.actions[pose.action.nativeAction.toLowerCase()]?.asset)]));
  const effect=professionPreviewEffect(skill);if(effect)await requestProfessionArt(effect);
  return true;
}
function clearProfessionCasts(){skillScenes.clear();cancelProfessionPreparation();professionCastState.pending.length=0;professionCastState.flights.length=0;professionCastState.effects.length=0}
function cancelProfessionPreparation(){professionCastState.epoch++;professionCastState.preparedId=null;professionCastState.nextSlide=null;professionCastState.loading=false}
async function prepareProfessionSkill(id){
  const skill=professionCastSkill(id),access=skill&&professionSkillAccess(skill);if(!access?.ok){professionCastNotice(access?.reason||'沒有這個技能');return false}
  if(skill.targetMode==='SELF')return castProfessionSkill(id,null);
  if(professionCastState.loading)return false;
  if(canQueueSlide(skill)){
    if(professionCastState.nextSlide)return true; // Repeated presses keep the confirmed point.
    professionCastState.preparedId=skill.id;
    professionCastNotice('神行滑步 · 請點選下一個落點。');
    canvas.focus({preventScroll:true});return true;
  }
  cancelStrawAttack();cancelPlayerAction();cancelNpcInteraction();keys.clear();path=[];walkGoal=null;walking=false;
  const epoch=++professionCastState.epoch,mapId=map.id,job=licenseState.currentJob,item=equipment.mainhand;professionCastState.loading=true;
  try{if(!await loadProfessionCastAssets(skill,epoch)||epoch!==professionCastState.epoch||mapId!==map.id||job!==licenseState.currentJob||item!==equipment.mainhand||!professionSkillAccess(skill).ok)return false;
    professionCastState.preparedId=skill.id;skillDemoState.armed=false;
    professionCastNotice(skill.name+' Lv.'+skill.rank+'：'+(professionFriendlyTarget(skill)?'點自己的角色施放；目前未建立隊友。':skill.targetMode==='GROUND'?'點可通行地面指定位置。':skill.targetMode==='SELF'?'按快捷鍵或技能按鈕施放。':'點選稻草人或練習魔物；角色會先走到射程內。'));
    canvas.focus({preventScroll:true});return true;
  }finally{if(epoch===professionCastState.epoch)professionCastState.loading=false}
}
function professionCastTargetValid(skill,target,origin=actor){
  if(skill.targetMode==='SELF')return {ok:true,target:skill.execution.kind==='heal'?actor:skill.groupId===27&&target&&isTestCombatTarget(target)&&motionWorld?.monsters.includes(target)?target:null};
  if(skill.targetMode==='GROUND'){
    if(!target||![target.x,target.y].every(Number.isFinite)||!AgoGrid.allowed(map,Math.floor(target.x/map.cellSize),Math.floor(target.y/map.cellSize)))return {ok:false,reason:'請指定可通行地面。'};
    if((skill.execution.kind==='movement'||[24,85,88].includes(skill.groupId))&&(!AgoGrid.sameComponent(map,origin,target)||!AgoGrid.clearSegment(map,origin,target)))return {ok:false,reason:'此移動預覽不能穿越阻擋或跨入其他地形區。'};
    return {ok:true,target:{x:target.x,y:target.y}};
  }
  if(professionFriendlyTarget(skill))return target===actor?{ok:true,target:actor}:{ok:false,reason:'請點自己的角色；目前未建立友方隊伍目標。'};
  return target&&isTestCombatTarget(target)&&!target.dead&&motionWorld?.monsters.includes(target)?{ok:true,target}:{ok:false,reason:'請選定可攻擊的稻草人或練習魔物。'};
}
async function castProfessionSkill(id,target=null){
  const skill=professionCastSkill(id),access=skill&&professionSkillAccess(skill);if(!access?.ok){professionCastNotice(access?.reason||'沒有這個技能');return false}
  if(professionCastState.loading)return false;
  if(canQueueSlide(skill)){
    // One point in world space, relative to the landing rather than the moving sprite.
    const valid=professionCastTargetValid(skill,target,skillDemoState.active?.point??actor);
    if(!valid.ok){professionCastNotice(valid.reason);return false}
    professionCastState.preparedId=null;
    professionCastState.nextSlide={skill,point:valid.target,map,job:licenseState.currentJob,item:equipment.mainhand};
    professionCastNotice('神行滑步 · 已預選下一個落點。');return true;
  }
  if(skillDemoState.recovery>0){professionCastNotice('角色動作尚未結束，剩 '+skillDemoState.recovery.toFixed(2)+' 秒。');return false}
  const valid=professionCastTargetValid(skill,target);if(!valid.ok){professionCastNotice(valid.reason);return false}target=valid.target;
  const clicked=skill.targetMode==='GROUND'?motionMonsterAt(target):null;
  const groundCandidate=skill.targetMode==='GROUND'?(clicked&&isTestCombatTarget(clicked)?clicked:selectedStraw()||practiceEnemy()):null;
  cancelStrawAttack();cancelPlayerAction();cancelNpcInteraction();keys.clear();path=[];walkGoal=null;walking=false;
  const epoch=++professionCastState.epoch,mapId=map.id,job=licenseState.currentJob,item=equipment.mainhand;professionCastState.loading=true;
  try{if(!await loadProfessionCastAssets(skill,epoch)||epoch!==professionCastState.epoch||mapId!==map.id||job!==licenseState.currentJob||item!==equipment.mainhand||!professionSkillAccess(skill).ok)return false;
    const again=professionCastTargetValid(skill,target);if(!again.ok){professionCastNotice(again.reason);return false}
    professionCastState.preparedId=null;
    const active={id:++skillDemoState.serial,professionSkill:true,mapId:map.id,jobId:job,itemId:item,skill,targetId:target===actor?'local-player':target?.id||null,
      point:target?{x:target.x,y:target.y}:{x:actor.x,y:actor.y},phase:'approach',elapsed:0,releaseIndex:0,origin:{x:actor.x,y:actor.y},facing:target?.x<actor.x?-1:target?.x>actor.x?1:facing};
    if(skill.targetMode==='GROUND'){const candidate=groundCandidate;if(candidate&&!candidate.dead&&motionWorld?.monsters.includes(candidate)&&Math.hypot(candidate.x-active.point.x,candidate.y-active.point.y)<=map.cellSize)active.targetId=candidate.id}
    skillDemoState.active=active;strawExercise.targetId=active.targetId==='local-player'?null:active.targetId;strawExercise.mapId=map.id;strawExercise.phase='skill';
    if(target&&!professionCastReach(skill,target)){
      // Explicit ground destinations stay fixed; entity casts follow the target until cast begins.
      const plan=AgoAttackGeometry.planApproach(map,actor,target,professionCastRule(skill),AgoGrid);
      if(!plan){cancelDemoSkill();professionCastNotice('找不到可達的技能施放位置。');return false}path=plan.path;walkGoal=plan.target;
      professionCastNotice('接近 '+skill.name+' 的施放位置；射程 '+skill.range+'。');
    }else if(!beginProfessionCast(active))return false;
    canvas.focus({preventScroll:true});return true;
  }finally{if(epoch===professionCastState.epoch)professionCastState.loading=false}
}
function beginProfessionCast(active){
  const s=active.skill,access=professionSkillAccess(s);if(!access.ok){cancelDemoSkill();professionCastNotice(access.reason);return false}
  if(s.hpCost>0&&(!Number.isFinite(characterResources.hp.current)||characterResources.hp.current<=s.hpCost)){cancelDemoSkill();professionCastNotice('此招需要已確認的角色HP，或目前HP不足。');return false}
  if(s.groupId===27&&!skillScenes.has(s.id)){
    // Preserve the user's calibrated single fire, five pulses and full body lock.
    active.professionSkill=false;active.skill={...skillDemoData.skills.find(row=>row.id===10471),spCost:s.spCost,ocpCost:s.ocpCost,sourceSkillId:s.id,rank:s.rank};
    active.action=professionCastBody(s)?.action;
    return beginDemoSkillCast(active,professionCastTarget(active)||{x:actor.x+facing,y:actor.y});
  }
  if(characterResources.sp.current<s.spCost||characterResources.ocp.current<s.ocpCost){cancelDemoSkill();professionCastNotice('魔力SP或OCP不足。');return false}
  characterResources.sp.current-=s.spCost;AgoResources.spendOcp(characterResources,s.ocpCost);if(s.hpCost>0)characterResources.hp.current-=s.hpCost;
  const reaction=AgoBuffRules.get(s);
  if(reaction?.trigger){
    // MAGIC.XML 無動作. Arm only. No target, cast pose, attack cue or HIT.
    skillDemoState.active=null;skillDemoState.armed=false;strawExercise.phase='idle';
    skillStatus.begin(s,0);skillStatus.activate(s);
    professionCastState.last={skillId:s.id,name:s.name,kind:'buff',started:true};
    professionCastNotice(s.name+' · 等待物理受擊 '+reaction.durationMs/1000+' 秒'+(inTestArena()?'。可按左上方「受擊測試」。':'。'));
    return true;
  }
  if(skillScenes.has(s.id))return skillScenes.start(active);
  const pose=professionCastBody(s),ticks=pose?.action.sequence?.reduce((sum,row)=>sum+row.ticks,0)||0;
  active.bodyMs=s.bodyMs>0?s.bodyMs:ticks*50;
  active.phase=s.prepareMs>0?'preparing':'casting';active.elapsed=0;active.origin={x:actor.x,y:actor.y};facing=active.facing;
  active.releaseTimes=(s.hitTimes?.length?s.hitTimes:s.releaseMs?.length?s.releaseMs:[Math.max(0,active.bodyMs)]).map(Number).filter(Number.isFinite).sort((a,b)=>a-b);
  active.bodyMs=Math.max(active.bodyMs,1);active.endMs=Math.max(active.bodyMs,...active.releaseTimes);
  skillDemoState.recovery=(s.prepareMs+active.bodyMs)/1000;
  skillStatus.begin(s,s.prepareMs+active.bodyMs);
  path=[];walkGoal=null;walking=false;setProfessionBody(active,active.phase==='preparing');
  professionCastState.last={skillId:s.id,name:s.name,kind:s.execution.kind,started:true};
  professionCastNotice(s.name+' Lv.'+s.rank+' · SP −'+s.spCost+'／OCP −'+s.ocpCost+(reaction?' · 生效後可在左上方查看剩餘時間。':s.execution.kind==='attack'?' · 先核對動作與HIT；傷害公式待還原。':s.execution.kind==='buff'||s.execution.kind==='special'?' · 原始施放特效預覽；伺服器狀態效果尚未套用。':s.execution.kind==='heal'?' · 治療基值已讀取，完整修正公式待還原。':''));
  return true;
}
function setProfessionBody(active,prepare){
  const pose=professionCastBody(active.skill,prepare);active.action=pose?.action||null;
  if(!pose){playerActionState.key=null;return}
  const duration=prepare?active.skill.prepareMs:active.bodyMs;
  active.rate=pose.action.sequence.reduce((sum,row)=>sum+row.ticks,0)/Math.max(.001,duration/1000);
  Object.assign(playerActionState,{key:pose.action.action,nativeAction:pose.action.nativeAction,time:0,queue:[],loop:false,hold:false,previewRate:null});
  if(!prepare)beginCombatAction(pose.action,'skill');
}
function startProfessionEffect(id,point,castId,owner='released'){
  const effect=professionVisualDefinition(id);if(!effect?.actions?.wait)return;
  professionCastState.effects.push({id:String(id),mapId:map.id,x:point.x,y:point.y,facing,time:0,rate:60,castId,owner});void requestProfessionArt(id);
}
function releaseProfessionHit(active){
  const s=active.skill,target=professionCastTarget(active),known=skillDemoData.skills.find(row=>row.id===s.id),effect=professionPreviewEffect(s);
  if(active.releaseIndex===0)skillStatus.activate(s);
  if(s.execution.kind==='movement'){
    if(AgoGrid.allowed(map,Math.floor(active.point.x/map.cellSize),Math.floor(active.point.y/map.cellSize))&&AgoGrid.sameComponent(map,actor,active.point)&&AgoGrid.clearSegment(map,actor,active.point)&&professionCastReach(s,active.point)){
      if(effect)startProfessionEffect(effect,actor,active.id);actor.x=active.point.x;actor.y=active.point.y;hasMoved=true;followActor();
    }return;
  }
  if(s.execution.kind==='heal'){
    // A recovered fixed base is not the full level/FAI heal formula.
    if(effect)startProfessionEffect(effect,target||actor,active.id);AgoResources.healingOcp(characterResources);return;
  }
  if(s.execution.kind!=='attack'){if(effect)startProfessionEffect(effect,s.targetMode==='ENTITY'&&target?target:s.targetMode==='GROUND'?active.point:actor,active.id);return}
  if(!target||target===actor){if(effect)startProfessionEffect(effect,active.point,active.id);return}
  if(known?.projectile){releaseBasicProjectile(target,{skillId:s.id,castId:active.id,art:known.projectile,effect:known.projectile==='coin'?'41071':known.projectile==='fireball'?'41040':null,
    deferStep:true,impactEffects:known.impactEffects,cellsPerSecond:known.projectile==='bow_arrow'?attackRules.projectileCellsPerSecond:36});return}
  if(s.native?.['射出型']==='是'){
    professionCastState.flights.push({mapId:map.id,targetId:target.id,x:actor.x,y:actor.y,time:0,facing:active.facing,effect,skillId:s.id,castId:active.id});return;
  }
  // Unknown scalar AoE does not become a guessed rectangle. Only the chosen
  // object is used for this contact preview; Cross Out uses its verified field.
  if(s.targetMode==='GROUND'&&Math.hypot(target.x-active.point.x,target.y-active.point.y)>map.cellSize)return;
  if(recordStrawContact(target,active.facing,{skillId:s.id})){
    if(known?.impactEffects?.length)beginSkillImpactEffects(known.impactEffects,target,active.facing);else if(effect)startProfessionEffect(effect,target,active.id);
  }
}
function stepProfessionTimeline(active,dt){
  active.elapsed+=dt;
  while(active.releaseIndex<active.releaseTimes.length&&active.elapsed*1000+1e-7>=active.releaseTimes[active.releaseIndex]){releaseProfessionHit(active);active.releaseIndex++}
}
function stepProfessionCast(active,dt){
  const target=professionCastTarget(active),s=active.skill;
  if(active.mapId!==map.id||active.jobId!==licenseState.currentJob||active.itemId!==equipment.mainhand||!professionSkillAccess(s,{ignoreRecovery:true}).ok){cancelDemoSkill();return}
  if(s.targetMode==='ENTITY'&&!target){cancelDemoSkill();return}
  if(active.phase==='approach'){
    const point=s.targetMode==='GROUND'?active.point:target||active.point;if(!professionCastReach(s,point)){if(!path.length){cancelDemoSkill();professionCastNotice('目標已移出可施放位置，請重新指定。')}return}
    if(!beginProfessionCast(active))return;
    if(active.scene||!active.professionSkill)return;
  }
  if(active.phase==='preparing'){
    active.elapsed+=dt;playerActionState.time=active.elapsed;if(active.elapsed*1000+1e-7<s.prepareMs)return;
    dt=active.elapsed-s.prepareMs/1000;active.elapsed=0;active.phase='casting';setProfessionBody(active,false);
  }
  stepProfessionTimeline(active,dt);playerActionState.time=Math.min(active.elapsed,active.bodyMs/1000);
  if(active.elapsed*1000+1e-7>=active.bodyMs){
    if(active.releaseIndex<active.releaseTimes.length)professionCastState.pending.push(active);
    skillDemoState.active=null;skillDemoState.armed=false;strawExercise.phase='idle';cancelPlayerAction({natural:true});
  }
}
function stepProfessionReleased(dt){
  for(const active of professionCastState.pending)if(active.mapId===map.id)stepProfessionTimeline(active,dt);
  professionCastState.pending=professionCastState.pending.filter(active=>active.mapId===map.id&&active.releaseIndex<active.releaseTimes.length);
  for(let i=professionCastState.flights.length-1;i>=0;i--){const p=professionCastState.flights[i],target=motionWorld?.monsters.find(m=>m.id===p.targetId&&!m.dead);
    p.time+=dt;if(p.mapId!==map.id||!target||p.time>10){professionCastState.flights.splice(i,1);continue}
    const dx=target.x-p.x,dy=target.y-p.y,d=Math.hypot(dx,dy),travel=map.cellSize*60*dt;
    if(d<=travel){if(recordStrawContact(target,p.facing,{skillId:p.skillId})&&p.effect)startProfessionEffect(p.effect,target,p.castId);professionCastState.flights.splice(i,1)}else{p.x+=dx/d*travel;p.y+=dy/d*travel}
  }
  for(const fx of professionCastState.effects)fx.time+=dt;
  professionCastState.effects=professionCastState.effects.filter(fx=>fx.mapId===map.id&&fx.time*fx.rate<(professionVisualDefinition(fx.id)?.actions.wait.totalTicks||0));
}
function drawProfessionVisual(id,p,time,rate=60){
  const effect=professionVisualDefinition(id),asset=professionVisualAsset(effect),im=effect&&professionCastState.art.get(effect.asset),action=effect?.actions.wait;if(!im||!asset||!action)return;
  const index=combatVisualFrame({action,time,rate}),frame=asset.frames[index];if(!frame?.hasPixels)return;
  ctx.save();ctx.translate(p.x,p.y);ctx.scale(-p.facing,1);if(effect.flags?.some(flag=>flag.includes('WHITELIGHT')))ctx.globalCompositeOperation='lighter';
  ctx.drawImage(im,frame.sx,frame.sy,frame.width,frame.height,-asset.origin_x,-asset.origin_y,frame.width,frame.height);ctx.restore();
}
function drawProfessionCasts(){
  if(!combatVisualState.enabled)return;for(const fx of professionCastState.effects)drawProfessionVisual(fx.id,fx,fx.time,fx.rate);
  for(const p of professionCastState.flights){const duration=(professionVisualDefinition(p.effect)?.actions.wait.totalTicks||1)/60;drawProfessionVisual(p.effect,p,p.time%duration)}
}
function handlePreparedProfessionPoint(point){
  const id=professionCastState.preparedId;if(id===null)return false;const s=professionCastSkill(id);if(!s)return false;
  if(s.targetMode==='GROUND'){
    if(!canQueueSlide(s)&&!professionCastTargetValid(s,point).ok){cancelProfessionPreparation();return false}
    void castProfessionSkill(id,point);return true;
  }
  if(s.targetMode==='SELF'){void castProfessionSkill(id,null);return true}
  if(professionFriendlyTarget(s)){
    if(Math.abs(point.x-actor.x)<55&&point.y<=actor.y+20&&point.y>=actor.y-150){void castProfessionSkill(id,actor);return true}
    cancelProfessionPreparation();return false;
  }
  const target=motionMonsterAt(point);if(target&&isTestCombatTarget(target)){void castProfessionSkill(id,target);return true}
  cancelProfessionPreparation();return false;
}

// The native license owns profession switching and the original skill list.
// Metadata helpers remain shared with casts and the fixed skill bar.
const professionPanelData=ROUTE_DATA.professionSkills||{};
const professionPanelState={ready:false,nativeMode:true,selectedJobId:null,busy:false,ranks:new Map(),message:'',nodes:{},cards:[]};
function professionPanelJobs(){return Array.isArray(professionPanelData.jobs)?professionPanelData.jobs:Object.values(professionPanelData.jobs||{})}
function professionPanelJob(id){return professionPanelJobs().find(job=>Number(job.id)===Number(id))||null}
function professionPanelCurrentId(){return Number(professionCurrentJob()?.id||licenseState.currentJob||1)}
function professionPanelSkill(id){return professionPanelData.skills?.[String(id)]||null}
function professionPanelGroups(jobId=professionPanelState.selectedJobId){const job=professionPanelJob(jobId);return (job?.groupIds||[]).map(id=>professionPanelData.groups?.[String(id)]).filter(g=>g&&![500,501].includes(g.id))}
function professionPanelLevels(group,jobId){return (group.levelsByJob?.[String(jobId)]||group.levelIds||[]).map(id=>typeof id==='object'?id:professionPanelSkill(id)).filter(Boolean).sort((a,b)=>a.rank-b.rank)}
function professionPanelRank(group,jobId=professionPanelState.selectedJobId){const levels=professionPanelLevels(group,jobId),stored=professionPanelState.ranks.get(jobId+':'+group.id)||0;return {levels,index:Math.max(0,Math.min(stored,levels.length-1))}}
function professionPanelLocked(){return professionPanelState.busy||!!busy||crossOutBodyLocked()}
function professionPanelAccess(skill){return skill?professionSkillAccess(skill):{ok:false,reason:'沒有這個技能'} }
function professionPanelTarget(){return selectedStraw()||practiceEnemy()}
function professionPanelFriendlySelection(skill){return skill.targetMode==='ENTITY'&&['heal','buff'].includes(skill.execution?.kind)}
function professionPanelPrimaryLabel(skill){return skill.targetMode==='SELF'?'施放':skill.targetMode==='ENTITY'&&!professionPanelFriendlySelection(skill)&&professionPanelTarget()?'施放':'選擇目標'}
function professionPanelUsage(skill){
  if(skill.passive)return '';
  const usage=professionSkillUsage(skill);
  const status=usage.learned?'已學':usage.learnedRank?'已學至 Lv.'+usage.learnedRank:'試用';
  if(usage.shared)return usage.learned?'已學 · 可跨職施放':usage.learnedRank?status+' · 已學等級可跨職施放':'可跨職試用';
  return status+' · '+(usage.restrictedTo.length?professionJobNames(usage.restrictedTo)+'限定':'無可用職業');
}
function professionPanelRequirements(skill,jobId){
  const source=(skill.learnJobs||[]).find(row=>Number(row.jobId)===Number(jobId));
  return ['JLv.'+(source?.jobLevel||1),skill.prerequisiteId?'前置 '+(professionPanelSkill(skill.prerequisiteId)?.name||skill.prerequisiteId):'',
    skill.equipment?.length?'武器 '+skill.equipment.join('／'):'',professionPanelUsage(skill)].filter(Boolean).join(' · ');
}
function refreshProfessionPanel(){if(!professionPanelState.ready)return;professionPanelState.selectedJobId=licenseUiState.skillJobId||licenseState.currentJob;if(licenseNodes.ready)renderNativeLicenseSkills()}
function closeProfessionPanel(){$('license-dialog')?.close();canvas.focus({preventScroll:true})}
function openProfessionPanel(jobId){return openNativeLicenseSkills(jobId)}
function selectProfessionPanelJob(id){if(!professionPanelJob(id)||professionPanelLocked())return false;openNativeJobPicker(id);return true}
async function switchProfessionPanelJob(){return switchNativeLicenseJob(professionPanelState.selectedJobId)}
async function equipProfessionPanelWeapon(family){return equipProfessionWeapon(family)}
async function assignProfessionPanelSkill(id){return assignSkillToHotbar(id)}
async function activateProfessionPanelSkill(id){return useNativeLicenseSkill(id)}
function adjustProfessionPanelRank(groupId,delta){return changeNativeLicenseRank(groupId,delta)}
function setupProfessionPanel(){if(professionPanelState.ready)return;professionPanelState.ready=true;professionPanelState.selectedJobId=licenseState.currentJob;professionPanelState.nodes.dialog=$('license-dialog');$('profession-open')?.addEventListener('click',()=>openNativeLicenseSkills());}

// One native ten-cell bar uses the fixed number keys 1 through 0;
// placing a skill here never grants a profession, a learned rank, or equipment.
const skillHotbarState={ready:false,pages:Array.from({length:14},()=>Array(10).fill(null)),rows:[0],
  bindings:[],pending:new Set(),message:'',nodes:{},slots:[],assigningId:null,drag:null};
const skillHotbarStorageKey='ago.skillHotbar.v1';
function skillHotbarDefaultBindings(){return Array.from({length:10},(_,index)=>({code:'Digit'+((index+1)%10),alt:false,shift:false}))}
function skillHotbarSkill(id){const rows=ROUTE_DATA.professionSkills?.skills||{};return Array.isArray(rows)?rows.find(row=>Number(row.id)===Number(id)):rows[String(id)]||null}
function skillHotbarBindable(skill){return !!skill&&!skill.passive&&skill.execution?.supported!==false}
function skillHotbarElement(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=String(text);return node}
function skillHotbarButton(text,handler,className=''){const node=skillHotbarElement('button',className,text);node.type='button';node.addEventListener('click',handler);return node}
function skillHotbarBindingLabel(binding){return binding?.code?.replace(/^Digit/,'')||''}
function skillHotbarSave(){
  try{localStorage.setItem(skillHotbarStorageKey,JSON.stringify({version:1,pages:skillHotbarState.pages,rows:skillHotbarState.rows}));return true}
  catch(_){return false} // Some file: origins deny storage. The current session still works.
}
function skillHotbarLoad(){
  const state=skillHotbarState;state.bindings=skillHotbarDefaultBindings();let saved;
  try{saved=JSON.parse(localStorage.getItem(skillHotbarStorageKey)||'null')}catch(_){return}
  if(!saved||saved.version!==1)return;
  if(Array.isArray(saved.pages))state.pages=Array.from({length:14},(_,page)=>Array.from({length:10},(_,cell)=>{
    const id=saved.pages[page]?.[cell],skill=skillHotbarSkill(id);
    // The optional scene pack enables Phantom Sword after storage is read.
    // Keep its slot, but still check availability on assignment and use.
    return skillHotbarBindable(skill)||(skill?.groupId===24&&!skill.passive)?Number(skill.id):null;
  }));
  // Migrate the first visible page, but never restore custom key bindings.
  const page=saved.rows?.[0];if(Number.isInteger(page)&&page>=0&&page<14)state.rows=[page];
}

function skillHotbarCell(index){if(!Number.isInteger(index)||index<0||index>=10)return null;return {row:0,cell:index,page:skillHotbarState.rows[0]}}
function skillHotbarSlotSkill(index){const cell=skillHotbarCell(index);return cell?skillHotbarSkill(skillHotbarState.pages[cell.page][cell.cell]):null}
function skillHotbarAccess(skill){
  if(!skillHotbarBindable(skill))return {ok:false,reason:skill?.passive?'被動技能無法施放。':'這個技能尚未提供施放。'};
  if(typeof professionSkillAccess!=='function')return {ok:false,reason:'職業技能控制器尚未準備完成。'};
  const result=professionSkillAccess(skill);return typeof result==='boolean'?{ok:result,reason:result?'':'目前職業或武器不符合。'}:result||{ok:false,reason:'目前無法施放。'};
}
function skillHotbarSetMessage(message,announce=false){skillHotbarState.message=String(message||'');if(skillHotbarState.nodes.status)skillHotbarState.nodes.status.textContent=skillHotbarState.message;if(announce&&typeof say==='function')say(skillHotbarState.message)}
function skillHotbarEditingTarget(target){
  for(let node=target;node;node=node.parentElement){const tag=String(node.tagName||node.tag||'').toLowerCase();if(['input','select','textarea'].includes(tag)||node.isContentEditable||node.contentEditable==='true')return true}
  return false;
}
function skillHotbarModalOpen(){
  if(skillHotbarState.nodes.assignDialog?.open)return true;
  if(typeof professionPanelState!=='undefined'&&professionPanelState.nodes?.dialog?.open&&professionPanelState.nodes.dialog.dataset?.nativeNonmodal!=='true')return true;
  try{const rows=document.querySelectorAll?Array.from(document.querySelectorAll('dialog[open]')):[document.querySelector?.('dialog[open]')].filter(Boolean);return rows.some(node=>node.open&&node.dataset?.nativeNonmodal!=='true')}catch(_){return false}
}
function skillHotbarBlocked(){return !!(typeof busy!=='undefined'&&busy)||!!(typeof crossOutBodyLocked==='function'&&crossOutBodyLocked())}
function skillHotbarChangePage(row,direction){
  if(row!==0||!direction)return false;
  const state=skillHotbarState;state.rows[0]=(state.rows[0]+(direction<0?-1:1)+14)%14;
  skillHotbarSave();refreshSkillHotbar();return true;
}
function assignSkillToHotbar(skillId,slotIndex){
  const state=skillHotbarState,skill=skillHotbarSkill(skillId);
  if(!skillHotbarBindable(skill)){skillHotbarSetMessage(skill?.passive?'被動技能不放入施放快捷列。':'此技能尚未提供施放。',true);return false}
  if(!state.ready&&!setupSkillHotbar())return false;
  if(slotIndex===undefined||slotIndex===null){
    const existing=Array.from({length:10},(_,index)=>index).find(index=>Number(skillHotbarSlotSkill(index)?.id)===Number(skill.id));
    if(existing!==undefined){skillHotbarSetMessage(skill.name+' 已在目前快捷列。');return true}
    slotIndex=Array.from({length:10},(_,index)=>index).find(index=>!skillHotbarSlotSkill(index));
    if(slotIndex===undefined){skillHotbarOpenAssignment(skill.id);return false}
  }
  const cell=skillHotbarCell(slotIndex);if(!cell){skillHotbarSetMessage('快捷格編號必須是 0–9。');return false}
  state.pages[cell.page][cell.cell]=Number(skill.id);skillHotbarSave();refreshSkillHotbar();
  skillHotbarSetMessage('已放入 '+skill.name+' · '+skillHotbarBindingLabel(state.bindings[slotIndex]));return true;
}
function removeSkillFromHotbar(index){
  const cell=skillHotbarCell(index),skill=skillHotbarSlotSkill(index);if(!cell||!skill)return false;
  skillHotbarState.pages[cell.page][cell.cell]=null;
  if(typeof professionCastState!=='undefined'&&professionCastState.preparedId===skill.id&&typeof cancelProfessionPreparation==='function')cancelProfessionPreparation();
  skillHotbarSave();refreshSkillHotbar();skillHotbarSetMessage('已從快捷列移除 '+skill.name+'。');return true;
}
function dropSkillOnHotbar(event,index){
  event.preventDefault();event.stopPropagation?.();const state=skillHotbarState;
  const id=Number(event.dataTransfer?.getData('application/x-ago-skill')||event.dataTransfer?.getData('text/ago-skill')||state.drag?.id);
  if(!skillHotbarBindable(skillHotbarSkill(id))||!assignSkillToHotbar(id,index))return false;
  const source=state.drag,target=skillHotbarCell(index);
  if(source&&(source.page!==target.page||source.cell!==target.cell))state.pages[source.page][source.cell]=null;
  if(source)source.accepted=true;skillHotbarSave();refreshSkillHotbar();return true;
}
function skillHotbarOpenAssignment(skillId){
  const state=skillHotbarState,n=state.nodes,skill=skillHotbarSkill(skillId);if(!skill||!n.assignDialog)return false;
  state.assigningId=Number(skill.id);n.assignTitle.textContent='選擇要替換的快捷格 · '+skill.name;n.assignChoices.replaceChildren();
  for(let index=0;index<10;index++){
    const current=skillHotbarSlotSkill(index),button=skillHotbarButton(String((index+1)%10)+' '+(current?.name||'空白'),()=>{
      if(assignSkillToHotbar(state.assigningId,index)){n.assignDialog.close();state.assigningId=null}
    });button.title='替換這格，不更動其他頁。';n.assignChoices.append(button);
  }
  skillHotbarSetMessage('目前快捷列已滿，請選擇要替換的格子。');n.assignDialog.showModal();return true;
}
async function activateHotbarSlot(index){
  const state=skillHotbarState,skill=skillHotbarSlotSkill(index);if(!skill)return false;
  if(skillHotbarModalOpen()){return false}
  if(skillHotbarBlocked()){skillHotbarSetMessage('目前動作尚未結束，暫時不能施放。',true);return false}
  if(state.pending.has(index))return false;
  const access=skillHotbarAccess(skill);if(!access.ok){skillHotbarSetMessage(access.reason||'目前職業或武器不符合。',true);return false}
  state.pending.add(index);refreshSkillHotbar();
  try{
    const mode=access.targetMode||skill.targetMode,friendly=['heal','buff'].includes(skill.execution?.kind);let accepted;
    if(mode==='SELF')accepted=typeof castProfessionSkill==='function'&&await castProfessionSkill(skill.id,null);
    else{
      const target=mode==='ENTITY'&&!friendly?((typeof selectedStraw==='function'?selectedStraw():null)||(typeof practiceEnemy==='function'?practiceEnemy():null)):null;
      if(target)accepted=typeof castProfessionSkill==='function'&&await castProfessionSkill(skill.id,target);
      else if(access.canPrepare===false){skillHotbarSetMessage(access.reason||'此技能目前沒有可用目標。',true);return false}
      else accepted=typeof prepareProfessionSkill==='function'&&await prepareProfessionSkill(skill.id);
    }
    if(accepted){skillHotbarSetMessage(skill.name+(mode==='SELF'?' 已施放。':'：已送出施放操作。'));if(typeof canvas!=='undefined')canvas.focus?.({preventScroll:true})}
    else skillHotbarSetMessage(access.reason||'未能施放；請確認目標、資源或技能後置時間。');
    return !!accepted;
  }catch(error){skillHotbarSetMessage('技能操作未完成：'+(error?.message||'請再試一次'),true);return false}
  finally{state.pending.delete(index);refreshSkillHotbar()}
}
function handleSkillHotkey(event){
  const state=skillHotbarState;
  if(!state.ready||event.defaultPrevented||skillHotbarEditingTarget(event.target)||skillHotbarModalOpen()||event.altKey||event.shiftKey||event.ctrlKey||event.metaKey)return false;
  const code=event.code||(/^[0-9]$/.test(event.key||'')?'Digit'+event.key:'');
  if(!/^Digit[0-9]$/.test(code))return false;
  const index=(Number(code.slice(5))+9)%10;event.preventDefault();if(event.repeat)return true;
  if(!skillHotbarSlotSkill(index)){skillHotbarSetMessage('這個快捷格還沒有技能。');return true}
  void activateHotbarSlot(index);return true;
}
function refreshSkillHotbar(){
  const state=skillHotbarState;if(!state.ready)return;
  const n=state.nodes,pageLabel='頁 '+(state.rows[0]+1)+'/14';
  if(n.pageLabels[0].textContent!==pageLabel)n.pageLabels[0].textContent=pageLabel;
  for(let index=0;index<10;index++){
    const slot=state.slots[index],skill=skillHotbarSlotSkill(index),binding=state.bindings[index],access=skill?skillHotbarAccess(skill):null;
    const keyLabel=skillHotbarBindingLabel(binding),icon=typeof skill?.icon==='string'?skill.icon:skill?.icon?.image;
    if(slot.key.textContent!==keyLabel)slot.key.textContent=keyLabel;
    const cd=skill?skillStatus.cooldownSeconds(skill):0;
    if(slot.seconds!==cd){
      slot.seconds=cd;slot.timer.hidden=!cd;slot.timer.textContent=cd?String(cd):'';
    }
    const signature=JSON.stringify([skill?.id,icon,skill?.rank,skill?.name]);
    if(signature!==slot.contentSignature){
      slot.contentSignature=signature;slot.content.replaceChildren();
      if(skill){
        if(icon){const img=skillHotbarElement('img');img.src=icon;img.alt='';img.draggable=false;slot.content.append(img)}
        else slot.content.append(skillHotbarElement('span','skill-hotbar-abbr',skill.name.replace(/LV\d+/i,'').slice(0,2)));
        const rank=skillHotbarElement('small','skill-hotbar-rank',skill.rank||'');slot.content.append(rank);
      }
    }
    const applied=!!skillStatus.get(skill?.groupId);
    const queueable=skill&&canQueueSlide(skill);
    const availability=JSON.stringify([skill?.id,access?.ok,access?.reason,keyLabel,state.pending.has(index),applied,queueable]);
    if(availability!==slot.availabilitySignature){
      slot.availabilitySignature=availability;
      slot.button.dataset.applied=String(applied);
      slot.button.dataset.skillId=skill?String(skill.id):'';slot.button.dataset.unavailable=String(!!skill&&!access?.ok);
      slot.button.disabled=state.pending.has(index);slot.button.setAttribute('aria-label',(skill?.name||'空白快捷格')+'，'+keyLabel);
      const ready=queueable?'可預選下一個落點':applied?'可重施，會再消耗資源並刷新時間':'可施放';
      slot.button.title=(skill?skill.name+' · '+(access?.ok?ready:access?.reason||'目前無法施放'):'空白快捷格')+'\n'+keyLabel+(skill?' · 右鍵或拖出移除':'');slot.button.draggable=!!skill;
    }
  }
  if(n.status.textContent!==state.message)n.status.textContent=state.message;
}
function setupSkillHotbar(){
  const state=skillHotbarState;if(state.ready)return true;const host=document.getElementById('skill-hotbar');if(!host)return false;
  skillHotbarLoad();
  const style=skillHotbarElement('style');style.textContent=`
#active-buffs{position:absolute;left:12px;z-index:8;display:flex;gap:4px;align-items:center;flex-wrap:wrap;max-width:min(278px,70%);pointer-events:none}
#active-buffs .effect-badge{position:relative;width:35px;height:35px;border-radius:4px;box-sizing:content-box;border:1px solid #f7d899;background:#161922;box-shadow:0 1px 3px #0009;pointer-events:auto;cursor:help}
.effect-badge img{width:35px;height:35px;display:block;image-rendering:pixelated;border-radius:3px}
.effect-badge b{position:absolute;bottom:0;right:0;background:#140f0dd9;padding:0 3px;border-radius:3px;font:700 11px/14px Arial;color:#fff4d2}
.effect-badge[data-inactive=true] img{filter:grayscale(1);opacity:.55}
.effect-badge .effect-detail{display:none;position:absolute;top:41px;left:0;width:min(226px,48vw);padding:9px 11px;border:1px solid #a5895a;border-radius:6px;background:#171310f5;box-shadow:0 3px 10px #0006;color:#fff1cd;white-space:pre-line;pointer-events:none;font:13px/1.6 "Microsoft JhengHei",sans-serif}
.effect-badge:is(:hover,:focus-visible){z-index:2;outline:2px solid #ffeabe}
.effect-badge:is(:hover,:focus-visible) .effect-detail{display:block}
#test-incoming{order:1;pointer-events:auto;padding:5px 8px;border:1px solid #d2ab6c;background:#2d211aed;border-radius:4px;font:700 12px/18px "Microsoft JhengHei",sans-serif;color:#ffe6a2}
#test-incoming:hover{background:#503925}
.skill-hotbar-timer:not([hidden]){position:absolute;inset:0;display:grid;place-items:center;pointer-events:none;background:#15131988;color:white;text-shadow:1px 1px 2px black;font:700 18px/1 Arial}
.skill-hotbar-cell[data-applied=true]::after{content:"";position:absolute;inset:0;border:2px solid #96efc3;pointer-events:none;border-radius:2px}
#skill-hotbar{max-width:100%;margin:10px 0;color:#e9eeee;font:13px/1.4 "Microsoft JhengHei",sans-serif;overflow-x:auto}
.skill-hotbar-head{display:flex;align-items:center;gap:12px;margin-bottom:6px}.skill-hotbar-head strong{font-size:14px}.skill-hotbar-head button{padding:5px 9px}
.skill-hotbar-row{display:flex;align-items:flex-end;gap:9px;margin:7px 0}.skill-hotbar-frame{width:427px;height:67px;flex:none;position:relative;background-size:427px 49px;background-repeat:no-repeat;background-position:left bottom;image-rendering:pixelated}
.skill-hotbar-cell{position:absolute;top:25px;width:35px;height:35px;padding:0;border:0;background:transparent;border-radius:3px;color:#f3e2b8;cursor:pointer}
.skill-hotbar-cell:hover,.skill-hotbar-cell:focus-visible{outline:2px solid #d3f5c0;outline-offset:1px}.skill-hotbar-cell[data-unavailable="true"] .skill-hotbar-content{filter:grayscale(1);opacity:.48}
.skill-hotbar-key{position:absolute;bottom:38px;left:50%;transform:translateX(-50%);font:10px/15px sans-serif;color:#f4e7bd;white-space:nowrap;pointer-events:none;text-shadow:0 1px 2px #000}
.skill-hotbar-content{width:35px;height:35px;position:relative;display:grid;place-items:center}.skill-hotbar-content img{max-width:35px;max-height:35px;object-fit:contain;image-rendering:pixelated;pointer-events:none}.skill-hotbar-abbr{font-size:12px;font-weight:bold}.skill-hotbar-rank{position:absolute;bottom:0;right:1px;color:white;text-shadow:0 1px 2px #000}
.skill-hotbar-pages{display:grid;grid-template-columns:24px 58px 24px;gap:3px;align-items:center;height:49px}.skill-hotbar-pages span{text-align:center;font-size:11px}.skill-hotbar-pages button{padding:2px;min-height:29px}.skill-hotbar-status{margin:5px 0;min-height:18px;color:#b8cdd0;font-size:12px}
.skill-hotbar-dialog{max-width:650px;width:min(650px,calc(100vw - 40px));padding:22px;background:#1b303b;color:#edf4f4;border:1px solid #567481;border-radius:12px}.skill-hotbar-dialog::backdrop{background:#061017aa}.skill-hotbar-dialog h3{margin:0 0 12px;font-size:17px}.skill-hotbar-dialog p{margin:10px 0}.skill-hotbar-dialog button{padding:8px 12px}.skill-hotbar-dialog-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:15px}.skill-hotbar-assign{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.skill-hotbar-assign button{font-size:12px;min-height:52px;overflow-wrap:anywhere}
`;
  host.append(style);const head=skillHotbarElement('div','skill-hotbar-head'),title=skillHotbarElement('strong','','技能快捷列');
  head.append(title);host.append(head);
  const native=ROUTE_DATA.nativeUi?.shortcuts||{},frame=typeof native.image==='string'?native.image:'starter_research/native_ui/icon_203.png',pageLabels=[];
  for(let row=0;row<1;row++){
    const line=skillHotbarElement('div','skill-hotbar-row'),bar=skillHotbarElement('div','skill-hotbar-frame');bar.style.backgroundImage='url("'+frame.replace(/"/g,'%22')+'")';
    for(let cell=0;cell<10;cell++){
      const index=row*10+cell,button=skillHotbarButton('',()=>void activateHotbarSlot(index),'skill-hotbar-cell');
      button.style.left=(7+cell*42)+'px';const key=skillHotbarElement('span','skill-hotbar-key'),content=skillHotbarElement('span','skill-hotbar-content');button.append(key,content);
      button.addEventListener('contextmenu',event=>{event.preventDefault();event.stopPropagation?.();removeSkillFromHotbar(index)});
      button.addEventListener('dragstart',event=>{const skill=skillHotbarSlotSkill(index),at=skillHotbarCell(index);if(!skill){event.preventDefault();return}state.drag={...at,id:skill.id,accepted:false};event.dataTransfer?.setData('application/x-ago-skill',String(skill.id));if(event.dataTransfer)event.dataTransfer.effectAllowed='move'});
      button.addEventListener('dragover',event=>event.preventDefault());button.addEventListener('drop',event=>dropSkillOnHotbar(event,index));
      button.addEventListener('dragend',event=>{const source=state.drag;if(source&&!source.accepted&&(!event.dataTransfer||event.dataTransfer.dropEffect==='none')){state.pages[source.page][source.cell]=null;if(typeof professionCastState!=='undefined'&&professionCastState.preparedId===source.id)cancelProfessionPreparation();skillHotbarSave();refreshSkillHotbar();skillHotbarSetMessage('已移除快捷技能。')}state.drag=null});
      const timer=skillHotbarElement('span','skill-hotbar-timer');timer.hidden=true;
      button.append(timer);bar.append(button);state.slots.push({button,key,content,timer});
    }
    const controls=skillHotbarElement('div','skill-hotbar-pages'),previous=skillHotbarButton('‹',()=>skillHotbarChangePage(row,-1)),label=skillHotbarElement('span'),next=skillHotbarButton('›',()=>skillHotbarChangePage(row,1));
    previous.setAttribute('aria-label','第'+(row+1)+'列上一頁');next.setAttribute('aria-label','第'+(row+1)+'列下一頁');controls.append(previous,label,next);pageLabels.push(label);line.append(bar,controls);host.append(line);
  }
  const status=skillHotbarElement('p','skill-hotbar-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');host.append(status);
  const assignDialog=skillHotbarElement('dialog','skill-hotbar-dialog'),assignTitle=skillHotbarElement('h3'),assignChoices=skillHotbarElement('div','skill-hotbar-assign'),assignClose=skillHotbarButton('取消',()=>{assignDialog.close();state.assigningId=null});assignDialog.append(assignTitle,assignChoices,assignClose);
  document.body.append(assignDialog);Object.assign(state.nodes,{host,pageLabels,status,assignDialog,assignTitle,assignChoices});
  state.ready=true;state.message='從職業技能面板放入技能；點格子或按固定1～0施放。';refreshSkillHotbar();return true;
}

// Native ITEM/EQUIP frames and coordinates from LogWnd.xml. The full-item
// index is explicitly a local testing shelf; it is not a recovered account.
const nativeInventoryUiState={ready:false,bagOpen:false,equipmentOpen:false,catalogOpen:false,page:0,catalogPage:0,
  category:'all',catalogCategory:'all',query:'',selectedId:null,catalogSelectedId:null,z:80,drag:null,nodes:{},slots:[],catalogSlots:[],equipmentSlots:new Map(),
  filteredRows:{},renderedPages:{},ownedWeight:null,weightLimit:undefined,paperdollPose:null,catalogLoad:null};
const NATIVE_BAG_RECT={width:232,height:279,slots:Array.from({length:25},(_,i)=>({x:8+(i%5)*39,y:37+Math.floor(i/5)*40,width:37,height:37}))};
const NATIVE_EMPTY_CATALOG=[];
function nativeInventoryElement(tag,className,text){const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=String(text);return n}
function nativeInventoryButton(label,handler,className=''){const n=nativeInventoryElement('button',className,label);n.type='button';n.addEventListener('click',handler);return n}
function nativeInventoryIcon(id,state='normal'){
  const icon=ROUTE_DATA.nativeInterface?.icons?.[String(id)],entry=icon?.states?.[state]||icon?.[state]||icon?.states?.normal||icon?.normal;
  const src=typeof entry==='string'?entry:entry?.image||icon?.image;if(src&&src!=='normal')return src;
  return ({3031:'starter_research/native_ui/icon_3031.png',2011:'starter_research/native_ui/icon_2011.png'})[id]||null;
}
function nativeInventoryIconSize(id){const icon=ROUTE_DATA.nativeInterface?.icons?.[String(id)],state=icon?.states?.normal||icon?.normal;return state&&typeof state==='object'?{width:state.width,height:state.height}:{width:id===3031?230:242,height:279}}
function nativeInventorySetArt(button,id,label){
  button.dataset.nativeIcon=String(id);button.title=label;button.setAttribute('aria-label',label);
  const set=state=>{const image=nativeInventoryIcon(id,state);if(image){button.style.backgroundImage='url("'+image.replace(/"/g,'%22')+'")';button.textContent=''}else button.textContent=label};
  set('normal');button.addEventListener('pointerenter',()=>set('focus'));button.addEventListener('pointerleave',()=>set('normal'));
  button.addEventListener('pointerdown',()=>set('down'));button.addEventListener('pointerup',()=>set('focus'));
}
function nativeInventoryPlace(node,{x,y,width,height}){Object.assign(node.style,{position:'absolute',left:x+'px',top:y+'px',width:width+'px',height:height+'px'})}
function nativeInventoryLocked(){return !!(typeof busy!=='undefined'&&busy)||!!(typeof crossOutBodyLocked==='function'&&crossOutBodyLocked())}
function nativeInventoryStop(){if(nativeInventoryLocked())return false;if(typeof cancelStrawAttack==='function')cancelStrawAttack();if(typeof cancelPlayerAction==='function')cancelPlayerAction();if(typeof cancelNpcInteraction==='function')cancelNpcInteraction();if(typeof keys!=='undefined')keys.clear();if(typeof path!=='undefined')path=[];if(typeof walkGoal!=='undefined')walkGoal=null;if(typeof walking!=='undefined')walking=false;return true}
function nativeInventoryItems(){return arenaData?.catalog||[]}
function nativeInventoryCatalogAvailable(){return typeof arenaCatalogAvailable!=='function'||arenaCatalogAvailable()}
function nativeInventoryItem(id){return typeof arenaItem==='function'?arenaItem(id):nativeInventoryItems().find(item=>Number(item.id)===Number(id))||null}
function nativeInventoryInCategory(item,category){
  if(category==='all')return true;if(category==='equip')return !!item.slot||['衣服','盾','鞋子','飾品'].includes(item.category);
  if(category==='use')return !item.slot&&['一般','卷軸','紅包','禮物','計時道具','寵物','寶石','強化道具'].includes(item.category);
  if(category==='mall')return /商城|計時|折扣/.test(item.category);return !nativeInventoryInCategory(item,'equip')&&!nativeInventoryInCategory(item,'use');
}
function nativeInventoryRows(catalog=false){
  const state=nativeInventoryUiState,category=catalog?state.catalogCategory:state.category,q=catalog?state.query.trim().toLocaleLowerCase():'';
  const kind=catalog?'catalog':'bag',items=catalog&&!nativeInventoryCatalogAvailable()?NATIVE_EMPTY_CATALOG:nativeInventoryItems();
  const revision=catalog?null:testBag.revision,cached=state.filteredRows[kind];
  if(revision!==undefined&&cached?.items===items&&cached.category===category&&cached.query===q&&cached.revision===revision)return cached.rows;
  const rows=items.filter(item=>(catalog||(testBag.get(item.id)||0)>0)&&nativeInventoryInCategory(item,category)&&(!q||[item.name,item.id,item.category].some(value=>String(value).toLocaleLowerCase().includes(q))));
  state.filteredRows[kind]={items,category,query:q,revision,rows};
  return rows;
}
function nativeInventoryOwnedWeight(){
  const state=nativeInventoryUiState,revision=testBag.revision,items=nativeInventoryItems(),cached=state.ownedWeight;
  if(revision!==undefined&&cached?.revision===revision&&cached.items===items)return cached.total;
  let total=0;
  for(const [id,count]of testBag){const weight=Number(nativeInventoryItem(id)?.nativeAttributes?.['重量']);if(Number.isFinite(weight))total+=weight*count}
  state.ownedWeight={items,revision,total};
  return total;
}
function updateNativeInventoryWeightLimit(limit){nativeInventoryUiState.weightLimit=limit}
function nativeInventoryWeightLimit(){
  if(nativeInventoryUiState.weightLimit!==undefined)return nativeInventoryUiState.weightLimit;
  try{return licenseStatSnapshot().mapped.weight.final}catch(_){return null}
}
function nativeInventoryMessage(message){nativeInventoryUiState.nodes.notice.textContent=message;if(typeof say==='function')say(message)}
function nativeInventoryItemDescription(item){
  if(!item)return '';
  const lines=[item.name+'  #'+item.id,item.category+' · Lv.'+(item.levelRequirement||1)+' · 持有 '+(testBag.get(item.id)||0)];
  if(typeof weaponAttackReferenceText==='function'){const attack=weaponAttackReferenceText(item);if(attack)lines.push(attack)}
  for(const [key,value]of Object.entries(item.nativeAttributes||{}))if(!['平均攻擊','攻擊變數','等級限制'].includes(key))lines.push(key+' '+value);
  if(item.description)lines.push(item.description.replace(/\\n/g,'\n').replace(/\/c#[0-9a-f]{6}|\/c\*/gi,''));return lines.join('\n');
}
function nativeInventorySelect(id,catalog=false){
  const item=nativeInventoryItem(id);if(!item)return false;const state=nativeInventoryUiState;
  if(catalog)state.catalogSelectedId=item.id;else state.selectedId=item.id;
  const detail=catalog?state.nodes.catalogDetail:state.nodes.bagDetail;detail.textContent=nativeInventoryItemDescription(item);detail.hidden=false;nativeInventoryPositionTooltip(state.nodes[catalog?'catalog':'bag'],detail);refreshNativeInventoryUI();return true;
}
function nativeInventoryPositionTooltip(panel,detail){
  if(!panel||!detail||detail.hidden)return;
  const world=canvas.getBoundingClientRect(),rect=panel.getBoundingClientRect(),minimum=Math.max(0,world.left),maximum=Math.min(Number(window.innerWidth)||world.left+world.width,world.left+world.width)-4;
  const width=Math.min(224,Math.max(120,maximum-minimum)),panelWidth=parseFloat(panel.style.width)||232,gap=6,right=rect.left+panelWidth+gap;
  const left=right+width<=maximum?right:rect.left-gap-width>=minimum?rect.left-gap-width:Math.max(minimum,maximum-width);
  detail.style.width=width+'px';detail.style.left=(left-rect.left)+'px';
}
function nativeInventoryTooltip(id,catalog=false,show=true){const node=nativeInventoryUiState.nodes[catalog?'catalogDetail':'bagDetail'];if(!node)return;node.hidden=!show;if(show){node.textContent=nativeInventoryItemDescription(nativeInventoryItem(id));nativeInventoryPositionTooltip(nativeInventoryUiState.nodes[catalog?'catalog':'bag'],node)}}
function validPreviewShield(item,main=professionHeldItem()){
  if(!item||item.slot!=='offhand'||item.category!=='盾'||!testBag.get(item.id))return false;
  if(!item.allowedJobs?.includes(licenseState.currentJob)||!inTestArena()&&item.levelRequirement>licenseState.level)return false;
  return !main||!['W03','W04','W14','W16','W19'].includes(professionItemFamily(main));
}
function nativeInventoryCanEquip(item){
  if(!item)return {ok:false,reason:'請先選擇物品。'};
  if(!(testBag.get(item.id)>0))return {ok:false,reason:'背包沒有這件物品。'};
  if(item.slot==='offhand'&&item.category==='盾')return validPreviewShield(item)?{ok:true}:{ok:false,reason:'請確認職業、等級，並先卸下雙手武器。'};
  if(item.slot==='mainhand')return weaponEligibility(item.id);
  if(item.slot==='accessory'&&ROUTE_DATA.items.equipment.accessoryItemIds.includes(item.id))return {ok:true};
  return {ok:false,reason:'此物品的裝備／使用效果尚未接入；原始說明可查看。'};
}
async function nativeInventoryEquip(id=nativeInventoryUiState.selectedId,preferredSlot=null){
  if(nativeInventoryLocked())return false;const item=nativeInventoryItem(id),check=nativeInventoryCanEquip(item);
  if(!check.ok){nativeInventoryMessage(check.reason);return false}
  let accepted;
  if(item.slot==='offhand'&&item.category==='盾'){
    nativeInventoryStop();registerArenaItem(item.id);equipment.offhand=item.id;accepted=true;refreshEquipmentDisplay();
  }else if(item.slot==='accessory'&&['accessory1','accessory2'].includes(preferredSlot)){
    equipment[preferredSlot]=item.id;const picker=$('equip-'+preferredSlot);if(picker)picker.value=String(item.id);accepted=updateEquipment();
  }else accepted=equipFromTestBag(item.id);
  if(!accepted){nativeInventoryMessage($('arena-notice')?.textContent||'無法裝備。');return false}
  if(item.slot==='mainhand')await loadPlayerWeapon(item.id);
  nativeInventoryMessage('已裝備 '+item.name+'。');refreshNativeInventoryUI();if(typeof refreshSkillHotbar==='function')refreshSkillHotbar();return true;
}
async function nativeInventoryUnequip(slot){
  if(nativeInventoryLocked()||!equipment[slot])return false;
  if(!['mainhand','offhand','accessory1','accessory2'].includes(slot)){nativeInventoryMessage('此槽尚未接入裝卸。');return false}
  if(slot==='offhand')nativeInventoryStop();
  equipment[slot]=0;const picker=typeof $==='function'?$('equip-'+slot):null;if(picker)picker.value='0';
  if(slot==='mainhand')await loadPlayerWeapon(0);refreshEquipmentDisplay();nativeInventoryMessage('已卸下裝備。');refreshNativeInventoryUI();if(typeof refreshSkillHotbar==='function')refreshSkillHotbar();return true;
}
function nativeInventoryRedeem(id=nativeInventoryUiState.catalogSelectedId,all=false){
  if(nativeInventoryLocked()||(all&&!nativeInventoryCatalogAvailable()))return false;
  if(all){for(const item of nativeInventoryItems()){testBag.set(item.id,Math.max(1,testBag.get(item.id)||0))}nativeInventoryMessage('已將全部 '+nativeInventoryItems().length+' 種本機試用品各一份放入背包。')}
  else{const item=nativeInventoryItem(id);if(!item)return false;testBag.set(item.id,Math.min(9999,(testBag.get(item.id)||0)+1));registerArenaItem(item.id);nativeInventoryMessage('已領取 '+item.name+' ×1。')}
  if(typeof refreshMainhandPicker==='function')refreshMainhandPicker();refreshNativeInventoryUI();return true;
}
function nativeInventoryPanel(kind,frame,width,height){
  const panel=nativeInventoryElement('section','native-inventory-window');panel.hidden=true;panel.dataset.nativeWindow=kind==='equipment'?'1351':'1301';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','false');panel.setAttribute('aria-label',kind==='equipment'?'裝備':kind==='catalog'?'全部道具・本機試用品':'背包');
  const viewport=typeof canvas!=='undefined'?canvas.getBoundingClientRect():{left:0,top:0,width:1024,height:768},nativeX=kind==='equipment'?490:kind==='catalog'?710:450,nativeY=kind==='equipment'?20:50;
  Object.assign(panel.style,{width:width+'px',height:height+'px',left:(viewport.left+Math.max(0,Math.min(nativeX,viewport.width-width-8)))+'px',top:(viewport.top+nativeY)+'px'});
  const background=nativeInventoryElement('img','native-inventory-background'),size=nativeInventoryIconSize(frame);background.src=nativeInventoryIcon(frame);background.alt='';background.draggable=false;background.style.width=size.width+'px';background.style.height=size.height+'px';panel.append(background);
  const title=nativeInventoryElement('div','native-inventory-drag');nativeInventoryPlace(title,{x:39,y:0,width:width-69,height:31});title.setAttribute('aria-label','拖曳'+(kind==='equipment'?'裝備':'背包')+'視窗');
  title.addEventListener('pointerdown',event=>{if(event.button!==undefined&&event.button!==0)return;event.preventDefault();panel.style.zIndex=String(++nativeInventoryUiState.z);const rect=panel.getBoundingClientRect();nativeInventoryUiState.drag={kind,panel,x:event.clientX,y:event.clientY,left:rect.left,top:rect.top};title.setPointerCapture?.(event.pointerId)});panel.append(title);
  panel.addEventListener('pointerdown',event=>{event.stopPropagation?.();panel.style.zIndex=String(++nativeInventoryUiState.z)});
  const close=nativeInventoryButton('',()=>{panel.hidden=true;nativeInventoryUiState[kind==='equipment'?'equipmentOpen':kind==='catalog'?'catalogOpen':'bagOpen']=false;canvas.focus?.({preventScroll:true})},'native-inventory-control');
  nativeInventoryPlace(close,{x:kind==='equipment'?220:209,y:16,width:15,height:15});nativeInventorySetArt(close,1368,'關閉');panel.append(close);document.body.append(panel);return panel;
}
function nativeInventoryBuildBag(catalog=false){
  const state=nativeInventoryUiState,kind=catalog?'catalog':'bag',panel=nativeInventoryPanel(kind,3031,232,279),slots=catalog?state.catalogSlots:state.slots;
  for(const [index,rect]of NATIVE_BAG_RECT.slots.entries()){
    const button=nativeInventoryButton('',()=>{const id=button.dataset.itemId;if(id)nativeInventorySelect(Number(id),catalog)},'native-inventory-slot');nativeInventoryPlace(button,rect);button.dataset.nativeWindow=String(1321+index);
    button.addEventListener('dblclick',()=>{const id=Number(button.dataset.itemId);if(!id)return;catalog?nativeInventoryRedeem(id):void nativeInventoryEquip(id)});
    button.addEventListener('contextmenu',event=>{event.preventDefault();const id=Number(button.dataset.itemId);if(id)catalog?nativeInventoryRedeem(id):void nativeInventoryEquip(id)});
    button.addEventListener('pointerenter',()=>{if(button.dataset.itemId)nativeInventoryTooltip(Number(button.dataset.itemId),catalog)});button.addEventListener('pointerleave',()=>nativeInventoryTooltip(null,catalog,false));
    button.addEventListener('focus',()=>{if(button.dataset.itemId)nativeInventoryTooltip(Number(button.dataset.itemId),catalog)});button.addEventListener('blur',()=>nativeInventoryTooltip(null,catalog,false));
    button.addEventListener('keydown',event=>{if(event.key==='Enter'&&button.dataset.itemId){event.preventDefault();catalog?nativeInventoryRedeem(Number(button.dataset.itemId)):void nativeInventoryEquip(Number(button.dataset.itemId))}});
    button.addEventListener('dragstart',event=>{if(catalog||!button.dataset.itemId){event.preventDefault();return}event.dataTransfer?.setData('application/x-ago-item',button.dataset.itemId);event.dataTransfer?.setData('text/plain',button.dataset.itemId)});
    panel.append(button);slots.push(button);
  }
  const change=amount=>{state[catalog?'catalogPage':'page']+=amount;refreshNativeInventoryUI()},previous=nativeInventoryButton('',()=>change(-1),'native-inventory-control'),next=nativeInventoryButton('',()=>change(1),'native-inventory-control');
  nativeInventoryPlace(previous,{x:9,y:245,width:24,height:19});nativeInventorySetArt(previous,1302,'上一頁');nativeInventoryPlace(next,{x:61,y:245,width:24,height:19});nativeInventorySetArt(next,1303,'下一頁');panel.append(previous,next);
  const page=nativeInventoryElement('span','native-inventory-value');nativeInventoryPlace(page,{x:34,y:247,width:28,height:16});panel.append(page);
  for(const [id,category,label,y]of [[1306,'all','全部',158],[1307,'use','使用',38],[1308,'equip','裝備',78],[1309,'other','其他',118],[1310,'mall','商城物品',198]]){
    const button=nativeInventoryButton('',()=>{state[catalog?'catalogCategory':'category']=category;state[catalog?'catalogPage':'page']=0;refreshNativeInventoryUI()},'native-inventory-control');nativeInventoryPlace(button,{x:203,y,width:17,height:36});nativeInventorySetArt(button,id,label);button.dataset.category=category;panel.append(button);
  }
  const money=nativeInventoryElement('span','native-inventory-value','—');nativeInventoryPlace(money,{x:118,y:256,width:72,height:10});money.title='原帳號金錢尚未匯入';panel.append(money);
  const weight=nativeInventoryElement('span','native-inventory-value',catalog?'—':'');nativeInventoryPlace(weight,{x:127,y:241,width:67,height:10});weight.title='依原物品重量與本機負重上限顯示';panel.append(weight);
  const footer=nativeInventoryElement('div',catalog?'native-inventory-footer':'native-inventory-local-entry'),detail=nativeInventoryElement('div','native-inventory-detail');detail.hidden=true;detail.setAttribute('role','tooltip');
  let action;
  if(catalog){
    const label=nativeInventoryElement('strong','','全部道具・本機試用品'),search=nativeInventoryElement('input','native-inventory-search');search.type='search';search.placeholder='搜尋全部道具名稱／編號';search.setAttribute('aria-label','搜尋全部道具');
    search.addEventListener('input',()=>{state.query=search.value;state.catalogPage=0;refreshNativeInventoryUI()});
    action=nativeInventoryButton('領取選中道具 ×1',()=>nativeInventoryRedeem());const all=nativeInventoryButton('全部道具各領一份',()=>nativeInventoryRedeem(null,true));footer.append(label,search,action,all);state.nodes.catalogSearch=search;state.nodes.catalogAll=all;
  }else{
    const catalogButton=nativeInventoryButton('全部道具（本機）',openNativeItemCatalog);footer.append(catalogButton);state.nodes.openCatalog=catalogButton;
  }
  panel.append(footer,detail);Object.assign(state.nodes,{[kind]:panel,[kind+'Page']:page,[kind+'Previous']:previous,[kind+'Next']:next,[kind+'Weight']:weight,[kind+'Detail']:detail,[kind+'Action']:action});return panel;
}
function nativeInventoryBuildEquipment(){
  const state=nativeInventoryUiState,panel=nativeInventoryPanel('equipment',2011,242,279),layout=ROUTE_DATA.nativeUi?.equipment;
  const paperdoll=nativeInventoryElement('canvas','native-inventory-paperdoll');paperdoll.width=242;paperdoll.height=240;nativeInventoryPlace(paperdoll,{x:0,y:38,width:242,height:240});paperdoll.setAttribute('aria-label','目前角色與武器');paperdoll.style.pointerEvents='none';panel.append(paperdoll);state.nodes.paperdoll=paperdoll;
  const detail=nativeInventoryElement('div','native-inventory-detail');detail.hidden=true;detail.setAttribute('role','tooltip');state.nodes.equipmentDetail=detail;
  const describe=(id,show=true)=>{detail.hidden=!show;if(show){detail.textContent=nativeInventoryItemDescription(nativeInventoryItem(id));nativeInventoryPositionTooltip(panel,detail)}};
  for(const slot of layout?.slots||[]){
    const button=nativeInventoryButton('',()=>{const id=equipment[slot.id];if(id)describe(id);else nativeInventoryMessage(slot.name+'尚未裝備。')},'native-inventory-slot');nativeInventoryPlace(button,{x:slot.x,y:slot.y,width:slot.width,height:slot.height});button.dataset.nativeSlot=String(slot.nativeSlot);button.title=slot.name;
    button.addEventListener('pointerenter',()=>{if(equipment[slot.id])describe(equipment[slot.id])});button.addEventListener('pointerleave',()=>describe(null,false));
    button.addEventListener('focus',()=>{if(equipment[slot.id])describe(equipment[slot.id])});button.addEventListener('blur',()=>describe(null,false));
    button.addEventListener('dblclick',()=>void nativeInventoryUnequip(slot.id));button.addEventListener('dragover',event=>event.preventDefault());
    button.addEventListener('contextmenu',event=>{event.preventDefault();void nativeInventoryUnequip(slot.id)});
    button.addEventListener('drop',event=>{event.preventDefault();const id=Number(event.dataTransfer?.getData('application/x-ago-item')||event.dataTransfer?.getData('text/plain'));const item=nativeInventoryItem(id),matches=slot.id==='offhand'&&item?.slot==='offhand'||slot.id==='mainhand'&&item?.slot==='mainhand'||slot.id.startsWith('accessory')&&item?.slot==='accessory';if(!matches){nativeInventoryMessage('這件物品不能裝入'+slot.name+'。');return}void nativeInventoryEquip(id,slot.id)});
    panel.append(button);state.equipmentSlots.set(slot.id,button);
  }
  panel.append(detail);state.nodes.equipment=panel;
}
function nativeInventoryRenderSlots(catalog=false){
  const state=nativeInventoryUiState,kind=catalog?'catalog':'bag',rows=nativeInventoryRows(catalog),pages=Math.max(catalog?1:4,Math.ceil(rows.length/25)),pageKey=catalog?'catalogPage':'page';state[pageKey]=Math.max(0,Math.min(state[pageKey],pages-1));
  const page=state[pageKey],selected=catalog?state.catalogSelectedId:state.selectedId,revision=testBag.revision,rendered=state.renderedPages[kind];
  if(revision!==undefined&&rendered?.rows===rows&&rendered.page===page&&rendered.selected===selected&&rendered.revision===revision)return;
  state.renderedPages[kind]={rows,page,selected,revision};
  const shown=rows.slice(page*25,(page+1)*25),slots=catalog?state.catalogSlots:state.slots;
  state.nodes[kind+'Page'].textContent=(page+1)+'/'+pages;state.nodes[kind+'Page'].title=rows.length+' 種物品';state.nodes[kind+'Previous'].disabled=page===0;state.nodes[kind+'Next'].disabled=page>=pages-1;
  for(let index=0;index<25;index++){
    const button=slots[index],item=shown[index],signature=item?[item.id,testBag.get(item.id)||0,item.icon,selected===item.id].join(':'):'';
    if(button.dataset.signature===signature)continue;button.dataset.signature=signature;button.dataset.itemId=item?String(item.id):'';button.replaceChildren();button.draggable=!!item&&!catalog;button.title=item?nativeInventoryItemDescription(item):'空白物品格';button.setAttribute('aria-label',item?item.name+'，'+(testBag.get(item.id)||0)+'份':'空白物品格');button.setAttribute('aria-selected',String(!!item&&selected===item.id));
    if(item?.icon){const image=nativeInventoryElement('img');image.src=item.icon;image.alt='';image.draggable=false;button.append(image)}
    if(item){const count=nativeInventoryElement('span','native-inventory-count',catalog?'':testBag.get(item.id)||'');button.append(count)}
  }
}
function refreshNativeInventoryPaperdoll(){
  const state=nativeInventoryUiState,pose=playerPose();if(!pose)return;
  const previous=state.paperdollPose,weapon=pose.weapon;
  if(previous?.image===pose.image&&previous.action===pose.action&&previous.frame===pose.frame&&previous.canvas===pose.canvas&&previous.pivot===pose.pivot&&
    previous.weapon?.im===weapon?.im&&previous.weapon?.asset===weapon?.asset&&previous.weapon?.frame===weapon?.frame)return;
  state.paperdollPose=pose;
  const painter=state.nodes.paperdoll.getContext('2d'),[w,h]=pose.canvas,[px,py]=pose.pivot;
  painter.clearRect(0,0,242,240);painter.imageSmoothingEnabled=false;painter.save();painter.translate(121,205);painter.scale(-1,1);
  painter.drawImage(pose.image,pose.frame*w,pose.action.row*h,w,h,-px,-py,w,h);
  if(weapon){const {asset,im,frame}=weapon;painter.drawImage(im,frame.sx,frame.sy,frame.width,frame.height,-asset.origin_x,-asset.origin_y,frame.width,frame.height)}
  painter.restore();
}
function refreshNativeInventoryUI(){
  const state=nativeInventoryUiState;if(!state.ready)return;
  if(state.bagOpen){
    nativeInventoryRenderSlots();
    const limit=nativeInventoryWeightLimit(),weight=Math.round(nativeInventoryOwnedWeight())+'/'+(Number.isFinite(limit)?limit:'—');
    if(state.nodes.bagWeight.textContent!==weight)state.nodes.bagWeight.textContent=weight;
  }
  if(state.catalogOpen){
    nativeInventoryRenderSlots(true);
    const available=nativeInventoryCatalogAvailable()&&!nativeInventoryLocked(),selected=!!nativeInventoryItem(state.catalogSelectedId);
    if(state.nodes.catalogAction.disabled!==(!available||!selected))state.nodes.catalogAction.disabled=!available||!selected;
    if(state.nodes.catalogAll.disabled!==!available)state.nodes.catalogAll.disabled=!available;
  }
  if(state.equipmentOpen)for(const [slot,button]of state.equipmentSlots){const id=equipment[slot]||0,item=nativeInventoryItem(id),signature=[id,item?.icon].join(':');if(button.dataset.signature===signature)continue;button.dataset.signature=signature;button.dataset.itemId=String(id||'');button.replaceChildren();if(item?.icon){const image=nativeInventoryElement('img');image.src=item.icon;image.alt='';image.draggable=false;button.append(image)}button.title=(ROUTE_DATA.nativeUi.equipment.slots.find(row=>row.id===slot)?.name||slot)+(item?'：'+nativeInventoryItemDescription(item):'：未裝備');}
  if(state.equipmentOpen&&typeof playerPose==='function')refreshNativeInventoryPaperdoll();
}
function nativeInventoryShow(kind){
  if(!nativeInventoryUiState.ready)setupNativeInventoryUI();if(!nativeInventoryStop())return false;const state=nativeInventoryUiState,panel=state.nodes[kind];state[kind+'Open']=true;panel.hidden=false;panel.style.zIndex=String(++state.z);refreshNativeInventoryUI();nativeInventoryPositionTooltip(panel,state.nodes[kind+'Detail']);return true;
}
function openNativeBag(){return nativeInventoryShow('bag')}
function openNativeEquipment(){return nativeInventoryShow('equipment')}
function openNativeItemCatalog(){
  if(!nativeInventoryShow('catalog'))return false;
  const load=typeof ensureArenaCatalog==='function'?ensureArenaCatalog():null;
  if(!load)return true;
  const state=nativeInventoryUiState,notice=state.nodes.notice,loadingMessage='正在載入全部道具…';
  notice.textContent=loadingMessage;
  if(state.catalogLoad===load)return true;
  state.catalogLoad=load;
  void load.then(()=>{
    state.catalogLoad=null;
    if(notice.textContent===loadingMessage)notice.textContent='';
    if(state.bagOpen||state.catalogOpen)refreshNativeInventoryUI();
  },()=>{
    state.catalogLoad=null;
    if(state.catalogOpen)notice.textContent='無法載入全部道具。請重新開啟道具清單後再試。';
    else if(notice.textContent===loadingMessage)notice.textContent='';
  });
  return true;
}
function closeNativeInventoryUI(){const state=nativeInventoryUiState;if(!state.ready)return;for(const kind of ['bag','equipment','catalog']){state.nodes[kind].hidden=true;if(state.nodes[kind+'Detail'])state.nodes[kind+'Detail'].hidden=true}state.bagOpen=state.equipmentOpen=state.catalogOpen=false;state.drag=null;if(state.nodes.notice)state.nodes.notice.textContent=''}
function setupNativeInventoryUI(){
  const state=nativeInventoryUiState;if(state.ready)return;
  const style=nativeInventoryElement('style');style.textContent=`
.native-inventory-window{position:fixed;z-index:80;color:#fff9e4;font:12px/1.4 "Microsoft JhengHei",sans-serif;user-select:none;box-sizing:content-box}.native-inventory-window[hidden]{display:none!important}.native-inventory-background{position:absolute;inset:0;max-width:none;image-rendering:pixelated;pointer-events:none}.native-inventory-drag{cursor:move;touch-action:none}.native-inventory-control,.native-inventory-slot{padding:0!important;margin:0;border:0!important;border-radius:0!important;background-color:transparent!important;background-size:100% 100%;background-repeat:no-repeat;box-sizing:border-box;color:#352016}.native-inventory-control{font-size:9px;overflow:hidden}.native-inventory-control:disabled{opacity:.5}.native-inventory-slot{display:block;outline:none;cursor:pointer}.native-inventory-slot img{display:block;width:100%;height:100%;object-fit:contain;image-rendering:pixelated;pointer-events:none}.native-inventory-slot[aria-selected="true"]{outline:1px solid #f4dc82;outline-offset:-1px}.native-inventory-count{position:absolute;right:1px;bottom:0;color:white;font:10px Arial,sans-serif;text-shadow:1px 1px #000,-1px -1px #000;pointer-events:none}.native-inventory-value{color:#24160d;font:10px/10px Arial,sans-serif;white-space:nowrap;text-align:right;pointer-events:none}.native-inventory-footer{position:absolute;left:0;top:283px;width:232px;box-sizing:border-box;padding:6px;background:#1b1512ee;border:1px solid #967b53;font-size:11px;color:#fff7dc;display:flex;gap:4px;flex-wrap:wrap}.native-inventory-footer button{padding:3px 6px;font-size:10px;white-space:normal}.native-inventory-footer strong{width:100%;font-size:11px}.native-inventory-local-entry{position:absolute;left:0;top:281px}.native-inventory-local-entry button{padding:2px 5px;font-size:10px;background:#302217e8;border:1px solid #967b53}.native-inventory-detail{position:absolute;left:238px;top:30px;width:224px;box-sizing:border-box;white-space:pre-line;max-height:300px;overflow:auto;user-select:text;font-size:11px;line-height:1.5;background:#ffffe7;color:#21170e;border:1px solid #3b2c18;padding:6px;z-index:2}.native-inventory-detail[hidden]{display:none}.native-inventory-search{width:100%;min-width:0;padding:4px;background:#f7edcf;color:#21150b;border:1px solid #a48a59;font-size:11px}.native-inventory-global-notice{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);max-width:80vw;padding:5px 10px;z-index:120;background:#1e1714df;color:#ffe4a8;border:1px solid #977d53;font-size:12px;pointer-events:none}.native-inventory-global-notice:empty{display:none}
`;
  document.body.append(style);nativeInventoryBuildBag(false);nativeInventoryBuildBag(true);nativeInventoryBuildEquipment();state.nodes.notice=nativeInventoryElement('div','native-inventory-global-notice');state.nodes.notice.setAttribute('role','status');document.body.append(state.nodes.notice);
  window.addEventListener('pointermove',event=>{const drag=state.drag;if(!drag)return;drag.panel.style.left=Math.max(0,drag.left+event.clientX-drag.x)+'px';drag.panel.style.top=Math.max(0,drag.top+event.clientY-drag.y)+'px';nativeInventoryPositionTooltip(drag.panel,state.nodes[drag.kind+'Detail'])});
  window.addEventListener('pointerup',()=>{state.drag=null});
  const repositionTooltips=()=>{for(const kind of ['bag','catalog','equipment'])if(state[kind+'Open'])nativeInventoryPositionTooltip(state.nodes[kind],state.nodes[kind+'Detail'])};
  window.addEventListener('resize',repositionTooltips);
  if(typeof ResizeObserver==='function')new ResizeObserver(repositionTooltips).observe(canvas);
  state.ready=true;
}

// Original LogWnd controls, child references and bitmap states. Generic panels
// expose recovered layout; online services are never simulated by fake results.
const nativeInterfaceData=ROUTE_DATA.nativeInterface||{};
const nativeInterfaceState={ready:false,windows:new Map(),z:60,drag:null,nodes:{},chat:[],channel:'一般頻道',indexPage:0,indexQuery:'',lastMap:null};
function nativeUiElement(tag,className,text){const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=String(text);return n}
function nativeUiRecord(id){return nativeInterfaceData.windowsById?.[String(id)]||null}
function nativeUiArt(id,state='normal'){const icon=nativeInterfaceData.icons?.[String(id)];return icon?.states?.[state]||icon?.states?.normal||null}
function nativeUiFamily(id){return (nativeInterfaceData.families||[]).find(row=>Number(row.rootWindowId)===Number(id))||null}
function nativeUiFamilyAlias(pattern,fallback){return (nativeInterfaceData.families||[]).find(row=>(row.aliases||[]).some(value=>pattern.test(value)))?.rootWindowId||fallback}
function nativeUiDimensions(id){
  const record=nativeUiRecord(id),family=nativeUiFamily(id),initial=[Math.max(0,family?.width||record?.range?.[2]||0),Math.max(0,family?.height||record?.range?.[3]||0)];
  if(initial[0]>1&&initial[1]>1)return initial;let width=initial[0],height=initial[1];
  function scan(key,x,y,seen){const row=nativeUiRecord(key);if(!row||seen.has(String(key)))return;seen=new Set(seen);seen.add(String(key));const art=nativeUiArt(row.iconId),r=row.range||[0,0,0,0];const left=x+r[0],top=y+r[1];width=Math.max(width,left+Math.max(r[2],art?.width||0));height=Math.max(height,top+Math.max(r[3],art?.height||0));for(const child of row.childIds||[])scan(child,left,top,seen)}
  for(const child of record?.childIds||[])scan(child,0,0,new Set([String(id)]));return [Math.max(1,width),Math.max(1,height)];
}
function nativeUiText(value){return String(value||'').replace(/\\n/g,'\n').replace(/\/c#[0-9a-f]{6}|\/c\*/gi,'')}
function nativeUiVisible(record){return record.styles?.includes('wsVisible')||String(record.attributes?.style||'').includes('wsVisible')}
function nativeUiSetImage(image,id,state){const art=nativeUiArt(id,state);if(art?.image){image.src=art.image;return true}return false}
function nativeUiNotice(message){if(typeof say==='function')say(message)}
function nativeUiDismissCommand(name,control){return /^(OnSysChange(?:Cancel|OK)(?:Ex|_X)?)$/.test(name)||/close|cancel|quitwnd|destroy/i.test(name)||(!name&&/^(關閉|取消|離開)$/.test(control.title||''))}
function nativeUiClose(id){const instance=nativeInterfaceState.windows.get(String(id));if(!instance)return false;instance.node.hidden=true;return true}
function closeNativeInterfaceWindows(){for(const instance of nativeInterfaceState.windows.values())if(!instance.persistent)instance.node.hidden=true;if(nativeInterfaceState.nodes.index)nativeInterfaceState.nodes.index.hidden=true;nativeInterfaceState.drag=null}
function nativeUiTop(){return [...nativeInterfaceState.windows.values()].filter(row=>!row.node.hidden&&!row.persistent).sort((a,b)=>Number(b.node.style.zIndex)-Number(a.node.style.zIndex))[0]||null}
function nativeUiCloseTop(){
  const index=nativeInterfaceState.nodes.index;if(index&&!index.hidden){index.hidden=true;return true}
  if(typeof nativeInventoryUiState!=='undefined'&&(nativeInventoryUiState.catalogOpen||nativeInventoryUiState.bagOpen||nativeInventoryUiState.equipmentOpen)){closeNativeInventoryUI();return true}
  const top=nativeUiTop();return top?nativeUiClose(top.id):false;
}
function nativeUiCommand(name,control,instance){
  // Lua CreateWnd references describe possible layouts, not button semantics.
  // In particular, system Cancel handlers also create save-confirmation boxes.
  // Only explicitly connected local actions may open another window.
  if(name==='OnCommandSeasonPass')return false;
  if(/^(PopChangeCharWnd|PopQuitWnd)$/.test(name)){nativeUiNotice('本機試玩沒有登入帳號可切換；可從冒險執照切換本機職業。');return false}
  if(nativeUiDismissCommand(name,control))return nativeUiClose(instance.id);
  const native={OnCommandSkill:()=>openCharacterLicense(),OnCommandEquip:()=>openNativeEquipment(),OnCommandItem:()=>openNativeBag(),
    OnCommandEmotion:()=>openNativeInterfaceWindow(3001),OnOpenSaleInterface:()=>openNativeInterfaceWindow(nativeUiFamilyAlias(/^WND_SALE$/,1261)),
    OnCommandGuild:()=>openNativeInterfaceWindow(572),OnCommandQuest:()=>openNativeInterfaceWindow(1411),OnCommandFriend:()=>openNativeInterfaceWindow(2301),
    OnCommandMall:()=>openNativeInterfaceWindow(4100),OnCommandSystem:()=>openNativeInterfaceWindow(12002),OnCommandMap:()=>showOverview(),
    OnCommandChatroom:()=>openNativeInterfaceWindow(nativeUiFamilyAlias(/^WND_CHATROOM$/,2901)),OnCreateGroupInviteWnd:()=>openNativeInterfaceWindow(6000),
    OnCommandMail:()=>openNativeInterfaceWindow(nativeUiFamilyAlias(/^WND_MAIL$/,2701)),OnCommandGroup:()=>openNativeInterfaceWindow(1201),
    OnCommandPetInfo:()=>openNativeInterfaceWindow(4789),OnCommandSetKey:()=>nativeUiNotice('技能快捷鍵固定為1～0。'),
    OnSetupFilter:()=>openNativeInterfaceWindow(1109),OnSwitchChannelSize:()=>{const node=nativeInterfaceState.nodes.chatLog;if(node)node.hidden=!node.hidden},
    OnGetSubsetList:()=>nativeUiNotice('本機探索沒有連線分流。')};
  if(native[name])return native[name]();
  if(name==='Setting_ChangePage'||name==='Setting_ChangePageEx'){
    const selected=Number(control.attributes?.appdata),pages=instance.id===12002?[12011,12031,12081]:[722,723];
    if(pages.includes(selected))for(const id of pages){const page=instance.controls.get(String(id));if(page)page.hidden=id!==selected}
    return true;
  }
  if(name==='OnChangeSpeech'){nativeInterfaceState.channel=control.attributes.tooltext?.split('(')[0]||'一般頻道';const channel=nativeInterfaceState.nodes.chatChannel;if(channel)channel.value=nativeInterfaceState.channel;return true}
  if(/CreateSystemWndEx|SystemShow|SetDisplay/i.test(name))return openNativeInterfaceWindow(712);
  const styles=control.styles||[];
  if(styles.includes('bsCheck')||styles.includes('bsRadio')){const node=instance.controls.get(String(control.id));if(node){const checked=node.getAttribute?.('aria-pressed')!=='true';node.setAttribute('aria-pressed',String(checked));return true}}
  nativeUiNotice((control.title||control.attributes.tooltext||'此功能')+'：原版介面已保留；所需的'+(/friend|tell|mail|trade|guild|group|net|sale|mall/i.test(name)?'線上服務':'遊戲規則')+'尚未接入。');return false;
}
function nativeUiPuzzle(record,node){
  const parts=record.nineSlice?.parts||{},range=record.range||[0,0,1,1],w=range[2],h=range[3];if(!Object.keys(parts).length)return;
  const imageAt=index=>nativeUiArt(parts['puzzle'+index]??parts[index]??parts[String(index)]);
  const tl=imageAt(1),tr=imageAt(3),bl=imageAt(7),br=imageAt(9),left=tl?.width||bl?.width||0,right=tr?.width||br?.width||0,top=tl?.height||tr?.height||0,bottom=bl?.height||br?.height||0;
  const xs=[0,left,w-right],ys=[0,top,h-bottom],ws=[left,Math.max(0,w-left-right),right],hs=[top,Math.max(0,h-top-bottom),bottom];
  for(let i=1;i<=9;i++){const art=imageAt(i);if(!art?.image)continue;const x=(i-1)%3,y=Math.floor((i-1)/3),im=nativeUiElement('img','native-ui-art');im.src=art.image;Object.assign(im.style,{left:xs[x]+'px',top:ys[y]+'px',width:ws[x]+'px',height:hs[y]+'px'});node.append(im)}
}
function nativeUiBuildControl(id,parent,instance,seen=new Set(),root=false){
  const record=nativeUiRecord(id);if(!record||seen.has(String(id)))return null;seen=new Set(seen);seen.add(String(id));
  const a=record.attributes||{},range=record.range||[0,0,1,1],button=record.class?.includes('BUTTON'),edit=record.class?.includes('EDIT');
  const node=nativeUiElement(edit?'input':button?'button':'div','native-ui-control');node.dataset.nativeWindow=String(id);
  Object.assign(node.style,{left:(root?0:range[0])+'px',top:(root?0:range[1])+'px',width:Math.max(1,range[2])+'px',height:Math.max(1,range[3])+'px'});
  node.style.zIndex=button||edit?'3':record.iconId&&range[2]>80&&range[3]>40?'0':'1';
  // A popup's visible flag describes its opened state; it is not a startup
  // instruction. The season-pass event is retained only in the source pack.
  if(!root&&(!nativeUiVisible(record)||record.styles?.includes('wsPopup')||Number(id)===29036))node.hidden=true;
  instance.controls.set(String(id),node);
  if(button){node.type='button';node.title=a.tooltext||record.title||nativeUiMenuLabel(id)||'原生按鈕';node.setAttribute('aria-label',node.title);node.addEventListener('click',event=>{event.stopPropagation?.();nativeUiCommand(record.events?.OnCommand||'',record,instance)});}
  // Minimap FRAME269 already contains these three complete button pictures.
  const bakedMapButton=instance.id===1181&&[1186,1185,1090].includes(Number(id));
  const art=nativeUiArt(record.iconId);if(art?.image&&!bakedMapButton){const im=nativeUiElement('img','native-ui-art');im.src=art.image;im.alt='';Object.assign(im.style,{left:'0px',top:'0px',width:art.width+'px',height:art.height+'px'});node.append(im);
    if(button)for(const [event,state]of [['pointerenter','focus'],['pointerleave','normal'],['pointerdown','down'],['pointerup','focus']])node.addEventListener(event,()=>nativeUiSetImage(im,record.iconId,state));
  }
  nativeUiPuzzle(record,node);
  const rawText=nativeUiText(record.title),text=/^(?:9{2,}|(?:999[^a-z]*)+)$/i.test(rawText)?'':rawText;
  const color=nativeInterfaceData.colors?.[String(a.fcolor)]?.normal,cssColor=color?'rgb('+color+')':null;
  const center=record.styles?.some(style=>/HCenter/.test(style));
  if(edit){node.value=text;node.maxLength=Number(a.limit)||200;node.style.color=cssColor||'#fff';node.style.textAlign=center?'center':'left';node.setAttribute('aria-label',a.tooltext||text||'原版文字輸入');
    if(record.events?.OnEditInput==='OnChatInput')node.addEventListener('keydown',event=>{event.stopPropagation?.();if(event.key==='Enter'){event.preventDefault();const value=node.value.trim();if(value){nativeSystemLine(localCharacterName+'：'+value,true);node.value=''}}});
  }else if(text){const label=nativeUiElement('span','native-ui-label',text),position=String(a.tpos||'0,0').split(',').map(Number),multiline=/MSTATIC|MEDIT/.test(record.class||'');Object.assign(label.style,{left:(position[0]||0)+'px',top:(position[1]||0)+'px',color:cssColor||'#f7e7bd',textAlign:center?'center':'left',width:range[2]>1?Math.max(1,range[2]-(position[0]||0))+'px':'max-content',whiteSpace:multiline?'pre-wrap':'pre'});node.nativeLabel=label;node.append(label)}
  for(const child of record.childIds||[])nativeUiBuildControl(child,node,instance,seen);
  parent.append(node);return node;
}
function nativeUiMenuLabel(id){return ({1012:'狀態／冒險執照',1013:'裝備',1014:'道具',1015:'表情',1016:'開店',1017:'公會',1021:'任務',1018:'好友',1019:'商城',1020:'系統'})[Number(id)]||''}
function nativeUiInstance(id,{persistent=false}={}){
  const key=String(id);if(nativeInterfaceState.windows.has(key))return nativeInterfaceState.windows.get(key);
  const definition=nativeUiRecord(id);if(!definition)return null;const family=nativeUiFamily(id),range=definition.range||[0,0,1,1];
  const holder=nativeUiElement('section','native-ui-window');holder.dataset.nativeRoot=key;holder.hidden=true;holder.setAttribute('aria-label',family?.title||definition.title||'原版視窗 '+id);
  const [width,height]=nativeUiDimensions(id);Object.assign(holder.style,{width:width+'px',height:height+'px'});
  const instance={id:Number(id),node:holder,controls:new Map(),persistent};nativeUiBuildControl(id,holder,instance,new Set(),true);
  if(instance.id===12002||instance.id===712)for(const key of instance.id===12002?['12031','12081']:['723']){const page=instance.controls.get(key);if(page)page.hidden=true}
  if(!persistent){
    const hasClose=[...instance.controls.keys()].some(key=>{const row=nativeUiRecord(key);return row.class?.includes('BUTTON')&&nativeUiDismissCommand(row.events?.OnCommand||'',row)});
    // Some atlas entries are tooltips or server prompts with no native X.
    // Always give these previews an independent local dismissal control.
    if(!hasClose){const close=nativeUiElement('button','native-ui-dismiss','×');close.type='button';close.setAttribute('aria-label','關閉介面預覽');close.title='關閉介面預覽';close.addEventListener('click',event=>{event.stopPropagation?.();nativeUiClose(instance.id)});holder.append(close);instance.dismiss=close;}
  }
  holder.addEventListener('pointerdown',event=>{holder.style.zIndex=String(++nativeInterfaceState.z);if(persistent||event.button!==0||skillHotbarEditingTarget(event.target)||String(event.target?.tagName||'').toLowerCase()==='button')return;
    const rect=holder.getBoundingClientRect();if(event.clientY-rect.top>25)return;nativeInterfaceState.drag={instance,x:event.clientX,y:event.clientY,left:parseFloat(holder.style.left)||0,top:parseFloat(holder.style.top)||0};event.preventDefault();});
  nativeInterfaceState.nodes.layer.append(holder);nativeInterfaceState.windows.set(key,instance);return instance;
}
function openNativeInterfaceWindow(id){
  if(busy||crossOutBodyLocked())return false;
  if(Number(id)===28001)return false;
  if(Number(id)===1301)return openNativeBag();if(Number(id)===1351)return openNativeEquipment();if(Number(id)===9000)return openCharacterLicense();
  const instance=nativeUiInstance(id);if(!instance){nativeUiNotice('這個原版視窗尚未找到完整的定義。');return false}
  if(instance.persistent){instance.node.hidden=false;return true}
  if(!instance.node.hidden){instance.node.hidden=true;return true}
  const stage=nativeInterfaceState.nodes.layer.getBoundingClientRect(),record=nativeUiRecord(id),range=record.range||[0,0,1,1],[w,h]=nativeUiDimensions(id);
  const x=Math.max(4,Math.min(range[0]||Math.round((stage.width-w)/2),stage.width-w-4)),y=Math.max(4,Math.min(range[1]||40,stage.height-h-4));
  Object.assign(instance.node.style,{left:x+'px',top:y+'px',zIndex:String(++nativeInterfaceState.z)});instance.node.hidden=false;return true;
}
function nativeSystemLine(message,local=false){
  const state=nativeInterfaceState;if(!message)return;state.chat.push({message:String(message),local});if(state.chat.length>60)state.chat.shift();
  const log=state.nodes.chatLog;if(log){log.textContent=state.chat.slice(-8).map(row=>row.message).join('\n');log.scrollTop=log.scrollHeight}
}
function nativeInterfaceRefresh(){
  const state=nativeInterfaceState;if(!state.ready)return;
  const mini=state.nodes.minimap;
  if(mini){
    const title=mini.controls.get('1182')?.nativeLabel,position=mini.controls.get('1183')?.nativeLabel;
    const label=coordinateLabel(actor);
    if(title&&title.textContent!==map.name)title.textContent=map.name;
    if(position&&position.textContent!==label)position.textContent=label;
  }
  if(state.nodes.mapImage&&state.lastMap!==map.id){state.nodes.mapImage.src=map.overview;state.lastMap=map.id}
  if(state.nodes.mapDot&&(state.dotMap!==map.id||state.dotX!==actor.x||state.dotY!==actor.y)){
    state.nodes.mapDot.style.left=(actor.x/map.width*100)+'%';state.nodes.mapDot.style.top=(actor.y/map.height*100)+'%';
    state.dotMap=map.id;state.dotX=actor.x;state.dotY=actor.y;
  }
}
function nativeUiIndexRows(){const q=nativeInterfaceState.indexQuery.toLocaleLowerCase();return (nativeInterfaceData.families||[]).filter(row=>!q||[row.title,row.id,...(row.aliases||[]),...(row.scriptNames||[])].join(' ').toLocaleLowerCase().includes(q))}
function renderNativeUiIndex(){
  const s=nativeInterfaceState,n=s.nodes,rows=nativeUiIndexRows(),pages=Math.max(1,Math.ceil(rows.length/24));s.indexPage=Math.max(0,Math.min(s.indexPage,pages-1));n.indexList.replaceChildren();
  for(const row of rows.slice(s.indexPage*24,(s.indexPage+1)*24)){const b=nativeUiElement('button','',row.title+' · '+row.id);b.type='button';b.addEventListener('click',()=>{closeNativeInterfaceWindows();openNativeInterfaceWindow(row.rootWindowId)});n.indexList.append(b)}
  n.indexCount.textContent=(s.indexPage+1)+' / '+pages+' · '+rows.length+' 組原版介面';n.indexPrev.disabled=s.indexPage===0;n.indexNext.disabled=s.indexPage>=pages-1;
}
function openNativeInterfaceIndex(){closeNativeInterfaceWindows();const n=nativeInterfaceState.nodes;n.index.hidden=false;renderNativeUiIndex();return true}
function handleNativeInterfaceKey(event){
  if(!nativeInterfaceState.ready||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return false;
  const key=event.code||event.key;
  if(['F2','F3','F4'].includes(key)){
    event.preventDefault();if(event.repeat)return true;if(busy||crossOutBodyLocked())return true;
    if(key==='F2'){if($('license-dialog').open)$('license-dialog').close();else openCharacterLicense()}
    else{const kind=key==='F3'?'equipment':'bag',state=nativeInventoryUiState;if(state[kind+'Open']){state.nodes[kind].hidden=true;state[kind+'Open']=false}else if(kind==='bag')openNativeBag();else openNativeEquipment()}
    return true;
  }
  if(String(event.key).toLowerCase()==='escape'){
    if($('license-dialog').open){event.preventDefault();$('license-dialog').close();return true}
    if(nativeUiCloseTop()){event.preventDefault();return true}
    if(!crossOutBodyLocked()&&!skillDemoState.active&&professionCastState.preparedId===null&&!professionCastState.nextSlide&&!professionCastState.loading&&!playerActionState.key&&!keys.size&&!path.length){event.preventDefault();openNativeInterfaceWindow(12002);return true}
  }
  return false;
}
function setupNativeInterface(){
  const s=nativeInterfaceState;if(s.ready||!nativeInterfaceData.windowsById||!$('native-interface-layer'))return;
  s.nodes.layer=$('native-interface-layer');const style=nativeUiElement('style');style.textContent=`
#native-interface-layer{position:absolute;inset:0;z-index:8;pointer-events:none}.native-ui-window{position:absolute;pointer-events:auto;font:12px "Microsoft JhengHei",sans-serif;color:#fff;user-select:none}.native-ui-window[hidden],.native-ui-control[hidden]{display:none!important}.native-ui-control{position:absolute;box-sizing:content-box;overflow:visible;margin:0;padding:0;border:0;border-radius:0;background:transparent;color:inherit;font:inherit}.native-ui-control[type=button]{cursor:pointer}.native-ui-control[type=button]:hover{background:transparent}.native-ui-control input{background:transparent}.native-ui-control input:focus{outline:1px solid #c6b99c}.native-ui-art{position:absolute;pointer-events:none;image-rendering:pixelated;max-width:none}.native-ui-label{position:absolute;white-space:pre;line-height:14px;pointer-events:none}.native-ui-map-image{position:absolute;width:100%;height:100%;object-fit:fill}.native-ui-map-dot{position:absolute;width:4px;height:4px;border:1px solid #fff;background:#59f4db;border-radius:50%;transform:translate(-50%,-50%);pointer-events:none}.native-ui-chat-log{position:absolute;left:8px;top:7px;width:365px;height:72px;white-space:pre-line;overflow:auto;color:#f7f0de;font:11px/15px "Microsoft JhengHei",sans-serif;text-shadow:1px 1px #000;pointer-events:auto}.native-ui-index{position:fixed;right:24px;top:80px;width:420px;max-width:90vw;max-height:80vh;overflow:auto;padding:12px;background:#241e18f5;color:#f7e8c5;border:1px solid #97734b;z-index:160}.native-ui-index[hidden]{display:none}.native-ui-index input{width:100%;padding:7px;background:#f9efd7;color:#302316}.native-ui-index-list{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:9px 0}.native-ui-index button{font-size:11px;padding:5px}.native-ui-index-nav{display:flex;gap:8px;align-items:center;justify-content:space-between}
.native-interface-active .viewport>.toolbar{display:none}.native-interface-active #skill-hotbar{position:absolute;bottom:8px;left:8px;z-index:9;overflow:visible;margin:0;width:540px;max-width:calc(100% - 16px);background:none}.native-interface-active .skill-hotbar-head,.native-interface-active .skill-hotbar-status{display:none}.native-interface-active .skill-hotbar-row{margin:0}.native-interface-active #movement-legend{display:none}.native-interface-active .world-panel{position:relative}.native-interface-active .viewport{overflow:hidden;min-height:650px}.native-interface-active .world-panel>.info .mini{display:none}.native-interface-active .world-panel .status,.native-interface-active .world-panel>.message{font-size:11px}
.native-ui-dismiss{position:absolute;right:1px;top:1px;z-index:100;min-width:22px;height:22px;padding:0;border:1px solid #b99c70;border-radius:2px;background:#35291f;color:#fff;font:18px/20px sans-serif;cursor:pointer}
@media(max-width:1000px){.native-interface-active #skill-hotbar{transform:scale(.8);transform-origin:left bottom}.native-ui-window[data-native-root="1011"],.native-ui-window[data-native-root="1101"]{transform:scale(.8);transform-origin:right bottom}.native-ui-window[data-native-root="1181"]{transform:scale(.85);transform-origin:right top}}
`;document.body.append(style);document.body.classList?.add('native-interface-active');
  // HTMLElement classList is absent in the offline fixture; setAttribute also
  // makes the class explicit without affecting original native child styles.
  document.body.setAttribute('class',((document.body.getAttribute?.('class')||'')+' native-interface-active').trim());
  const dock=nativeUiInstance(1011,{persistent:true});if(dock){Object.assign(dock.node.style,{left:'auto',right:'8px',bottom:'6px',zIndex:'12'});dock.node.hidden=false;s.nodes.dock=dock;}
  const chat=nativeUiInstance(1101,{persistent:true});if(chat){Object.assign(chat.node.style,{left:'auto',right:'19px',bottom:'57px',height:'25px',zIndex:'11'});chat.node.hidden=false;s.nodes.chat=chat;
    const frame=chat.controls.get('1102');if(frame){const log=nativeUiElement('div','native-ui-chat-log');frame.append(log);s.nodes.chatLog=log;}s.nodes.chatChannel=chat.controls.get('1142');if(s.nodes.chatChannel)s.nodes.chatChannel.value=s.channel;
    for(const id of ['1104','1105','1106','1107'])if(chat.controls.get(id))chat.controls.get(id).hidden=true;
  }
  const mini=nativeUiInstance(1181,{persistent:true});if(mini){Object.assign(mini.node.style,{left:'auto',right:'8px',top:'8px',zIndex:'12'});mini.node.hidden=false;s.nodes.minimap=mini;
    const body=mini.controls.get('1184');if(body){const im=nativeUiElement('img','native-ui-map-image');im.draggable=false;const dot=nativeUiElement('i','native-ui-map-dot');body.append(im,dot);s.nodes.mapImage=im;s.nodes.mapDot=dot;body.addEventListener('pointerdown',event=>{event.preventDefault();event.stopPropagation?.();const r=body.getBoundingClientRect();requestWalk({x:(event.clientX-r.left)/r.width*map.width,y:(event.clientY-r.top)/r.height*map.height})})}
  }
  const index=nativeUiElement('section','native-ui-index');index.hidden=true;const heading=nativeUiElement('strong','','原版介面圖集'),close=nativeUiElement('button','','關閉');close.addEventListener('click',()=>{index.hidden=true});const query=nativeUiElement('input');query.type='search';query.placeholder='搜尋原版視窗、腳本或編號';query.addEventListener('input',()=>{s.indexQuery=query.value;s.indexPage=0;renderNativeUiIndex()});
  const list=nativeUiElement('div','native-ui-index-list'),nav=nativeUiElement('div','native-ui-index-nav'),prev=nativeUiElement('button','','上一頁'),count=nativeUiElement('span'),next=nativeUiElement('button','','下一頁');prev.addEventListener('click',()=>{s.indexPage--;renderNativeUiIndex()});next.addEventListener('click',()=>{s.indexPage++;renderNativeUiIndex()});nav.append(prev,count,next);index.append(heading,close,query,list,nav);document.body.append(index);Object.assign(s.nodes,{index,indexList:list,indexCount:count,indexPrev:prev,indexNext:next});$('native-interface-open')?.addEventListener('click',openNativeInterfaceIndex);
  window.addEventListener('pointermove',event=>{const d=s.drag;if(!d)return;const r=s.nodes.layer.getBoundingClientRect();d.instance.node.style.left=Math.max(0,Math.min(r.width-30,d.left+event.clientX-d.x))+'px';d.instance.node.style.top=Math.max(0,Math.min(r.height-25,d.top+event.clientY-d.y))+'px'});window.addEventListener('pointerup',()=>{s.drag=null});s.ready=true;nativeInterfaceRefresh();
}

const $=id=>document.getElementById(id),canvas=$('world'),ctx=canvas.getContext('2d');
const maps=ROUTE_DATA.maps,byId=new Map(maps.map(m=>[m.id,m]));
const corridors=ROUTE_DATA.routes;
let corridor=corridors.find(r=>r.id===ROUTE_DATA.activeRoute)||corridors[0];
$('explore-title').textContent=ROUTE_DATA.title;
$('explore-summary').textContent=`${maps.length} 張原生地圖 · 地圖共用同一世界`;
const hero=ROUTE_DATA.actor,cache=new Map(),imageCache=new Map();
const markerDefs=new Map((ROUTE_DATA.monsterMarkers.monsters||[]).map(m=>[m.sequence,m])),markerImages=new Map();
const npcDefs=new Map(ROUTE_DATA.npcModels.map(n=>[n.sequence,n])),npcImages=new Map();
const keys=new Set(),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
let map=byId.get(ROUTE_DATA.startMap)||maps[0],assets=null,actor={...map.spawn},path=[],facing=1;
const zoom=.65;
let camera={x:0,y:0},cw=0,ch=0,busy=true,token=0,lastTime=0,anim=0,walking=false,hudTime=0;
let effectTime=0;
let gateCooldown=1.5,hasMoved=false,gridMask=null,blockedFlash=null,walkGoal=null;
let arrivalBlocked=new Set();
let blockedNotified=new Set();
let pendingPassage=null,pendingNpc=null,conversationNpc=null;
const guildRooms=ROUTE_DATA.guild?.rooms||[],guildState={roomId:null};
let guildRoomContext=null;
const NPC_TALK_RADIUS=96;
const baseSpeed=220,equipment={mainhand:57022,accessory1:102008,accessory2:102008};
const equipmentSlotImages=new Map();
const equipmentPickers=new Map();
let speed=baseSpeed*1.1;
function say(text){$('message').textContent=text;if(typeof nativeSystemLine==='function')nativeSystemLine(text)}
function image(src){
  if(imageCache.has(src))return imageCache.get(src);
  const promise=new Promise((resolve,reject)=>{
    const im=new Image();im.onload=()=>resolve(im);
    im.onerror=()=>reject(new Error('讀取圖片失敗：'+src));im.src=src;
  }).catch(error=>{
    if(imageCache.get(src)===promise)imageCache.delete(src);
    throw error;
  });
  imageCache.set(src,promise);return promise;
}
function resize(){const r=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);cw=r.width;ch=r.height;canvas.width=Math.round(cw*dpr);canvas.height=Math.round(ch*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);ctx.imageSmoothingEnabled=false;clampCamera()}
function clampCamera(){
  const vw=cw/zoom,vh=ch/zoom;
  camera.x=vw>=map.width?(map.width-vw)/2:clamp(camera.x,0,map.width-vw);
  camera.y=vh>=map.height?(map.height-vh)/2:clamp(camera.y,0,map.height-vh);
}
function followActor(){camera.x=actor.x-cw/(2*zoom);camera.y=actor.y-ch*.57/zoom;clampCamera()}
function showOverview(){$('overview-image').src=map.overview;$('overview-name').textContent=map.name+'・全景';$('overview-dialog').showModal()}
function maskFor(m){const mask=document.createElement('canvas');mask.width=m.cols;mask.height=m.rows;const c=mask.getContext('2d'),data=c.createImageData(m.cols,m.rows);for(let y=0;y<m.rows;y++)for(let x=0;x<m.cols;x++){const i=(y*m.cols+x)*4,ok=m.walkableRows[y][x]==='1';data.data[i]=ok?72:235;data.data[i+1]=ok?220:68;data.data[i+2]=ok?153:94;data.data[i+3]=ok?35:115}c.putImageData(data,0,0);return mask}
function portalTo(id){return map.portals.find(p=>p.to===id&&AgoGrid.sameComponent(map,actor,p.approach))}
function nearestArrival(m,tag){const entry=m.tags.find(t=>t.id===tag);return entry?.points.find(p=>p.walkable)||m.spawn}
function renderRoute(){renderQuickMaps()}
function updateExits(){
  $('exits').replaceChildren();
  for(const p of map.portals){const b=document.createElement('button'),reachable=AgoGrid.sameComponent(map,actor,p.approach);b.dataset.kind='walk';b.textContent=(reachable?'步行 → ':'需繞行 → ')+byId.get(p.to).name;b.title=reachable?p.conditionNote:'出口位於另一側可走區，請從其他出口繞行。';b.addEventListener('click',()=>walkToPortal(p));$('exits').append(b)}

  for(const p of map.guildPortals||[]){const b=document.createElement('button');b.dataset.kind='guild';b.textContent='走向個人公會入口';b.addEventListener('click',()=>walkToBlocked(p));$('exits').append(b)}
  for(const p of map.conditionalPortals){const b=document.createElement('button');b.dataset.kind='conditional';b.textContent='走向機關 → '+p.choices.map(c=>c.name).join('／');b.addEventListener('click',()=>walkToBlocked(p));$('exits').append(b)}
  for(const p of map.blockedPortals){const b=document.createElement('button');b.dataset.kind='blocked';b.className='blocked-exit';b.textContent=(p.style==='event_relic'?'遺跡戰．入口 · 未開放':'走向封閉入口 · '+p.name);b.title='角色到達入口後才顯示通行提示。';if(p.style==='event_relic')b.className+=' event-relic-exit';b.addEventListener('click',()=>walkToBlocked(p));$('exits').append(b)}

}
function showBlocked(p){
  cancelNpcInteraction();
  path=[];walkGoal=null;keys.clear();walking=false;anim=0;blockedNotified.add(p.key);
  $('gate-destinations').replaceChildren();
  $('gate-name').textContent=p.name+' · 禁止通行';$('gate-reason').textContent=p.reason;
  if(!$('gate-dialog').open)$('gate-dialog').showModal();
  say(p.name+'：'+p.reason);
}
function showConditional(p){
  cancelNpcInteraction();
  path=[];walkGoal=null;keys.clear();walking=false;anim=0;blockedNotified.add(p.key);
  $('gate-name').textContent='任務／副本入口';$('gate-reason').textContent='這個入口與任務或副本進度有關。探索版可選擇前往：';
  $('gate-destinations').replaceChildren();
  for(const choice of p.choices){const b=document.createElement('button');b.textContent=(choice.disabled?'未開放 · ':'探索前往 → ')+choice.name;b.disabled=!!choice.disabled;b.title=choice.reason||'';b.addEventListener('click',()=>takeConditional(p,choice));$('gate-destinations').append(b)}
  if(!$('gate-dialog').open)$('gate-dialog').showModal();
}
async function takeConditional(p,choice){
  if(busy||choice.disabled||!map.conditionalPortals.includes(p)||!p.choices.includes(choice)||!$('gate-dialog').open||Math.hypot(actor.x-p.x,actor.y-p.y)>p.triggerRadius)return false;
  const from=map.name,arrival=nearestArrival(byId.get(choice.to),choice.tag);
  await visit(choice.to,{...arrival,tagId:choice.tag},from+'（機關探索通行）');return !busy;
}
function checkConditionalPortals(){
  for(const p of map.conditionalPortals){
    const distance=Math.hypot(actor.x-p.x,actor.y-p.y);
    if(distance>p.triggerRadius+8){blockedNotified.delete(p.key);continue}
    const intended=keys.size>0||(walkGoal&&Math.hypot(walkGoal.x-p.x,walkGoal.y-p.y)<=p.triggerRadius);
    if(hasMoved&&intended&&distance<=p.triggerRadius&&!blockedNotified.has(p.key)){showConditional(p);break}
  }
}
function guildContextReady(){
  const context=guildRoomContext;
  if(!context||context.map!==map.id||busy)return false;
  return context.kind==='npc'?conversationNpc?.npc===context.npc&&nearNpc(context.npc):
    (map.guildPortals||[]).includes(context.portal)&&Math.hypot(actor.x-context.portal.x,actor.y-context.portal.y)<=context.portal.triggerRadius;
}
function showGuildRooms(context){
  guildRoomContext=context;
  if(!guildContextReady()){guildRoomContext=null;return false}
  path=[];walkGoal=null;keys.clear();walking=false;anim=0;
  $('guild-room-select').replaceChildren();
  for(const room of guildRooms){const option=document.createElement('option');option.value=String(room.id);option.textContent=room.style+'風格（四位接待員）';$('guild-room-select').append(option)}
  $('guild-room-select').value=String(guildState.roomId||guildRooms[0]?.id||'');
  if($('npc-dialog').open)$('npc-dialog').close();
  $('guild-room-dialog').showModal();return true;
}
async function takeGuildRoom(value){
  const room=guildRooms.find(r=>r.id===Number(value));
  if(!room||!$('guild-room-dialog').open||!guildContextReady())return false;
  guildState.roomId=room.id;
  const from=map.name,arrival=nearestArrival(byId.get(room.id),room.tag);
  await visit(room.id,{...arrival,tagId:room.tag},from+'（個人公會房間預覽）');return !busy;
}
function checkGuildPortals(){
  for(const p of map.guildPortals||[]){
    const distance=Math.hypot(actor.x-p.x,actor.y-p.y);
    if(distance>p.triggerRadius+8){blockedNotified.delete(p.key);continue}
    const intended=keys.size>0||(walkGoal&&Math.hypot(walkGoal.x-p.x,walkGoal.y-p.y)<=p.triggerRadius);
    if(!hasMoved||!intended||distance>p.triggerRadius||blockedNotified.has(p.key))continue;
    blockedNotified.add(p.key);
    if(showGuildRooms({kind:'portal',map:map.id,portal:p})&&guildState.roomId)void takeGuildRoom(guildState.roomId);
    break;
  }
}
function walkToBlocked(p){
  if(busy||!p)return false;
  const approach=p.approach||AgoGrid.nearest(map,p);
  if(!approach||!AgoGrid.sameComponent(map,actor,approach)){say('這個入口位於另一側可走區，請從其他出口繞行。');return false}
  if(!requestWalk(approach,true))return false;
  say('正在走向'+p.name+'入口；抵達後顯示通行提示。');return true;
}
function checkBlockedPortals(){
  for(const p of map.blockedPortals){
    const distance=Math.hypot(actor.x-p.x,actor.y-p.y);
    if(distance>p.triggerRadius+8){blockedNotified.delete(p.key);continue}
    // Passing a closed doorway on the way elsewhere should not interrupt travel.
    const intended=keys.size>0||(walkGoal&&Math.hypot(walkGoal.x-p.x,walkGoal.y-p.y)<=p.triggerRadius);
    if(hasMoved&&intended&&distance<=p.triggerRadius&&!blockedNotified.has(p.key)){showBlocked(p);break}
  }
}
function updateTravel(){
  renderTownTravel();
  const boats=ROUTE_DATA.boats.filter(b=>b.from===map.id);
  $('boat-travel').disabled=busy||!boats.length;
  $('boat-travel').textContent=boats.length?'找船員交談':'搭船';
  $('travel-note').textContent=boats.length?'走近船員後交談選擇船班。':'半月島請從蘇洛港口搭船。';
}
async function travelTown(townId){
  const town=ROUTE_DATA.towns.find(t=>t.id===Number(townId));
  if(busy||!town||town.id===map.id||crossOutBodyLocked())return false;
  const from=map.name;await visit(town.id);if(!busy)say('城鎮傳送：'+from+' → '+town.name+'。');return !busy;
}
function npcMatchesService(npc,service){
  if(!npc||service.from!==map.id||npc.sequence!==service.npcSequence)return false;
  if(service.object_index!==undefined)return npc.object_index===service.object_index;
  return !service.nativeNpc||Math.hypot(npc.x-service.nativeNpc.x,npc.y-service.nativeNpc.y)<1;
}
function npcForService(service){return map.npcs.find(npc=>npcMatchesService(npc,service))}
function nearNpc(npc){const p=npcMotionPosition(npc);return !busy&&map.npcs.includes(npc)&&Math.hypot(actor.x-p.x,actor.y-p.y)<=NPC_TALK_RADIUS}
function npcReady(dialog='npc-dialog'){
  return !!conversationNpc&&conversationNpc.map===map.id&&nearNpc(conversationNpc.npc)&&$(dialog).open;
}
function cancelNpcInteraction(){
  pendingNpc=null;conversationNpc=null;pendingPassage=null;guildRoomContext=null;
  for(const id of ['npc-dialog','boat-dialog','passage-dialog','guild-room-dialog'])if($(id)?.open)$(id).close();
}
function npcApproach(npc){
  npc=npcMotionPosition(npc);
  const choices=[],size=map.cellSize;
  for(let y=Math.max(0,Math.floor((npc.y-NPC_TALK_RADIUS)/size));y<=Math.min(map.rows-1,Math.floor((npc.y+NPC_TALK_RADIUS)/size));y++){
    for(let x=Math.max(0,Math.floor((npc.x-NPC_TALK_RADIUS)/size));x<=Math.min(map.cols-1,Math.floor((npc.x+NPC_TALK_RADIUS)/size));x++){
      const point={x:(x+.5)*size,y:(y+.5)*size};
      if(AgoGrid.allowed(map,x,y)&&Math.hypot(point.x-npc.x,point.y-npc.y)<=NPC_TALK_RADIUS-8&&AgoGrid.sameComponent(map,actor,point))choices.push(point);
    }
  }
  choices.sort((a,b)=>Math.hypot(a.x-actor.x,a.y-actor.y)-Math.hypot(b.x-actor.x,b.y-actor.y));
  return choices[0]||null;
}
function beginNpcInteraction(npc,preferred=null){
  if(busy||crossOutBodyLocked()||!map.npcs.includes(npc))return false;
  cancelStrawAttack();
  cancelPlayerAction();
  cancelNpcInteraction();keys.clear();path=[];walkGoal=null;walking=false;
  if(nearNpc(npc)){openNpcConversation(npc,preferred);return true}
  const approach=npcApproach(npc);
  if(!approach||!requestWalk(approach,true)){say('目前無法走到這位 NPC 身旁，請先繞到可通行的一側。');return false}
  pendingNpc={map:map.id,npc,preferred};
  say('正在走近'+(npc.displayName||npcDefs.get(npc.sequence)?.name||'NPC')+'；抵達後才可選擇回答。');return true;
}
function checkNpcInteraction(){
  if(!pendingNpc)return;
  const pending=pendingNpc;
  if(pending.map!==map.id||!map.npcs.includes(pending.npc)){cancelNpcInteraction();return}
  if(nearNpc(pending.npc)){
    pendingNpc=null;path=[];walkGoal=null;keys.clear();walking=false;anim=0;
    openNpcConversation(pending.npc,pending.preferred);
  }else if(!path.length){cancelNpcInteraction();say('尚未抵達 NPC 身旁；請改從可通行處接近。')}
}
function appendNpcAnswer(label,handler){
  const b=document.createElement('button');b.textContent=label;
  b.addEventListener('click',()=>{if(npcReady())handler(b)});$('npc-answers').append(b);
}
function nativeDialogueFor(npc,ident){
  const preview=npc?.dialoguePreview;
  return preview?.allowed.includes(ident)?ROUTE_DATA.npcDialogueLibraries?.[preview.library]?.[ident]:null;
}
function nativeDialogueReady(npc,ident){return npcReady()&&conversationNpc.npc===npc&&!!nativeDialogueFor(npc,ident)}
async function openNpcDialoguePreview(npc,button){
  if(!ROUTE_DATA.npcDialogueLibraries&&typeof loadPreviewPart==='function'){
    const conversation=conversationNpc;
    button.disabled=true;
    try{ROUTE_DATA.npcDialogueLibraries=await loadPreviewPart('npc-dialogue')}
    catch(error){if(conversationNpc===conversation)say('對話載入失敗，請重試。'+error.message);return false}
    finally{button.disabled=false}
    if(conversationNpc!==conversation)return false;
  }
  return showNpcNativeDialogue(npc);
}
function showNpcNativeDialogue(npc,ident=npc.dialoguePreview?.root,history=[]){
  if(!nativeDialogueReady(npc,ident))return false;
  const node=nativeDialogueFor(npc,ident);
  $('npc-line').textContent=node.text||(node.shops.length?'這裡會開啟商店。可先查看下方的商品資料。':node.links.length?'這裡接續另一段對話。':'這段對話已結束，或會開啟尚未接入的遊戲服務。');
  $('npc-note').textContent='原始對話預覽；尚未套用任務條件，不會執行交易、獎勵或轉職。';$('npc-note').hidden=false;
  $('npc-answers').replaceChildren();
  const next=to=>showNpcNativeDialogue(npc,to,[...history,ident]);
  for(const option of node.options)if(nativeDialogueFor(npc,option.to))appendNpcAnswer(option.label,()=>next(option.to));
  for(const to of node.links)if(nativeDialogueFor(npc,to))appendNpcAnswer('繼續對話',()=>next(to));
  for(const shop of node.shops)if(ROUTE_DATA.npcShopCatalogs?.[shop])appendNpcAnswer('查看商品（資料預覽）',()=>showNpcShopPreview(npc,ident,shop,0,history));
  if(node.branches.length)appendNpcAnswer(`其他情境台詞（${node.branches.length}）`,()=>showNpcDialogueBranches(npc,ident,0,history));
  if(history.length)appendNpcAnswer('上一段',()=>showNpcNativeDialogue(npc,history.at(-1),history.slice(0,-1)));
  appendNpcAnswer('返回交談',()=>openNpcConversation(npc));return true;
}
function showNpcDialogueBranches(npc,ident,page=0,history=[]){
  if(!nativeDialogueReady(npc,ident)||!Number.isInteger(page)||page<0)return false;
  const node=nativeDialogueFor(npc,ident),branches=node.branches.filter(to=>nativeDialogueFor(npc,to));
  if(page*8>=branches.length)return false;
  $('npc-line').textContent='選擇要閱讀的情境台詞。這些分支不代表角色目前符合接取條件。';
  $('npc-note').textContent='情境預覽，不執行原始任務或服務動作。';$('npc-note').hidden=false;$('npc-answers').replaceChildren();
  for(const [i,to]of branches.slice(page*8,page*8+8).entries()){
    const text=nativeDialogueFor(npc,to).text.replace(/\s+/g,' ').trim();
    appendNpcAnswer(`${page*8+i+1}. ${text?text.slice(0,35)+(text.length>35?'…':''):'後續情境對話'}`,()=>showNpcNativeDialogue(npc,to,[...history,ident]));
  }
  if(page>0)appendNpcAnswer('上一頁',()=>showNpcDialogueBranches(npc,ident,page-1,history));
  if((page+1)*8<branches.length)appendNpcAnswer('下一頁',()=>showNpcDialogueBranches(npc,ident,page+1,history));
  appendNpcAnswer('返回這段對話',()=>showNpcNativeDialogue(npc,ident,history));appendNpcAnswer('返回交談',()=>openNpcConversation(npc));return true;
}
function showNpcShopPreview(npc,ident,shopId,page=0,history=[]){
  if(!nativeDialogueReady(npc,ident)||!Number.isInteger(page)||page<0)return false;
  const node=nativeDialogueFor(npc,ident),shop=ROUTE_DATA.npcShopCatalogs?.[shopId];
  if(!node.shops.includes(shopId)||!shop?.previewOnly||page*12>=Math.max(1,shop.items.length))return false;
  $('npc-line').textContent='商品清單';$('npc-note').textContent='原始商品資料預覽；尚未提供購買、扣款或裝備功能。';$('npc-note').hidden=false;
  $('npc-answers').replaceChildren();
  const list=document.createElement('div');list.className='npc-shop-list';
  for(const item of shop.items.slice(page*12,page*12+12)){
    const row=document.createElement('div'),name=document.createElement('strong'),detail=document.createElement('small');
    name.textContent=item.name;detail.textContent=[item.category,item.price!==null&&item.price!==undefined?'資料價格 '+item.price:''].filter(Boolean).join(' · ');row.append(name,detail);list.append(row);
  }
  $('npc-answers').append(list);
  if(page>0)appendNpcAnswer('上一頁',()=>showNpcShopPreview(npc,ident,shopId,page-1,history));
  if((page+1)*12<shop.items.length)appendNpcAnswer('下一頁',()=>showNpcShopPreview(npc,ident,shopId,page+1,history));
  appendNpcAnswer('返回對話預覽',()=>showNpcNativeDialogue(npc,ident,history));appendNpcAnswer('返回交談',()=>openNpcConversation(npc));return true;
}
function showNpcGuideTopics(npc){
  if(!npcReady()||conversationNpc.npc!==npc||!npc.dialogueGuide)return false;
  const guide=npc.dialogueGuide;
  $('npc-line').textContent=guide.intro.text;$('npc-note').textContent=guide.notice;$('npc-note').hidden=false;
  $('npc-answers').replaceChildren();
  for(const topic of guide.topics)appendNpcAnswer(topic.label,()=>showNpcGuidePage(npc,topic.id,0));
  appendNpcAnswer('返回交談',()=>openNpcConversation(npc));return true;
}
function showNpcGuidePage(npc,topicId,index=0){
  if(!npcReady()||conversationNpc.npc!==npc)return false;
  const guide=npc.dialogueGuide,topic=guide?.topics.find(t=>t.id===topicId),page=topic?.pages[index];
  if(!topic?.previewOnly||!Number.isInteger(index)||index<0||!page)return false;
  $('npc-line').textContent=page.text;$('npc-note').textContent=guide.notice;$('npc-note').hidden=false;
  $('npc-answers').replaceChildren();
  if(index>0)appendNpcAnswer('上一段',()=>showNpcGuidePage(npc,topicId,index-1));
  if(index+1<topic.pages.length)appendNpcAnswer('繼續閱讀',()=>showNpcGuidePage(npc,topicId,index+1));
  appendNpcAnswer('返回引導內容',()=>showNpcGuideTopics(npc));
  appendNpcAnswer('返回交談',()=>openNpcConversation(npc));return true;
}
function openNpcConversation(npc,preferred=null){
  if(!nearNpc(npc))return false;
  conversationNpc={map:map.id,npc,preferred};pendingNpc=null;
  $('npc-name').textContent=npc.displayName||npcDefs.get(npc.sequence)?.name||'NPC';
  $('npc-line').textContent=npc.introduction||'請選擇回答。以下為目前可用的本機探索服務。';
  $('npc-note').hidden=true;$('npc-note').textContent='';
  $('npc-answers').replaceChildren();
  const answer=appendNpcAnswer;
  if(npc.testService){
    answer(({items:'兌換測試道具',wardrobe:'切換角色／服裝套組',skills:'查閱技能字典',analysis:'查看試打記錄'})[npc.testService],()=>openArenaService(npc));
    if(!$('npc-dialog').open)$('npc-dialog').showModal();return true;
  }
  const boats=ROUTE_DATA.boats.filter(b=>npcMatchesService(npc,b));
  const passages=ROUTE_DATA.passages.filter(p=>npcMatchesService(npc,p));
  const preview=npc.dialoguePreview,nativeRoot=nativeDialogueFor(npc,preview?.root);
  if(nativeRoot&&(nativeRoot.options.length||nativeRoot.branches.length||nativeRoot.links.length||nativeRoot.shops.length)||
    preview&&ROUTE_DATA.npcDialogueMenus?.[preview.library]?.[preview.root]){
    answer('對話選項（預覽）',button=>openNpcDialoguePreview(npc,button));
  }
  for(const option of npc.dialogueGuide?.menu||[])answer(option.label,()=>{
    if(option.kind==='topics')showNpcGuideTopics(npc);
    else if(option.kind==='topic')showNpcGuidePage(npc,option.topicId,0);
    else if(option.kind==='close')cancelNpcInteraction();
  });
  if(npc.guildButler)answer('選擇公會房間（探索）',()=>showGuildRooms({kind:'npc',map:map.id,npc}));
  if(boats.length)answer('搭船',()=>openBoatDialog(npc,preferred?.kind==='boat'?preferred.to:null));
  if(passages.length)answer(npc.guardNpc?'帶路／放行':'傳送／探索通行',()=>openPassageDialog(preferred?.kind==='passage'&&passages.includes(preferred.service)?preferred.service:passages[0]));
  if(npc.role==='town_service')answer('城鎮傳送（探索捷徑）',()=>{
    if(!npcReady())return;
    $('npc-line').textContent='請選擇要前往的城鎮。此處使用探索捷徑，不計原版傳送費用。';$('npc-answers').replaceChildren();
    const select=document.createElement('select');select.id='npc-town-route';
    for(const town of ROUTE_DATA.towns){const o=document.createElement('option');o.value=String(town.id);o.textContent=town.name;select.append(o)}
    select.value=String(ROUTE_DATA.towns.find(t=>t.id!==map.id)?.id||ROUTE_DATA.towns[0].id);
    const go=document.createElement('button');go.textContent='回答：前往城鎮';go.addEventListener('click',()=>takeNpcTown(select.value));$('npc-answers').append(select,go);
  });
  if(npc.role==='guard')answer('詢問通行',()=>{
    if(!npcReady())return;
    const gate=map.blockedPortals.find(p=>p.npcSequence===npc.sequence&&(p.object_index===undefined||p.object_index===npc.object_index));
    if(gate)showBlocked(gate);
  });
  if(!npc.introduction&&!npc.guildButler&&!boats.length&&!passages.length&&!['town_service','guard'].includes(npc.role))$('npc-line').textContent='這位 NPC 的對話尚未接入。';
  if(!$('npc-dialog').open)$('npc-dialog').showModal();return true;
}
async function takeNpcTown(value){
  if(!npcReady()||conversationNpc.npc.role!=='town_service')return false;
  const town=ROUTE_DATA.towns.find(t=>t.id===Number(value));if(!town)return false;
  await visit(town.id);if(!busy)say('經 NPC 交談前往'+town.name+'（探索捷徑）。');return !busy;
}
function boatNotice(){const boat=ROUTE_DATA.boats[Number($('boat-route').value)];$('boat-destination').textContent=boat&&boat.from===map.id?boat.notice:'請選擇船班。';$('boat-confirm').disabled=!boat||!!boat.disabled;}
function openBoatDialog(npc,to=null){
  if(!npcReady()||conversationNpc.npc!==npc)return false;
  const choices=ROUTE_DATA.boats.map((b,index)=>({...b,index})).filter(b=>npcMatchesService(npc,b));if(!choices.length)return false;
  $('boat-route').replaceChildren();
  for(const b of choices){const o=document.createElement('option');o.value=String(b.index);o.textContent=(b.disabled?'未開放 · ':'')+byId.get(b.to).name;o.disabled=!!b.disabled;$('boat-route').append(o)}
  $('boat-route').value=String((choices.find(b=>b.to===to&&!b.disabled)||choices.find(b=>!b.disabled)||choices[0]).index);boatNotice();
  $('npc-dialog').close();$('boat-dialog').showModal();return true;
}
function showBoat(to=null,npc=null){
  const boat=ROUTE_DATA.boats.find(b=>b.from===map.id&&(to===null||b.to===to)&&(!npc||npcMatchesService(npc,b)));
  if(!boat)return false;
  npc=npc||npcForService(boat);if(!npc)return false;
  return beginNpcInteraction(npc,{kind:'boat',to});
}
async function takeBoat(to=null,tag=null){
  const boat=to===null?ROUTE_DATA.boats[Number($('boat-route').value)]:ROUTE_DATA.boats.find(b=>b.from===map.id&&b.to===to&&(tag===null||b.tag===tag));
  if(!boat||boat.disabled||!npcReady('boat-dialog')||!npcMatchesService(conversationNpc.npc,boat))return false;
  const from=map.name,arrival=nearestArrival(byId.get(boat.to),boat.tag);
  await visit(boat.to,{...arrival,tagId:boat.tag},from+'（搭船）');
  if(!busy)say('搭船抵達'+map.name+'，使用原始碼頭 TAG '+boat.tag+'。');return !busy;
}
function openPassageDialog(p){
  if(!npcReady()||!ROUTE_DATA.passages.includes(p)||!npcMatchesService(conversationNpc.npc,p))return false;
  pendingPassage=p;$('passage-route').replaceChildren();
  for(const [index,q] of ROUTE_DATA.passages.entries())if(npcMatchesService(conversationNpc.npc,q)){
    const o=document.createElement('option');o.value=String(index);o.textContent=(q.disabled?'未開放 · ':'')+byId.get(q.to).name;o.disabled=!!q.disabled;$('passage-route').append(o);
  }
  $('passage-route').value=String(ROUTE_DATA.passages.indexOf(p));passageNotice();
  $('npc-dialog').close();$('passage-dialog').showModal();return true;
}
function passageNotice(){
  const p=pendingPassage;
  $('passage-name').textContent=p?.name||'NPC 傳送';$('passage-notice').textContent=p?.disabled?(p.reason||'目前未開放。'):(p?.notice||'請選擇目的地。');
  $('passage-confirm').disabled=!p||!!p.disabled;
}
function showPassage(p){
  if(busy||!ROUTE_DATA.passages.includes(p)||p.from!==map.id)return false;
  const npc=npcForService(p);return npc?beginNpcInteraction(npc,{kind:'passage',service:p}):false;
}
async function takePassage(){
  const p=pendingPassage;
  if(!p||p.disabled||!ROUTE_DATA.passages.includes(p)||!npcReady('passage-dialog')||!npcMatchesService(conversationNpc.npc,p))return false;
  const from=map.name,arrival=nearestArrival(byId.get(p.to),p.tag);
  await visit(p.to,{...arrival,tagId:p.tag},from+'（NPC探索通行）');
  if(!busy)say('經 NPC 交談抵達'+map.name+'，採原始 TAG '+p.tag+'（探索通行）。');return !busy;
}
function interactNpc(npc){return beginNpcInteraction(npc)}
function updateEquipment(){
  if(crossOutBodyLocked()){$('equip-mainhand').value=String(equipment.mainhand);return false}
  const selected=Number($('equip-mainhand').value),check=selected?weaponEligibility(selected):{ok:Number.isInteger(selected)};
  if(!check.ok){$('equip-mainhand').value=String(equipment.mainhand);$('equipment-slot-description').textContent=check.reason||'請選擇可用的武器';return false}
  for(const slot of ROUTE_DATA.items.equipment.slots){
    const ident=Number($('equip-'+slot.id).value);
    equipment[slot.id]=ROUTE_DATA.items.equipment.accessoryItemIds.includes(ident)?ident:0;
  }
  equipment.mainhand=selected;
  void loadPlayerWeapon(equipment.mainhand);refreshEquipmentDisplay();return true;
}
function refreshEquipmentDisplay(){
  const percent=Object.values(equipment).reduce((total,id)=>total+(ROUTE_DATA.items.items.find(i=>i.id===id)?.moveSpeedPercent||0),skillStatus.sum('moveSpeedPercent'));
  speed=baseSpeed*(1+percent/100);
  const count=[equipment.accessory1,equipment.accessory2].filter(Boolean).length,weapon=weaponItem(equipment.mainhand);
  $('equipment-summary').textContent=`${weapon?.name||'未持武'} · 飾品 ${count}/2 · 走速 ${100+percent}%`;
  $('equipment-speed').textContent=`探索走速 ${100+percent}%（${Math.round(speed)} px/s）`;
  $('equipment-weapon-range').textContent=weaponAttackReferenceText(weapon)||'未裝備可計算攻擊範圍的武器';
  for(const [slot,img] of equipmentSlotImages){
    const item=ROUTE_DATA.items.items.find(i=>i.id===equipment[slot]);
    img.hidden=!item;if(item){img.src=item.icon;img.alt=item.name}
  }
  refreshWeaponChoices();
  if(typeof renderLicense==='function')renderLicense();
}
function refreshWeaponChoices(){
  for(const [id,picker]of equipmentPickers){picker.button.textContent=equipment.mainhand===id?'已裝備 · 卸下':'裝備';
    picker.button.disabled=equipment.mainhand!==id&&!weaponEligibility(id).ok;
    picker.button.title=equipment.mainhand===id?'卸下主手武器':weaponEligibility(id).reason||'裝入主手';
  }
}
function setupNativeEquipment(){
  const layout=ROUTE_DATA.nativeUi?.equipment;if(!layout)return;
  const panel=$('equipment-native'),background=document.createElement('img');
  panel.style.width=layout.width+'px';panel.style.height=layout.height+'px';
  background.src=layout.image;background.alt='原版10槽裝備欄';background.className='native-equipment-background';
  panel.append(background);
  for(const slot of layout.slots){
    const isAccessory=slot.id==='accessory1'||slot.id==='accessory2',isWeapon=slot.id==='mainhand';
    const control=document.createElement(isAccessory||isWeapon?'label':'button');
    control.className='native-equipment-slot';control.title=slot.name+'：'+slot.note;
    control.dataset.nativeSlot=slot.nativeSlot;control.setAttribute('aria-label',slot.name+'：'+slot.note);
    Object.assign(control.style,{left:slot.x+'px',top:slot.y+'px',width:slot.width+'px',height:slot.height+'px'});
    if(isAccessory||isWeapon){
      const select=$('equip-'+slot.id),img=document.createElement('img');
      img.hidden=true;img.className='native-equipment-item';
      select.className='native-equipment-picker';select.setAttribute('aria-label',slot.name+'，選擇'+(isWeapon?'武器':'飾品')+'或卸下');
      select.addEventListener('focus',()=>{$('equipment-slot-description').textContent=slot.name+'：點選可裝卸本機'+(isWeapon?'武器。走路收武器，近身攻擊時持武。':'示範飾品。')});
      equipmentSlotImages.set(slot.id,img);control.append(img,select);
    }else{
      control.type='button';control.addEventListener('click',()=>{$('equipment-slot-description').textContent=slot.name+'：'+slot.note+'。此槽尚未接入裝備，沒有套用角色或外觀效果。'});
    }
    panel.append(control);
  }
  $('equipment-controls').hidden=true;
}
function setupEquipment(){
  $('equipment-open')?.addEventListener('click',openEquipmentPanel);
  for(const slot of ROUTE_DATA.items.equipment.slots){
    const select=$('equip-'+slot.id),none=document.createElement('option');none.value='0';none.textContent='未裝備';select.append(none);
    for(const item of ROUTE_DATA.items.items.filter(i=>ROUTE_DATA.items.equipment.accessoryItemIds.includes(i.id))){const option=document.createElement('option');option.value=String(item.id);option.textContent=item.name+'（探索走速 +'+item.moveSpeedPercent+'%）';select.append(option)}
    select.value=String(equipment[slot.id]);select.addEventListener('change',updateEquipment);
  }
  const weaponSelect=$('equip-mainhand');refreshMainhandPicker();weaponSelect.addEventListener('change',updateEquipment);
  for(const item of ROUTE_DATA.items.items){
    const card=document.createElement('article');card.className='item-card';const icon=document.createElement('img');icon.src=item.icon;icon.alt=item.name;icon.width=37;icon.height=37;
    const body=document.createElement('div'),name=document.createElement('strong');name.textContent=item.name;
    const details=document.createElement('p');details.textContent=item.category+' · '+(item.slot==='weapon'?'主手 · Lv.'+item.levelRequirement:item.preparedOnly?'收藏預覽，尚未套用效果':'飾品可裝入兩格，探索走速 +'+item.moveSpeedPercent+'%');
    const stats=document.createElement('small');stats.textContent=Object.entries(item.stats).map(([k,v])=>k+' '+v).join(' · ');
    body.append(name,details,stats);
    if(item.slot==='weapon'){const button=document.createElement('button');button.type='button';
      button.addEventListener('click',()=>{weaponSelect.value=String(equipment.mainhand===item.id?0:item.id);updateEquipment()});
      equipmentPickers.set(item.id,{button});body.append(button)}
    card.append(icon,body);$('item-cards').append(card);
  }
  $('equipment-notice').textContent='各 +5% 依你的記憶作探索預覽；原版百分比與同款疊加公式尚未核實。'+ROUTE_DATA.items.equipment.notice;
  $('equipment-limits').textContent='已備妥十類武器的本機測試品；測試場可切換男女與服裝套組。這些並非原帳號背包。攻擊與受擊沿用原圖，稻草人不會死亡，暫不計傷害、命中與掉落。其他物品的效果與外觀尚未全面接入。';
  setupNativeEquipment();
  updateEquipment();
}
function openEquipmentPanel(){
  if(typeof nativeInventoryUiState!=='undefined'&&nativeInventoryUiState.ready)return openNativeEquipment();
  if(busy||crossOutBodyLocked())return false;
  cancelStrawAttack();cancelPlayerAction();cancelNpcInteraction();keys.clear();path=[];walkGoal=null;walking=false;
  refreshMainhandPicker();refreshEquipmentDisplay();$('equipment-dialog').showModal();return true;
}
function refreshMainhandPicker(){
  const select=$('equip-mainhand');select.replaceChildren();const none=document.createElement('option');none.value='0';none.textContent='未裝備';select.append(none);
  for(const id of testBag.keys()){
    const row=arenaItem(id);if(row?.slot!=='mainhand')continue;
    const item=weaponItem(id),option=document.createElement('option');if(!item)continue;
    option.value=String(item.id);option.textContent=item.name+' · '+playerFamilyLabel(weaponData.families[item.category]);select.append(option);
  }
  select.value=String(equipment.mainhand);
}
function trimImageCache(){
  while(cache.size>3)cache.delete(cache.keys().next().value);
  const keep=new Set([hero.image,...weaponData.presets.map(p=>p.image),...(weaponData.base?.images||[]),ROUTE_DATA.strawHurt?.asset.image]);
  const markers=new Set(),npcs=new Set();
  for(const id of cache.keys()){
    const m=byId.get(id);
    keep.add(m.background);
    for(const item of [...m.objects,...(m.parallaxLayers||[]),...(m.animatedEffects||[])])keep.add(item.image);
    for(const sequence of mapMarkerSequences(m))markers.add(sequence);
    for(const npc of m.npcs)npcs.add(npc.sequence);
  }
  for(const sequence of markers){const def=markerDefs.get(sequence);if(def)keep.add(markerURL(def))}
  for(const sequence of npcs){const def=npcDefs.get(sequence);if(def)keep.add(def.image)}
  for(const sequence of markerImages.keys())if(!markers.has(sequence))markerImages.delete(sequence);
  for(const sequence of npcImages.keys())if(!npcs.has(sequence))npcImages.delete(sequence);
  for(const key of motionActiveAssets)keep.add(motionData.assets[key].image);
  for(const src of imageCache.keys())if(!keep.has(src))imageCache.delete(src);
}
async function visit(id,arrival=null,via=null){
  const next=byId.get(id);if(!next)return;
  clearCommittedSkillFields();
  clearProfessionCasts();
  closeNativeInventoryUI();closeNativeInterfaceWindows();
  cancelNpcInteraction();
  cancelStrawAttack();
  cancelPlayerAction();
  const ticket=++token;busy=true;keys.clear();path=[];walkGoal=null;walking=false;hasMoved=false;blockedFlash=null;
  for(const id of ['gate-dialog','boat-dialog','passage-dialog','npc-dialog','equipment-dialog','license-dialog','player-actions-dialog','arena-dialog'])if($(id)?.open)$(id).close();pendingPassage=null;
  arenaState.context=null;
  updateTravel();
  $('loading').style.display='grid';$('loading').textContent='載入 '+next.name+'…';$('map-name').textContent=next.name;
  renderQuickMaps();
  try{
    if(typeof loadPreviewMap==='function'){
      await loadPreviewMap(id);
      if(ticket!==token)return;
    }
    let loaded=cache.get(id);
    if(!loaded){
      const [bg,h,objects,parallax,effects]=await Promise.all([image(next.background),image(hero.image),
        Promise.all(next.objects.map(o=>image(o.image))),
        Promise.all((next.parallaxLayers||[]).map(o=>image(o.image))),
        Promise.all((next.animatedEffects||[]).map(o=>image(o.image)))]);
      loaded={bg,hero:h,objects,parallax,effects};
    }
    if(ticket!==token)return;
    cache.delete(id);cache.set(id,loaded);trimImageCache();
    map=next;assets=loaded;actor={...(arrival||map.spawn)};gateCooldown=1.5;anim=0;effectTime=0;
    prepareActorMotion(map);
    prepareStrawExercise();
    arrivalBlocked=new Set(map.portals.filter(p=>Math.hypot(actor.x-p.x,actor.y-p.y)<=p.triggerRadius+8).map(p=>p.event));
    blockedNotified=new Set([...map.blockedPortals,...map.conditionalPortals,...(map.guildPortals||[])].filter(p=>Math.hypot(actor.x-p.x,actor.y-p.y)<=p.triggerRadius+8).map(p=>p.key));
    if(!AgoGrid.allowed(map,Math.floor(actor.x/32),Math.floor(actor.y/32)))throw new Error('原生落點不在可走格，已停止套用。');
    gridMask=null;busy=false;followActor();renderLicense();
    $('loading').style.display='none';$('map-id').textContent=`${map.stem} · ${map.cols} × ${map.rows} 原始格`;
    $('kind').textContent=map.category==='guild_hall'?'冒險聯盟公會大廳':map.category==='guild_room'?'個人公會房間・探索預覽':map.category==='scheduled_event_relic'?'活動遺跡・探索展示':map.family|| (map.description?'野外地圖・原始怪物說明':'城鎮／入口地圖');
    $('wild').textContent=map.description||'本圖未在地圖說明列野怪。';
    $('fidelity').textContent='已接入原始阻擋格、物件位置、入口與 TAG 落點。'+(map.category==='scheduled_event_relic'?'活動場景僅供探索，未執行週期開放、佔點、勝負或獎勵。':map.category==='challenge_dungeon'?'挑戰樓層供探索，Boss、資格與獎勵尚未還原。':'')+(map.portals.some(p=>p.conditionNote)?'任務分歧暫採一般探索路線。':'');
    $('counts').textContent=`步行出口 ${map.portals.length} 個 · 條件機關 ${map.conditionalPortals.length} 個 · NPC通行 ${ROUTE_DATA.passages.filter(p=>p.from===map.id).length} 個 · 封閉入口 ${map.blockedPortals.length} 個 · 生成器 ${map.generators.length} 個`;
    $('mini-image').src=map.overview;$('mini-image').alt=map.name+'全景';$('probe-panel').hidden=true;
    mapCoordinatesChanged();
    if(!corridor.ids.includes(id))corridor=corridors.find(r=>r.ids.includes(id))||corridor;
    renderRoute();updateExits();updateTravel();
    say(via?`從${via}傳送抵達${map.name}，採目的地原生 TAG ${arrival.tagId} 落點。`:`檢視 ${map.name}。點地面尋路；點障礙會選附近可達落點，鏡頭固定跟隨角色。`);
    refresh();
    loadMapFallbackImages(map,ticket);
  }catch(error){
    if(ticket!==token)return;
    busy=true;
    const message=document.createElement('p'),retry=document.createElement('button');
    message.textContent=error.message;retry.type='button';retry.textContent='重試載入';
    retry.addEventListener('click',()=>void visit(id,arrival,via));message.append(retry);
    $('loading').replaceChildren(message);say(error.message);
  }
}
function markerURL(def){return def.file.startsWith('starter_research/')?def.file:'starter_research/monster_markers/'+def.file}
function mapMarkerSequences(m){
  const sequences=new Set(m.generators.map(g=>g.sequence));
  for(const group of ROUTE_DATA.motionSpec?.maps?.[m.id]?.monsterGroups||[])sequences.add(group.sequence);
  return sequences;
}
function loadMapFallbackImages(m,ticket){
  const request=(sequence,src,images)=>{
    if(!src||images.has(sequence))return;
    image(src).then(im=>{if(ticket===token)images.set(sequence,im)}).catch(()=>{});
  };
  for(const sequence of mapMarkerSequences(m)){
    const def=markerDefs.get(sequence);
    if(def)request(sequence,markerURL(def),markerImages);
  }
  for(const sequence of new Set(m.npcs.map(n=>n.sequence)))request(sequence,npcDefs.get(sequence)?.image,npcImages);
}
function refresh(){
  refreshResourceHud();
  skillStatus.refresh();
  refreshAttackInspector();
  if(typeof refreshCombatStatistics==='function')refreshCombatStatistics();
  refreshSkillDemo();
  refreshPracticePanel();
  if(typeof monsterBookState!=='undefined'&&monsterBookState.nodes.dialog?.open)refreshMonsterBook();
  refreshSkillHotbar();
  refreshNativeInventoryUI();nativeInterfaceRefresh();
  $('arena-return').hidden=!inTestArena();
  refreshMapCoordinates();
  const dot=$('mini-dot'),left=actor.x/map.width*100+'%',top=actor.y/map.height*100+'%';
  if(dot.style.left!==left)dot.style.left=left;
  if(dot.style.top!==top)dot.style.top=top;
  Object.assign(canvas.dataset,{actorX:actor.x,actorY:actor.y,cameraX:camera.x,cameraY:camera.y,zoom,pathLength:path.length,mapId:map.id});
}
function requestWalk(point,quiet=false){
  if(busy||crossOutBodyLocked())return false;
  cancelNpcInteraction();
  cancelStrawAttack();
  cancelPlayerAction();
  const x=Math.floor(point.x/map.cellSize),y=Math.floor(point.y/map.cellSize);
  const result=AgoGrid.plan(map,actor,point);
  if(!result){blockedFlash={x,y,time:.7};say(path.length?'這裡附近沒有合適落點，繼續原本的行走路徑。':'這裡附近沒有角色可抵達的落點。');return false}
  if(result.snapped&&path.length&&Math.floor(result.target.x/map.cellSize)===Math.floor(actor.x/map.cellSize)&&Math.floor(result.target.y/map.cellSize)===Math.floor(actor.y/map.cellSize)){say('目前已是這個點擊位置附近的可達處，繼續原本路徑。');return false}
  path=result.path;walkGoal=result.target;hasMoved=true;
  if(!quiet)say(result.snapped?'已改走最接近點擊位置、角色能抵達的落點。':`已找到沿原始可走格的路徑，共 ${path.length} 個路點。`);
  return true;
}
function goRoute(direction){
  if(busy||corridor.sequential===false)return;
  const i=corridor.ids.indexOf(map.id),target=byId.get(corridor.ids[i+direction]);if(i<0||!target)return;
  const p=portalTo(target.id);if(!p){const gate=map.conditionalPortals.find(g=>g.choices.some(c=>c.to===target.id&&!c.disabled));if(gate){walkToBlocked(gate);return}const service=ROUTE_DATA.passages.find(p=>p.from===map.id&&p.to===target.id);if(service){showPassage(service);return}if(ROUTE_DATA.boats.some(p=>p.from===map.id&&p.to===target.id)){showBoat(target.id);return}say('沒有核對到這段主線的原生入口。');return}
  walkToPortal(p);
}
function walkToPortal(p){
  if(busy)return;
  if(!AgoGrid.sameComponent(map,actor,p.approach)){say('這個出口位於另一側可走區，請先經其他出口繞行。');return}
  // Explicitly walking back to the entrance is allowed; passive arrival is not.
  arrivalBlocked.delete(p.event);
  if(requestWalk(p.approach,true))say(`正在步行前往${byId.get(p.to).name}。走入放大的入口範圍後換圖。`);
}
function worldPoint(event){const r=canvas.getBoundingClientRect();return AgoCoordinates.screenToWorld(map,{x:event.clientX-r.left,y:event.clientY-r.top},camera,zoom)}
function probe(point){
  const mob=motionMonsterAt(point);
  if(mob&&explorerFlag('spawn')){if(isTestCombatTarget(mob)&&startStrawAttack(mob))return true;const gen=map.generators.find(g=>g.object_index===mob.object_index);$('probe-panel').hidden=false;$('probe-panel').textContent=(gen?.name||mob.name||'魔物')+(mob.practice?'・已倒下，可按敵方重置。':'・游走預覽。原始生成TAG '+mob.tag+'；尚未開放戰鬥、追擊或重生。');return true}
  const gen=map.generators.find(g=>Math.hypot(point.x-g.x,point.y-g.y)<45);
  if(gen&&explorerFlag('spawn')){$('probe-panel').hidden=false;$('probe-panel').textContent=`生成器：${gen.name||gen.definition?.Name||gen.sequence}；生成控制座標 ${coordinateLabel(gen)}。`+(hasLiveGenerator(gen)?'此群已按原始數量及TAG建立游走預覽，控制位置並不是整群出生點。':'代表圖仍是配置參考；重生與範圍規則尚未執行。');return true}
  return false;
}
function enterPortal(p){
  if(p.disabled){showBlocked(p);return}
  const to=byId.get(p.to);if(!to)return;
  const source=map.name,point=nearestArrival(to,p.tag);
  visit(p.to,{...point,tagId:p.tag},source);
}
function canStep(point,previous){
  return AgoGrid.clearSegment(map,previous,point);
}
function checkPortals(){
  for(const p of map.portals)if(Math.hypot(actor.x-p.x,actor.y-p.y)>p.triggerRadius+8)arrivalBlocked.delete(p.event);
  if(!hasMoved||gateCooldown>0||(typeof pendingNpc!=='undefined'&&pendingNpc))return;
  // Enlarged gates may overlap the route to another exit. An explicit exit
  // goal keeps its own gate; ordinary ground/key movement still uses contact.
  const intended=walkGoal?map.portals.filter(p=>Math.hypot(walkGoal.x-p.approach.x,walkGoal.y-p.approach.y)<1):[];
  const nearby=map.portals.filter(p=>(!intended.length||intended.includes(p))&&!arrivalBlocked.has(p.event)&&Math.hypot(actor.x-p.x,actor.y-p.y)<=p.triggerRadius);
  nearby.sort((a,b)=>Math.hypot(actor.x-a.x,actor.y-a.y)-Math.hypot(actor.x-b.x,actor.y-b.y));
  if(nearby.length)enterPortal(nearby[0]);
}
function move(dt){
  let dx=0,dy=0;for(const k of keys){if(k==='a'||k==='arrowleft')dx--;if(k==='d'||k==='arrowright')dx++;if(k==='w'||k==='arrowup')dy--;if(k==='s'||k==='arrowdown')dy++}
  walking=false;
  if(dx||dy){cancelNpcInteraction();cancelStrawAttack();path=[];walkGoal=null;const length=Math.hypot(dx,dy),next={x:actor.x+dx/length*speed*dt,y:actor.y+dy/length*speed*dt};if(canStep(next,actor)){actor=next;walking=true;hasMoved=true}if(dx)facing=dx<0?-1:1}
  else if(path.length){let budget=speed*dt;while(path.length&&budget>0){const p=path[0],x=p.x-actor.x,y=p.y-actor.y,d=Math.hypot(x,y);if(d<.01){path.shift();continue}const amount=Math.min(d,budget),next={x:actor.x+x/d*amount,y:actor.y+y/d*amount};if(!canStep(next,actor)){path=[];say('路徑碰到不可通行格，已停止。');break}actor=next;walking=true;hasMoved=true;if(Math.abs(x)>.1)facing=x<0?-1:1;budget-=amount;if(amount>=d-.001)path.shift()}}
  if(walking)anim+=dt;else anim=0;
  gateCooldown=Math.max(0,gateCooldown-dt);
  checkPortals();
}
function parallaxRects(m,view){
  const groups=new Map(),layers=m.parallaxLayers||[];
  layers.forEach((layer,index)=>{const key=layer.misc_attrib+':'+layer.native_depth;if(!groups.has(key))groups.set(key,[]);groups.get(key).push({...layer,index})});
  const result=[];
  for(const entries of [...groups.values()].sort((a,b)=>a[0].native_depth-b[0].native_depth)){
    const x=Math.min(...entries.map(l=>l.left)),y=Math.min(...entries.map(l=>l.top));
    const width=Math.max(...entries.map(l=>l.left+l.width))-x,height=Math.max(...entries.map(l=>l.top+l.height))-y;
    const ratio=1-entries[0].misc_attrib/100;
    // Native camera ratios are preserved. Responsive coverage is a local
    // display policy: fit the whole original layer group, never invent tiles.
    const span=Math.max(0,m.width-view.width/view.zoom)*view.zoom*Math.abs(ratio);
    const scale=Math.max(view.zoom,(view.width+span)/width,view.height/height);
    const pan=Math.max(0,view.camera.x)*view.zoom*ratio;
    const offset=ratio<0?-span:0;
    for(const layer of entries)result.push({index:layer.index,x:(layer.left-x)*scale-pan+offset,
      y:(layer.top-y)*scale,width:layer.width*scale,height:layer.height*scale});
  }
  return result;
}
function drawParallax(){
  for(const rect of parallaxRects(map,{width:cw,height:ch,zoom,camera})){
    const im=assets.parallax?.[rect.index];if(im)ctx.drawImage(im,rect.x,rect.y,rect.width,rect.height);
  }
}
function mapEffectFrame(effect,time){
  let tick=((time*effect.ticksPerSecond)%effect.totalTicks+effect.totalTicks)%effect.totalTicks;
  for(const frame of effect.frames){if(tick<frame.holdTicks)return frame;tick-=frame.holdTicks}
  return effect.frames[0];
}
function drawMapEffects(){
  for(const [i,effect] of (map.animatedEffects||[]).entries()){
    const im=assets.effects?.[i];if(!im||!visible(effect))continue;
    const f=mapEffectFrame(effect,effectTime);
    ctx.save();ctx.globalCompositeOperation=effect.blend;
    ctx.drawImage(im,f.sx,f.sy,f.width,f.height,effect.left,effect.top,f.width,f.height);ctx.restore();
  }
}
function visible(o){return o.left+o.width>=camera.x&&o.top+o.height>=camera.y&&o.left<=camera.x+cw/zoom&&o.top<=camera.y+ch/zoom}
function text(value,x,y,color='#e9f5ef'){ctx.font='12px "Microsoft JhengHei",sans-serif';ctx.textAlign='center';ctx.strokeStyle='#11232ddc';ctx.lineWidth=3/Math.max(.5,zoom);ctx.fillStyle=color;ctx.strokeText(value,x,y);ctx.fillText(value,x,y)}
function drawActor(){
  if(skillScenes.drawBody()){
    const labelHeight=skillDemoState.active?.scene?.s.effect===232?210:140;
    if(zoom>.3)text(localCharacterName,actor.x,actor.y-labelHeight,'#fff1c7');
    return;
  }
  drawWeaponTrails();
  const pose=playerPose(),definition=pose?.definition||hero,a=pose?.action||hero.actions.find(a=>a.action===(walking?'run':'wait'));
  const f=pose?.frame??(walking?Math.floor(anim/.11)%a.frame_count:0),[w,h]=pose?.canvas||definition.canvas,[px,py]=pose?.pivot||definition.pivot;
  ctx.fillStyle='#12232f44';ctx.beginPath();ctx.ellipse(actor.x,actor.y,22,7,0,0,Math.PI*2);ctx.fill();
  ctx.save();ctx.translate(actor.x,actor.y);ctx.scale(-facing,1);ctx.drawImage(pose?.image||assets.hero,f*w,a.row*h,w,h,-px,-py,w,h);drawHeldWeapon(pose?.weapon);ctx.restore();if(zoom>.3)text(localCharacterName,actor.x,actor.y-py-12,'#fff1c7');
}
function drawGenerator(g){
  const def=markerDefs.get(g.sequence),im=markerImages.get(g.sequence);
  if(g.previewMode==='marker_only'){ctx.strokeStyle='#e6c68b';ctx.lineWidth=2/zoom;ctx.beginPath();ctx.ellipse(g.x,g.y,14,7,0,0,Math.PI*2);ctx.stroke();if(zoom>.45)text(g.displayLabel||((g.name||def?.name||'怪物')+'・配置參考'),g.x,g.y-17,'#e6c68b');return}
  if(g.role==='monster'){
    const pose=drawMotionPose('monsters',g.sequence,g.x,g.y,motionClock+(g.object_index%13)/13);
    if(pose){if(zoom>.45)text(g.displayLabel||(def?.name+'・配置參考'),g.x,pose.top-8,'#ffd7b2');return}
  }
  if(def&&im){ctx.globalAlpha=.85;ctx.drawImage(im,g.x-def.origin_x,g.y-def.origin_y);ctx.globalAlpha=1;if(zoom>.45)text(g.displayLabel||(def.name+'・配置參考'),g.x,g.y-def.origin_y-8,'#ffd7b2')}
  else {ctx.fillStyle='#e9a173';ctx.beginPath();ctx.arc(g.x,g.y,7,0,Math.PI*2);ctx.fill()}
}
function npcAt(point){
  return map.npcs.find(n=>{const d=npcDefs.get(n.sequence),p=npcMotionPosition(n);return Math.hypot(point.x-p.x,point.y-p.y)<42||(d&&point.x>=p.x-d.origin_x&&point.x<=p.x-d.origin_x+d.width&&point.y>=p.y-d.origin_y&&point.y<=p.y-d.origin_y+d.height)})
}
function drawNpc(npc){
  const def=npcDefs.get(npc.sequence);if(!def)return;
  const state=npcMotionState(npc),p=state||npc;
  const pose=drawMotionPose('npcs',npc.sequence,p.x,p.y,state?.clock??(motionClock+(npc.object_index%17)/17),!!state?.walking,state?.hasMoved?state.facing:0);
  if(!pose){
    const im=npcImages.get(npc.sequence);if(!im)return;
    ctx.drawImage(im,p.x-def.origin_x,p.y-def.origin_y);
  }
  text(npc.displayName||def.name,p.x,(pose?.top??(p.y-def.origin_y))-9,'#d0e6ff');
}
function drawWorldMarkers(){
  for(const p of map.portals){
    ctx.fillStyle='#89e4df10';ctx.strokeStyle='#9df6ed88';ctx.lineWidth=1.5/zoom;ctx.beginPath();ctx.arc(p.x,p.y,p.triggerRadius,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.strokeStyle='#b5fff2';ctx.lineWidth=2/zoom;ctx.beginPath();ctx.ellipse(p.x,p.y,24,12,0,0,Math.PI*2);ctx.stroke();
    if(zoom>.3)text('→ '+byId.get(p.to).name,p.x,p.y+34,'#b5fff2');
  }
  for(const p of map.blockedPortals){
    const eventRelic=p.style==='event_relic';ctx.strokeStyle=eventRelic?'#c89bffaa':'#da9a8a88';ctx.fillStyle=eventRelic?'#c89bff18':'#cc6a5610';ctx.lineWidth=1.5/zoom;ctx.setLineDash([7/zoom,6/zoom]);
    ctx.beginPath();ctx.arc(p.x,p.y,p.triggerRadius,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.setLineDash([]);
    ctx.strokeStyle=eventRelic?'#c89bff':'#e8ac97';ctx.beginPath();ctx.moveTo(p.x-9,p.y-9);ctx.lineTo(p.x+9,p.y+9);ctx.moveTo(p.x+9,p.y-9);ctx.lineTo(p.x-9,p.y+9);ctx.stroke();
    text(p.style==='event_relic'?p.name+' · 未開放':'禁止通行 · '+p.name,p.x,p.y+32,p.style==='event_relic'?'#c89bff':'#efc0ad');
  }
  for(const p of map.conditionalPortals){
    ctx.strokeStyle='#ecc889aa';ctx.fillStyle='#ecc88915';ctx.lineWidth=1.5/zoom;ctx.setLineDash([5/zoom,5/zoom]);
    ctx.beginPath();ctx.arc(p.x,p.y,p.triggerRadius,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.setLineDash([]);
    ctx.beginPath();ctx.ellipse(p.x,p.y,25,12,0,0,Math.PI*2);ctx.stroke();text('任務／副本入口',p.x,p.y+33,'#ecc889');
  }
  for(const npc of map.npcs){
    const position=npcMotionPosition(npc);
    const color=npc.role==='guard'||npc.guardNpc?'#e8ac97':npc.role==='boat'?'#a5f4dc':'#abd7ff';
    ctx.strokeStyle=color;ctx.fillStyle=color+'18';ctx.lineWidth=2/zoom;
    ctx.beginPath();ctx.ellipse(position.x,position.y,31,15,0,0,Math.PI*2);ctx.fill();ctx.stroke();
    text(npc.role==='boat'?'交談・搭船':npc.role==='passage'?(npc.guardNpc?'交談・帶路':'交談・通行'):'交談',position.x,position.y+29,color);
  }
  for(const p of map.guildPortals||[]){
    ctx.strokeStyle='#c5c2ffbb';ctx.fillStyle='#b8b0ff18';ctx.lineWidth=1.5/zoom;
    ctx.beginPath();ctx.arc(p.x,p.y,p.triggerRadius,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.beginPath();ctx.ellipse(p.x,p.y,25,12,0,0,Math.PI*2);ctx.stroke();
    text('個人公會・入口',p.x,p.y+33,'#d1c9ff');
  }
}
function render(){
  ctx.fillStyle='#101d25';ctx.fillRect(0,0,cw,ch);if(busy||!assets)return;
  followActor();
  drawParallax();
  ctx.save();ctx.scale(zoom,zoom);ctx.translate(-camera.x,-camera.y);
  const sx=Math.max(0,camera.x),sy=Math.max(0,camera.y),sw=Math.min(map.width-sx,cw/zoom),sh=Math.min(map.height-sy,ch/zoom);
  if(sw>0&&sh>0)ctx.drawImage(assets.bg,sx,sy,sw,sh,sx,sy,sw,sh);
  if(explorerFlag('grid')){gridMask??=maskFor(map);ctx.drawImage(gridMask,0,0,map.width,map.height)}
  drawCoordinateGrid();
  if(path.length){ctx.beginPath();ctx.moveTo(actor.x,actor.y);for(const p of path)ctx.lineTo(p.x,p.y);ctx.strokeStyle='#fff5a9bb';ctx.lineWidth=2/zoom;ctx.stroke()}
  if(walkGoal){ctx.strokeStyle='#ffe5a4';ctx.lineWidth=2/zoom;ctx.beginPath();ctx.ellipse(walkGoal.x,walkGoal.y,9,4.5,0,0,Math.PI*2);ctx.stroke()}
  if(blockedFlash){ctx.strokeStyle='#ff8f9d';ctx.lineWidth=3/zoom;ctx.strokeRect(blockedFlash.x*32,blockedFlash.y*32,32,32)}
  skillScenes.draw(true);
  const entities=[];
  for(const [i,o] of map.objects.entries())if(visible(o))entities.push({y:o.sortY,draw:()=>ctx.drawImage(assets.objects[i],o.left,o.top)});
  if(explorerFlag('spawn')){for(const gen of map.generators)if(!hasLiveGenerator(gen))entities.push({y:gen.y,draw:()=>drawGenerator(gen)});
    for(const monster of motionWorld?.monsters||[])entities.push({y:monster.y,draw:()=>drawLiveMonster(monster)})}
  for(const npc of map.npcs)entities.push({y:npcMotionPosition(npc).y,draw:()=>drawNpc(npc)});
  entities.push({y:actor.y,draw:drawActor});entities.sort((a,b)=>a.y-b.y);for(const e of entities)e.draw();
  drawMapEffects();
  drawCombatVisuals();
  drawCommittedSkillFields();
  drawProfessionCasts();
  skillScenes.draw(false);
  drawMotionRanges();
  drawStrawExercise();
  drawAttackFlights();
  drawWorldMarkers();
  drawTargetLock();
  drawCoordinateMark();
  ctx.restore();
  if(practiceState.feedback?.left>0){
    const feedback=practiceState.feedback;
    const point=AgoCoordinates.worldToScreen(map,actor,camera,zoom);
    ctx.save();ctx.font='bold 14px "Microsoft JhengHei",sans-serif';ctx.textAlign='center';
    const w=ctx.measureText?.(feedback.message)?.width||90;
    const x=Math.min(cw-w/2-12,Math.max(w/2+12,point.x)),y=Math.max(20,point.y-143);
    ctx.globalAlpha=Math.min(1,feedback.left*5);
    ctx.fillStyle='#18120ee3';ctx.fillRect(x-w/2-9,y-17,w+18,25);
    ctx.fillStyle='#ffdf99';ctx.fillText(feedback.message,x,y+1);ctx.restore();
  }
}
function npcUiOpen(){return $('npc-dialog').open||$('boat-dialog').open||$('passage-dialog').open||$('guild-room-dialog').open}
function tick(time){
  const elapsedSeconds=lastTime?Math.max(0,(time-lastTime)/1000):0;
  const dt=Math.min(elapsedSeconds,.08);lastTime=time;
  noteAnimationFrame(time,dt);
  if(typeof stepCombatStatistics==='function')stepCombatStatistics(elapsedSeconds);
  if(!busy)effectTime+=dt;
  if(!busy)stepActorMotion(dt);
  if(!busy)stepResourceRecovery(elapsedSeconds);
  if(!busy&&!$('gate-dialog').open&&!npcUiOpen()&&!$('equipment-dialog').open&&(!$('license-dialog').open||$('license-dialog').dataset.nativeNonmodal==='true')&&!($('player-actions-dialog')?.open)&&!$('arena-dialog').open){
    if(!playerIsSwinging()&&!playerActionState.key)move(dt);else walking=false;
    if(!busy)stepDemoSkill(dt,elapsedSeconds);if(!busy)stepPlayerAction(dt);if(!busy)stepStrawAttack(dt);if(!busy)stepCombatVisuals(dt);if(!busy)stepPracticeEnemy(dt);if(!busy)checkNpcInteraction();
    if(!busy&&!pendingNpc&&!npcUiOpen())checkBlockedPortals();
    if(!busy&&!pendingNpc&&!npcUiOpen()&&!$('gate-dialog').open)checkConditionalPortals();
    if(!busy&&!pendingNpc&&!npcUiOpen()&&!$('gate-dialog').open)checkGuildPortals();
    if(blockedFlash){blockedFlash.time-=dt;if(blockedFlash.time<=0)blockedFlash=null}
  }else if(!busy)skillStatus.step(elapsedSeconds);
  render();if(time-hudTime>100){refresh();hudTime=time}requestAnimationFrame(tick);
}
setupQuickMap();
$('boat-travel').addEventListener('click',()=>showBoat());$('boat-confirm').addEventListener('click',()=>takeBoat());$('boat-route').addEventListener('change',boatNotice);
$('close-boat').addEventListener('click',()=>{cancelNpcInteraction();canvas.focus({preventScroll:true})});
$('passage-confirm').addEventListener('click',takePassage);
$('passage-route').addEventListener('change',()=>{const p=ROUTE_DATA.passages[Number($('passage-route').value)];if(p&&npcReady('passage-dialog')&&npcMatchesService(conversationNpc.npc,p)){pendingPassage=p;passageNotice();}});
$('close-passage').addEventListener('click',()=>{cancelNpcInteraction();canvas.focus({preventScroll:true})});
$('npc-close').addEventListener('click',()=>{cancelNpcInteraction();canvas.focus({preventScroll:true})});
for(const id of ['npc-dialog','boat-dialog','passage-dialog','guild-room-dialog'])$(id).addEventListener('cancel',cancelNpcInteraction);
$('guild-room-confirm').addEventListener('click',()=>takeGuildRoom($('guild-room-select').value));
$('close-guild-room').addEventListener('click',()=>{cancelNpcInteraction();canvas.focus({preventScroll:true})});
$('close-gate').addEventListener('click',()=>{$('gate-dialog').close();canvas.focus({preventScroll:true})});
setupArenaItems();
setupEquipment();
setupCharacterLicense();
setupResourceHud();
setupLocalProfileNames();
setupPlayerActions();
setupTestArena();
setupMapCoordinates();
setupAttackArt();
setupAttackInspector();
if(typeof setupCombatStatistics==='function')setupCombatStatistics();
setupCombatVisuals();
setupSkillDemo();
setupMonsterPractice();
setupMonsterBook();
setupProfessionPanel();
setupSkillHotbar();
skillStatus.setup();
setupNativeInventoryUI();setupNativeInterface();
if(document.baseURI)void skillScenes.load();
$('equipment-close').addEventListener('click',()=>{$('equipment-dialog').close();canvas.focus({preventScroll:true})});
$('fit').addEventListener('click',showOverview);$('close-overview').addEventListener('click',()=>{$('overview-dialog').close()});
canvas.addEventListener('pointerdown',event=>{if(busy||event.button!==0)return;event.preventDefault();canvas.focus({preventScroll:true});const p=worldPoint(event);if(event.shiftKey){markWorldCoordinate(p);return}if(handlePreparedProfessionPoint(p))return;const exitCore=map.portals.find(g=>((p.x-g.x)/40)**2+((p.y-g.y)/28)**2<=1);if(exitCore){walkToPortal(exitCore);return}const npc=npcAt(p);if(npc){interactNpc(npc);return}const blocked=[...map.blockedPortals,...map.conditionalPortals,...(map.guildPortals||[])].find(g=>Math.hypot(p.x-g.x,p.y-g.y)<=g.triggerRadius);if(blocked){walkToBlocked(blocked);return}const gate=map.portals.find(g=>Math.hypot(p.x-g.x,p.y-g.y)<=g.triggerRadius);if(gate)walkToPortal(gate);else if(!probe(p))requestWalk(p)});
canvas.addEventListener('pointermove',event=>{if(!busy)refreshCoordinateHover(event)});
canvas.addEventListener('pointerleave',()=>{coordinateState.hover=null;coordinateState.pointer=null;canvas.style.cursor='crosshair';$('hover').textContent='游標座標 —'});
canvas.addEventListener('wheel',event=>event.preventDefault(),{passive:false});
function handleWorldKeydown(event){
  // Dismissing a native panel must also work from its text field or while a
  // route is active; it must not fall through to opening another system box.
  if(!event.defaultPrevented&&String(event.key).toLowerCase()==='escape'&&!skillHotbarModalOpen()&&handleNativeInterfaceKey(event))return;
  if(event.defaultPrevented||skillHotbarEditingTarget(event.target)||skillHotbarModalOpen())return;
  if(handleSkillHotkey(event))return;
  if(handleNativeInterfaceKey(event))return;
  if(busy||event.altKey||event.ctrlKey||event.metaKey)return;
  const k=String(event.key||'').toLowerCase(),moving=['w','a','s','d','arrowleft','arrowright','arrowup','arrowdown'].includes(k);
  if(crossOutBodyLocked()&&(moving||k==='escape')){event.preventDefault();return}
  if(moving){cancelStrawAttack();cancelPlayerAction();keys.add(k);event.preventDefault()}
  else if(k==='escape'){cancelStrawAttack();cancelPlayerAction();cancelNpcInteraction();path=[];walkGoal=null;keys.clear();event.preventDefault();say('已取消施放並停止行走與攻擊。')}
}
window.addEventListener('keydown',handleWorldKeydown);
window.addEventListener('keyup',event=>keys.delete(event.key.toLowerCase()));for(const receiver of [canvas,window])receiver.addEventListener('blur',()=>keys.clear());
$('mini').addEventListener('pointerdown',event=>{if(busy||event.button!==0)return;const p=minimapWorldPoint(event);if(!p)return;event.preventDefault();if(event.shiftKey)markWorldCoordinate(p);else requestWalk(p)});$('mini').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();followActor()}});
new ResizeObserver(resize).observe(canvas);resize();requestAnimationFrame(tick);visit(map.id);

};

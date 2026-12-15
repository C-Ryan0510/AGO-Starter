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

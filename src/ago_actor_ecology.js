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

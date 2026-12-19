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

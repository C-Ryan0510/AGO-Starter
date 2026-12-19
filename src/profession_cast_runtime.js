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

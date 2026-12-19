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

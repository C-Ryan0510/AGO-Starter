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

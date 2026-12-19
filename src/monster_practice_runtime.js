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

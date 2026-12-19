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

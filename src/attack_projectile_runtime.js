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

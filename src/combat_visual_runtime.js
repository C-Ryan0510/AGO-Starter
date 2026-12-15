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

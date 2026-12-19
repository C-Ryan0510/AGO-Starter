// Original poses loaded for the current map only. Movement remains a local preview.
const motionData=ROUTE_DATA.actorMotion,motionImages=new Map(),motionPending=new Set(),motionActiveAssets=new Set();
let motionWorld=null,motionClock=0;
function motionDefinition(kind,sequence){return motionData?.[kind]?.[String(sequence)]||null}
function motionAction(def,moving){return moving&&def?.actions.Run?def.actions.Run:def?.actions[def.idleAction]||def?.actions.Wait}
function motionFrame(action,time){
  if(!action?.sequence.length)return null;
  let tick=((time*action.ticksPerSecond)%action.totalTicks+action.totalTicks)%action.totalTicks;
  for(const step of action.sequence){if(tick<step.ticks)return step.frame;tick-=step.ticks}
  return action.sequence[0].frame;
}
function requestMotionAsset(key){
  if(motionImages.has(key)||motionPending.has(key))return;
  const asset=motionData.assets[key];if(!asset)return;
  motionPending.add(key);image(asset.image).then(im=>{if(motionActiveAssets.has(key))motionImages.set(key,im)}).catch(()=>{}).finally(()=>motionPending.delete(key));
}
function prepareActorMotion(m){
  const spec=ROUTE_DATA.motionSpec?.maps?.[String(m.id)]||{monsterGroups:[],npcPaths:[]};
  motionWorld=AgoEcology.create(m,spec,AgoGrid);motionClock=0;motionActiveAssets.clear();
  const add=(kind,seq,run=false)=>{const def=motionDefinition(kind,seq);if(!def)return;const idle=motionAction(def,false);
    if(idle)motionActiveAssets.add(idle.asset);if(run&&def.actions.Run)motionActiveAssets.add(def.actions.Run.asset)};
  for(const npc of m.npcs)add('npcs',npc.sequence,motionWorld.npcs.some(n=>n.object_index===npc.object_index));
  for(const gen of m.generators)if(gen.previewMode!=='marker_only'&&gen.role==='monster')add('monsters',gen.sequence,motionWorld.monsters.some(n=>n.object_index===gen.object_index));
  for(const [key]of motionImages)if(!motionActiveAssets.has(key))motionImages.delete(key);
  for(const key of motionActiveAssets)requestMotionAsset(key);
  if($('monster-roam'))$('monster-roam').disabled=!motionWorld.monsters.length;
  if($('motion-summary'))$('motion-summary').textContent=map.id===41?'本機測試場：3具不死稻草人，位置為測試配置。':motionWorld.monsters.length?
    '本區游走預覽：毛毛60、稻草人10；分布仍為本機近似。點稻草人可依武器射程試打，尚無傷害與重生。':
    (motionWorld.npcs.length?'NPC待機動畫與原始路徑巡邏；走近交談時會停下。':'NPC與一般魔物顯示原始動作；服務人員保留駐點。');
}
function npcMotionState(npc){return motionWorld?.mapId===map.id?motionWorld.npcs.find(n=>n.object_index===npc.object_index):null}
function npcMotionPosition(npc){return npcMotionState(npc)||npc}
function motionPose(kind,sequence,moving,time){
  const def=motionDefinition(kind,sequence),action=motionAction(def,moving);if(!action)return null;
  const asset=motionData.assets[action.asset],im=motionImages.get(action.asset),index=motionFrame(action,time);
  if(!asset||!im||index===null)return null;
  return {asset,im,frame:asset.frames[index],zx:def.zoomX||1,zy:def.zoomY||1};
}
function drawMotionPose(kind,sequence,x,y,time,moving=false,facing=0){
  const pose=motionPose(kind,sequence,moving,time);if(!pose)return null;
  const {asset,im,frame,zx,zy}=pose;
  // Source orientation stays unchanged for stationary actors. Horizontal
  // facing while roaming is a local display policy, not recovered direction AI.
  const flip=facing>0;
  const bounds={left:x-(flip?asset.width-1-asset.origin_x:asset.origin_x)*zx,top:y-asset.origin_y*zy,width:asset.width*zx,height:asset.height*zy};
  if(!visible(bounds))return {top:bounds.top};
  ctx.save();ctx.translate(x,y);ctx.scale(flip?-zx:zx,zy);
  ctx.drawImage(im,frame.sx,frame.sy,frame.width,frame.height,-asset.origin_x,-asset.origin_y,frame.width,frame.height);ctx.restore();
  return {top:bounds.top};
}
function stepActorMotion(dt){
  if(!motionWorld||motionWorld.mapId!==map.id)return;
  motionClock+=dt;
  const frozen=new Set();if(pendingNpc?.npc)frozen.add(pendingNpc.npc.object_index);if(conversationNpc?.npc)frozen.add(conversationNpc.npc.object_index);
  AgoEcology.step(motionWorld,map,dt,AgoGrid,{monsterRoam:explorerFlag('monster-roam'),frozenNpcIndices:frozen});
}
function hasLiveGenerator(gen){return motionWorld?.mapId===map.id&&motionWorld.monsters.some(m=>m.object_index===gen.object_index)}
function motionMonsterAt(point){
  if(!motionWorld||motionWorld.mapId!==map.id)return null;
  return motionWorld.monsters.filter(m=>{
    const def=m.practice?practiceModel(m):motionDefinition('monsters',m.sequence),action=motionAction(def,m.walking),asset=action&&motionData.assets[action.asset];
    if(!asset)return Math.hypot(point.x-m.x,point.y-m.y)<30;
    const zx=def.zoomX||1,zy=def.zoomY||1,flip=m.hasMoved&&m.facing>0;
    const left=m.x-(flip?asset.width-1-asset.origin_x:asset.origin_x)*zx,top=m.y-asset.origin_y*zy;
    return point.x>=left&&point.x<=left+asset.width*zx&&point.y>=top&&point.y<=top+asset.height*zy;
  }).sort((a,b)=>Math.hypot(point.x-a.x,point.y-a.y)-Math.hypot(point.x-b.x,point.y-b.y))[0]||null;
}
function drawLiveMonster(monster){
  ctx.save();const lift=skillScenes.lift(monster);if(lift)ctx.translate(0,-lift);if(impactVisualFlashing(monster))ctx.filter='brightness(2)';
  try{
  if(monster.practice&&drawPracticeEnemy(monster))return;
  if(monster.monsterId===189&&drawStrawReaction(monster))return;
  const def=markerDefs.get(monster.sequence);
  const pose=drawMotionPose('monsters',monster.sequence,monster.x,monster.y,monster.clock,monster.walking,monster.hasMoved?monster.facing:0);
  if(!pose&&def){const im=markerImages.get(monster.sequence);if(im)ctx.drawImage(im,monster.x-def.origin_x,monster.y-def.origin_y)}
  // The local preview is for movement; names appear on hover instead of filling
  // the screen with sixty overlapping labels.
  }finally{ctx.restore()}
}
function drawMotionRanges(){
  if(!explorerFlag('motion-ranges')||!motionWorld?.monsters.length)return;
  const spec=ROUTE_DATA.motionSpec.maps[String(map.id)];
  ctx.strokeStyle='#bfe99899';ctx.lineWidth=1/zoom;
  for(const group of spec.monsterGroups)for(const point of group.points){ctx.beginPath();ctx.ellipse(point.x,point.y,7,4,0,0,Math.PI*2);ctx.stroke()}
  ctx.strokeStyle='#a7cfeb33';ctx.setLineDash([4/zoom,4/zoom]);
  for(const mob of motionWorld.monsters)if(mob.radius){ctx.beginPath();ctx.arc(mob.home.x,mob.home.y,mob.radius,0,Math.PI*2);ctx.stroke()}
  ctx.setLineDash([]);
}

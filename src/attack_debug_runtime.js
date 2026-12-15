// Read actual playback state. Preview speed is separate from AGI/ASPD and movement.
const playerPlayback={attackMultiplier:1};
const attackInspector={enabled:true,lastTimestamp:null,frameMs:null,simulationMs:0};
function isPlayerAttackAction(action){return /^(?:w\d+at\d+|attack\d+)$/i.test(action?.nativeAction||action?.action||'')}
function setAttackPreviewMultiplier(value){
  const next=Number(value);if(![1,1.2,1.5,2,3].includes(next))return false;
  const previous=playerPlayback.attackMultiplier;
  // Keep the same tick/frame when changing speed mid-strike. Do not reset its HIT.
  if(strawExercise.phase==='swing')strawExercise.elapsed*=previous/next;
  const manual=playerActionState.key&&resolvedPlayerAction(playerActionState.key)?.action;
  if(manual&&isPlayerAttackAction(manual)&&!skillDemoState.active&&!playerActionState.previewRate)playerActionState.time*=previous/next;
  playerPlayback.attackMultiplier=next;if($('attack-preview-speed'))$('attack-preview-speed').value=String(next);
  if(typeof rescaleCombatVisuals==='function')rescaleCombatVisuals(previous,next);
  refreshAttackInspector();return true;
}
function noteAnimationFrame(timestamp,dt){
  if(attackInspector.lastTimestamp!==null){const raw=timestamp-attackInspector.lastTimestamp;
    if(raw>0)attackInspector.frameMs=attackInspector.frameMs===null?raw:attackInspector.frameMs*.85+raw*.15;
  }
  attackInspector.lastTimestamp=timestamp;attackInspector.simulationMs=dt*1000;
}
function attackInspectorSnapshot(){
  const pose=playerPose();if(!pose)return null;
  const action=pose.action,rate=playerActionTickRate(action),sequence=action.sequence||[];
  const total=sequence.length?sequence.reduce((sum,s)=>sum+s.ticks,0):action.frame_count;
  const manual=!!playerActionState.key,attacking=playerIsSwinging();
  const elapsed=manual?playerActionState.time:attacking?strawExercise.elapsed:walking?anim:strawExercise.stanceTime;
  const loop=manual?playerActionState.loop:!attacking;
  const tick=loop?((elapsed*rate)%total+total)%total:Math.max(0,Math.min(total-.0001,elapsed*rate));
  let start=0,index=0;for(;index<sequence.length-1;index++){if(tick<start+sequence[index].ticks)break;start+=sequence[index].ticks}
  const weight=sequence[index]?.ticks||1;
  return {nativeAction:action.nativeAction||action.action,kind:skillDemoState.active?.phase==='preparing'?'詠唱：'+skillDemoState.active.skill.name:skillDemoState.active?.phase==='casting'?'技能：'+skillDemoState.active.skill.name:isPlayerAttackAction(action)?'攻擊':action.action==='run'?'走路':'待機／其他',
    rate,tickMs:1000/rate,tick,totalTicks:total,sequenceIndex:index,sequenceLength:sequence.length||action.frame_count,
    frame:pose.frame,imageCount:action.frame_count,frameWeight:weight,frameMs:weight/rate*1000,durationMs:total/rate*1000,
    nativeDelayUnit:action.delayUnit??null,attackMultiplier:playerPlayback.attackMultiplier,
    renderFps:attackInspector.frameMs?1000/attackInspector.frameMs:null,simulationMs:attackInspector.simulationMs};
}
function refreshAttackInspector(){
  const node=$('attack-inspector');if(!node)return;node.hidden=!attackInspector.enabled;
  const s=attackInspectorSnapshot();if(!s){node.textContent='動作載入中…';return}
  Object.assign(canvas.dataset,{animationAction:s.nativeAction,animationTick:s.tick.toFixed(3),animationTickRate:String(s.rate),animationFrame:String(s.frame),animationDurationMs:String(s.durationMs),attackPreviewMultiplier:String(s.attackMultiplier)});
  if(!attackInspector.enabled)return;
  const fps=s.renderFps===null?'—':s.renderFps.toFixed(1);
  node.textContent=s.nativeAction+' · '+s.kind+'\n'+s.rate.toFixed(2)+' tick/s · '+s.tickMs.toFixed(2)+' ms/tick\n'+
    'tick '+s.tick.toFixed(2)+' / '+s.totalTicks+' · 播放步 '+(s.sequenceIndex+1)+'/'+s.sequenceLength+'\n'+
    '圖片編號 '+s.frame+'（共'+s.imageCount+'張，可重用）\n'+
    '本步 #'+s.frameWeight+' = '+s.frameMs.toFixed(0)+'ms · 整段 '+s.durationMs.toFixed(0)+'ms\n'+
    '畫面 '+fps+' FPS · 模擬 dt '+s.simulationMs.toFixed(1)+'ms';
}
function setupAttackInspector(){
  if(!$('attack-inspector-toggle'))return;
  $('attack-inspector-toggle').checked=true;
  $('attack-inspector-toggle').addEventListener('change',()=>{attackInspector.enabled=$('attack-inspector-toggle').checked;refreshAttackInspector()});
  $('attack-preview-speed').value='1';
  $('attack-preview-speed').addEventListener('change',()=>setAttackPreviewMultiplier($('attack-preview-speed').value));
}
function targetLockBounds(target){
  const def=target.practice?practiceModel(target):motionDefinition('monsters',target.sequence),action=motionAction(def,target.walking),asset=action&&motionData.assets[action.asset];
  if(asset){const zx=def.zoomX||1,zy=def.zoomY||1,flip=target.hasMoved&&target.facing>0;
    return {left:target.x-(flip?asset.width-1-asset.origin_x:asset.origin_x)*zx,top:target.y-asset.origin_y*zy,width:asset.width*zx,height:asset.height*zy};
  }
  const marker=markerDefs.get(target.sequence);
  return marker?{left:target.x-marker.origin_x,top:target.y-marker.origin_y,width:marker.width,height:marker.height}:{left:target.x-30,top:target.y-100,width:60,height:100};
}
function targetLockDecoration(){
  const target=selectedStraw();if(!target||!explorerFlag('spawn'))return null;
  const definition=attackRules?.targetMarker,bounds=targetLockBounds(target),sequence=definition?.sequence||[];
  const total=sequence.reduce((sum,s)=>sum+s.ticks,0);let assetKey=null,tick=total?(effectTime*(definition.localTicksPerSecond||60))%total:0;
  for(const step of sequence){if(tick<step.ticks){assetKey=step.asset;break}tick-=step.ticks}
  return {target,bounds,asset:attackRules?.assets[assetKey],image:attackArt.get(assetKey)};
}
function drawTargetLock(){
  const lock=targetLockDecoration();if(!lock)return;
  const {target,bounds:b,asset,image}=lock,pad=5/zoom,len=12/zoom,x=b.left-pad,y=b.top-pad,w=b.width+pad*2,h=b.height+pad*2;
  ctx.save();ctx.strokeStyle='#c1f2ff';ctx.lineWidth=2/zoom;ctx.beginPath();
  for(const [cx,cy,sx,sy]of [[x,y,1,1],[x+w,y,-1,1],[x,y+h,1,-1],[x+w,y+h,-1,-1]]){
    ctx.moveTo(cx+sx*len,cy);ctx.lineTo(cx,cy);ctx.lineTo(cx,cy+sy*len);
  }
  ctx.stroke();if(asset&&image)ctx.drawImage(image,target.x-asset.width/2,b.top-asset.height-8);ctx.restore();
}

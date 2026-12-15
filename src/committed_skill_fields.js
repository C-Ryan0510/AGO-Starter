// Cross Out strikes quickly, then holds its final body frame and locks actions
// until its single fire field disappears. The field owns the five HIT checks.
const committedSkillFields=[];
function crossOutBodyLocked(){return skillDemoState.active?.skill.id===10471&&skillDemoState.active.committed===true}
function clearCommittedSkillFields(){committedSkillFields.length=0;if(skillDemoState.active)skillDemoState.active.committed=false}
function fieldContains(field,target){const dx=(target.x-field.x)*field.facing,dy=Math.abs(target.y-field.y);return dx>=0&&dx<=9*map.cellSize&&dy<=2*map.cellSize&&AgoGrid.clearSegment(map,field,target)}
function commitCrossOut(active){
  active.committed=true;active.bodyDurationMs=467;
  committedSkillFields.push({castId:active.id,mapId:map.id,x:actor.x,y:actor.y,facing:active.facing,elapsed:0,nextHit:0,skill:active.skill,
    watched:new Set([active.targetId,...motionWorld.monsters.filter(m=>isTestCombatTarget(m)&&fieldContains({x:actor.x,y:actor.y,facing:active.facing},m)).map(m=>m.id)])});
}
function stepCommittedSkillFields(dt){
  for(const field of committedSkillFields){
    field.elapsed+=dt;if(field.mapId!==map.id||!explorerFlag('spawn'))continue;
    while(field.nextHit<field.skill.releaseMs.length&&field.elapsed*1000+1e-7>=field.skill.releaseMs[field.nextHit]){
      field.nextHit++;
      for(const target of motionWorld.monsters.filter(isTestCombatTarget)){
        if(fieldContains(field,target)){
          if(recordStrawContact(target,field.facing,{skillId:10471}))field.watched.add(target.id);
        }
        else if(field.watched.has(target.id))strawExercise.feedback.set(target.id,{time:0,count:strawExercise.contacts.get(target.id)||0,label:'MISS · 離開範圍'});
      }
    }
  }
  for(let i=committedSkillFields.length-1;i>=0;i--)if(committedSkillFields[i].mapId!==map.id||committedSkillFields[i].elapsed*1000>=committedSkillFields[i].skill.durationMs)committedSkillFields.splice(i,1);
}
function drawFieldEffect(id,native,x,y,facing,time,rate=60,alpha=1,loop=false,scale=1){
  const effect=combatVisualData.effects[id],action=effect?.actions[native],asset=effect&&combatVisualData.assets[effect.asset],im=effect&&combatVisualArt.get(effect.asset);if(!action||!asset||!im)return;
  if(!loop&&time*rate>=action.totalTicks)return;
  const index=combatVisualFrame({action,time:loop?time%(action.totalTicks/rate):time,rate}),f=asset.frames[index];
  ctx.save();ctx.translate(x,y);ctx.scale(-facing*scale,scale);ctx.globalAlpha=alpha;
  if(effect.flags.some(s=>s.includes('WHITELIGHT')))ctx.globalCompositeOperation='lighter';
  ctx.drawImage(im,f.sx,f.sy,f.width,f.height,-asset.origin_x,-asset.origin_y,f.width,f.height);ctx.restore();
}
function drawCommittedSkillFields(){
  if(!combatVisualState.enabled)return;
  for(const field of committedSkillFields)if(field.mapId===map.id&&field.elapsed>=.467){
    const time=field.elapsed-.467;
    // One enlarged native fire, not a row of repeated fires. Anchor/scale and
    // loop speed remain a local visual fit; they never enlarge the hit area.
    const visual=field.skill.fieldVisual;
    drawFieldEffect('41049','wait',field.x+field.facing*visual.forwardCells*map.cellSize,field.y,field.facing,time,visual.ticksPerSecond,.85,true,visual.scale);
    if(time<.2){drawFieldEffect('41050','wait',field.x+field.facing*4.5*map.cellSize,field.y,field.facing,time);
      drawFieldEffect('41052','wait',field.x+field.facing*4.5*map.cellSize,field.y,field.facing,time);
      drawFieldEffect('41053','wait',field.x+field.facing*4.5*map.cellSize,field.y,field.facing,time)}
  }
}

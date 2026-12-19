// Run from the Starter checkout: node --max-old-space-size=192 tests/scenes.cjs
// Requires the local preview bundle and scene assets. No network or browser.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {pathToFileURL, fileURLToPath} = require('node:url');
const root = path.resolve(__dirname, '..');
const entry = pathToFileURL(path.join(root, 'starter_route.html'));
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
const xy = ({x,y}) => ({x,y});
function local(src) {
  const file = fileURLToPath(new URL(src, entry));
  const name = path.relative(root, file).replaceAll('\\', '/');
  assert(!name.startsWith('..') && !path.isAbsolute(name), String(src));
  return name;
}

// Introspection only inside this VM. Use the runtime's public actions and
// transition functions unchanged, with direct positioning for test setups.
const inspect = 'window.probe={' +
  'visit,ctx,canvas,resize,render,zoom,camera,playerBaseDefinition,stepDemoSkill,castProfessionSkill,cancelDemoSkill,prepareProfessionSkill,' +
  'switchLocalProfession,equipProfessionWeapon,professionCastSkill,applyArenaLook,arenaState,' +
  'characterResources,skillDemoState,strawExercise,crossOutBodyLocked,' +
  'AgoGrid,AgoCoordinates,practiceEnemy,spawnPracticeEnemy,keys,handleWorldKeydown,' +
  'scenes:skillScenes,professionCastState,handlePreparedProfessionPoint,' +
  'status:skillStatus,licenseState,professionSkillAccess,licenseStatSnapshot,stepPracticeEnemy,testPhysicalStrike,practiceState,' +
  'assignSkillToHotbar,activateHotbarSlot,skillHotbarState,refreshSkillHotbar,stepResourceRecovery,resourceRecoveryState,' +
  'get actor(){return actor}, get map(){return map},get weapon(){return playerWeapon},' +
  'get job(){return licenseState.currentJob},get monsters(){return motionWorld.monsters},' +
  'get message(){return $("message").textContent},' +
  'place(x,y,dir=1){actor.x=x;actor.y=y;facing=dir;followActor()}' +
  '};';

async function boot(){
  const template = read('starter_route.html');
  const [,file,bundle,runtime] = template.match(/src="(client\/boot\.js)" data-bundle="([^"]+)" data-runtime="([^"]+)"/);
  const scope = vm.createContext({template, images:new Set(), assert, queueMicrotask, Uint8ClampedArray,
    URL, location:entry, fs:{existsSync:src=>fs.existsSync(path.join(root,local(src)))}});
  vm.runInContext(read('tests/dom-fixture.js')+'\nglobalThis.fixture={document,Element,LocalImage};',scope);
  const {document,Element,LocalImage} = scope.fixture;
  class Image extends LocalImage {
    set src(src){this.path=local(src);super.src=src}
    get src(){return this.path}
    get complete(){return true}
  }
  const requests=[];
  document.baseURI=entry.href;
  document.currentScript={src:new URL(file,entry).href,dataset:{bundle,runtime}};
  document.head={append(script){
    const name=local(script.src);
    requests.push(name);
    script.remove=()=>{};
    queueMicrotask(()=>{
      let source=read(name);
      if(name==='client/'+runtime){
        const end=source.lastIndexOf('\n};');
        assert(end>0,'runtime wrapper');
        source=source.slice(0,end)+'\n'+inspect+source.slice(end);
      }
      vm.runInContext(source,scope,{filename:name});
      script.onload();
    });
  }};
  Object.assign(scope,{document,window:scope,Image,ResizeObserver:class{observe(){}},
    devicePixelRatio:1,requestAnimationFrame(){},localStorage:{getItem(){return null},setItem(){}},
    addEventListener:new Element('window').addEventListener.bind({handlers:{}})});
  vm.runInContext(read(file),scope,{filename:file});
  await flush();
  const p=scope.probe;
  assert(p,'Starter failed to boot with local assets');
  await p.visit(41);await flush();
  assert.equal(p.map.id,41);
  return {scope,p,requests};
}

async function equip(p,job,family) {
  assert(await p.switchLocalProfession(job),p.message);
  assert(await p.equipProfessionWeapon(family),p.message);
  assert.equal(p.job,job);
  assert.equal(p.weapon.actionFamily,family);
}
function step(p,ms){
  while(ms>0){const slice=Math.min(ms,16);p.stepDemoSkill(slice/1000);ms-=slice}
}

// Capture the real canvas calls after the map transform, including all nested
// translations/scales. CTM here is in CSS pixels because the fixture DPR is 1.
function recorder(p) {
  const ctx=p.ctx,stack=[],list=[];
  let matrix;
  ctx.save=()=>stack.push({...matrix});
  ctx.restore=()=>{matrix=stack.pop()};
  ctx.translate=(x,y)=>{matrix.x+=matrix.sx*x;matrix.y+=matrix.sy*y};
  ctx.scale=(sx,sy)=>{matrix.sx*=sx;matrix.sy*=sy};
  ctx.drawImage=(image,left,top,width,height)=>{
    if(image?.path)list.push({path:image.path,left,top,width,height,...matrix});
  };
  return (width=1000,height=650)=>{
    matrix={x:0,y:0,sx:1,sy:1};list.length=0;
    p.canvas.getBoundingClientRect=()=>({left:0,top:0,width,height});
    p.resize();p.render();
    assert.equal(stack.length,0,'canvas save/restore must be balanced');
    return [...list];
  };
}

const near=(actual,expected)=>assert(Math.abs(actual-expected)<1e-5,actual+' vs '+expected);
function verifyAnchor(p,draw,point){
  assert(draw,'missing sprite draw');
  const expected=p.AgoCoordinates.worldToScreen(p.map,point,p.camera,p.zoom);
  near(draw.x,expected.x);
  near(draw.y,expected.y);
}

function verifyHeldFrame(p,pack,run,draws){
  const native=pack.data.tracks[run.s.pose].nativeAction.toLowerCase();
  const base=p.playerBaseDefinition();
  const a=base.actions.find(action=>action.nativeAction.toLowerCase()===native);
  assert(a,native);
  const image=a.image||base.image,[w,h]=a.canvas||base.canvas;
  const body=draws.find(d=>d.path===image&&d.top===a.row*h&&d.width===w);
  verifyAnchor(p,body,p.actor);
  assert.equal(body.left,a.sequence.at(-1).frame*w,'retained the last body frame');
}

function pressLeft(p,locked=false){
  p.handleWorldKeydown({key:'a',code:'KeyA',preventDefault(){this.defaultPrevented=true}});
  assert.equal(p.keys.has('a'),!locked);
  p.keys.clear();
}
const hits=(p,m)=>p.strawExercise.contacts.get(m.id)||0;
const middleStraw=p=>p.monsters.find(m=>m.monsterId===189&&m.x===1136&&m.y===976);
const spellLayer=(draws,pack,id)=>draws.find(d=>d.path===pack.data.tracks['fx'+id].sheets[0].image);

async function cast(p,id,target=null){
  const before=p.characterResources.sp.current;
  assert(await p.castProfessionSkill(id,target),p.message);
  const run=p.scenes.runs.find(r=>r.active===p.skillDemoState.active);
  assert(run,'Expected immediate scene for '+id+'; '+p.message);
  assert.equal(run.lv.id,id);
  assert.equal(before-p.characterResources.sp.current,p.professionCastSkill(id).spCost);
  assert(run.cues.length,'expected SFX for '+id);
  return run;
}
function finish(p){
  step(p,Math.ceil(Math.max(p.skillDemoState.recovery*1000,...p.scenes.runs.map(r=>r.plan.end)))+50);
  assert.equal(p.skillDemoState.active,null);
  assert.equal(p.scenes.runs.length,0);
  assert.equal(p.skillDemoState.recovery,0);
}

async function fireball(p,draw,pack){
  await equip(p,4,'W05');
  const target=middleStraw(p),before=hits(p,target);
  p.place(816,944);
  assert.equal(await p.castProfessionSkill(10480,target),false,'W05 mage cannot use Cross Out');
  assert(await p.prepareProfessionSkill(11256),p.message);
  const r=await cast(p,11256,target);
  assert.equal(r.active.phase,'preparing');
  step(p,1200);
  assert.equal(r.active.phase,'casting');
  step(p,400);
  assert.equal(r.time,1600);
  assert.equal(r.plan.release,1534);
  assert.equal(hits(p,target),before);
  assert(r.cueIndex>0);
  // Inspect the travelling fireball under two actual camera offsets with a
  // frozen simulation clock, including the non-horizontal map displacement.
  const t=(r.time-r.plan.release)/r.plan.flight;
  assert(t>0&&t<1);
  const point={x:816+43+(target.x-816-43)*t,y:944+(target.y-944)*t-64};
  const a=spellLayer(draw(),pack,41075),cam=xy(p.camera);
  verifyAnchor(p,a,point);
  const b=spellLayer(draw(810,500),pack,41075);
  verifyAnchor(p,b,point);
  assert.notEqual(cam.x,p.camera.x);assert.notEqual(cam.y,p.camera.y);
  assert.equal(a.left,b.left);
  assert.equal(r.time,1600,'rendering must not advance the simulation');
  pressLeft(p); // An already released bolt survives movement/cancel.
  step(p,r.plan.first-r.time-1);assert.equal(hits(p,target),before);
  step(p,1);assert.equal(hits(p,target),before+1);
  verifyAnchor(p,spellLayer(draw(),pack,41041),{x:target.x,y:target.y-55});
  finish(p);
  assert.equal(hits(p,target),before+1);
}

async function crossOut(p,draw,pack){
  await equip(p,2,'W03');
  const target=middleStraw(p),before=hits(p,target);
  p.place(1008,976);
  const r=await cast(p,10480);
  assert.equal(r.plan.layers.filter(e=>e.id===41049).length,1);
  step(p,466);
  assert.equal(hits(p,target),before);
  for(let hit=1;hit<=5;hit++){
    step(p,hit===1?1:400);
    assert.equal(hits(p,target),before+hit);
    assert(p.crossOutBodyLocked());
    pressLeft(p,true);
    assert.equal(p.cancelDemoSkill(),false);
    verifyHeldFrame(p,pack,r,draw());
  }
  step(p,399);
  assert(p.crossOutBodyLocked());
  verifyHeldFrame(p,pack,r,draw());
  assert(spellLayer(draw(),pack,41049));
  step(p,1);
  assert(!p.crossOutBodyLocked());
  assert(!spellLayer(draw(),pack,41049));
  finish(p);
  assert.equal(hits(p,target),before+5);
}

async function slide(p,draw,pack){
  await equip(p,6,'W07');
  // Both endpoints are walkable and reachable by a detour on m0041. Sliding
  // across the blocked corner must fail without consuming the player's SP.
  p.place(848,432);
  const across={x:688,y:528},before=p.characterResources.sp.current;
  assert(p.AgoGrid.sameComponent(p.map,p.actor,across));
  assert(!p.AgoGrid.clearSegment(p.map,p.actor,across));
  assert.equal(await p.castProfessionSkill(12095,across),false);
  assert.equal(p.characterResources.sp.current,before);
  assert.equal(p.scenes.runs.length,0);
  p.place(720,1392);
  assert(p.spawnPracticeEnemy('104'));
  const mob=p.practiceEnemy(),start=xy(mob);
  const end={x:1120,y:1392},r=await cast(p,12095,end);
  assert.equal(r.target,mob);
  step(p,299);assert.deepEqual(xy(mob),start);
  step(p,201);
  assert(p.actor.x>720&&p.actor.x<end.x);
  near(mob.x,p.actor.x+100);near(mob.y,p.actor.y);
  assert.equal(hits(p,mob),1);
  verifyHeldFrame(p,pack,r,draw());
  finish(p);
  assert.deepEqual(xy(p.actor),end);
  near(mob.x,end.x+100);
  verifyHeldFrame(p,pack,r,draw());
  pressLeft(p);
  assert(!p.scenes.drawBody(),'cancel must release the held pose');

  // The actor's leftward path is clear. Its blade reaches a wall first.
  p.place(960,1392);
  assert(p.spawnPracticeEnemy('104'));
  const other=p.practiceEnemy(),origin=xy(other);
  const wait=p.status.remaining(p.professionCastSkill(12095));
  assert(wait>0);
  assert(!p.professionSkillAccess(12095).ok);
  assert(p.professionSkillAccess(12085).ok);
  step(p,wait);
  const left=await cast(p,12095,{x:496,y:1392});
  assert.equal(left.dir,-1);
  finish(p);
  assert.equal(p.actor.x,496);
  assert(other.x<origin.x&&other.x>p.actor.x-100);
  assert(p.AgoGrid.clearSegment(p.map,origin,other),'mob crossed terrain');
  assert(!p.AgoGrid.clearSegment(p.map,other,{x:p.actor.x-100,y:p.actor.y}));
}

async function remainingJobs(p){
  p.place(1008,976);
  const target=middleStraw(p),before=hits(p,target);
  await equip(p,1,'W02');
  const party=await cast(p,10121);
  assert(party.friendly);
  finish(p);assert.equal(hits(p,target),before);
  await equip(p,3,'W04');
  const rain=await cast(p,10871,xy(target));
  assert(rain.area);
  finish(p);assert.equal(hits(p,target),before+8);
  await equip(p,5,'W06');
  const light=await cast(p,11713,xy(p.actor)); // Ground cursor at the caster's feet.
  step(p,light.plan.healTimes[0]-1);assert(!light.healed);
  step(p,1);assert(light.healed);
  finish(p);assert.equal(hits(p,target),before+8);
}

async function femaleProfile(p,draw,scope){
  const action=name=>p.playerBaseDefinition().actions.find(a=>a.nativeAction.toLowerCase()===name);
  const signature=a=>[a.frame_count,a.totalTicks,...a.pivot];
  assert.deepEqual(signature(action('w19at00008')),[10,41,76,138]);
  const maleImage=action('w02at00009').image||p.playerBaseDefinition().image;
  await equip(p,1,'W02');
  const npc=p.map.npcs.find(n=>n.testService==='wardrobe');
  p.place(npc.x,npc.y);
  const dialog=scope.document.getElementById('arena-dialog');
  p.arenaState.context={map:p.map.id,npc};
  dialog.showModal();
  assert(await p.applyArenaLook('female_default',p.weapon.itemId));
  dialog.close();
  assert.equal(p.weapon.profileId,'female_default');
  assert.deepEqual(signature(action('w19at00008')),[12,61,62,124]);
  assert.equal(action('w02at00010').totalTicks,18);
  const a=action('w02at00009'),base=p.playerBaseDefinition(),image=a.image||base.image;
  assert.notEqual(maleImage,image);
  assert.equal(a.totalTicks,70);
  p.place(1008,976);
  step(p,60000); // Let the previous party buff expire before recasting.
  await cast(p,10121);
  step(p,875);
  const [w,h]=a.canvas||base.canvas;
  const pose=draw().find(d=>d.path===image&&d.top===a.row*h&&d.width===w);
  verifyAnchor(p,pose,p.actor);
  assert.equal(pose.left,a.sequence[7].frame*w);
  finish(p);
  await equip(p,2,'W03');
  p.place(1008,976,-1);
  await cast(p,10510);
  const pack=scope.agoScenePack;
  const [x,y]=pack.data.tips[p.weapon.layerModel.actions.w03at00012.asset];
  assert(x>0&&y<-120);
  step(p,830);
  verifyAnchor(p,spellLayer(draw(),pack,41054),{x:p.actor.x-x,y:p.actor.y+y});
  finish(p);
}

async function leaveMap(p){
  await equip(p,4,'W05');
  const target=middleStraw(p);
  p.place(1456,976,-1);
  const r=await cast(p,11256,target);
  assert.equal(r.dir,-1);
  step(p,1600);assert(r.time>r.plan.release&&r.time<r.plan.first);
  await p.visit(10);await flush();
  assert.equal(p.map.id,10);
  assert.equal(p.scenes.runs.length,0);
  assert.equal(p.skillDemoState.active,null);
  step(p,3000);
  assert.equal(hits(p,target),0,'an old scene inflicted damage after changing maps');
}

async function statusChecks(p,scope){
  await p.visit(41);await flush();
  p.status.step(300); // Previous timed effects survived travel.
  await equip(p,2,'W03');
  p.place(1008,976);
  const status=p.status,guard=p.professionCastSkill(10425),counter=p.professionCastSkill(10426);
  assert(p.assignSkillToHotbar(guard.id,0));assert(p.assignSkillToHotbar(counter.id,1));
  const {sp,ocp}=p.characterResources;
  sp.current=sp.max;ocp.current=800;
  const before=sp.current;
  assert(await p.activateHotbarSlot(0));
  assert.equal(p.skillDemoState.active,null);assert.equal(p.scenes.runs.length,0);
  assert.equal(status.remaining(guard),60000);
  assert.equal(p.skillHotbarState.slots[0].timer.textContent,'60');
  assert(!p.professionSkillAccess(10421).ok,'rank swap must not bypass cooldown');
  assert(!await p.activateHotbarSlot(0));
  assert.equal(sp.current,before-guard.spCost);
  assert(p.professionSkillAccess(counter).ok,'60s must not lock other groups');
  assert(await p.activateHotbarSlot(1));
  assert.equal(p.scenes.runs.length,0);
  step(p,2100);p.refreshSkillHotbar();
  assert.equal(status.remaining(counter),0);
  const paid=800-guard.ocpCost-counter.ocpCost;
  assert(status.get(22));assert.equal(ocp.current,paid);
  assert.equal(p.scenes.runs.length,0,'no fake attack or HIT during wait');
  assert.equal(scope.document.getElementById('active-buffs').children.length,3);
  assert(p.testPhysicalStrike(),p.message);
  const mob=p.practiceEnemy(),at=p.practiceState.incoming.contact;
  assert.equal(status.receive(mob,'magic'),null);
  assert(status.get(22));
  p.stepPracticeEnemy(at+.01);
  assert(!status.get(22));assert(status.get(21));
  assert.equal(p.scenes.runs.length,1);
  step(p,283);assert.equal(hits(p,mob),0);
  step(p,2);assert.equal(hits(p,mob),1);
  assert.equal(ocp.current,paid+10);
  assert.equal(hits(p,middleStraw(p)),0);
  finish(p);
  p.stepPracticeEnemy(3);
  assert.equal(status.receive(mob,'physical',()=>.95),'hit');
  assert.equal(status.receive(mob,'physical',()=>.5),'block');
  finish(p);assert.equal(hits(p,mob),1);
  assert(status.get(21));
  assert(await p.castProfessionSkill(10426));
  step(p,15001);assert(!status.get(22));assert.equal(hits(p,mob),1);
  step(p,15000);assert(!status.get(21));assert(status.remaining(guard)>0);
  step(p,30000);assert(p.professionSkillAccess(guard).ok);
  await equip(p,4,'W05');
  assert(!p.professionSkillAccess(10066).ok);
  assert(!p.professionSkillAccess(10480).ok);
  const traveler=p.licenseState.jobs.find(j=>j.id===1);
  traveler.learned[18]=3;
  assert(!p.professionSkillAccess(10124).ok);
  assert(p.assignSkillToHotbar(10123,2));
  assert(await p.activateHotbarSlot(2),p.message);
  step(p,1166);assert(!status.get(18));
  step(p,1);assert.equal(status.sum('spRecoveryRate'),.3);
  const timer=p.resourceRecoveryState.sp;timer.elapsedMs=0;
  sp.current=0;p.stepResourceRecovery(10);
  assert.equal(sp.current,Math.floor(sp.max*.05*1.3));
  const morale=status.get(18),left=status.remaining(morale.skill);
  assert(left>0);
  assert(!await p.activateHotbarSlot(2),'own cooldown must still apply');
  step(p,left+1);
  const costBefore=sp.current;
  assert(await p.activateHotbarSlot(2));
  assert.equal(sp.current,costBefore-morale.skill.spCost);
  step(p,1166);assert.equal(status.get(18),morale);
  step(p,1);assert(status.get(18).end>morale.end);
  assert.equal(status.sum('spRecoveryRate'),.3);
  finish(p);
  assert(await p.switchLocalProfession(7));
  assert(p.professionSkillAccess(10066).ok);
  assert(status.get(18),'party buff survives job switch');
  step(p,60000);assert(!status.get(18));
  await equip(p,5,'W06');
  sp.current=sp.max;
  const beforeStat=p.licenseStatSnapshot().effectiveAttributes.strength;
  await cast(p,11652,p.actor);finish(p);
  assert.equal(p.licenseStatSnapshot().effectiveAttributes.strength,beforeStat+2);
  const first=status.get(67);
  step(p,2000);
  assert(p.assignSkillToHotbar(11652,3));
  const saved=sp.current;
  assert(await p.activateHotbarSlot(3));
  assert(!p.handlePreparedProfessionPoint({x:1,y:1}));
  assert.equal(status.get(67),first);assert.equal(sp.current,saved);
  sp.current=0;assert(!await p.castProfessionSkill(11652,p.actor));
  assert.equal(status.get(67),first);
  sp.current=saved;
  assert(await p.activateHotbarSlot(3));
  assert(p.handlePreparedProfessionPoint(p.actor));await flush();step(p,351);
  const refreshed=status.get(67);
  assert(refreshed.end>first.end);
  assert.equal(sp.current,saved-first.skill.spCost);
  assert.equal(p.licenseStatSnapshot().effectiveAttributes.strength,beforeStat+2);
  step(p,299000);assert.equal(status.get(67),refreshed);
  step(p,2000);assert(!status.get(67));
  assert.equal(p.licenseStatSnapshot().effectiveAttributes.strength,beforeStat);
}

async function slideChecks(p){
  await p.visit(41);await flush();await equip(p,6,'W07');
  p.place(720,1392);
  const {sp}=p.characterResources,skill=p.professionCastSkill(12085);
  sp.current=sp.max;
  assert(p.assignSkillToHotbar(12085,0));
  assert(p.testPhysicalStrike(),p.message);
  const mob=p.practiceEnemy(),from=sp.current;
  const a={x:1040,y:1392},b={x:800,y:1392};
  const run=await cast(p,12085,a);
  assert.equal(run.plan.motion.start,300);
  assert.equal(p.status.remaining(skill),600);
  p.refreshSkillHotbar();assert.equal(p.skillHotbarState.slots[0].timer.textContent,'0.6');
  assert.equal(p.status.receive(mob,'magic'),'immune');
  p.stepPracticeEnemy(p.practiceState.incoming.contact+.001);
  assert.match(p.practiceState.feedback.message,/無敵/);
  step(p,340);
  assert.equal(p.status.receive(mob,'physical'),'immune');
  assert(await p.activateHotbarSlot(0));
  assert(p.handlePreparedProfessionPoint({x:-32,y:-32}));
  assert(!p.professionCastState.nextSlide);
  assert(p.handlePreparedProfessionPoint(b));
  assert(await p.activateHotbarSlot(0));
  assert.deepEqual(xy(p.professionCastState.nextSlide.point),b);
  assert.equal(p.skillDemoState.active,run.active);
  step(p,200);
  assert.deepEqual(xy(p.actor),a);
  assert(!p.skillDemoState.active);
  assert.equal(p.status.receive(mob,'physical'),'hit','held pose must not extend invulnerability');
  assert.equal(p.status.receive(mob,'magic'),null);
  assert.equal(sp.current,from-30);
  step(p,60);await flush();
  assert.equal(p.skillDemoState.active?.skill.id,12085);
  assert.equal(sp.current,from-60);
  step(p,530);assert.deepEqual(xy(p.actor),b);
  assert(await p.activateHotbarSlot(0));assert(p.handlePreparedProfessionPoint(a));
  p.handleWorldKeydown({key:'Escape',code:'Escape',preventDefault(){this.defaultPrevented=true}});
  assert(!p.professionCastState.nextSlide);step(p,200);await flush();
  assert.equal(sp.current,from-60);assert(!p.skillDemoState.active);
  sp.current=30;
  await cast(p,12085,a);assert(await p.castProfessionSkill(12085,b));
  step(p,620);await flush();
  assert(!p.skillDemoState.active);assert.equal(sp.current,0);
  assert.deepEqual(xy(p.actor),a);
  finish(p);

  sp.current=sp.max;
  await cast(p,12095,b);
  assert.equal(p.status.receive(mob,'physical'),'hit','thrust must not inherit slide immunity');
  finish(p);
  await cast(p,12085,a);assert(await p.castProfessionSkill(12085,b));
  pressLeft(p);assert(!p.professionCastState.nextSlide);
  assert.equal(p.status.receive(mob,'physical'),'hit','manual cancel ends immunity immediately');
  step(p,650);await flush();assert(!p.skillDemoState.active);
  await cast(p,12085,a);assert(await p.castProfessionSkill(12085,b));
  await p.visit(10);await flush();step(p,650);await flush();
  assert(!p.professionCastState.nextSlide);assert(!p.skillDemoState.active);
}

async function main(){
  const {scope,p,requests}=await boot();
  assert(await p.scenes.load());
  const pack=scope.agoScenePack;
  // Preserve the source path when the renderer draws a tinted canvas.
  const tint=pack.tintSheet;
  pack.tintSheet=(image,key,...args)=>{
    const sheet=tint(image,key,...args);
    sheet.path=key;
    return sheet;
  };
  assert.equal(requests.filter(x=>x==='player_assets/skill-scenes/scenes.js').length,1);
  for(const sound of Object.values(pack.data.sounds))assert(fs.existsSync(path.join(root,local(sound))),sound);
  const draw=recorder(p);
  await fireball(p,draw,pack);
  await crossOut(p,draw,pack);
  await slide(p,draw,pack);
  await remainingJobs(p);
  await femaleProfile(p,draw,scope);
  await leaveMap(p);
  await statusChecks(p,scope);
  await slideChecks(p);
  console.log('Starter passed: six jobs, projection, five locked hits, dash collisions, healing, wardrobe, map exit, per-skill cooldowns, buff refresh, reactive combat, shared skills, chained slides and immunity.');
}
main().catch(e=>{console.error(e);process.exitCode=1});

// Per-character timers. The simulation advances these once per tick. The HUD
// can be rebuilt, the player can move or switch jobs, and the timers survive.
const skillStatus=(()=>{
  const buffs=new Map(),cooldowns=new Map(),badges=new Map();
  let now=0,host,trial;
  const seconds=ms=>Math.ceil(ms/1000);
  const name=s=>s.name.replace(/\s*LV\s*\d+$/i,'');
  const remaining=s=>Math.max(0,(cooldowns.get(s?.groupId)||0)-now);
  const cooldownSeconds=s=>{
    const ms=remaining(s);
    return ms<1000?Math.ceil(ms/100)/10:seconds(ms);
  };
  function reason(s){
    const rest=cooldownSeconds(s);
    if(rest>0)return name(s)+' 冷卻中，剩 '+rest+' 秒。';
    return '';
  }
  function begin(s,delayMs){
    // Skill ranks share their group's cooldown. An active body animation
    // occupies the caster, but its long cooldown never occupies the caster.
    if(s.recoveryMs>0)cooldowns.set(s.groupId,now+delayMs+s.recoveryMs);
    // Keep a previous application until the replacement actually lands.
    breakOn('breakOnAction',s.groupId);
  }
  function usable(b){
    if(!b)return false;
    const families=b.rule.modifierWeaponFamilies||(b.rule.trigger?b.skill.weaponFamilies:null);
    return !families?.length||families.includes(playerWeapon?.actionFamily);
  }
  function sum(field){
    let value=0;
    for(const b of buffs.values())if(usable(b))value+=b.rule[field]||0;
    return value;
  }
  function armed(){return usable(buffs.get(21))||usable(buffs.get(22))}
  function modifiers(){
    const result=[];
    for(const b of buffs.values())if(b.rule.modifier&&usable(b))result.push(b.rule.modifier);
    return result;
  }
  function changed(){
    refresh();
    refreshEquipmentDisplay();
    refreshSkillHotbar();
  }
  function activate(skill,late=0){
    const rule=AgoBuffRules.get(skill);
    if(!rule||late>=rule.durationMs)return false;
    buffs.set(skill.groupId,{skill,rule,end:now+rule.durationMs-Math.max(0,late)});
    changed();return true;
  }
  function breakOn(field,exceptGroup){
    let dirty=false;
    for(const [key,b] of buffs)if(key!==exceptGroup&&b.rule[field]){buffs.delete(key);dirty=true}
    if(dirty)changed();
  }
  function step(dt){
    now+=dt*1000;
    let dirty=false;
    for(const [id,end] of cooldowns)if(end<=now+1e-6)cooldowns.delete(id);
    for(const [id,b] of buffs)if(b.end<=now+1e-6){buffs.delete(id);dirty=true}
    if(dirty)changed();
  }
  function receive(source,kind,roll=Math.random){
    if(!source?.practice||source!==practiceEnemy()||!isTestCombatTarget(source)||
      !explorerFlag('spawn')||!AgoGrid.clearSegment(map,actor,source))return null;
    // Only new hit checks. A held pose or trailing shadow grants no protection.
    if((kind==='physical'||kind==='magic')&&slideInProgress())return 'immune';
    if(kind!=='physical')return null;
    const counter=buffs.get(22),guard=buffs.get(21);
    const range=Math.max(Math.abs(source.x-actor.x),Math.abs(source.y-actor.y))/map.cellSize;
    // A one-shot counter has priority in this local test when both are armed.
    // Never consume it on a miss, a spell or an out-of-reach attacker.
    const reply=usable(counter)&&range<=counter.rule.counterRange?counter:null;
    const block=!reply&&usable(guard)&&roll()<guard.rule.chance?guard:null;
    const reaction=reply||block;
    if(reaction){
      if(reaction.rule.once){buffs.delete(reaction.skill.groupId);changed()}
      skillScenes.respond(reaction,source);
    }
    if(!block)breakOn('breakOnHit');
    return reply?'counter':block?'block':'hit';
  }
  function setup(){
    host=$('active-buffs');if(!host)return;
    trial=document.createElement('button');trial.type='button';trial.id='test-incoming';
    trial.textContent='受擊測試';trial.hidden=true;
    trial.addEventListener('click',()=>{testPhysicalStrike();canvas.focus({preventScroll:true})});
    host.append(trial);
  }
  function createBadge(id,b){
    const item=document.createElement('span'),img=document.createElement('img');
    item.className='effect-badge';item.tabIndex=0;item.dataset.groupId=String(id);
    img.alt='';img.src=b.skill.icon?.image||b.skill.icon;
    const time=document.createElement('b'),hint=document.createElement('span');
    hint.className='effect-detail';hint.setAttribute('role','tooltip');
    item.append(img,time,hint);host.append(item);
    function fit(){
      const rect=item.getBoundingClientRect(),viewport=host.parentElement.getBoundingClientRect();
      hint.style.left=Math.min(0,viewport.right-rect.left-hint.offsetWidth-6)+'px';
      hint.style.top=rect.bottom+hint.offsetHeight+8>viewport.bottom?(-hint.offsetHeight-5)+'px':'41px';
    }
    item.addEventListener('pointerenter',fit);item.addEventListener('focus',fit);
    return {item,time,hint,skill:b.skill};
  }
  function refresh(){
    if(!host)return;
    for(const [id,node] of badges)if(node.skill!==buffs.get(id)?.skill){
      node.item.remove();badges.delete(id);
    }
    for(const [id,b] of buffs){
      let node=badges.get(id);
      if(!node){node=createBadge(id,b);badges.set(id,node)}
      const left=seconds(b.end-now),active=usable(b);
      if(node.left===left&&node.active===active)continue;
      node.left=left;node.active=active;node.item.dataset.inactive=String(!active);
      node.time.textContent=left+'s';
      const timedOnly=[9,12,16,17,29,65,72,190].includes(id);
      const status=!active?'武器不符，暫停生效':b.rule.trigger?'等待物理受擊':timedOnly?'僅顯示時效':'持續中';
      const info=name(b.skill)+' Lv.'+b.skill.rank+' · '+left+' 秒';
      node.hint.textContent=info+'\n'+status+'\n'+b.skill.description;
      node.item.setAttribute('aria-label',info);
    }
    trial.hidden=!(inTestArena()&&canTestIncoming());
    if(!trial.hidden){
      const title=practiceEnemy()?'讓練習魔物對你發動一次物理攻擊':'在身旁放入嗥並測試一次物理攻擊';
      if(trial.title!==title)trial.title=title;
      trial.disabled=busy||crossOutBodyLocked()||!!practiceState.incoming;
    }
  }
  return {begin,activate,breakOn,step,receive,remaining,cooldownSeconds,reason,sum,modifiers,armed,setup,refresh,get:id=>buffs.get(id)};
})();

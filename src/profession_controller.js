// Local profession preview controller. Native job/weapon restrictions are kept
// separate from unrecovered account progression and server skill effects.
const professionControllerData=ROUTE_DATA.professionSkills||{};
// Party morale includes the caster in the solo preview, even when the
// optional timeline pack is absent or has not registered yet.
for(const row of Object.values(professionControllerData.skills||{})){
  if(row.groupId===18&&row.targetMode==='PARTY')row.targetMode='SELF';
}
const professionControllerState={changing:false,message:'',weaponCache:new Map()};
function professionJobDefinition(id){
  const rows=professionControllerData.jobs||[];
  return (Array.isArray(rows)?rows:Object.values(rows)).find(job=>Number(job.id)===Number(id))||null;
}
function professionSkillDefinition(id){
  const rows=professionControllerData.skills||{};
  return Array.isArray(rows)?rows.find(skill=>Number(skill.id)===Number(id))||null:rows[String(id)]||null;
}
function professionCurrentJob(){
  const id=typeof licenseState!=='undefined'?Number(licenseState.currentJob):1,definition=professionJobDefinition(id);
  if(!definition)return null;
  const record=licenseState.jobs.find(job=>Number(job.id)===id),level=record?.level??1;
  return {...definition,level,jobLevel:level,localPreview:!!record?.localPreview};
}
function professionControllerLocked(){
  return professionControllerState.changing||!!(typeof busy!=='undefined'&&busy)||
    !!(typeof crossOutBodyLocked==='function'&&crossOutBodyLocked());
}
function professionControllerNotice(message){
  professionControllerState.message=String(message||'');
  if(typeof say==='function')say(professionControllerState.message);
  return false;
}
function professionLastControllerMessage(){return professionControllerState.message}
function professionSkillUsage(skill){
  // usableJobs is MAGIC.XML 可用職業限制. The exporter fills allowedJobIds
  // from learning jobs when this field is empty. Do not use that fallback
  // as a cast restriction. Older rows without usableJobs keep their allow-list.
  const sources=(skill.jobIds??skill.learnJobs?.map(row=>row.jobId)??[]).map(Number);
  const restrictions=Array.isArray(skill.usableJobs)?skill.usableJobs:skill.allowedJobIds??sources;
  const shared=Array.isArray(skill.usableJobs)&&!restrictions.length&&sources.length>0;
  const records=licenseState.jobs.filter(job=>sources.includes(Number(job.id)));
  const learnedRank=Math.max(0,...records.map(job=>Number(job.learned?.[skill.groupId]||0)));
  return {sources,shared,restrictedTo:restrictions.map(Number),registered:records.length>0,
    learnedRank,learned:learnedRank>=Number(skill.rank||1)};
}
function professionJobNames(ids){return ids.map(id=>professionJobDefinition(id)?.name||String(id)).join('／')}
function professionHeldItem(){
  const id=typeof equipment!=='undefined'?Number(equipment.mainhand):0;if(!id)return null;
  return (typeof registeredItems!=='undefined'?registeredItems.get(id):null)||
    (typeof arenaItem==='function'?arenaItem(id):null)||null;
}
function professionItemFamily(item){
  return item?(typeof weaponData!=='undefined'?weaponData.families?.[item.category]:null)||
    ROUTE_DATA.playerWeapons?.families?.[item.category]||null:null;
}
function professionItemAllowed(item,jobId){return !!item&&Array.isArray(item.allowedJobs)&&item.allowedJobs.map(Number).includes(Number(jobId))}
function professionWeaponRestriction(skill){
  const explicit=(skill.weaponFamilies||[]).filter(Boolean),categories=skill.weaponCategories||skill.equipment||[];
  const mapping=typeof weaponData!=='undefined'?weaponData.families||{}:ROUTE_DATA.playerWeapons?.families||{};
  const mapped=categories.map(category=>mapping[category]).filter(Boolean);
  // A shield is an offhand requirement, not an unrestricted mainhand skill.
  const unknown=categories.filter(category=>!mapping[category]);
  return {families:[...new Set(explicit.length?explicit:mapped)],unknown};
}
function professionSkillAccess(input,options={}){
  const skill=typeof input==='object'&&input?professionSkillDefinition(input.id):professionSkillDefinition(input);
  const targetMode=skill?.targetMode||'UNKNOWN',deny=reason=>({ok:false,canPrepare:false,targetMode,reason});
  if(!skill)return deny('原資料沒有這個技能等級');
  if(professionControllerLocked())return deny(typeof crossOutBodyLocked==='function'&&crossOutBodyLocked()?'大十字斬切尚未結束，無法切換或施放':'角色正在切換或載入中');
  if(skill.passive||skill.execution?.kind==='passive')return deny('被動技能尚未套用能力效果，不能主動施放');
  const job=professionCurrentJob(),usage=professionSkillUsage(skill);
  if(!job)return deny('找不到目前職業');
  if(!usage.shared&&!usage.restrictedTo.includes(Number(job.id)))
    return deny(usage.restrictedTo.length?'職業限定 '+professionJobNames(usage.restrictedTo):'目前職業無法施放這個技能');
  // The local demo lets registered jobs try skills without spending points.
  // A stale shortcut alone cannot unlock another skill tree or learned rank.
  if(usage.shared&&!usage.registered)return deny('請先登錄可學習此技能的職業 '+professionJobNames(usage.sources));
  if(usage.shared&&!usage.sources.includes(Number(job.id))&&usage.learnedRank>0&&!usage.learned)
    return deny('目前已學至 Lv.'+usage.learnedRank+'，請選擇已學等級跨職施放');
  if(!skill.execution?.supported)return deny('此技能的原生動作／效果尚未接入，暫不能施放');
  if(!['attack','heal','buff','movement','special'].includes(skill.execution.kind))return deny('此技能的效果類型尚未解析');
  if(!['SELF','ENTITY','GROUND'].includes(targetMode))return deny(targetMode==='PARTY'?'隊伍目標尚未建立':targetMode==='OWNER'?'寵物與主人目標尚未建立':'此技能的施放目標尚未解析');
  const restriction=professionWeaponRestriction(skill);
  if(restriction.unknown.includes('盾')&&!validPreviewShield(arenaItem(equipment.offhand)))return deny('需要裝備副手盾。');
  if(restriction.unknown.some(k=>k!=='盾'))return deny('尚未接入武器限制：'+restriction.unknown.join('／'));
  const item=professionHeldItem();
  if(item&&!professionItemAllowed(item,job.id))return deny('目前職業無法裝備手上的武器，請更換或卸下');
  if(restriction.families.length&&!restriction.families.includes(professionItemFamily(item))){
    const label=restriction.families.map(family=>typeof playerFamilyLabel==='function'?playerFamilyLabel(family):family).join('／');
    return deny('需要裝備 '+label);
  }
  if(typeof professionExecutionSupport==='function'){
    const support=professionExecutionSupport(skill,options);if(support===false||support?.ok===false)return deny(support?.reason||'這個技能的效果尚未接入');
  }
  const kind=skill.execution.kind,note=kind==='buff'||kind==='special'?'施放後可在角色狀態查看持續效果，部分數值尚待驗證':
    kind==='heal'?'治療基值可預覽，完整能力修正仍待核對':kind==='attack'?'依原始時序展示動作與HIT；正式傷害公式仍待核對':'';
  return {ok:true,canPrepare:true,targetMode,reason:'',note};
}
function professionCurrentWeaponLabel(){
  const item=professionHeldItem(),family=professionItemFamily(item);
  return item?item.name+' · '+(typeof playerFamilyLabel==='function'?playerFamilyLabel(family):family||item.category):'未裝備（職業主要武器的待機姿勢）';
}
function professionStopCurrentAction(){
  if(typeof crossOutBodyLocked==='function'&&crossOutBodyLocked())return false;
  if(typeof cancelProfessionPreparation==='function')cancelProfessionPreparation();
  if(typeof cancelStrawAttack==='function')cancelStrawAttack();
  if(typeof cancelPlayerAction==='function')cancelPlayerAction();
  if(typeof cancelNpcInteraction==='function')cancelNpcInteraction();
  if(typeof path!=='undefined')path=[];if(typeof walkGoal!=='undefined')walkGoal=null;if(typeof walking!=='undefined')walking=false;if(typeof keys!=='undefined')keys.clear();
  return true;
}
function refreshProfessionState(){
  if(typeof refreshMainhandPicker==='function')refreshMainhandPicker();
  if(typeof refreshEquipmentDisplay==='function')refreshEquipmentDisplay();else if(typeof renderLicense==='function')renderLicense();
  if(typeof refreshPlayerActionGroups==='function')refreshPlayerActionGroups();
  if(typeof refreshResourceHud==='function')refreshResourceHud();
  if(typeof refreshSkillHotbar==='function')refreshSkillHotbar();
  if(typeof refreshProfessionPanel==='function')refreshProfessionPanel();
}
async function switchLocalProfession(id){
  const job=professionJobDefinition(id);if(professionControllerLocked())return professionControllerNotice('目前動作尚未結束，無法切換職業。');
  if(!job||job.available===false||!(job.groupIds||[]).length)return professionControllerNotice('原資料尚未收錄這個職業的技能，暫不能試玩。');
  if(Number(licenseState.currentJob)===Number(job.id))return true;
  if(!professionStopCurrentAction())return false;
  professionControllerState.changing=true;
  try{
    let record=licenseState.jobs.find(row=>Number(row.id)===Number(job.id));
    if(!record){record={id:Number(job.id),level:1,earned:0,learned:{},localPreview:true};licenseState.jobs.push(record)}
    // Registration is only a local preview record: no Attribute/JLv/skill points
    // are granted, and original account unlocks are not claimed.
    if(typeof AgoCharacter!=='undefined'&&typeof AgoCharacter.switchJob==='function')AgoCharacter.switchJob(licenseState,Number(job.id));
    else licenseState.currentJob=Number(job.id);
    const item=professionHeldItem(),removed=item&&!professionItemAllowed(item,job.id);
    if(removed){equipment.mainhand=0;const picker=typeof $==='function'?$('equip-mainhand'):null;if(picker)picker.value='0'}
    // Reloading a bare hand selects the new profession's original primary pose.
    // Legal equipment stays in place; switching never equips a replacement.
    if(typeof loadPlayerWeapon==='function')await loadPlayerWeapon(equipment.mainhand||0);
    professionControllerState.weaponCache.clear();
    professionControllerState.message='本機職業試玩：'+job.name+'，JLv.'+record.level+(removed?'；已卸下不適用的 '+item.name:'')+'。';
    if(typeof say==='function')say(professionControllerState.message);return true;
  }catch(error){return professionControllerNotice('職業已選定，但動作載入失敗：'+error.message)}
  finally{professionControllerState.changing=false;refreshProfessionState()}
}
function professionWeaponFamilies(job){
  return [...new Set([job?.primaryFamily,...(job?.skillIds||[]).flatMap(id=>professionWeaponRestriction(professionSkillDefinition(id)||{}).families)].filter(Boolean))];
}
function professionWeaponChoices(id=professionCurrentJob()?.id){
  const job=professionJobDefinition(id);if(!job)return [];
  const families=professionWeaponFamilies(job),currentItem=typeof equipment!=='undefined'?Number(equipment.mainhand):0;
  const level=typeof licenseState!=='undefined'?Number(licenseState.level):1,arena=typeof inTestArena==='function'&&inTestArena();
  const profile=typeof activePlayerProfile!=='undefined'?activePlayerProfile:'default',bag=typeof testBag!=='undefined'?testBag:null;
  const catalogSize=typeof arenaCatalog==='undefined'?0:arenaCatalog.size;
  const key=[job.id,level,profile,bag?.size||0,currentItem,arena,catalogSize].join(':');let cached=professionControllerState.weaponCache.get(key);
  if(!cached){
    const catalog=typeof arenaCatalog!=='undefined'?[...arenaCatalog.values()]:ROUTE_DATA.testArena?.catalog||[];
    const registered=typeof registeredItems!=='undefined'?[...registeredItems.values()]:ROUTE_DATA.items?.items||[];
    const all=new Map([...catalog,...registered].map(item=>[Number(item.id),item]));
    const presets=new Set((ROUTE_DATA.playerWeapons?.presets||[]).map(row=>Number(row.itemId))),candidates=new Map(families.map(family=>[family,[]])),best=new Map();
    for(const item of all.values()){
      const family=professionItemFamily(item);if(!['weapon','mainhand'].includes(item.slot)||!families.includes(family)||!professionItemAllowed(item,job.id)||!arena&&Number(item.levelRequirement||0)>level)continue;
      const model=typeof weaponModelFor==='function'?weaponModelFor(item):null,hasHeldArt=typeof weaponModelFor!=='function'||!!model?.actions?.[(family+'Fight').toLowerCase()];
      const score=(Number(item.id)===currentItem?0:1000000)+(bag?.get(Number(item.id))>0?0:100000)+(hasHeldArt?0:10000)+
        (presets.has(Number(item.id))?0:1000)+Number(item.levelRequirement||0)*2+Number(item.id)/1000000;
      candidates.get(family).push({item,score});
    }
    for(const [family,rows]of candidates){
      // Inspect metadata for the catalogue, but only assemble the first usable
      // candidate per family. Browsing never preloads every weapon's images.
      rows.sort((a,b)=>a.score-b.score);
      const candidate=rows.find(row=>typeof assemblePlayerWeapon==='function'&&assemblePlayerWeapon(row.item));
      if(candidate)best.set(family,candidate);
    }
    cached=families.map(family=>{const candidate=best.get(family),label=typeof playerFamilyLabel==='function'?playerFamilyLabel(family):family;
      return {family,label,available:!!candidate,itemId:candidate?.item.id??null,itemName:candidate?.item.name||'',
        reason:candidate?'裝備本機測試品：'+candidate.item.name:'找不到目前職業可裝備、等級符合且具備動作的本機武器'};
    });
    professionControllerState.weaponCache.clear();professionControllerState.weaponCache.set(key,cached);
  }
  return cached.map(choice=>({...choice,equipped:!!currentItem&&professionItemFamily(professionHeldItem())===choice.family}));
}
async function equipProfessionWeapon(family){
  if(professionControllerLocked())return professionControllerNotice('目前動作尚未結束，無法更換武器。');
  const job=professionCurrentJob();
  if(typeof ensureArenaCatalog==='function'){
    const startMap=typeof map==='undefined'?null:map;
    const pending=ensureArenaCatalog();
    if(pending){
      try{await pending}catch(error){return professionControllerNotice('道具載入失敗，請重試。'+error.message)}
      if(professionControllerLocked()||professionCurrentJob()?.id!==job?.id||typeof map!=='undefined'&&map!==startMap)return false;
    }
  }
  const choice=professionWeaponChoices(job?.id).find(row=>row.family===family);
  if(!choice?.available)return professionControllerNotice(choice?.reason||'目前職業沒有這類可用武器。');
  const item=typeof registerArenaItem==='function'?registerArenaItem(choice.itemId):null;
  if(!professionItemAllowed(item,job.id)||professionItemFamily(item)!==family)return professionControllerNotice('原生裝備限制不符合目前職業。');
  if(!professionStopCurrentAction())return false;
  professionControllerState.changing=true;
  try{
    // Explicit player action is the only place the controller adds a native
    // testing item to the local bag and equips it.
    if(typeof testBag!=='undefined')testBag.set(item.id,Math.max(1,testBag.get(item.id)||0));
    equipment.mainhand=item.id;
    if(typeof refreshMainhandPicker==='function')refreshMainhandPicker();
    const picker=typeof $==='function'?$('equip-mainhand'):null;if(picker)picker.value=String(item.id);
    if(typeof loadPlayerWeapon==='function')await loadPlayerWeapon(item.id);
    professionControllerState.weaponCache.clear();professionControllerState.message='已裝備本機測試品：'+item.name+'。';
    if(typeof say==='function')say(professionControllerState.message);return true;
  }catch(error){return professionControllerNotice('武器動作載入失敗：'+error.message)}
  finally{professionControllerState.changing=false;refreshProfessionState()}
}

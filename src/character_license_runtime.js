// Native license layout with local point accounting. No account or server commands.
const licenseDefinition=ROUTE_DATA.characterFoundation;
let licenseState=AgoCharacter.create(licenseDefinition.policy.defaultLevel);
const licenseNodes={ready:false,attributes:new Map(),stats:new Map(),jobs:[],tabs:[]};
const licenseUiState={skillJobId:null,lastCurrent:null,skillStart:0,selectedSkill:null,cards:[],picker:null,pickerButtons:[],drag:null,ready:false};
const characterResources=AgoResources.create();
let activeSpirit='';
function licenseDeltaColor(node,value){node.style.color=value>0?'#b8f4b5':value<0?'#f29b9b':'';node.style.textShadow=value?'0 1px 1px #263d32':''}
function licensePlaced(tag,rect,parent,className='license-value'){
  const node=document.createElement(tag);node.className=className;
  Object.assign(node.style,{left:rect.globalX+'px',top:rect.globalY+'px',
    width:Math.max(rect.width,1)+'px',height:Math.max(rect.height,1)+'px'});
  parent.append(node);return node;
}
function licenseModifiers(){
  const mapping={'力量':'strength','體質':'vitality','智力':'intelligence','信仰':'faith','速度':'agility','靈巧':'dexterity'};
  const result=[];
  for(const [slot,id]of Object.entries(equipment)){
    const item=ROUTE_DATA.items.items.find(i=>i.id===id);if(!item||item.levelRequirement>licenseState.level)continue;
    const raw=item.nativeAttributes,attributes={};
    for(const [field,key]of Object.entries(mapping))if(raw[field]!==undefined)attributes[key]=Number(raw[field]);
    if(item.slot==='weapon'&&!weaponEligibility(id).ok)continue;
    result.push({kind:'equipment',source:slot+':'+item.name,attributes,resources:ROUTE_DATA.resourceRules.items[String(id)]||{},
      flatStats:{defense:Number(raw['防禦']||0),magicDefense:Number(raw['魔防']||0),attack:Number(raw['平均攻擊']||0),magicAttack:Number(raw['平均魔攻']||0),
      hit:Number(raw['命中']||0),dodge:Number(raw['閃躲']||0)}});
  }
  const job=licenseState.jobs.find(j=>j.id===licenseState.currentJob);
  const row=ROUTE_DATA.resourceRules.jobRows[String(job?.id)]?.[String(job?.level)];
  if(row)result.push({kind:'job',source:'JOBATTRIB '+job.id+'/'+job.level,attributes:row.attributes,resources:row});
  if(activeSpirit)result.push({kind:'spirit',spirit:activeSpirit,source:'聖靈：'+activeSpirit});
  result.push(...skillStatus.modifiers());
  return result;
}
function licenseStatSnapshot(){
  const item=weaponItem(equipment.mainhand);
  return AgoCharacter.stats(licenseState,licenseModifiers(),{weaponFamily:item?weaponData.families[item.category]:null});
}
function licenseResourceSnapshot(stats=licenseStatSnapshot()){
  let flatSPBonus=0,spBonusRate=0,jobSPMultiplier=1,flatHPBonus=0,hpBonusRate=0,jobHPMultiplier=1;
  for(const m of stats.modifiers){
    const r=m.resources||{};
    for(const [field,kind]of [['MP','sp'],['HP','hp']]){
      const value=Number(r[field]||0),definition=r[field+'定義'];
      if(!Number.isFinite(value))continue;
      if(m.kind==='job'&&definition==='最大值百分比'){
        if(kind==='sp')jobSPMultiplier=1+value/100;else jobHPMultiplier=1+value/100;
      }else if(definition==='最大值'){
        if(kind==='sp')flatSPBonus+=value;else flatHPBonus+=value;
      }else if(definition==='最大值百分比'){
        if(kind==='sp')spBonusRate+=value/100;else hpBonusRate+=value/100;
      }
    }
  }
  const a=stats.effectiveAttributes;
  const calculated={hp:AgoResources.calculateHP({level:licenseState.level,vitality:a.vitality,flatHPBonus,hpBonusRate,jobHPMultiplier}),
    sp:AgoResources.calculateSP({level:licenseState.level,intelligence:a.intelligence,faith:a.faith,flatSPBonus,spBonusRate,jobSPMultiplier})};
  return {calculated,state:characterResources};
}
function renderLicenseResources(stats){
  const resources=licenseResourceSnapshot(stats),sp=resources.calculated.sp;
  AgoResources.sync(resources.state,resources.calculated);
  if(typeof updateNativeInventoryWeightLimit==='function')updateNativeInventoryWeightLimit(stats.mapped.weight.final);
  $('license-resources').textContent='HP：待公式　魔力（MP／SP）：'+resources.state.sp.current+' / '+sp.max+
    '　OCP：'+resources.state.ocp.current+' / '+resources.state.ocp.max+'　負重上限 WEI：'+(stats.mapped.weight.final??'未套公式');
  $('license-resources').title='SP：2010日版參考。暫定SP '+sp.temp+'，職業倍率 '+sp.inputs.jobSPMultiplier+
    '，未取整 '+sp.raw+'；本機僅在最後向下取整，原版取整時機未確認。HP未套公式。';
  $('license-formula').value=licenseState.formulaVersion;$('license-spirit').value=activeSpirit;
  for(const kind of ['equipment','job'])$('license-source-'+kind).checked=licenseState.sourceEnabled[kind]!==false;
  if(typeof refreshResourceHud==='function')refreshResourceHud();
}
function renderLicense(){
  if(!licenseNodes.ready)return;
  enforceWeaponEligibility();
  refreshWeaponChoices();
  const s=licenseState,stats=licenseStatSnapshot(),job=s.jobs.find(j=>j.id===s.currentJob);
  renderLicenseResources(stats);
  licenseNodes.level.textContent=s.level;licenseNodes.jobLevel.textContent=job.level;
  const currentName=typeof professionCurrentJob==='function'?professionCurrentJob()?.name||'旅人':'旅人';
  licenseNodes.skillName.textContent=currentName;licenseNodes.skillLevel.textContent=job.level;licenseNodes.skillPoints.textContent=AgoCharacter.jobPoints(job);
  licenseNodes.name.textContent=localCharacterName==='旅人（測試角色）'?'旅人（本機示範）':localCharacterName.replace('（本機試裝）','');licenseNodes.jobName.textContent=currentName;licenseNodes.currentJobName.textContent=currentName;
  $('license-job-up').textContent='模擬'+currentName+'升1級（+1進化點）';
  renderNativeLicenseJobs();
  for(const [key,n]of licenseNodes.attributes){
    n.base.textContent=s.base[key];const bonus=stats.attributeBonus[key];n.bonus.textContent=bonus?(bonus>0?'+':'')+bonus:'';
    licenseDeltaColor(n.bonus,bonus);licenseDeltaColor(n.planned,s.pending[key]);
    n.planned.textContent=s.pending[key]?'+'+s.pending[key]:'0';
    n.minus.disabled=s.pending[key]===0;n.plus.disabled=AgoCharacter.available(s)<=0||s.base[key]+s.pending[key]>=AgoCharacter.allocationCap(s);
  }
  for(const [key,n]of licenseNodes.stats){const value=stats.mapped[key];n.base.textContent=value.base===null?'1':value.base;
    if(n.bonus){n.bonus.textContent=value.additional?(value.additional>0?'+':'')+value.additional:'0';licenseDeltaColor(n.bonus,value.additional)}
    n.base.title=value.base===null?'依你的要求暫顯示起始值1；此欄公式尚未接入，不參與戰鬥計算':(s.formulaVersion+'參考試算；基本 '+value.base+'，附加 '+value.additional+'，合計 '+value.final+'。攻防基本欄僅黑字屬性×1.8取整；門檻獎勵、弓DEX與其他加成都列入附加。');
  }
  licenseNodes.points.textContent=AgoCharacter.available(s);licenseNodes.confirm.disabled=!Object.values(s.pending).some(Boolean);
  $('license-point-summary').textContent='角色 Lv.'+s.level+' · 未分配 '+AgoCharacter.reserve(s)+' · 預定 '+Object.values(s.pending).reduce((a,b)=>a+b,0)+' · '+currentName+' JLv.'+job.level+' · 進化點 '+AgoCharacter.jobPoints(job);
  $('license-status').textContent='本機示範：六項從1開始，創角27點與每角色等級+2點全部保留未分配。預定成長按確認才生效。'+
    (s.level<45?'神行足未達45級，暫不列入屬性；地圖旅行加速仍沿用探索預覽。':'右下兩件神行足的敏捷+2各自列入黑框。')+
    ' 攻防目前仍為歷史參考；你記得後段成長／上限是攻擊與魔攻一組、防禦與魔防另一組，尚未取得現行版換算及封頂規則，未猜新倍率。';
  if(licenseUiState.lastCurrent!==s.currentJob){licenseUiState.skillJobId=s.currentJob;licenseUiState.skillStart=0;licenseUiState.lastCurrent=s.currentJob}
  renderNativeLicenseSkills();
}
function setupCharacterLicense(){
  const panel=$('license-native'),bg=document.createElement('img');bg.src=licenseDefinition.image;bg.alt='原版七職業冒險執照';bg.className='license-background';panel.append(bg);
  const header=licenseDefinition.header;
  for(const [key,rect]of Object.entries(header)){
    const node=licensePlaced('span',rect,panel);Object.assign(node.style,{width:key==='name'?'145px':key==='currentJobName'?'70px':key==='jobName'?'145px':'45px',height:'15px'});
    node.style.textAlign=key==='currentJobName'?'center':'left';
    licenseNodes[key==='characterLevel'?'level':key]=node;
    if(key==='currentJobName')node.style.color='#f9ecc9';
  }
  for(const row of licenseDefinition.attributes){
    const nodes={};
    for(const kind of ['base','bonus','planned']){
      nodes[kind]=licensePlaced('span',row[kind],panel,'license-value '+(kind==='bonus'?'license-black':''));
      if(kind==='bonus')Object.assign(nodes[kind].style,{left:(row[kind].globalX-29)+'px',width:'30px',height:'13px'});
      nodes[kind].title=row.name+'：'+row.tooltip;
    }
    for(const [kind,delta]of[['minus',-1],['plus',1]]){
      const button=licensePlaced('button',row[kind],panel,'license-adjust');button.type='button';button.textContent=delta>0?'+':'−';
      button.setAttribute('aria-label',(delta>0?'預定增加':'撤回預定')+row.name+'1點');
      button.addEventListener('click',()=>{if(AgoCharacter.plan(licenseState,row.key,delta))renderLicense()});nodes[kind]=button;
    }
    licenseNodes.attributes.set(row.key,nodes);
  }
  for(const row of licenseDefinition.derived){
    const base=licensePlaced('span',row.base,panel);Object.assign(base.style,{left:(row.base.globalX-40)+'px',width:'42px',height:'14px'});
    let bonus=null;if(row.bonus){bonus=licensePlaced('span',row.bonus,panel);Object.assign(bonus.style,{left:(row.bonus.globalX-36)+'px',width:'36px',height:'14px'})}
    licenseNodes.stats.set(row.key,{base,bonus});
  }
  licenseNodes.points=licensePlaced('span',licenseDefinition.points,panel);Object.assign(licenseNodes.points.style,{left:'373px',width:'44px',height:'16px'});
  licenseNodes.confirm=licensePlaced('button',licenseDefinition.confirm,panel,'license-confirm');licenseNodes.confirm.type='button';licenseNodes.confirm.textContent='確認';
  licenseNodes.confirm.addEventListener('click',()=>{if(AgoCharacter.commit(licenseState))renderLicense()});
  for(const [i,rect]of licenseDefinition.registeredControls.entries()){
    const button=licensePlaced('button',rect,panel,'license-job');button.type='button';
    button.textContent=i===0?'I · 旅人':'未登錄';button.title=i===0?'目前登錄的旅人；技能依登錄順序顯示':'原帳號職業與執照位階未匯入';
    button.setAttribute('aria-label',i===0?'I・目前職業：旅人':'未登錄的職業槽');
    if(i===0&&licenseDefinition.jobs[0].image){const icon=document.createElement('img');icon.src=licenseDefinition.jobs[0].image;icon.alt='旅人';button.textContent='';button.append(icon);button.style.background='transparent'}
    button.disabled=false;button.addEventListener('click',()=>{const record=nativeLicenseVisibleJobs()[i];if(record&&record.id!==licenseState.currentJob)void switchNativeLicenseJob(record.id);else openNativeJobPicker()});licenseNodes.jobs.push(button);
  }
  for(const [key,rect]of Object.entries(licenseDefinition.skillHeader)){
    const node=licensePlaced('span',rect,panel);node.style.textAlign='center';
    licenseNodes['skill'+key[0].toUpperCase()+key.slice(1)]=node;
  }
  for(const [i,rect]of licenseDefinition.skillTabs.entries()){
    const tab=licensePlaced('button',rect,panel,'license-job');tab.type='button';tab.textContent=['I','II','III','IV','V','VI','VII'][i];tab.disabled=i!==0;
    tab.title=i===0?'第I個登錄職業：旅人':'尚未登錄此職業';
    tab.addEventListener('click',()=>{const record=nativeLicenseTabJobs()[i];if(record){licenseUiState.skillJobId=record.id;licenseUiState.skillStart=0;renderNativeLicenseSkills()}});licenseNodes.tabs.push(tab);
  }
  const list=$('license-skills'),rect=licenseDefinition.skillListRect;list.className='license-native-skills';
  Object.assign(list.style,{position:'absolute',left:rect.globalX+'px',top:rect.globalY+'px',width:rect.width+'px',height:rect.height+'px'});panel.append(list);
  $('license-level-up').addEventListener('click',()=>{if(AgoCharacter.levelUp(licenseState))renderLicense()});
  $('license-job-up').addEventListener('click',()=>{if(AgoCharacter.jobUp(licenseState,licenseState.currentJob,ROUTE_DATA.professionSkills.jobs))renderLicense()});
  $('license-cancel-plan').addEventListener('click',()=>{AgoCharacter.cancel(licenseState);renderLicense()});
  $('license-reset-one').addEventListener('click',()=>{licenseState=AgoCharacter.create(1);renderLicense()});
  $('license-reset-fifty').addEventListener('click',()=>{licenseState=AgoCharacter.create(50);renderLicense()});
  $('license-formula').addEventListener('change',()=>{AgoCharacter.setFormulaVersion(licenseState,$('license-formula').value);renderLicense()});
  $('license-spirit').addEventListener('change',()=>{activeSpirit=$('license-spirit').value;renderLicense()});
  for(const kind of ['equipment','job'])$('license-source-'+kind).addEventListener('change',()=>{AgoCharacter.setSourceEnabled(licenseState,kind,$('license-source-'+kind).checked);renderLicense()});
  $('license-open')?.addEventListener('click',openCharacterLicense);
  $('license-switch-profession')?.addEventListener('click',()=>openLicenseProfession());
  $('license-close').addEventListener('click',()=>{$('license-dialog').close();canvas.focus({preventScroll:true})});
  licenseNodes.ready=true;setupNativeLicenseSurface();renderLicense();
}
function openCharacterLicense(){
  if(busy||crossOutBodyLocked())return false;
  cancelStrawAttack();cancelPlayerAction();cancelNpcInteraction();keys.clear();path=[];walkGoal=null;walking=false;
  if(licenseUiState.picker)licenseUiState.picker.hidden=true;
  renderLicense();const dialog=$('license-dialog');if(typeof dialog.show==='function')dialog.show();else dialog.open=true;
  fitNativeLicense();return true;
}
function openLicenseProfession(id=licenseState.currentJob){
  if(busy||crossOutBodyLocked())return false;
  openCharacterLicense();return openNativeJobPicker(id||licenseState.currentJob);
}
function nativeLicenseIcon(id,state='normal'){
  const icon=ROUTE_DATA.nativeInterface?.icons?.[String(id)];return icon?.states?.[state]||icon?.states?.normal||icon?.normal||null;
}
function nativeLicenseSkin(node,id,{text=false}={}){
  node.dataset.nativeIcon=String(id);const art=nativeLicenseIcon(id);if(art?.image){node.style.backgroundImage='url("'+art.image+'")';node.style.backgroundSize='100% 100%';if(!text)node.textContent=''}
  if(node.nativeLicenseSkinned)return;node.nativeLicenseSkinned=true;
  node.addEventListener('pointerenter',()=>{const art=nativeLicenseIcon(node.dataset.nativeIcon,'focus');if(art?.image)node.style.backgroundImage='url("'+art.image+'")'});
  node.addEventListener('pointerleave',()=>{const art=nativeLicenseIcon(node.dataset.nativeIcon);if(art?.image)node.style.backgroundImage='url("'+art.image+'")'});
}
function nativeLicenseJobArt(id){
  const direct=ROUTE_DATA.nativeInterface?.jobIcons?.[String(id)];if(direct?.image)return direct;
  const record=licenseDefinition.jobs.find(job=>Number(job.id)===Number(id));return record?.image?{image:record.image,width:77,height:73}:null;
}
function nativeLicenseVisibleJobs(){
  const current=licenseState.jobs.find(job=>job.id===licenseState.currentJob);return [current,...licenseState.jobs.filter(job=>job.id!==licenseState.currentJob)].filter(Boolean).slice(0,7);
}
function nativeLicenseTabJobs(){
  const selected=licenseUiState.skillJobId||licenseState.currentJob,rows=licenseState.jobs.slice(0,7);
  if(!rows.some(job=>job.id===selected)){const current=licenseState.jobs.find(job=>job.id===selected);if(current)rows[rows.length<7?rows.length:6]=current}return rows;
}
function renderNativeLicenseJobs(){
  const visible=nativeLicenseVisibleJobs();
  for(const [index,button]of licenseNodes.jobs.entries()){
    const record=visible[index],job=record&&professionJobDefinition(record.id),art=job&&nativeLicenseJobArt(job.id);button.replaceChildren();
    nativeLicenseSkin(button,'9011');button.style.backgroundColor='transparent';button.style.border='0';
    if(art){const icon=document.createElement('img');icon.src=art.image;icon.alt=job.name;icon.draggable=false;Object.assign(icon.style,{width:'77px',height:'73px'});button.append(icon)}
    else if(job)button.textContent=job.name;
    button.disabled=false;button.title=job?(record.id===licenseState.currentJob?'目前職業：':'切換為 ')+job.name+' · JLv.'+record.level:'選擇本機試玩職業';
    button.setAttribute('aria-label',button.title);button.setAttribute('aria-pressed',String(record?.id===licenseState.currentJob));button.dataset.jobId=record?String(record.id):'';
  }
}
function fitNativeLicense(){
  const dialog=$('license-dialog');
  if(!dialog.open||!window.innerWidth)return;
  // Scale only the original bitmap and its controls. Keep the text card at
  // screen size, outside the clipped five-row list.
  const zoom=Math.min(1,(window.innerWidth-16)/783,(window.innerHeight-16)/469);
  $('license-native').parentElement.style.zoom=String(zoom);
  dialog.style.width=783*zoom+'px';dialog.style.height=469*zoom+'px';
  const bounds=dialog.getBoundingClientRect();
  if(bounds.right>window.innerWidth-8)dialog.style.left=Math.max(8,window.innerWidth-bounds.width-8)+'px';
  if(bounds.bottom>window.innerHeight-8)dialog.style.top=Math.max(8,window.innerHeight-bounds.height-8)+'px';
}
function hideLicenseSkillInfo(){
  licenseUiState.selectedSkill=null;
  if(licenseNodes.skillInfo)licenseNodes.skillInfo.hidden=true;
}
function showLicenseSkillInfo(row,skill,jobId){
  const info=licenseNodes.skillInfo;
  if(!$('license-dialog').open||!row.isConnected||licenseUiState.picker?.hidden===false)return;
  licenseUiState.selectedSkill=skill.id;
  const title=document.createElement('strong'),description=document.createElement('div'),requirements=document.createElement('div');
  title.textContent=skill.name.replace(/LV(\d+)$/i,' Lv.$1')+(skill.passive?' · 被動':'');
  description.textContent=skill.description;
  requirements.className='skill-requirements';requirements.textContent=professionPanelRequirements(skill,jobId);
  info.replaceChildren(title,description);
  if(!skill.passive){
    const numbers=document.createElement('div'),values=['SP '+skill.spCost,'OCP '+skill.ocpCost];
    const duration=typeof AgoBuffRules!=='undefined'?AgoBuffRules.get(skill)?.durationMs:null;
    if(skill.hpCost>0)values.push('HP '+skill.hpCost);
    if(duration>0)values.push('持續 '+duration/1000+' 秒');
    if(skill.recoveryMs>0)values.push('本招冷卻 '+Number((skill.recoveryMs/1000).toFixed(3))+' 秒');
    numbers.className='skill-numbers';numbers.textContent=values.join(' · ');info.append(numbers);
  }
  info.append(requirements);
  if(!skill.passive){
    const hint=document.createElement('small');hint.textContent='雙擊施放　拖曳或右鍵加入快捷列';info.append(hint);
  }
  const a=row.getBoundingClientRect(),w=window.innerWidth,h=window.innerHeight;
  info.style.maxWidth=a.left>=300?a.left-18+'px':'';
  info.hidden=false;
  const b=info.getBoundingClientRect();
  let x=a.left-b.width-10,y=a.top;
  if(x<8){
    x=a.right+10;
    if(x+b.width>w-8){
      x=(w-b.width)/2;
      y=a.top>h-a.bottom?a.top-b.height-8:a.bottom+8;
    }
  }
  info.style.left=Math.max(8,Math.min(x,w-b.width-8))+'px';
  info.style.top=Math.max(8,Math.min(y,h-b.height-8))+'px';
}
function setupNativeLicenseSurface(){
  if(licenseUiState.ready)return;const dialog=$('license-dialog'),panel=$('license-native'),style=document.createElement('style');
  dialog.dataset.nativeNonmodal='true';dialog.setAttribute('aria-label','冒險執照');
  style.textContent='#license-dialog{position:fixed;left:max(8px,calc(50vw - 392px));top:75px;margin:0;padding:0;width:783px;max-width:none;height:469px;border:0;border-radius:0;background:transparent;overflow:visible;box-shadow:none;z-index:35}#license-dialog>*{display:none}#license-dialog>.license-scroll{display:block;background:transparent;border-radius:0;overflow:visible;max-width:none}#license-dialog::backdrop{background:transparent}.license-native{width:783px;height:469px}.license-native .license-job{background-color:transparent;border:0;border-radius:0;color:#fff7df;text-shadow:1px 1px #1c100a}.license-native .license-adjust,.license-native .license-confirm{background-color:transparent;border:0;border-radius:0;color:#2b1b10}.license-native .license-native-close{position:absolute;left:742px;top:13px;width:15px;height:15px;padding:0;border:0;border-radius:0;background-color:transparent;color:#f5e7c7;z-index:5}.license-native .license-skill-row{position:absolute;left:0;width:261px;height:36px;min-height:0;padding:0;border:0;box-sizing:border-box;color:#231b15;background:transparent}.license-native .native-license-skill-icon{position:absolute;left:1px;top:0;width:35px;height:35px;padding:0;border:0;border-radius:0;background:transparent}.native-license-skill-icon img{display:block;width:35px;height:35px;image-rendering:pixelated}.license-native .native-license-skill-name{position:absolute;left:102px;top:2px;width:153px;font:11px/13px "Microsoft JhengHei",sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#1f160e}.license-native .native-license-skill-level{position:absolute;left:43px;top:20px;width:37px;font:10px/11px Arial,sans-serif;color:#f9e6bb;text-align:center}.license-native .native-license-skill-cost{position:absolute;left:102px;top:20px;width:153px;font:10px/11px Arial,sans-serif;color:#1f160e;white-space:nowrap}.license-native .native-license-row-control{position:absolute;padding:0;border:0;border-radius:0;background-color:transparent;color:#1f160e;min-width:0;line-height:10px}.license-native .native-license-row-control:disabled{opacity:.35}.license-native .license-native-skills{background:transparent!important;overflow:hidden!important}#native-license-job-picker{position:absolute;left:61px;top:63px;width:652px;height:279px;padding:30px 12px 12px;box-sizing:border-box;background:#1b160feb;border:1px solid #b69a66;z-index:12;color:#f2dfb4;box-shadow:0 2px 10px #000b}#native-license-job-picker[hidden]{display:none}.native-license-job-picker-title{position:absolute;left:12px;top:8px;font:12px "Microsoft JhengHei";margin:0}.native-license-job-grid{display:grid;grid-template-columns:repeat(8,77px);grid-auto-rows:73px;gap:3px}.native-license-job-grid button{width:77px;height:73px;margin:0;padding:0;border:0;background:transparent;image-rendering:pixelated}.native-license-job-grid button img{display:block;width:77px;height:73px;pointer-events:none}.native-license-job-grid button:focus-visible,.native-license-job-grid button:hover{outline:1px solid #fff3b8;outline-offset:-1px}.native-license-job-grid button[aria-pressed=true]{filter:brightness(1.25)}';
  style.textContent+=`
#license-dialog{max-height:none;top:clamp(8px,calc(100vh - 477px),75px)}
#license-skills.license-native-skills .license-skill-row{min-height:0;padding:0;border:0;background:linear-gradient(90deg,#1b0e06ab,#1b0e06e0);text-shadow:0 1px 2px #000;user-select:none}
#license-skills.license-native-skills .license-skill-row:is(:hover,:focus-within){background:#563515eb;box-shadow:inset 0 0 0 1px #ffdb85}
#license-skills.license-native-skills button{padding:0}
#license-skills.license-native-skills .native-license-skill-name{color:#fff3d6;font:bold 13px/16px "Microsoft JhengHei",sans-serif}
#license-skills.license-native-skills .native-license-skill-level{left:37px;width:34px;color:#ffdc8a;font:12px/13px Arial,sans-serif}
#license-skills.license-native-skills .native-license-skill-cost{color:#ffe0a9;font:12px/14px "Microsoft JhengHei",sans-serif}
#license-dialog>.native-skill-info{position:fixed;z-index:11;pointer-events:none;width:min(344px,calc(100vw - 16px));padding:11px 13px;border:1px solid #e0b881;border-radius:5px;box-shadow:0 3px 12px #0008;background:#1b120df7;color:#fffbef;font:14px/1.55 "Microsoft JhengHei",sans-serif;white-space:pre-line;overflow-wrap:anywhere}
#license-dialog>.native-skill-info:not([hidden]){display:block}
.native-skill-info strong{display:block;font-size:16px;color:#ffdd92;border-bottom:1px solid #816341;margin-bottom:6px;padding-bottom:4px}
.native-skill-info .skill-numbers{margin-top:5px;color:#a5eaea;font-size:13px}
.native-skill-info .skill-requirements{color:#eac997;margin-top:4px;font-size:13px}
.native-skill-info small{display:block;border-top:1px solid #816341;margin-top:5px;padding-top:4px;color:#d7caba}
@media(max-height:480px),(max-width:440px){#license-dialog>.native-skill-info{font-size:13px;line-height:1.4;padding:7px 10px}}
`;
  const info=document.createElement('div');info.className='native-skill-info';info.id='license-skill-info';
  info.setAttribute('role','tooltip');info.hidden=true;dialog.append(info);licenseNodes.skillInfo=info;
  dialog.addEventListener('close',hideLicenseSkillInfo);
  dialog.addEventListener('pointerdown',event=>{if(!event.target.closest('.license-skill-row'))hideLicenseSkillInfo()});
  window.addEventListener('resize',()=>{hideLicenseSkillInfo();fitNativeLicense()});
  document.body.append(style);const close=document.createElement('button');close.className='license-native-close';close.type='button';close.textContent='×';close.setAttribute('aria-label','關閉冒險執照');close.addEventListener('click',()=>dialog.close());nativeLicenseSkin(close,'9018');panel.append(close);licenseNodes.nativeClose=close;
  for(const [key,nodes]of licenseNodes.attributes){nativeLicenseSkin(nodes.minus,'9051');nativeLicenseSkin(nodes.plus,'9052')}
  nativeLicenseSkin(licenseNodes.confirm,'9053');
  for(const [index,tab]of licenseNodes.tabs.entries()){nativeLicenseSkin(tab,String(9094+index*2));tab.style.backgroundSize='19px 37px'}
  const avatar=licensePlaced('button',{globalX:29,globalY:20,width:80,height:80},panel,'license-job');avatar.type='button';avatar.title='選擇本機試玩職業';avatar.setAttribute('aria-label',avatar.title);avatar.style.background='transparent';avatar.addEventListener('click',()=>openNativeJobPicker());licenseNodes.jobPickerTrigger=avatar;
  const list=$('license-skills');list.addEventListener('wheel',event=>{event.preventDefault();scrollNativeLicenseSkills(Math.sign(event.deltaY))},{passive:false});
  const background=panel.children[0];background.addEventListener('pointerdown',event=>{if(event.button!==0)return;const rect=dialog.getBoundingClientRect();licenseUiState.drag={x:event.clientX,y:event.clientY,left:rect.left,top:rect.top};event.preventDefault()});
  window.addEventListener('pointermove',event=>{const drag=licenseUiState.drag;if(!drag)return;hideLicenseSkillInfo();Object.assign(dialog.style,{left:Math.max(0,Math.min(window.innerWidth-dialog.offsetWidth,drag.left+event.clientX-drag.x))+'px',top:Math.max(0,Math.min(window.innerHeight-dialog.offsetHeight,drag.top+event.clientY-drag.y))+'px'})});window.addEventListener('pointerup',()=>{licenseUiState.drag=null});
  licenseUiState.ready=true;
}
function openNativeJobPicker(selected=licenseState.currentJob){
  if(busy||crossOutBodyLocked())return false;if(!$('license-dialog').open&&!openCharacterLicense())return false;
  hideLicenseSkillInfo();
  const panel=$('license-native');if(!licenseUiState.picker){
    const picker=document.createElement('div');picker.id='native-license-job-picker';const title=document.createElement('p');title.className='native-license-job-picker-title';title.textContent='職業選擇（本機試玩）';
    const close=document.createElement('button');close.className='license-native-close';Object.assign(close.style,{left:'auto',right:'9px',top:'7px'});close.textContent='×';close.setAttribute('aria-label','關閉職業選擇');close.addEventListener('click',()=>picker.hidden=true);nativeLicenseSkin(close,'9018');
    const grid=document.createElement('div');grid.className='native-license-job-grid';picker.append(title,close,grid);panel.append(picker);licenseUiState.picker=picker;licenseUiState.pickerGrid=grid;
  }
  const picker=licenseUiState.picker,grid=licenseUiState.pickerGrid;grid.replaceChildren();licenseUiState.pickerButtons=[];
  for(const job of professionPanelJobs().filter(job=>job.available!==false&&job.groupIds?.length)){
    const button=document.createElement('button');button.type='button';button.dataset.jobId=String(job.id);const art=nativeLicenseJobArt(job.id);
    if(art){const icon=document.createElement('img');icon.src=art.image;icon.alt=job.name;icon.draggable=false;button.append(icon)}else button.textContent=job.name;
    button.title=job.name;button.setAttribute('aria-label','切換為'+job.name);button.setAttribute('aria-pressed',String(Number(selected)===Number(job.id)));button.addEventListener('click',()=>void switchNativeLicenseJob(job.id));grid.append(button);licenseUiState.pickerButtons.push(button);
  }
  picker.hidden=false;return true;
}
async function switchNativeLicenseJob(id){
  if(busy||crossOutBodyLocked())return false;if(licenseUiState.picker)licenseUiState.picker.hidden=true;
  const result=await switchLocalProfession(id);if(!result)return false;
  licenseUiState.skillJobId=Number(id);licenseUiState.skillStart=0;professionPanelState.selectedJobId=Number(id);renderLicense();return true;
}
function openNativeLicenseSkills(jobId=licenseState.currentJob){
  if(!openCharacterLicense())return false;const known=licenseState.jobs.find(job=>job.id===Number(jobId));
  if(known){licenseUiState.skillJobId=known.id;licenseUiState.skillStart=0;renderNativeLicenseSkills()}else if(jobId!==undefined)openNativeJobPicker(jobId);
  return true;
}
function nativeLicenseGroups(jobId){return professionPanelGroups(jobId)}
function changeNativeLicenseRank(groupId,delta){
  if(busy||crossOutBodyLocked())return false;const jobId=licenseUiState.skillJobId||licenseState.currentJob,group=nativeLicenseGroups(jobId).find(group=>group.id===Number(groupId));if(!group)return false;
  const {levels,index}=professionPanelRank(group,jobId),next=index+delta;if(next<0||next>=levels.length)return false;
  professionPanelState.ranks.set(jobId+':'+group.id,next);renderNativeLicenseSkills();
  const entry=licenseUiState.cards.find(item=>item.group.id===group.id);
  if(entry&&$('license-dialog').open){
    const button=delta>0?entry.more:entry.less;
    (button.disabled?entry.button:button).focus({preventScroll:true});
  }
  return true;
}
function scrollNativeLicenseSkills(delta){const groups=nativeLicenseGroups(licenseUiState.skillJobId||licenseState.currentJob);licenseUiState.skillStart=Math.max(0,Math.min(Math.max(0,groups.length-5),licenseUiState.skillStart+delta));renderNativeLicenseSkills()}
async function useNativeLicenseSkill(id){
  const skill=professionPanelSkill(id);if(!skill||busy||crossOutBodyLocked())return false;
  const access=professionSkillAccess(skill);if(!access.ok){say(access.reason);return false}
  const target=skill.targetMode==='ENTITY'&&!professionPanelFriendlySelection(skill)?professionPanelTarget():null;
  const result=skill.targetMode==='SELF'||target?await castProfessionSkill(id,target):await prepareProfessionSkill(id);
  if(result)canvas.focus({preventScroll:true});return !!result;
}
function renderNativeLicenseSkills(){
  if(!licenseNodes.ready)return;const jobId=licenseUiState.skillJobId||licenseState.currentJob,job=professionJobDefinition(jobId),record=licenseState.jobs.find(record=>record.id===jobId)||licenseState.jobs.find(record=>record.id===licenseState.currentJob);
  licenseNodes.skillName.textContent=job?.name||'';licenseNodes.skillLevel.textContent=record?.level||1;licenseNodes.skillPoints.textContent=record?AgoCharacter.jobPoints(record):0;
  const tabs=nativeLicenseTabJobs();for(const [index,tab]of licenseNodes.tabs.entries()){const entry=tabs[index];tab.disabled=!entry;tab.title=entry?(professionJobDefinition(entry.id)?.name||''):'尚未登錄';tab.setAttribute('aria-pressed',String(entry?.id===jobId));tab.dataset.jobId=entry?String(entry.id):'';nativeLicenseSkin(tab,String(9094+index*2+(entry?.id===jobId?1:0)))}
  const groups=nativeLicenseGroups(jobId),start=Math.max(0,Math.min(licenseUiState.skillStart,Math.max(0,groups.length-5)));licenseUiState.skillStart=start;licenseUiState.cards=[];professionPanelState.cards=[];
  const list=$('license-skills');hideLicenseSkillInfo();list.replaceChildren();
  groups.slice(start,start+5).forEach((group,index)=>{
    const {levels,index:rankIndex}=professionPanelRank(group,jobId),skill=levels[rankIndex];if(!skill)return;
    const row=document.createElement('div');row.className='license-skill-row';row.style.top=(index*41)+'px';row.dataset.skillId=String(skill.id);row.draggable=!skill.passive;
    const describe=()=>showLicenseSkillInfo(row,skill,jobId);
    row.addEventListener('pointerenter',describe);row.addEventListener('focusin',describe);
    row.addEventListener('pointerleave',()=>{if(!row.matches(':focus-within'))hideLicenseSkillInfo()});
    row.addEventListener('focusout',event=>{if(!row.contains(event.relatedTarget))hideLicenseSkillInfo()});
    row.addEventListener('dragstart',event=>{
      if(skill.passive){event.preventDefault();return}
      hideLicenseSkillInfo();
      event.dataTransfer?.setData('application/x-ago-skill',String(skill.id));
      event.dataTransfer?.setData('text/plain',String(skill.id));
      if(event.dataTransfer)event.dataTransfer.effectAllowed='copy';
    });
    row.addEventListener('dblclick',event=>{if(!skill.passive&&!event.target.closest('.native-license-row-control'))void useNativeLicenseSkill(skill.id)});
    row.addEventListener('contextmenu',event=>{event.preventDefault();if(!skill.passive)assignSkillToHotbar(skill.id)});
    const icon=document.createElement('button');icon.type='button';icon.className='native-license-skill-icon';icon.setAttribute('aria-label',skill.name+(skill.passive?'，被動技能':'，雙擊施放，拖曳或右鍵加入快捷列'));
    icon.setAttribute('aria-describedby','license-skill-info');
    if(skill.icon?.image){const image=document.createElement('img');image.src=skill.icon.image;image.alt=skill.name;image.draggable=false;icon.append(image)}
    row.addEventListener('click',event=>{
      if(event.target.closest('.native-license-row-control'))return;
      icon.focus({preventScroll:true});describe();
    });
    const name=document.createElement('span');name.className='native-license-skill-name';name.textContent=group.name||skill.name.replace(/LV\d+$/i,'');const rank=document.createElement('span');rank.className='native-license-skill-level';rank.textContent='Lv.'+skill.rank;
    const costs=document.createElement('span');costs.className='native-license-skill-cost';costs.textContent=skill.passive?'被動技能':'SP '+skill.spCost+' · OCP '+skill.ocpCost;
    const minus=document.createElement('button'),plus=document.createElement('button');for(const [button,delta,id,x]of [[minus,-1,'9113',70],[plus,1,'9114',84]]){button.type='button';button.className='native-license-row-control';button.textContent=delta<0?'‹':'›';Object.assign(button.style,{left:x+'px',top:'20px',width:'10px',height:'11px'});button.setAttribute('aria-label',(delta<0?'降低':'提高')+name.textContent+'試用等級');nativeLicenseSkin(button,id);button.disabled=delta<0?rankIndex===0:rankIndex===levels.length-1;button.addEventListener('click',()=>changeNativeLicenseRank(group.id,delta))}
    row.append(icon,name,rank,costs,minus,plus);list.append(row);const entry={skill,group,index:rankIndex,levels,button:icon,less:minus,more:plus,row};licenseUiState.cards.push(entry);professionPanelState.cards.push(entry);
  });
  for(const [delta,id,y,label]of [[-1,'9108',0,'往上捲動技能'],[1,'9109',190,'往下捲動技能']]){const button=document.createElement('button');button.className='native-license-row-control';button.type='button';button.textContent=delta<0?'▲':'▼';Object.assign(button.style,{left:'261px',top:y+'px',width:'12px',height:'11px'});button.setAttribute('aria-label',label);nativeLicenseSkin(button,id);button.disabled=delta<0?start===0:start>=groups.length-5;button.addEventListener('click',()=>scrollNativeLicenseSkills(delta));list.append(button)}
}

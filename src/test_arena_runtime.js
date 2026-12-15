// Locally authored test services; all rewards are local instances only.
const arenaData=ROUTE_DATA.testArena;
let arenaCatalog=new Map((arenaData?.catalog||[]).map(item=>[item.id,item])),arenaCatalogLoad=null,arenaCatalogInstalled=false;
const registeredItems=new Map(ROUTE_DATA.items.items.map(i=>[i.id,i]));
class TestBag extends Map{
  revision=0;

  constructor(entries){
    super();
    for(const [id,count]of entries)super.set(id,count);
  }

  set(id,count){
    if(!this.has(id)||this.get(id)!==count)this.revision++;
    return super.set(id,count);
  }

  delete(id){
    if(!super.delete(id))return false;
    this.revision++;
    return true;
  }

  clear(){
    if(this.size>0)this.revision++;
    super.clear();
  }
}
const testBag=new TestBag([[57022,1],[58005,1],[102008,2],[5011,1]]);
const arenaState={returnTo:null,context:null,tab:'bag',page:0,pageSize:24};
function inTestArena(){return !!arenaData&&map.id===arenaData.id}
function arenaItem(id){return arenaCatalog.get(Number(id))||null}
function arenaCatalogAvailable(){return arenaCatalogInstalled||typeof loadPreviewPart!=='function'}
function ensureArenaCatalog(){
  if(!arenaData||arenaCatalogAvailable())return null;
  if(!arenaCatalogLoad)arenaCatalogLoad=Promise.resolve().then(()=>loadPreviewPart('catalog')).then(rows=>{
    if(!Array.isArray(rows))throw new Error('道具資料格式不正確。');
    arenaCatalog=new Map(rows.map(item=>[item.id,item]));
    arenaData.catalog=rows;
    arenaCatalogInstalled=true;
    return rows;
  }).finally(()=>{arenaCatalogLoad=null});
  return arenaCatalogLoad;
}
function weaponAttackReference(item){
  const fields=item?.nativeAttributes;if(!fields||fields['平均攻擊']===undefined)return null;
  const average=Number(fields['平均攻擊']),variation=Number(fields['攻擊變數']||0);
  if(!Number.isFinite(average)||!Number.isFinite(variation)||variation<0)return null;
  return {average,variation,min:average-variation,max:average+variation,policy:'local_avg_plus_minus_variation; native random distribution unverified'};
}
function weaponAttackReferenceText(item){
  const r=weaponAttackReference(item);return r?'攻擊參考 '+r.min+'–'+r.max+'（平均'+r.average+'／變數'+r.variation+'）':'';
}
function registerArenaItem(id){
  const existing=registeredItems.get(Number(id));if(existing)return existing;
  const row=arenaItem(id);if(!row)return null;
  const item={...row,slot:row.slot==='mainhand'?'weapon':row.slot,moveSpeedRaw:row.moveSpeedPercent||0};
  ROUTE_DATA.items.items.push(item);registeredItems.set(item.id,item);return item;
}
function setupArenaItems(){
  for(const id of new Set((ROUTE_DATA.playerWeapons?.presets||[]).map(p=>p.itemId))){registerArenaItem(id);testBag.set(id,Math.max(1,testBag.get(id)||0))}
}
function testServiceReady(kind){
  const c=arenaState.context;return inTestArena()&&!busy&&c?.map===map.id&&c.npc?.testService===kind&&
    map.npcs.includes(c.npc)&&nearNpc(c.npc)&&$('arena-dialog').open;
}
async function enterTestArena(){
  if(!arenaData||busy)return false;
  if(!inTestArena())arenaState.returnTo={map:map.id,point:{...actor},route:corridor.id};
  await visit(arenaData.id);say('本機測試場：可找道具供應員、造型管理員、命運之書或試打記錄員交談。');return !busy;
}
async function leaveTestArena(){
  if(!inTestArena()||busy)return false;
  const back=arenaState.returnTo||{map:10,point:byId.get(10).spawn};arenaState.returnTo=null;
  await visit(back.map,back.point);if(!busy)say('已返回進入測試場前的位置。');return !busy;
}
function openArenaService(npc){
  if(!inTestArena()||!npcReady()||conversationNpc.npc!==npc||!npc.testService)return false;
  const context={map:map.id,npc},dialog=$('arena-dialog');arenaState.context=context;$('npc-dialog').close();
  arenaState.tab=npc.testService==='items'?'catalog':npc.testService==='wardrobe'?'wardrobe':npc.testService==='skills'?'skills':'analysis';
  arenaState.page=0;$('arena-search').value='';$('arena-category').value='';
  const load=npc.testService==='items'?ensureArenaCatalog():null;
  renderArenaPanel();dialog.showModal();renderArenaPanel();
  if(load){
    const notice=$('arena-notice'),loadingMessage='正在載入全部道具…';notice.textContent=loadingMessage;
    void load.then(()=>{
      if(arenaState.context!==context||!dialog.open)return;
      if(notice.textContent===loadingMessage)notice.textContent='';
      renderArenaPanel();
    },()=>{
      if(arenaState.context===context&&dialog.open)notice.textContent='無法載入全部道具。請重新開啟供應視窗後再試。';
    });
  }
  return true;
}
function openTestBag(){
  if(typeof nativeInventoryUiState!=='undefined'&&nativeInventoryUiState.ready)return openNativeBag();
  if(busy||crossOutBodyLocked())return false;
  cancelStrawAttack();cancelPlayerAction();cancelNpcInteraction();path=[];walkGoal=null;keys.clear();walking=false;
  arenaState.context=null;arenaState.tab='bag';arenaState.page=0;$('arena-search').value='';$('arena-category').value='';
  renderArenaPanel();$('arena-dialog').showModal();return true;
}
function redeemTestItem(id,quantity=1){
  if(!testServiceReady('items')||!arenaCatalogAvailable())return false;
  const item=arenaItem(id);if(!item||!Number.isInteger(quantity)||quantity<1||quantity>9999)return false;
  testBag.set(item.id,Math.min(9999,(testBag.get(item.id)||0)+quantity));registerArenaItem(item.id);
  $('arena-notice').textContent='已加入測試背包：'+item.name+' × '+quantity+'。';return true;
}
function equipFromTestBag(id){
  if(crossOutBodyLocked())return false;
  if(!(testBag.get(Number(id))>0))return false;
  const item=registerArenaItem(id);if(!item)return false;
  if(item.slot==='weapon'){
    const check=weaponEligibility(item.id);if(!check.ok){$('arena-notice').textContent=check.reason;return false}
    refreshMainhandPicker();$('equip-mainhand').value=String(item.id);if(!updateEquipment())return false;
    const visual=assemblePlayerWeapon(item).visualAvailable;
    $('arena-notice').textContent='已裝備：'+item.name+(visual?'':'。原始資料缺少這件武器的持武圖，保留職業姿勢。');return true;
  }
  if(item.slot==='accessory'&&ROUTE_DATA.items.equipment.accessoryItemIds.includes(item.id)){
    const slot=equipment.accessory1===0?'accessory1':'accessory2';$('equip-'+slot).value=String(item.id);updateEquipment();return true;
  }
  $('arena-notice').textContent='已在測試背包。這類道具的使用效果或外觀尚未接入。';return false;
}
async function applyArenaLook(profileId,itemId){
  if(crossOutBodyLocked()||!testServiceReady('wardrobe'))return false;
  const profile=weaponData.profiles.find(p=>p.id===profileId);if(!profile)return false;
  const item=weaponItem(itemId);if(!item||!weaponData.families[item.category])return false;
  cancelStrawAttack();cancelPlayerAction();activePlayerProfile=profileId;
  testBag.set(item.id,Math.max(1,testBag.get(item.id)||0));
  equipment.mainhand=item.id;refreshMainhandPicker();refreshPlayerActionGroups();
  await loadPlayerWeapon(item.id);await requestPlayerPose(profile.base.image);
  refreshEquipmentDisplay();$('arena-notice').textContent='已試穿 '+profile.name+'，持用 '+item.name+'。職業與能力配點保留。';return true;
}
function renderArenaWardrobe(){
  const block=$('arena-wardrobe');block.replaceChildren();
  for(const profile of weaponData.profiles){
    const row=document.createElement('div');row.className='arena-look-row';
    const label=document.createElement('strong');label.textContent=profile.name;
    const select=document.createElement('select');select.setAttribute('aria-label',profile.name+'的武器套組');
    for(const id of new Set(weaponData.presets.map(p=>p.itemId))){
      const item=weaponItem(id),option=document.createElement('option');option.value=String(id);
      option.textContent=playerFamilyLabel(weaponData.families[item.category])+' · '+item.name;select.append(option);
    }
    select.value=String(weaponData.presets.find(p=>p.profileId===profile.id)?.itemId||'');
    const button=document.createElement('button');button.textContent='試穿套組';button.disabled=!testServiceReady('wardrobe');
    button.addEventListener('click',()=>void applyArenaLook(profile.id,select.value));row.append(label,select,button);block.append(row);
  }
}
function renderArenaPanel(){
  const tab=arenaState.tab,isCatalog=tab==='catalog',isBag=tab==='bag';
  $('arena-title').textContent={catalog:'道具供應・免費測試品',bag:'測試背包',wardrobe:'角色與服裝套組',skills:'命運之書・技能字典',analysis:'試打記錄'}[tab];
  $('arena-filter').hidden=!(isCatalog||isBag);$('arena-list').hidden=!(isCatalog||isBag);
  $('arena-pagination').hidden=!(isCatalog||isBag);$('arena-wardrobe').hidden=tab!=='wardrobe';$('arena-analysis').hidden=tab!=='analysis';
  $('arena-skills').hidden=tab!=='skills';
  $('arena-all-items').hidden=!isCatalog;$('arena-to-bag').hidden=!isCatalog;
  if(tab==='wardrobe'){renderArenaWardrobe();return}
  if(tab==='skills'){renderSkillDictionary();return}
  if(tab==='analysis'){
    const hits=[...strawExercise.contacts.values()].reduce((a,b)=>a+b,0),stats=licenseStatSnapshot().mapped;
    $('arena-analysis').textContent='本次試打 HIT：'+hits+'。目前武器：'+(weaponItem(equipment.mainhand)?.name||'未裝備')+
      '。面板攻擊 '+stats.attack.final+'／魔攻 '+stats.magicAttack.final+'（既有參考值）。傷害公式、命中機率與回血待後續核對，現在只記錄動作命中次數。';return;
  }
  const query=$('arena-search').value.trim().toLowerCase(),category=$('arena-category').value;
  const catalogAvailable=arenaCatalogAvailable(),items=isCatalog&&!catalogAvailable?[]:arenaData.catalog;
  const rows=items.filter(i=>(!isBag||testBag.has(i.id))&&(!category||i.category===category)&&
    (!query||(i.id+' '+i.name+' '+i.category).toLowerCase().includes(query)));
  const pages=Math.max(1,Math.ceil(rows.length/arenaState.pageSize));arenaState.page=Math.max(0,Math.min(pages-1,arenaState.page));
  $('arena-page').textContent=(arenaState.page+1)+' / '+pages+' · '+rows.length+' 種道具';
  $('arena-prev').disabled=arenaState.page===0;$('arena-next').disabled=arenaState.page+1>=pages;
  $('arena-all-items').disabled=!catalogAvailable||!testServiceReady('items');$('arena-list').replaceChildren();
  for(const item of rows.slice(arenaState.page*arenaState.pageSize,(arenaState.page+1)*arenaState.pageSize)){
    const card=document.createElement('article');card.className='arena-item';
    if(item.icon){const img=document.createElement('img');img.src=item.icon;img.alt=item.name;img.width=37;img.height=37;card.append(img)}
    const body=document.createElement('div'),name=document.createElement('strong');name.textContent=item.name;
    const detail=document.createElement('small'),attack=weaponAttackReferenceText(item);detail.textContent='#'+item.id+' · '+item.category+' · Lv.'+item.levelRequirement+(isBag?' · 持有 '+testBag.get(item.id):'')+(attack?' · '+attack:'');
    const button=document.createElement('button'),check=isBag&&item.slot==='mainhand'?weaponEligibility(item.id):null,equipped=isBag&&equipment.mainhand===item.id;
    button.textContent=isCatalog?'領取 ×1':equipped?'已裝備':item.slot==='mainhand'?'裝備':'裝備／使用';
    button.disabled=isCatalog?!testServiceReady('items'):equipped||!!check&&!check.ok||!['mainhand','accessory'].includes(item.slot);
    button.title=check&&!check.ok?check.reason:item.description||'本機測試道具';button.addEventListener('click',()=>{if(isCatalog)redeemTestItem(item.id);else if(equipFromTestBag(item.id))renderArenaPanel()});
    body.append(name,detail,button);card.append(body);$('arena-list').append(card);
  }
}
function setupTestArena(){
  if(!arenaData)return;
  setupSkillDictionary();
  const category=$('arena-category'),all=document.createElement('option');all.value='';all.textContent='全部類別';category.append(all);
  for(const name of Object.keys(arenaData.categories)){const option=document.createElement('option');option.value=name;option.textContent=name;category.append(option)}category.value='';
  $('arena-open').addEventListener('click',()=>void enterTestArena());$('arena-return').addEventListener('click',()=>void leaveTestArena());
  $('test-bag-open')?.addEventListener('click',openTestBag);
  $('arena-close').addEventListener('click',()=>{$('arena-dialog').close();arenaState.context=null;cancelNpcInteraction();canvas.focus({preventScroll:true})});
  for(const element of [$('arena-search'),category])element.addEventListener(element===category?'change':'input',()=>{arenaState.page=0;renderArenaPanel()});
  $('arena-prev').addEventListener('click',()=>{arenaState.page--;renderArenaPanel()});$('arena-next').addEventListener('click',()=>{arenaState.page++;renderArenaPanel()});
  $('arena-to-bag').addEventListener('click',()=>{arenaState.tab='bag';arenaState.page=0;renderArenaPanel()});
  $('arena-all-items').addEventListener('click',()=>{if(!testServiceReady('items')||!arenaCatalogAvailable())return;for(const item of arenaData.catalog)testBag.set(item.id,Math.max(1,testBag.get(item.id)||0));
    $('arena-notice').textContent='已把 '+arenaData.catalogCount+' 種道具各一份加入測試背包。';});
}
const dictionaryState={page:0,pageSize:12};
function renderSkillDictionary(){
  const book=ROUTE_DATA.skillDictionary,jobId=Number($('dictionary-job').value),job=book.jobs.find(j=>j.id===jobId);
  const query=$('dictionary-search').value.trim().toLowerCase();
  let groups=(job?job.groups:Object.keys(book.groups)).map(id=>book.groups[String(id)]).filter(Boolean);
  groups=groups.filter(group=>!query||[group.name,...Object.values(group.levelsByJob).flat().map(s=>s.id+' '+s.name+' '+s.description)].join(' ').toLowerCase().includes(query));
  const pages=Math.max(1,Math.ceil(groups.length/dictionaryState.pageSize));dictionaryState.page=Math.max(0,Math.min(pages-1,dictionaryState.page));
  $('dictionary-intro').textContent=job?job.name+'：'+job.description:'按職業或技能名稱查閱原始技能資料；選擇技能等級可查看該級說明與需求。';
  $('dictionary-page').textContent=(dictionaryState.page+1)+' / '+pages+' · '+groups.length+' 組技能';
  $('dictionary-prev').disabled=dictionaryState.page===0;$('dictionary-next').disabled=dictionaryState.page+1>=pages;
  const list=$('dictionary-list');list.replaceChildren();
  for(const group of groups.slice(dictionaryState.page*dictionaryState.pageSize,(dictionaryState.page+1)*dictionaryState.pageSize)){
    const owner=jobId||group.jobs[0],levels=group.levelsByJob[String(owner)]||[];if(!levels.length)continue;
    const card=document.createElement('article');card.className='dictionary-skill';
    const title=document.createElement('strong');title.textContent=group.name;
    const select=document.createElement('select');select.setAttribute('aria-label',group.name+'的等級');
    for(const level of levels){const option=document.createElement('option');option.value=String(level.id);option.textContent='Lv.'+level.rank;select.append(option)}select.value=String(levels[0].id);
    const details=document.createElement('small'),description=document.createElement('p'),combat=document.createElement('small');
    const refresh=()=>{const skill=levels.find(s=>s.id===Number(select.value))||levels[0];
      details.textContent='職業：'+book.jobs.find(j=>j.id===owner).name+' · JLv.'+skill.jobLevel+' · 魔力 '+skill.mp+' · OCP '+skill.ocp+
        (skill.passive?' · 被動':'')+(skill.equipment.length?' · 武器：'+skill.equipment.join('／'):'')+(skill.prerequisite!=='0'?' · 前置 #'+skill.prerequisite:'');
      description.textContent=skill.description.replace(/\\n/g,'\n').replace(/\/c#[0-9a-f]{6}|\/c\*/gi,'');};
    const showCombat=()=>{const skill=levels.find(s=>s.id===Number(select.value))||levels[0],raw=skill.combatNative||{};
      const fields=['傷害','公式','連擊次數','連擊間隔',...Object.keys(raw).filter(k=>k.endsWith('屬攻擊'))];
      combat.textContent=fields.filter(k=>raw[k]!==undefined).map(k=>(k==='傷害'?'原始傷害參數':k==='公式'?'公式代碼':k)+' '+raw[k]).join(' · ');
      combat.title='各公式的參數意義不同；不將原始傷害值一律視為百分比倍率。';};
    select.addEventListener('change',()=>{refresh();showCombat()});refresh();showCombat();card.append(title,select,details,description,combat);list.append(card);
  }
}
function setupSkillDictionary(){
  const select=$('dictionary-job'),all=document.createElement('option');all.value='0';all.textContent='全部職業';select.append(all);
  for(const job of ROUTE_DATA.skillDictionary.jobs.filter(j=>j.groups.length)){
    const option=document.createElement('option');option.value=String(job.id);option.textContent=job.name;select.append(option);
  }
  select.value=String(licenseState.currentJob);
  select.addEventListener('change',()=>{dictionaryState.page=0;renderSkillDictionary()});
  $('dictionary-search').addEventListener('input',()=>{dictionaryState.page=0;renderSkillDictionary()});
  $('dictionary-prev').addEventListener('click',()=>{dictionaryState.page--;renderSkillDictionary()});
  $('dictionary-next').addEventListener('click',()=>{dictionaryState.page++;renderSkillDictionary()});
}

// Canonical native identities only. Alternate numeric records remain data,
// never duplicate choices in the main book or automatic world spawns.
const monsterBookData=ROUTE_DATA.monsterBook||{};
const monsterBookState={ready:false,selectedKey:null,query:'',category:'all',page:0,pageSize:18,tab:'data',nodes:{},busy:false,portraits:new Map(),catalogRequest:null,openRequest:0};
function monsterBookEntries(){return monsterBookData.monsters||[]}
function monsterBookEntry(key=monsterBookState.selectedKey){return monsterBookEntries().find(m=>String(m.key)===String(key))||null}
function monsterBookCatalogDeferred(){return !Array.isArray(monsterBookData.monsters)&&typeof loadPreviewPart==='function'}
function monsterBookCategory(entry,category){
  if(category==='all')return true;
  const tags=entry.categoryTags||[],boss=entry.nativeBoss===true||entry.nativeBossHpBar===true||entry.category==='boss'||tags.includes('boss');
  if(category==='boss')return boss;
  if(category==='instance')return entry.flags?.instanceExclusive===true||tags.includes('instance_only');
  if(category==='special')return ['special_object','pet'].includes(entry.category)||tags.includes('special')||tags.includes('pet')||entry.userRole?.id==='special_critical_mechanic';
  return !boss&&!['special_object','pet'].includes(entry.category)&&entry.userRole?.id!=='special_critical_mechanic';
}
function filteredMonsterBook(){
  const q=monsterBookState.query.trim().toLocaleLowerCase();
  return monsterBookEntries().filter(m=>monsterBookCategory(m,monsterBookState.category)&&(!q||
    [m.name,m.displayName,m.nativeId,m.encyclopediaId,m.sequence].some(value=>String(value??'').toLocaleLowerCase().includes(q))));
}
function monsterBookElement(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=String(text);return node}
function monsterBookButton(text,handler,className=''){const node=monsterBookElement('button',className,text);node.type='button';node.addEventListener('click',handler);return node}
function monsterBookSourceText(entry){
  const places=(entry.sourceMaps||[]).map(m=>(m.mapName||m.name||m.mapId)+(m.match==='same_name_and_shared_model_only'?'（同名同造型參考）':''));
  return entry.location||places.join('、')||'原資料未記錄出沒區域';
}
function monsterBookBadges(entry){
  const result=[];if(monsterBookCategory(entry,'boss'))result.push('首領');
  if(monsterBookCategory(entry,'instance'))result.push('副本獨有');
  if(entry.category==='pet')result.push('寵物');else if(monsterBookCategory(entry,'special'))result.push('特殊');
  if(!result.length)result.push('一般');return result.join(' · ');
}
function drawMonsterBookPortrait(canvas,entry){
  const portrait=entry.portrait,context=canvas.getContext('2d');canvas.width=112;canvas.height=100;
  if(!portrait?.image||!portrait.frame){canvas.setAttribute('aria-label','原始圖像尚未匯出');return}
  canvas.setAttribute('aria-label',entry.displayName+'原始造型');
  let pending=monsterBookState.portraits.get(portrait.image);
  if(!pending){pending=image(portrait.image);monsterBookState.portraits.set(portrait.image,pending);
    if(monsterBookState.portraits.size>64)monsterBookState.portraits.delete(monsterBookState.portraits.keys().next().value)}
  pending.then(im=>{const f=portrait.frame,w=f.width,h=f.height,scale=Math.min(100/w,90/h,1);
    context.clearRect(0,0,112,100);context.imageSmoothingEnabled=false;
    context.drawImage(im,f.sx,f.sy,w,h,(112-w*scale)/2,(100-h*scale)/2,w*scale,h*scale);
  }).catch(()=>canvas.setAttribute('aria-label','原始圖像載入失敗'));
}
function setMonsterBookSelection(key){
  if(monsterBookState.busy||!monsterBookEntry(key))return false;
  monsterBookState.selectedKey=String(key);renderMonsterBookList();renderMonsterBookDetail();return true;
}
function renderMonsterBookList(){
  if(!monsterBookState.ready||monsterBookCatalogDeferred())return;
  const state=monsterBookState,n=state.nodes,rows=filteredMonsterBook(),pages=Math.max(1,Math.ceil(rows.length/state.pageSize));
  state.page=Math.min(Math.max(0,state.page),pages-1);n.list.replaceChildren();
  for(const entry of rows.slice(state.page*state.pageSize,(state.page+1)*state.pageSize)){
    const button=monsterBookButton('',()=>setMonsterBookSelection(entry.key),'monster-book-row');
    button.dataset.monsterKey=String(entry.key);button.setAttribute('aria-current',String(String(entry.key)===state.selectedKey));
    const art=monsterBookElement('canvas','monster-book-thumb'),caption=monsterBookElement('span');
    caption.append(monsterBookElement('strong','',entry.displayName||entry.name),monsterBookElement('small','',
      'Lv.'+(entry.level??'—')+' · 圖鑑 '+(entry.encyclopediaId??'—')+' · '+monsterBookBadges(entry)));
    button.append(art,caption);button.disabled=state.busy;n.list.append(button);drawMonsterBookPortrait(art,entry);
  }
  if(!rows.length)n.list.append(monsterBookElement('p','monster-book-empty','沒有符合的魔物。'));
  n.page.textContent=(state.page+1)+' / '+pages+' · '+rows.length+' 種';n.previous.disabled=state.page===0;n.next.disabled=state.page>=pages-1;
  n.count.textContent=monsterBookEntries().length+' 種原始身份；同名替代數值另外保存。';
  for(const [category,button]of n.chips)button.setAttribute('aria-pressed',String(category===state.category));
}
function monsterBookTable(rows){
  const table=monsterBookElement('table','monster-book-table'),body=monsterBookElement('tbody');
  for(const [label,value]of rows){const row=monsterBookElement('tr');row.append(monsterBookElement('th','',label),monsterBookElement('td','',value??'—'));body.append(row)}
  table.append(body);return table;
}
function renderMonsterBookDetail(){
  if(!monsterBookState.ready)return;
  const state=monsterBookState,n=state.nodes,entry=monsterBookEntry();n.data.replaceChildren();
  if(!entry){n.heading.textContent='選擇魔物';n.data.append(monsterBookElement('p','','從左側選擇一隻魔物。'));refreshMonsterBook();return}
  n.heading.textContent=(entry.displayName||entry.name)+' · Lv.'+(entry.level??'—');
  const lead=monsterBookElement('div','monster-book-lead'),portrait=monsterBookElement('canvas','monster-book-portrait'),intro=monsterBookElement('div');
  intro.append(monsterBookElement('p','monster-book-badge',monsterBookBadges(entry)),monsterBookElement('p','',
    '圖鑑 '+(entry.encyclopediaId??'—')+' · 原始ID '+entry.nativeId+' · 圖號 '+entry.sequence),
    monsterBookElement('p','monster-book-muted',entry.race||''));lead.append(portrait,intro);n.data.append(lead);drawMonsterBookPortrait(portrait,entry);
  const s=entry.stats||{};
  n.data.append(monsterBookTable([['HP',s.hp],['攻擊／魔攻',(s.attack??'—')+' / '+(s.magicAttack??'—')],
    ['防禦／魔防',(s.defense??'—')+' / '+(s.magicDefense??'—')],['命中／迴避',(s.hit??'—')+' / '+(s.avoid??'—')],
    ['攻擊浮動',s.attackVariation],['EXP／職業EXP',(s.experience??'—')+' / '+(s.jobExperience??'—')],
    ['移動速度／範圍（原值）',(s.moveSpeed??'—')+' / '+(s.moveRange??'—')],['AI／主動參數（原值）',(entry.aiId??'—')+' / '+(entry.aggressionParameter??'—')]]));
  const resistances=entry.resistances||{};
  n.data.append(monsterBookElement('h3','','七屬抗性'),monsterBookElement('p','monster-book-resist',
    [['neutral','無'],['water','水／冰'],['fire','火'],['wind','風／雷'],['earth','土'],['light','光'],['dark','闇']].map(([key,label])=>label+' '+(resistances[key]??'—')).join('　')));
  n.data.append(monsterBookElement('h3','','原始攻擊技能'));
  const attacks=entry.attackSkills||[];
  if(!attacks.length)n.data.append(monsterBookElement('p','monster-book-muted','原資料沒有可核對的攻擊法術。'));
  for(const skill of attacks)n.data.append(monsterBookElement('p','monster-book-attack',
    (skill.name||skill.native?.名稱||'法術 '+skill.id)+' · #'+skill.id+' · 射程 '+(skill.range??'—')+
    ' · '+(skill.count??skill.hitCount??'—')+' HIT'+(skill.intervalMs?'／間隔 '+skill.intervalMs+'ms':'')));
  n.data.append(monsterBookElement('h3','','出處與版本'),monsterBookElement('p','',monsterBookSourceText(entry)));
  const sourceMaps=(entry.sourceMaps||[]).map(m=>(m.mapName||m.name||String(m.mapId))+
    (m.match==='same_name_and_shared_model_only'?'（同名同造型參考）':''));
  if(sourceMaps.length)n.data.append(monsterBookElement('p','monster-book-muted','可核對地圖：'+Array.from(new Set(sourceMaps)).join('、')));
  const variantCount=entry.sameNameVariantIds?.length??entry.variantIds?.length??0;
  n.data.append(monsterBookElement('p','monster-book-muted','另存 '+variantCount+' 個同名替代數值，未混入此清單。'));
  if(entry.description)n.data.append(monsterBookElement('p','',entry.description));
  if(entry.userRole?.observation)n.data.append(monsterBookElement('p','monster-book-muted','你的用途／觀察：'+entry.userRole.observation));
  const model=practiceModel({sequence:entry.sequence}),missing=['Hurt','Dead'].filter(key=>!model?.actions?.[key]);
  if(entry.playable!==false&&missing.length)n.data.append(monsterBookElement('p','monster-book-muted','部分原始動作未匯出：'+missing.join('／')+'。對應試播按鈕停用。'));
  const source=entry.source?.path||entry.sourcePath||entry.nativeSource;
  if(source)n.data.append(monsterBookElement('p','monster-book-source','來源：'+source));
  if(entry.selectionEvidence?.rule)n.data.append(monsterBookElement('p','monster-book-source','身份選擇依據：'+entry.selectionEvidence.rule));
  const original=monsterBookElement('a','','原始欄位、來源與替代值紀錄');original.href='starter_research/monster_encyclopedia/manifest.json';original.target='_blank';original.rel='noopener';n.data.append(original);
  refreshMonsterBook();
}
function monsterBookTargetMatches(){const target=practiceEnemy();return !!target&&String(target.definition?.key)===monsterBookState.selectedKey}
function closeMonsterBook(){if(monsterBookState.nodes.dialog?.open)monsterBookState.nodes.dialog.close();canvas.focus({preventScroll:true})}
async function putMonsterBookEnemy(){
  const state=monsterBookState,entry=monsterBookEntry();if(!entry||entry.playable===false||state.busy||crossOutBodyLocked())return false;
  state.busy=true;refreshMonsterBook();
  try{
    if(!inTestArena()&&!await enterTestArena())return false;
    if(state.selectedKey!==String(entry.key)||!spawnPracticeEnemy(entry.key))return false;
    state.tab='trial';refreshMonsterBook();closeMonsterBook();return true;
  }finally{state.busy=false;refreshMonsterBook()}
}
function previewMonsterBookPose(kind){
  if(!monsterBookTargetMatches()||crossOutBodyLocked())return false;
  const model=practiceModel(),available=monsterBookPoseAction(kind,model);if(!available)return false;
  if(!showPracticePose(kind==='attack'?'attack':available))return false;closeMonsterBook();return true;
}
function monsterBookPoseAction(kind,model){
  const actions=model?.actions||{};
  if(kind==='attack')return Object.keys(actions).find(key=>/^at\d+$/i.test(key));
  if(kind==='Wait')return actions.Wait?'Wait':actions[model?.idleAction]?model.idleAction:actions.Fight?'Fight':null;
  return actions[kind]?kind:null;
}
async function castMonsterBookSkill(id){
  const state=monsterBookState,target=practiceEnemy();
  if(state.busy||crossOutBodyLocked()||!monsterBookTargetMatches()||target.hp<=0)return false;
  state.busy=true;refreshMonsterBook();
  try{
    skillDemoState.selectedId=id;
    if(!await armDemoSkill()||!monsterBookTargetMatches()||practiceEnemy()?.id!==target.id)return false;
    closeMonsterBook();return startDemoSkill(practiceEnemy());
  }finally{state.busy=false;refreshMonsterBook()}
}
function refreshMonsterBook(){
  const state=monsterBookState;if(!state.ready)return;const n=state.nodes,entry=monsterBookEntry(),target=practiceEnemy(),matches=monsterBookTargetMatches();
  n.data.hidden=state.tab!=='data';n.trial.hidden=state.tab!=='trial';
  n.dataTab.setAttribute('aria-selected',String(state.tab==='data'));n.trialTab.setAttribute('aria-selected',String(state.tab==='trial'));
  n.trialTab.disabled=monsterBookCatalogDeferred();
  const locked=state.busy||busy||crossOutBodyLocked()||n.trialTab.disabled;n.spawn.disabled=locked||!entry||entry.playable===false;
  n.spawn.textContent=inTestArena()?'放入試煉場':'前往試煉場並放入';n.reset.disabled=locked||!matches;
  const model=matches?practiceModel():null;
  for(const button of n.poses)button.disabled=locked||!matches||!monsterBookPoseAction(button.dataset.poseKind,model);
  for(const button of n.skills)button.disabled=locked;
  n.refill.disabled=locked||!inTestArena();
  n.trialStatus.textContent=matches?'目前HP '+target.hp+' / '+target.maxHp+(target.dead?' · 已倒下，可重置。':''):
    '選擇「放入試煉場」建立一隻練習魔物；原世界生成配置保持不變。';
  if(entry?.playable===false)n.trialStatus.textContent+=' 此身份原始動作未備齊，目前僅可查資料。';
  n.resources.textContent='魔力SP '+characterResources.sp.current+' / '+characterResources.sp.max+'　OCP '+characterResources.ocp.current+' / 1000。每個有效HIT +10 OCP。'+
    '\n暫定無加成：每10秒HP 2%／SP 5%；魔物HP同2%。'+
    (Number.isFinite(characterResources.hp?.max)?'':'角色HP上限尚未確認，未自行補造。');
  n.castStatus.textContent=skillDemoState.message||'在職業技能面板選招，或使用下方快捷列；施放需符合目前職業與武器。';
}
function renderOpenMonsterBook(key){
  if(key!==undefined&&monsterBookEntry(key))monsterBookState.selectedKey=String(key);
  if(!monsterBookEntry())monsterBookState.selectedKey=String(monsterBookEntries()[0]?.key??'');
  renderMonsterBookList();renderMonsterBookDetail();
  monsterBookState.nodes.list.setAttribute('aria-busy','false');
}
async function openDeferredMonsterBook(key,request){
  const state=monsterBookState,n=state.nodes;
  n.list.setAttribute('aria-busy','true');
  n.count.textContent='正在載入魔物圖鑑…';n.list.replaceChildren();n.previous.disabled=true;n.next.disabled=true;
  refreshMonsterBook();
  if(!state.catalogRequest){
    state.catalogRequest=Promise.resolve().then(()=>loadPreviewPart('monster-book')).then(entries=>{
      if(!Array.isArray(entries))throw new Error('魔物圖鑑資料不完整。');
      monsterBookData.monsters=entries;
    }).finally(()=>{state.catalogRequest=null});
  }
  try{await state.catalogRequest}
  catch{
    if(request!==state.openRequest||!n.dialog.open)return;
    n.list.setAttribute('aria-busy','false');
    n.count.textContent='魔物圖鑑載入失敗。';
    n.list.replaceChildren(monsterBookButton('重新載入',()=>openMonsterBook(key)));
    return;
  }
  if(request===state.openRequest&&n.dialog.open)renderOpenMonsterBook(key);
}
function openMonsterBook(key){
  const state=monsterBookState;if(!state.ready||crossOutBodyLocked())return false;
  cancelStrawAttack();cancelPlayerAction();cancelNpcInteraction();keys.clear();path=[];walkGoal=null;walking=false;
  const request=++state.openRequest,dialog=state.nodes.dialog;
  if(monsterBookCatalogDeferred()){
    if(!dialog.open)dialog.showModal();
    void openDeferredMonsterBook(key,request);
  }else{
    renderOpenMonsterBook(key);
    if(!dialog.open)dialog.showModal();
  }
  return true;
}
function setupMonsterBook(){
  if(monsterBookState.ready||!$('monster-book-open'))return;
  const state=monsterBookState,n=state.nodes,style=monsterBookElement('style');
  style.textContent='.monster-book-dialog{width:min(1180px,96vw);padding:18px}.monster-book-layout{display:grid;grid-template-columns:minmax(260px,38%) minmax(0,1fr);gap:18px}.monster-book-search{width:100%;padding:10px;background:#11232d;color:var(--text);border:1px solid var(--line);border-radius:6px}.monster-book-chips,.monster-book-tabs,.monster-book-actions,.monster-book-skills{display:flex;flex-wrap:wrap;gap:7px;margin:10px 0}.monster-book-chips button[aria-pressed=true],.monster-book-tabs button[aria-selected=true]{border-color:var(--gold);background:#4a4936}.monster-book-list{max-height:64vh;overflow:auto;display:grid;gap:6px}.monster-book-row{display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:3px 8px}.monster-book-row[aria-current=true]{border-color:var(--gold);background:#35443c}.monster-book-row strong,.monster-book-row small{display:block}.monster-book-row small,.monster-book-muted,.monster-book-source{color:var(--muted);font-size:12px}.monster-book-thumb{width:70px;height:63px;flex:none;image-rendering:pixelated}.monster-book-pagination{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:10px;font-size:12px}.monster-book-heading{font-size:18px;margin:0}.monster-book-detail{max-height:73vh;overflow:auto;padding-right:5px}.monster-book-lead{display:flex;align-items:center;gap:16px}.monster-book-lead p{margin:4px 0}.monster-book-portrait{width:112px;height:100px;flex:none;image-rendering:pixelated}.monster-book-badge{color:var(--gold)}.monster-book-table{width:100%;border-collapse:collapse;font-size:12px}.monster-book-table th,.monster-book-table td{padding:6px 8px;border-bottom:1px solid var(--line);text-align:left}.monster-book-table th{font-weight:normal;color:var(--muted);width:47%}.monster-book-detail h3{font-size:13px;color:var(--gold);margin:17px 0 6px}.monster-book-detail p{font-size:12px;line-height:1.8;white-space:pre-line}.monster-book-attack{border-left:2px solid var(--line);padding-left:9px}.monster-book-source{overflow-wrap:anywhere}.monster-book-skills button{text-align:left;flex:1 1 170px;font-size:12px}.monster-book-skills small{display:block;color:var(--muted)}@media(max-width:760px){.monster-book-layout{grid-template-columns:1fr}.monster-book-list{max-height:29vh;grid-template-columns:repeat(2,minmax(0,1fr))}.monster-book-row{font-size:12px}.monster-book-thumb{width:45px;height:42px}.monster-book-detail{max-height:50vh}.monster-book-pagination{margin-bottom:12px}}';
  n.dialog=monsterBookElement('dialog','monster-book-dialog');n.dialog.id='monster-book-dialog';n.dialog.setAttribute('aria-label','魔物圖鑑');
  const header=monsterBookElement('div','overview-bar');header.append(monsterBookElement('strong','','魔物圖鑑'),monsterBookButton('關閉',closeMonsterBook));n.dialog.append(header);
  const layout=monsterBookElement('div','monster-book-layout'),library=monsterBookElement('section'),detail=monsterBookElement('section','monster-book-detail');
  n.search=monsterBookElement('input','monster-book-search');n.search.type='search';n.search.placeholder='搜尋名稱、圖鑑／原始ID';n.search.setAttribute('aria-label','搜尋魔物');
  n.search.addEventListener('input',()=>{state.query=n.search.value;state.page=0;renderMonsterBookList()});library.append(n.search);
  const chips=monsterBookElement('div','monster-book-chips');n.chips=new Map();
  for(const [key,label]of [['all','全部'],['general','一般'],['boss','首領'],['instance','副本獨有'],['special','特殊／寵物']]){
    const button=monsterBookButton(label,()=>{state.category=key;state.page=0;renderMonsterBookList()});n.chips.set(key,button);chips.append(button);
  }
  n.count=monsterBookElement('p','monster-book-muted');n.count.setAttribute('role','status');n.list=monsterBookElement('div','monster-book-list');n.list.setAttribute('aria-label','魔物清單');library.append(chips,n.count,n.list);
  const pagination=monsterBookElement('div','monster-book-pagination');n.previous=monsterBookButton('上一頁',()=>{state.page--;renderMonsterBookList()});n.next=monsterBookButton('下一頁',()=>{state.page++;renderMonsterBookList()});n.page=monsterBookElement('span');pagination.append(n.previous,n.page,n.next);library.append(pagination);
  n.heading=monsterBookElement('h2','monster-book-heading','選擇魔物');const tabs=monsterBookElement('div','monster-book-tabs');
  n.dataTab=monsterBookButton('資料',()=>{state.tab='data';refreshMonsterBook()});n.trialTab=monsterBookButton('試煉',()=>{state.tab='trial';refreshMonsterBook()});tabs.append(n.dataTab,n.trialTab);
  n.data=monsterBookElement('div');n.trial=monsterBookElement('div');n.trialStatus=monsterBookElement('p');n.resources=monsterBookElement('p','monster-book-muted');
  const actions=monsterBookElement('div','monster-book-actions');n.spawn=monsterBookButton('放入試煉場',()=>void putMonsterBookEnemy());n.reset=monsterBookButton('重置這隻魔物',()=>{if(monsterBookTargetMatches()&&!crossOutBodyLocked())spawnPracticeEnemy(state.selectedKey);refreshMonsterBook()});actions.append(n.spawn,n.reset);
  const poses=monsterBookElement('div','monster-book-actions');n.poses=[];for(const [kind,label]of [['Wait','待機'],['attack','攻擊動作'],['Hurt','受傷'],['Dead','倒下']]){const button=monsterBookButton(label,()=>previewMonsterBookPose(kind));button.dataset.poseKind=kind;n.poses.push(button);poses.append(button)}
  n.trial.append(n.trialStatus,actions,poses,n.resources,monsterBookElement('h3','','角色技能'));
  const skillButtons=monsterBookElement('div','monster-book-skills');n.skills=[];
  const professionButton=monsterBookButton('開啟職業技能',()=>{closeMonsterBook();openProfessionPanel()});n.skills.push(professionButton);skillButtons.append(professionButton);
  n.castStatus=monsterBookElement('p','monster-book-muted');n.refill=monsterBookButton('補滿測試SP／OCP',()=>{if(!inTestArena()||crossOutBodyLocked())return;characterResources.sp.current=characterResources.sp.max;characterResources.ocp.current=1000;refreshResourceHud();refreshMonsterBook()});
  n.trial.append(skillButtons,n.castStatus,n.refill);detail.append(n.heading,tabs,n.data,n.trial);layout.append(library,detail);n.dialog.append(layout);
  document.body.append(style,n.dialog);state.ready=true;$('monster-book-open').addEventListener('click',()=>openMonsterBook());
  // Opening the book, not loading the world, requests page portraits.
  state.selectedKey=String(monsterBookEntries()[0]?.key??'');
}

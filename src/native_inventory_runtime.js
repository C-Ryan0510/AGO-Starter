// Native ITEM/EQUIP frames and coordinates from LogWnd.xml. The full-item
// index is explicitly a local testing shelf; it is not a recovered account.
const nativeInventoryUiState={ready:false,bagOpen:false,equipmentOpen:false,catalogOpen:false,page:0,catalogPage:0,
  category:'all',catalogCategory:'all',query:'',selectedId:null,catalogSelectedId:null,z:80,drag:null,nodes:{},slots:[],catalogSlots:[],equipmentSlots:new Map(),
  filteredRows:{},renderedPages:{},ownedWeight:null,weightLimit:undefined,paperdollPose:null,catalogLoad:null};
const NATIVE_BAG_RECT={width:232,height:279,slots:Array.from({length:25},(_,i)=>({x:8+(i%5)*39,y:37+Math.floor(i/5)*40,width:37,height:37}))};
const NATIVE_EMPTY_CATALOG=[];
function nativeInventoryElement(tag,className,text){const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=String(text);return n}
function nativeInventoryButton(label,handler,className=''){const n=nativeInventoryElement('button',className,label);n.type='button';n.addEventListener('click',handler);return n}
function nativeInventoryIcon(id,state='normal'){
  const icon=ROUTE_DATA.nativeInterface?.icons?.[String(id)],entry=icon?.states?.[state]||icon?.[state]||icon?.states?.normal||icon?.normal;
  const src=typeof entry==='string'?entry:entry?.image||icon?.image;if(src&&src!=='normal')return src;
  return ({3031:'starter_research/native_ui/icon_3031.png',2011:'starter_research/native_ui/icon_2011.png'})[id]||null;
}
function nativeInventoryIconSize(id){const icon=ROUTE_DATA.nativeInterface?.icons?.[String(id)],state=icon?.states?.normal||icon?.normal;return state&&typeof state==='object'?{width:state.width,height:state.height}:{width:id===3031?230:242,height:279}}
function nativeInventorySetArt(button,id,label){
  button.dataset.nativeIcon=String(id);button.title=label;button.setAttribute('aria-label',label);
  const set=state=>{const image=nativeInventoryIcon(id,state);if(image){button.style.backgroundImage='url("'+image.replace(/"/g,'%22')+'")';button.textContent=''}else button.textContent=label};
  set('normal');button.addEventListener('pointerenter',()=>set('focus'));button.addEventListener('pointerleave',()=>set('normal'));
  button.addEventListener('pointerdown',()=>set('down'));button.addEventListener('pointerup',()=>set('focus'));
}
function nativeInventoryPlace(node,{x,y,width,height}){Object.assign(node.style,{position:'absolute',left:x+'px',top:y+'px',width:width+'px',height:height+'px'})}
function nativeInventoryLocked(){return !!(typeof busy!=='undefined'&&busy)||!!(typeof crossOutBodyLocked==='function'&&crossOutBodyLocked())}
function nativeInventoryStop(){if(nativeInventoryLocked())return false;if(typeof cancelStrawAttack==='function')cancelStrawAttack();if(typeof cancelPlayerAction==='function')cancelPlayerAction();if(typeof cancelNpcInteraction==='function')cancelNpcInteraction();if(typeof keys!=='undefined')keys.clear();if(typeof path!=='undefined')path=[];if(typeof walkGoal!=='undefined')walkGoal=null;if(typeof walking!=='undefined')walking=false;return true}
function nativeInventoryItems(){return arenaData?.catalog||[]}
function nativeInventoryCatalogAvailable(){return typeof arenaCatalogAvailable!=='function'||arenaCatalogAvailable()}
function nativeInventoryItem(id){return typeof arenaItem==='function'?arenaItem(id):nativeInventoryItems().find(item=>Number(item.id)===Number(id))||null}
function nativeInventoryInCategory(item,category){
  if(category==='all')return true;if(category==='equip')return !!item.slot||['衣服','盾','鞋子','飾品'].includes(item.category);
  if(category==='use')return !item.slot&&['一般','卷軸','紅包','禮物','計時道具','寵物','寶石','強化道具'].includes(item.category);
  if(category==='mall')return /商城|計時|折扣/.test(item.category);return !nativeInventoryInCategory(item,'equip')&&!nativeInventoryInCategory(item,'use');
}
function nativeInventoryRows(catalog=false){
  const state=nativeInventoryUiState,category=catalog?state.catalogCategory:state.category,q=catalog?state.query.trim().toLocaleLowerCase():'';
  const kind=catalog?'catalog':'bag',items=catalog&&!nativeInventoryCatalogAvailable()?NATIVE_EMPTY_CATALOG:nativeInventoryItems();
  const revision=catalog?null:testBag.revision,cached=state.filteredRows[kind];
  if(revision!==undefined&&cached?.items===items&&cached.category===category&&cached.query===q&&cached.revision===revision)return cached.rows;
  const rows=items.filter(item=>(catalog||(testBag.get(item.id)||0)>0)&&nativeInventoryInCategory(item,category)&&(!q||[item.name,item.id,item.category].some(value=>String(value).toLocaleLowerCase().includes(q))));
  state.filteredRows[kind]={items,category,query:q,revision,rows};
  return rows;
}
function nativeInventoryOwnedWeight(){
  const state=nativeInventoryUiState,revision=testBag.revision,items=nativeInventoryItems(),cached=state.ownedWeight;
  if(revision!==undefined&&cached?.revision===revision&&cached.items===items)return cached.total;
  let total=0;
  for(const [id,count]of testBag){const weight=Number(nativeInventoryItem(id)?.nativeAttributes?.['重量']);if(Number.isFinite(weight))total+=weight*count}
  state.ownedWeight={items,revision,total};
  return total;
}
function updateNativeInventoryWeightLimit(limit){nativeInventoryUiState.weightLimit=limit}
function nativeInventoryWeightLimit(){
  if(nativeInventoryUiState.weightLimit!==undefined)return nativeInventoryUiState.weightLimit;
  try{return licenseStatSnapshot().mapped.weight.final}catch(_){return null}
}
function nativeInventoryMessage(message){nativeInventoryUiState.nodes.notice.textContent=message;if(typeof say==='function')say(message)}
function nativeInventoryItemDescription(item){
  if(!item)return '';
  const lines=[item.name+'  #'+item.id,item.category+' · Lv.'+(item.levelRequirement||1)+' · 持有 '+(testBag.get(item.id)||0)];
  if(typeof weaponAttackReferenceText==='function'){const attack=weaponAttackReferenceText(item);if(attack)lines.push(attack)}
  for(const [key,value]of Object.entries(item.nativeAttributes||{}))if(!['平均攻擊','攻擊變數','等級限制'].includes(key))lines.push(key+' '+value);
  if(item.description)lines.push(item.description.replace(/\\n/g,'\n').replace(/\/c#[0-9a-f]{6}|\/c\*/gi,''));return lines.join('\n');
}
function nativeInventorySelect(id,catalog=false){
  const item=nativeInventoryItem(id);if(!item)return false;const state=nativeInventoryUiState;
  if(catalog)state.catalogSelectedId=item.id;else state.selectedId=item.id;
  const detail=catalog?state.nodes.catalogDetail:state.nodes.bagDetail;detail.textContent=nativeInventoryItemDescription(item);detail.hidden=false;nativeInventoryPositionTooltip(state.nodes[catalog?'catalog':'bag'],detail);refreshNativeInventoryUI();return true;
}
function nativeInventoryPositionTooltip(panel,detail){
  if(!panel||!detail||detail.hidden)return;
  const world=canvas.getBoundingClientRect(),rect=panel.getBoundingClientRect(),minimum=Math.max(0,world.left),maximum=Math.min(Number(window.innerWidth)||world.left+world.width,world.left+world.width)-4;
  const width=Math.min(224,Math.max(120,maximum-minimum)),panelWidth=parseFloat(panel.style.width)||232,gap=6,right=rect.left+panelWidth+gap;
  const left=right+width<=maximum?right:rect.left-gap-width>=minimum?rect.left-gap-width:Math.max(minimum,maximum-width);
  detail.style.width=width+'px';detail.style.left=(left-rect.left)+'px';
}
function nativeInventoryTooltip(id,catalog=false,show=true){const node=nativeInventoryUiState.nodes[catalog?'catalogDetail':'bagDetail'];if(!node)return;node.hidden=!show;if(show){node.textContent=nativeInventoryItemDescription(nativeInventoryItem(id));nativeInventoryPositionTooltip(nativeInventoryUiState.nodes[catalog?'catalog':'bag'],node)}}
function validPreviewShield(item,main=professionHeldItem()){
  if(!item||item.slot!=='offhand'||item.category!=='盾'||!testBag.get(item.id))return false;
  if(!item.allowedJobs?.includes(licenseState.currentJob)||!inTestArena()&&item.levelRequirement>licenseState.level)return false;
  return !main||!['W03','W04','W14','W16','W19'].includes(professionItemFamily(main));
}
function nativeInventoryCanEquip(item){
  if(!item)return {ok:false,reason:'請先選擇物品。'};
  if(!(testBag.get(item.id)>0))return {ok:false,reason:'背包沒有這件物品。'};
  if(item.slot==='offhand'&&item.category==='盾')return validPreviewShield(item)?{ok:true}:{ok:false,reason:'請確認職業、等級，並先卸下雙手武器。'};
  if(item.slot==='mainhand')return weaponEligibility(item.id);
  if(item.slot==='accessory'&&ROUTE_DATA.items.equipment.accessoryItemIds.includes(item.id))return {ok:true};
  return {ok:false,reason:'此物品的裝備／使用效果尚未接入；原始說明可查看。'};
}
async function nativeInventoryEquip(id=nativeInventoryUiState.selectedId,preferredSlot=null){
  if(nativeInventoryLocked())return false;const item=nativeInventoryItem(id),check=nativeInventoryCanEquip(item);
  if(!check.ok){nativeInventoryMessage(check.reason);return false}
  let accepted;
  if(item.slot==='offhand'&&item.category==='盾'){
    nativeInventoryStop();registerArenaItem(item.id);equipment.offhand=item.id;accepted=true;refreshEquipmentDisplay();
  }else if(item.slot==='accessory'&&['accessory1','accessory2'].includes(preferredSlot)){
    equipment[preferredSlot]=item.id;const picker=$('equip-'+preferredSlot);if(picker)picker.value=String(item.id);accepted=updateEquipment();
  }else accepted=equipFromTestBag(item.id);
  if(!accepted){nativeInventoryMessage($('arena-notice')?.textContent||'無法裝備。');return false}
  if(item.slot==='mainhand')await loadPlayerWeapon(item.id);
  nativeInventoryMessage('已裝備 '+item.name+'。');refreshNativeInventoryUI();if(typeof refreshSkillHotbar==='function')refreshSkillHotbar();return true;
}
async function nativeInventoryUnequip(slot){
  if(nativeInventoryLocked()||!equipment[slot])return false;
  if(!['mainhand','offhand','accessory1','accessory2'].includes(slot)){nativeInventoryMessage('此槽尚未接入裝卸。');return false}
  if(slot==='offhand')nativeInventoryStop();
  equipment[slot]=0;const picker=typeof $==='function'?$('equip-'+slot):null;if(picker)picker.value='0';
  if(slot==='mainhand')await loadPlayerWeapon(0);refreshEquipmentDisplay();nativeInventoryMessage('已卸下裝備。');refreshNativeInventoryUI();if(typeof refreshSkillHotbar==='function')refreshSkillHotbar();return true;
}
function nativeInventoryRedeem(id=nativeInventoryUiState.catalogSelectedId,all=false){
  if(nativeInventoryLocked()||(all&&!nativeInventoryCatalogAvailable()))return false;
  if(all){for(const item of nativeInventoryItems()){testBag.set(item.id,Math.max(1,testBag.get(item.id)||0))}nativeInventoryMessage('已將全部 '+nativeInventoryItems().length+' 種本機試用品各一份放入背包。')}
  else{const item=nativeInventoryItem(id);if(!item)return false;testBag.set(item.id,Math.min(9999,(testBag.get(item.id)||0)+1));registerArenaItem(item.id);nativeInventoryMessage('已領取 '+item.name+' ×1。')}
  if(typeof refreshMainhandPicker==='function')refreshMainhandPicker();refreshNativeInventoryUI();return true;
}
function nativeInventoryPanel(kind,frame,width,height){
  const panel=nativeInventoryElement('section','native-inventory-window');panel.hidden=true;panel.dataset.nativeWindow=kind==='equipment'?'1351':'1301';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','false');panel.setAttribute('aria-label',kind==='equipment'?'裝備':kind==='catalog'?'全部道具・本機試用品':'背包');
  const viewport=typeof canvas!=='undefined'?canvas.getBoundingClientRect():{left:0,top:0,width:1024,height:768},nativeX=kind==='equipment'?490:kind==='catalog'?710:450,nativeY=kind==='equipment'?20:50;
  Object.assign(panel.style,{width:width+'px',height:height+'px',left:(viewport.left+Math.max(0,Math.min(nativeX,viewport.width-width-8)))+'px',top:(viewport.top+nativeY)+'px'});
  const background=nativeInventoryElement('img','native-inventory-background'),size=nativeInventoryIconSize(frame);background.src=nativeInventoryIcon(frame);background.alt='';background.draggable=false;background.style.width=size.width+'px';background.style.height=size.height+'px';panel.append(background);
  const title=nativeInventoryElement('div','native-inventory-drag');nativeInventoryPlace(title,{x:39,y:0,width:width-69,height:31});title.setAttribute('aria-label','拖曳'+(kind==='equipment'?'裝備':'背包')+'視窗');
  title.addEventListener('pointerdown',event=>{if(event.button!==undefined&&event.button!==0)return;event.preventDefault();panel.style.zIndex=String(++nativeInventoryUiState.z);const rect=panel.getBoundingClientRect();nativeInventoryUiState.drag={kind,panel,x:event.clientX,y:event.clientY,left:rect.left,top:rect.top};title.setPointerCapture?.(event.pointerId)});panel.append(title);
  panel.addEventListener('pointerdown',event=>{event.stopPropagation?.();panel.style.zIndex=String(++nativeInventoryUiState.z)});
  const close=nativeInventoryButton('',()=>{panel.hidden=true;nativeInventoryUiState[kind==='equipment'?'equipmentOpen':kind==='catalog'?'catalogOpen':'bagOpen']=false;canvas.focus?.({preventScroll:true})},'native-inventory-control');
  nativeInventoryPlace(close,{x:kind==='equipment'?220:209,y:16,width:15,height:15});nativeInventorySetArt(close,1368,'關閉');panel.append(close);document.body.append(panel);return panel;
}
function nativeInventoryBuildBag(catalog=false){
  const state=nativeInventoryUiState,kind=catalog?'catalog':'bag',panel=nativeInventoryPanel(kind,3031,232,279),slots=catalog?state.catalogSlots:state.slots;
  for(const [index,rect]of NATIVE_BAG_RECT.slots.entries()){
    const button=nativeInventoryButton('',()=>{const id=button.dataset.itemId;if(id)nativeInventorySelect(Number(id),catalog)},'native-inventory-slot');nativeInventoryPlace(button,rect);button.dataset.nativeWindow=String(1321+index);
    button.addEventListener('dblclick',()=>{const id=Number(button.dataset.itemId);if(!id)return;catalog?nativeInventoryRedeem(id):void nativeInventoryEquip(id)});
    button.addEventListener('contextmenu',event=>{event.preventDefault();const id=Number(button.dataset.itemId);if(id)catalog?nativeInventoryRedeem(id):void nativeInventoryEquip(id)});
    button.addEventListener('pointerenter',()=>{if(button.dataset.itemId)nativeInventoryTooltip(Number(button.dataset.itemId),catalog)});button.addEventListener('pointerleave',()=>nativeInventoryTooltip(null,catalog,false));
    button.addEventListener('focus',()=>{if(button.dataset.itemId)nativeInventoryTooltip(Number(button.dataset.itemId),catalog)});button.addEventListener('blur',()=>nativeInventoryTooltip(null,catalog,false));
    button.addEventListener('keydown',event=>{if(event.key==='Enter'&&button.dataset.itemId){event.preventDefault();catalog?nativeInventoryRedeem(Number(button.dataset.itemId)):void nativeInventoryEquip(Number(button.dataset.itemId))}});
    button.addEventListener('dragstart',event=>{if(catalog||!button.dataset.itemId){event.preventDefault();return}event.dataTransfer?.setData('application/x-ago-item',button.dataset.itemId);event.dataTransfer?.setData('text/plain',button.dataset.itemId)});
    panel.append(button);slots.push(button);
  }
  const change=amount=>{state[catalog?'catalogPage':'page']+=amount;refreshNativeInventoryUI()},previous=nativeInventoryButton('',()=>change(-1),'native-inventory-control'),next=nativeInventoryButton('',()=>change(1),'native-inventory-control');
  nativeInventoryPlace(previous,{x:9,y:245,width:24,height:19});nativeInventorySetArt(previous,1302,'上一頁');nativeInventoryPlace(next,{x:61,y:245,width:24,height:19});nativeInventorySetArt(next,1303,'下一頁');panel.append(previous,next);
  const page=nativeInventoryElement('span','native-inventory-value');nativeInventoryPlace(page,{x:34,y:247,width:28,height:16});panel.append(page);
  for(const [id,category,label,y]of [[1306,'all','全部',158],[1307,'use','使用',38],[1308,'equip','裝備',78],[1309,'other','其他',118],[1310,'mall','商城物品',198]]){
    const button=nativeInventoryButton('',()=>{state[catalog?'catalogCategory':'category']=category;state[catalog?'catalogPage':'page']=0;refreshNativeInventoryUI()},'native-inventory-control');nativeInventoryPlace(button,{x:203,y,width:17,height:36});nativeInventorySetArt(button,id,label);button.dataset.category=category;panel.append(button);
  }
  const money=nativeInventoryElement('span','native-inventory-value','—');nativeInventoryPlace(money,{x:118,y:256,width:72,height:10});money.title='原帳號金錢尚未匯入';panel.append(money);
  const weight=nativeInventoryElement('span','native-inventory-value',catalog?'—':'');nativeInventoryPlace(weight,{x:127,y:241,width:67,height:10});weight.title='依原物品重量與本機負重上限顯示';panel.append(weight);
  const footer=nativeInventoryElement('div',catalog?'native-inventory-footer':'native-inventory-local-entry'),detail=nativeInventoryElement('div','native-inventory-detail');detail.hidden=true;detail.setAttribute('role','tooltip');
  let action;
  if(catalog){
    const label=nativeInventoryElement('strong','','全部道具・本機試用品'),search=nativeInventoryElement('input','native-inventory-search');search.type='search';search.placeholder='搜尋全部道具名稱／編號';search.setAttribute('aria-label','搜尋全部道具');
    search.addEventListener('input',()=>{state.query=search.value;state.catalogPage=0;refreshNativeInventoryUI()});
    action=nativeInventoryButton('領取選中道具 ×1',()=>nativeInventoryRedeem());const all=nativeInventoryButton('全部道具各領一份',()=>nativeInventoryRedeem(null,true));footer.append(label,search,action,all);state.nodes.catalogSearch=search;state.nodes.catalogAll=all;
  }else{
    const catalogButton=nativeInventoryButton('全部道具（本機）',openNativeItemCatalog);footer.append(catalogButton);state.nodes.openCatalog=catalogButton;
  }
  panel.append(footer,detail);Object.assign(state.nodes,{[kind]:panel,[kind+'Page']:page,[kind+'Previous']:previous,[kind+'Next']:next,[kind+'Weight']:weight,[kind+'Detail']:detail,[kind+'Action']:action});return panel;
}
function nativeInventoryBuildEquipment(){
  const state=nativeInventoryUiState,panel=nativeInventoryPanel('equipment',2011,242,279),layout=ROUTE_DATA.nativeUi?.equipment;
  const paperdoll=nativeInventoryElement('canvas','native-inventory-paperdoll');paperdoll.width=242;paperdoll.height=240;nativeInventoryPlace(paperdoll,{x:0,y:38,width:242,height:240});paperdoll.setAttribute('aria-label','目前角色與武器');paperdoll.style.pointerEvents='none';panel.append(paperdoll);state.nodes.paperdoll=paperdoll;
  const detail=nativeInventoryElement('div','native-inventory-detail');detail.hidden=true;detail.setAttribute('role','tooltip');state.nodes.equipmentDetail=detail;
  const describe=(id,show=true)=>{detail.hidden=!show;if(show){detail.textContent=nativeInventoryItemDescription(nativeInventoryItem(id));nativeInventoryPositionTooltip(panel,detail)}};
  for(const slot of layout?.slots||[]){
    const button=nativeInventoryButton('',()=>{const id=equipment[slot.id];if(id)describe(id);else nativeInventoryMessage(slot.name+'尚未裝備。')},'native-inventory-slot');nativeInventoryPlace(button,{x:slot.x,y:slot.y,width:slot.width,height:slot.height});button.dataset.nativeSlot=String(slot.nativeSlot);button.title=slot.name;
    button.addEventListener('pointerenter',()=>{if(equipment[slot.id])describe(equipment[slot.id])});button.addEventListener('pointerleave',()=>describe(null,false));
    button.addEventListener('focus',()=>{if(equipment[slot.id])describe(equipment[slot.id])});button.addEventListener('blur',()=>describe(null,false));
    button.addEventListener('dblclick',()=>void nativeInventoryUnequip(slot.id));button.addEventListener('dragover',event=>event.preventDefault());
    button.addEventListener('contextmenu',event=>{event.preventDefault();void nativeInventoryUnequip(slot.id)});
    button.addEventListener('drop',event=>{event.preventDefault();const id=Number(event.dataTransfer?.getData('application/x-ago-item')||event.dataTransfer?.getData('text/plain'));const item=nativeInventoryItem(id),matches=slot.id==='offhand'&&item?.slot==='offhand'||slot.id==='mainhand'&&item?.slot==='mainhand'||slot.id.startsWith('accessory')&&item?.slot==='accessory';if(!matches){nativeInventoryMessage('這件物品不能裝入'+slot.name+'。');return}void nativeInventoryEquip(id,slot.id)});
    panel.append(button);state.equipmentSlots.set(slot.id,button);
  }
  panel.append(detail);state.nodes.equipment=panel;
}
function nativeInventoryRenderSlots(catalog=false){
  const state=nativeInventoryUiState,kind=catalog?'catalog':'bag',rows=nativeInventoryRows(catalog),pages=Math.max(catalog?1:4,Math.ceil(rows.length/25)),pageKey=catalog?'catalogPage':'page';state[pageKey]=Math.max(0,Math.min(state[pageKey],pages-1));
  const page=state[pageKey],selected=catalog?state.catalogSelectedId:state.selectedId,revision=testBag.revision,rendered=state.renderedPages[kind];
  if(revision!==undefined&&rendered?.rows===rows&&rendered.page===page&&rendered.selected===selected&&rendered.revision===revision)return;
  state.renderedPages[kind]={rows,page,selected,revision};
  const shown=rows.slice(page*25,(page+1)*25),slots=catalog?state.catalogSlots:state.slots;
  state.nodes[kind+'Page'].textContent=(page+1)+'/'+pages;state.nodes[kind+'Page'].title=rows.length+' 種物品';state.nodes[kind+'Previous'].disabled=page===0;state.nodes[kind+'Next'].disabled=page>=pages-1;
  for(let index=0;index<25;index++){
    const button=slots[index],item=shown[index],signature=item?[item.id,testBag.get(item.id)||0,item.icon,selected===item.id].join(':'):'';
    if(button.dataset.signature===signature)continue;button.dataset.signature=signature;button.dataset.itemId=item?String(item.id):'';button.replaceChildren();button.draggable=!!item&&!catalog;button.title=item?nativeInventoryItemDescription(item):'空白物品格';button.setAttribute('aria-label',item?item.name+'，'+(testBag.get(item.id)||0)+'份':'空白物品格');button.setAttribute('aria-selected',String(!!item&&selected===item.id));
    if(item?.icon){const image=nativeInventoryElement('img');image.src=item.icon;image.alt='';image.draggable=false;button.append(image)}
    if(item){const count=nativeInventoryElement('span','native-inventory-count',catalog?'':testBag.get(item.id)||'');button.append(count)}
  }
}
function refreshNativeInventoryPaperdoll(){
  const state=nativeInventoryUiState,pose=playerPose();if(!pose)return;
  const previous=state.paperdollPose,weapon=pose.weapon;
  if(previous?.image===pose.image&&previous.action===pose.action&&previous.frame===pose.frame&&previous.canvas===pose.canvas&&previous.pivot===pose.pivot&&
    previous.weapon?.im===weapon?.im&&previous.weapon?.asset===weapon?.asset&&previous.weapon?.frame===weapon?.frame)return;
  state.paperdollPose=pose;
  const painter=state.nodes.paperdoll.getContext('2d'),[w,h]=pose.canvas,[px,py]=pose.pivot;
  painter.clearRect(0,0,242,240);painter.imageSmoothingEnabled=false;painter.save();painter.translate(121,205);painter.scale(-1,1);
  painter.drawImage(pose.image,pose.frame*w,pose.action.row*h,w,h,-px,-py,w,h);
  if(weapon){const {asset,im,frame}=weapon;painter.drawImage(im,frame.sx,frame.sy,frame.width,frame.height,-asset.origin_x,-asset.origin_y,frame.width,frame.height)}
  painter.restore();
}
function refreshNativeInventoryUI(){
  const state=nativeInventoryUiState;if(!state.ready)return;
  if(state.bagOpen){
    nativeInventoryRenderSlots();
    const limit=nativeInventoryWeightLimit(),weight=Math.round(nativeInventoryOwnedWeight())+'/'+(Number.isFinite(limit)?limit:'—');
    if(state.nodes.bagWeight.textContent!==weight)state.nodes.bagWeight.textContent=weight;
  }
  if(state.catalogOpen){
    nativeInventoryRenderSlots(true);
    const available=nativeInventoryCatalogAvailable()&&!nativeInventoryLocked(),selected=!!nativeInventoryItem(state.catalogSelectedId);
    if(state.nodes.catalogAction.disabled!==(!available||!selected))state.nodes.catalogAction.disabled=!available||!selected;
    if(state.nodes.catalogAll.disabled!==!available)state.nodes.catalogAll.disabled=!available;
  }
  if(state.equipmentOpen)for(const [slot,button]of state.equipmentSlots){const id=equipment[slot]||0,item=nativeInventoryItem(id),signature=[id,item?.icon].join(':');if(button.dataset.signature===signature)continue;button.dataset.signature=signature;button.dataset.itemId=String(id||'');button.replaceChildren();if(item?.icon){const image=nativeInventoryElement('img');image.src=item.icon;image.alt='';image.draggable=false;button.append(image)}button.title=(ROUTE_DATA.nativeUi.equipment.slots.find(row=>row.id===slot)?.name||slot)+(item?'：'+nativeInventoryItemDescription(item):'：未裝備');}
  if(state.equipmentOpen&&typeof playerPose==='function')refreshNativeInventoryPaperdoll();
}
function nativeInventoryShow(kind){
  if(!nativeInventoryUiState.ready)setupNativeInventoryUI();if(!nativeInventoryStop())return false;const state=nativeInventoryUiState,panel=state.nodes[kind];state[kind+'Open']=true;panel.hidden=false;panel.style.zIndex=String(++state.z);refreshNativeInventoryUI();nativeInventoryPositionTooltip(panel,state.nodes[kind+'Detail']);return true;
}
function openNativeBag(){return nativeInventoryShow('bag')}
function openNativeEquipment(){return nativeInventoryShow('equipment')}
function openNativeItemCatalog(){
  if(!nativeInventoryShow('catalog'))return false;
  const load=typeof ensureArenaCatalog==='function'?ensureArenaCatalog():null;
  if(!load)return true;
  const state=nativeInventoryUiState,notice=state.nodes.notice,loadingMessage='正在載入全部道具…';
  notice.textContent=loadingMessage;
  if(state.catalogLoad===load)return true;
  state.catalogLoad=load;
  void load.then(()=>{
    state.catalogLoad=null;
    if(notice.textContent===loadingMessage)notice.textContent='';
    if(state.bagOpen||state.catalogOpen)refreshNativeInventoryUI();
  },()=>{
    state.catalogLoad=null;
    if(state.catalogOpen)notice.textContent='無法載入全部道具。請重新開啟道具清單後再試。';
    else if(notice.textContent===loadingMessage)notice.textContent='';
  });
  return true;
}
function closeNativeInventoryUI(){const state=nativeInventoryUiState;if(!state.ready)return;for(const kind of ['bag','equipment','catalog']){state.nodes[kind].hidden=true;if(state.nodes[kind+'Detail'])state.nodes[kind+'Detail'].hidden=true}state.bagOpen=state.equipmentOpen=state.catalogOpen=false;state.drag=null;if(state.nodes.notice)state.nodes.notice.textContent=''}
function setupNativeInventoryUI(){
  const state=nativeInventoryUiState;if(state.ready)return;
  const style=nativeInventoryElement('style');style.textContent=`
.native-inventory-window{position:fixed;z-index:80;color:#fff9e4;font:12px/1.4 "Microsoft JhengHei",sans-serif;user-select:none;box-sizing:content-box}.native-inventory-window[hidden]{display:none!important}.native-inventory-background{position:absolute;inset:0;max-width:none;image-rendering:pixelated;pointer-events:none}.native-inventory-drag{cursor:move;touch-action:none}.native-inventory-control,.native-inventory-slot{padding:0!important;margin:0;border:0!important;border-radius:0!important;background-color:transparent!important;background-size:100% 100%;background-repeat:no-repeat;box-sizing:border-box;color:#352016}.native-inventory-control{font-size:9px;overflow:hidden}.native-inventory-control:disabled{opacity:.5}.native-inventory-slot{display:block;outline:none;cursor:pointer}.native-inventory-slot img{display:block;width:100%;height:100%;object-fit:contain;image-rendering:pixelated;pointer-events:none}.native-inventory-slot[aria-selected="true"]{outline:1px solid #f4dc82;outline-offset:-1px}.native-inventory-count{position:absolute;right:1px;bottom:0;color:white;font:10px Arial,sans-serif;text-shadow:1px 1px #000,-1px -1px #000;pointer-events:none}.native-inventory-value{color:#24160d;font:10px/10px Arial,sans-serif;white-space:nowrap;text-align:right;pointer-events:none}.native-inventory-footer{position:absolute;left:0;top:283px;width:232px;box-sizing:border-box;padding:6px;background:#1b1512ee;border:1px solid #967b53;font-size:11px;color:#fff7dc;display:flex;gap:4px;flex-wrap:wrap}.native-inventory-footer button{padding:3px 6px;font-size:10px;white-space:normal}.native-inventory-footer strong{width:100%;font-size:11px}.native-inventory-local-entry{position:absolute;left:0;top:281px}.native-inventory-local-entry button{padding:2px 5px;font-size:10px;background:#302217e8;border:1px solid #967b53}.native-inventory-detail{position:absolute;left:238px;top:30px;width:224px;box-sizing:border-box;white-space:pre-line;max-height:300px;overflow:auto;user-select:text;font-size:11px;line-height:1.5;background:#ffffe7;color:#21170e;border:1px solid #3b2c18;padding:6px;z-index:2}.native-inventory-detail[hidden]{display:none}.native-inventory-search{width:100%;min-width:0;padding:4px;background:#f7edcf;color:#21150b;border:1px solid #a48a59;font-size:11px}.native-inventory-global-notice{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);max-width:80vw;padding:5px 10px;z-index:120;background:#1e1714df;color:#ffe4a8;border:1px solid #977d53;font-size:12px;pointer-events:none}.native-inventory-global-notice:empty{display:none}
`;
  document.body.append(style);nativeInventoryBuildBag(false);nativeInventoryBuildBag(true);nativeInventoryBuildEquipment();state.nodes.notice=nativeInventoryElement('div','native-inventory-global-notice');state.nodes.notice.setAttribute('role','status');document.body.append(state.nodes.notice);
  window.addEventListener('pointermove',event=>{const drag=state.drag;if(!drag)return;drag.panel.style.left=Math.max(0,drag.left+event.clientX-drag.x)+'px';drag.panel.style.top=Math.max(0,drag.top+event.clientY-drag.y)+'px';nativeInventoryPositionTooltip(drag.panel,state.nodes[drag.kind+'Detail'])});
  window.addEventListener('pointerup',()=>{state.drag=null});
  const repositionTooltips=()=>{for(const kind of ['bag','catalog','equipment'])if(state[kind+'Open'])nativeInventoryPositionTooltip(state.nodes[kind],state.nodes[kind+'Detail'])};
  window.addEventListener('resize',repositionTooltips);
  if(typeof ResizeObserver==='function')new ResizeObserver(repositionTooltips).observe(canvas);
  state.ready=true;
}

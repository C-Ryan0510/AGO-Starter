const $=id=>document.getElementById(id),canvas=$('world'),ctx=canvas.getContext('2d');
const maps=ROUTE_DATA.maps,byId=new Map(maps.map(m=>[m.id,m]));
const corridors=ROUTE_DATA.routes;
let corridor=corridors.find(r=>r.id===ROUTE_DATA.activeRoute)||corridors[0];
$('explore-title').textContent=ROUTE_DATA.title;
$('explore-summary').textContent=`${maps.length} 張原生地圖 · 地圖共用同一世界`;
const hero=ROUTE_DATA.actor,cache=new Map(),imageCache=new Map();
const markerDefs=new Map((ROUTE_DATA.monsterMarkers.monsters||[]).map(m=>[m.sequence,m])),markerImages=new Map();
const npcDefs=new Map(ROUTE_DATA.npcModels.map(n=>[n.sequence,n])),npcImages=new Map();
const keys=new Set(),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
let map=byId.get(ROUTE_DATA.startMap)||maps[0],assets=null,actor={...map.spawn},path=[],facing=1;
const zoom=.65;
let camera={x:0,y:0},cw=0,ch=0,busy=true,token=0,lastTime=0,anim=0,walking=false,hudTime=0;
let effectTime=0;
let gateCooldown=1.5,hasMoved=false,gridMask=null,blockedFlash=null,walkGoal=null;
let arrivalBlocked=new Set();
let blockedNotified=new Set();
let pendingPassage=null,pendingNpc=null,conversationNpc=null;
const guildRooms=ROUTE_DATA.guild?.rooms||[],guildState={roomId:null};
let guildRoomContext=null;
const NPC_TALK_RADIUS=96;
const baseSpeed=220,equipment={mainhand:57022,accessory1:102008,accessory2:102008};
const equipmentSlotImages=new Map();
const equipmentPickers=new Map();
let speed=baseSpeed*1.1;
function say(text){$('message').textContent=text;if(typeof nativeSystemLine==='function')nativeSystemLine(text)}
function image(src){
  if(imageCache.has(src))return imageCache.get(src);
  const promise=new Promise((resolve,reject)=>{
    const im=new Image();im.onload=()=>resolve(im);
    im.onerror=()=>reject(new Error('讀取圖片失敗：'+src));im.src=src;
  }).catch(error=>{
    if(imageCache.get(src)===promise)imageCache.delete(src);
    throw error;
  });
  imageCache.set(src,promise);return promise;
}
function resize(){const r=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);cw=r.width;ch=r.height;canvas.width=Math.round(cw*dpr);canvas.height=Math.round(ch*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);ctx.imageSmoothingEnabled=false;clampCamera()}
function clampCamera(){
  const vw=cw/zoom,vh=ch/zoom;
  camera.x=vw>=map.width?(map.width-vw)/2:clamp(camera.x,0,map.width-vw);
  camera.y=vh>=map.height?(map.height-vh)/2:clamp(camera.y,0,map.height-vh);
}
function followActor(){camera.x=actor.x-cw/(2*zoom);camera.y=actor.y-ch*.57/zoom;clampCamera()}
function showOverview(){$('overview-image').src=map.overview;$('overview-name').textContent=map.name+'・全景';$('overview-dialog').showModal()}
function maskFor(m){const mask=document.createElement('canvas');mask.width=m.cols;mask.height=m.rows;const c=mask.getContext('2d'),data=c.createImageData(m.cols,m.rows);for(let y=0;y<m.rows;y++)for(let x=0;x<m.cols;x++){const i=(y*m.cols+x)*4,ok=m.walkableRows[y][x]==='1';data.data[i]=ok?72:235;data.data[i+1]=ok?220:68;data.data[i+2]=ok?153:94;data.data[i+3]=ok?35:115}c.putImageData(data,0,0);return mask}
function portalTo(id){return map.portals.find(p=>p.to===id&&AgoGrid.sameComponent(map,actor,p.approach))}
function nearestArrival(m,tag){const entry=m.tags.find(t=>t.id===tag);return entry?.points.find(p=>p.walkable)||m.spawn}
function renderRoute(){renderQuickMaps()}
function updateExits(){
  $('exits').replaceChildren();
  for(const p of map.portals){const b=document.createElement('button'),reachable=AgoGrid.sameComponent(map,actor,p.approach);b.dataset.kind='walk';b.textContent=(reachable?'步行 → ':'需繞行 → ')+byId.get(p.to).name;b.title=reachable?p.conditionNote:'出口位於另一側可走區，請從其他出口繞行。';b.addEventListener('click',()=>walkToPortal(p));$('exits').append(b)}

  for(const p of map.guildPortals||[]){const b=document.createElement('button');b.dataset.kind='guild';b.textContent='走向個人公會入口';b.addEventListener('click',()=>walkToBlocked(p));$('exits').append(b)}
  for(const p of map.conditionalPortals){const b=document.createElement('button');b.dataset.kind='conditional';b.textContent='走向機關 → '+p.choices.map(c=>c.name).join('／');b.addEventListener('click',()=>walkToBlocked(p));$('exits').append(b)}
  for(const p of map.blockedPortals){const b=document.createElement('button');b.dataset.kind='blocked';b.className='blocked-exit';b.textContent=(p.style==='event_relic'?'遺跡戰．入口 · 未開放':'走向封閉入口 · '+p.name);b.title='角色到達入口後才顯示通行提示。';if(p.style==='event_relic')b.className+=' event-relic-exit';b.addEventListener('click',()=>walkToBlocked(p));$('exits').append(b)}

}
function showBlocked(p){
  cancelNpcInteraction();
  path=[];walkGoal=null;keys.clear();walking=false;anim=0;blockedNotified.add(p.key);
  $('gate-destinations').replaceChildren();
  $('gate-name').textContent=p.name+' · 禁止通行';$('gate-reason').textContent=p.reason;
  if(!$('gate-dialog').open)$('gate-dialog').showModal();
  say(p.name+'：'+p.reason);
}
function showConditional(p){
  cancelNpcInteraction();
  path=[];walkGoal=null;keys.clear();walking=false;anim=0;blockedNotified.add(p.key);
  $('gate-name').textContent='任務／副本入口';$('gate-reason').textContent='這個入口與任務或副本進度有關。探索版可選擇前往：';
  $('gate-destinations').replaceChildren();
  for(const choice of p.choices){const b=document.createElement('button');b.textContent=(choice.disabled?'未開放 · ':'探索前往 → ')+choice.name;b.disabled=!!choice.disabled;b.title=choice.reason||'';b.addEventListener('click',()=>takeConditional(p,choice));$('gate-destinations').append(b)}
  if(!$('gate-dialog').open)$('gate-dialog').showModal();
}
async function takeConditional(p,choice){
  if(busy||choice.disabled||!map.conditionalPortals.includes(p)||!p.choices.includes(choice)||!$('gate-dialog').open||Math.hypot(actor.x-p.x,actor.y-p.y)>p.triggerRadius)return false;
  const from=map.name,arrival=nearestArrival(byId.get(choice.to),choice.tag);
  await visit(choice.to,{...arrival,tagId:choice.tag},from+'（機關探索通行）');return !busy;
}
function checkConditionalPortals(){
  for(const p of map.conditionalPortals){
    const distance=Math.hypot(actor.x-p.x,actor.y-p.y);
    if(distance>p.triggerRadius+8){blockedNotified.delete(p.key);continue}
    const intended=keys.size>0||(walkGoal&&Math.hypot(walkGoal.x-p.x,walkGoal.y-p.y)<=p.triggerRadius);
    if(hasMoved&&intended&&distance<=p.triggerRadius&&!blockedNotified.has(p.key)){showConditional(p);break}
  }
}
function guildContextReady(){
  const context=guildRoomContext;
  if(!context||context.map!==map.id||busy)return false;
  return context.kind==='npc'?conversationNpc?.npc===context.npc&&nearNpc(context.npc):
    (map.guildPortals||[]).includes(context.portal)&&Math.hypot(actor.x-context.portal.x,actor.y-context.portal.y)<=context.portal.triggerRadius;
}
function showGuildRooms(context){
  guildRoomContext=context;
  if(!guildContextReady()){guildRoomContext=null;return false}
  path=[];walkGoal=null;keys.clear();walking=false;anim=0;
  $('guild-room-select').replaceChildren();
  for(const room of guildRooms){const option=document.createElement('option');option.value=String(room.id);option.textContent=room.style+'風格（四位接待員）';$('guild-room-select').append(option)}
  $('guild-room-select').value=String(guildState.roomId||guildRooms[0]?.id||'');
  if($('npc-dialog').open)$('npc-dialog').close();
  $('guild-room-dialog').showModal();return true;
}
async function takeGuildRoom(value){
  const room=guildRooms.find(r=>r.id===Number(value));
  if(!room||!$('guild-room-dialog').open||!guildContextReady())return false;
  guildState.roomId=room.id;
  const from=map.name,arrival=nearestArrival(byId.get(room.id),room.tag);
  await visit(room.id,{...arrival,tagId:room.tag},from+'（個人公會房間預覽）');return !busy;
}
function checkGuildPortals(){
  for(const p of map.guildPortals||[]){
    const distance=Math.hypot(actor.x-p.x,actor.y-p.y);
    if(distance>p.triggerRadius+8){blockedNotified.delete(p.key);continue}
    const intended=keys.size>0||(walkGoal&&Math.hypot(walkGoal.x-p.x,walkGoal.y-p.y)<=p.triggerRadius);
    if(!hasMoved||!intended||distance>p.triggerRadius||blockedNotified.has(p.key))continue;
    blockedNotified.add(p.key);
    if(showGuildRooms({kind:'portal',map:map.id,portal:p})&&guildState.roomId)void takeGuildRoom(guildState.roomId);
    break;
  }
}
function walkToBlocked(p){
  if(busy||!p)return false;
  const approach=p.approach||AgoGrid.nearest(map,p);
  if(!approach||!AgoGrid.sameComponent(map,actor,approach)){say('這個入口位於另一側可走區，請從其他出口繞行。');return false}
  if(!requestWalk(approach,true))return false;
  say('正在走向'+p.name+'入口；抵達後顯示通行提示。');return true;
}
function checkBlockedPortals(){
  for(const p of map.blockedPortals){
    const distance=Math.hypot(actor.x-p.x,actor.y-p.y);
    if(distance>p.triggerRadius+8){blockedNotified.delete(p.key);continue}
    // Passing a closed doorway on the way elsewhere should not interrupt travel.
    const intended=keys.size>0||(walkGoal&&Math.hypot(walkGoal.x-p.x,walkGoal.y-p.y)<=p.triggerRadius);
    if(hasMoved&&intended&&distance<=p.triggerRadius&&!blockedNotified.has(p.key)){showBlocked(p);break}
  }
}
function updateTravel(){
  renderTownTravel();
  const boats=ROUTE_DATA.boats.filter(b=>b.from===map.id);
  $('boat-travel').disabled=busy||!boats.length;
  $('boat-travel').textContent=boats.length?'找船員交談':'搭船';
  $('travel-note').textContent=boats.length?'走近船員後交談選擇船班。':'半月島請從蘇洛港口搭船。';
}
async function travelTown(townId){
  const town=ROUTE_DATA.towns.find(t=>t.id===Number(townId));
  if(busy||!town||town.id===map.id||crossOutBodyLocked())return false;
  const from=map.name;await visit(town.id);if(!busy)say('城鎮傳送：'+from+' → '+town.name+'。');return !busy;
}
function npcMatchesService(npc,service){
  if(!npc||service.from!==map.id||npc.sequence!==service.npcSequence)return false;
  if(service.object_index!==undefined)return npc.object_index===service.object_index;
  return !service.nativeNpc||Math.hypot(npc.x-service.nativeNpc.x,npc.y-service.nativeNpc.y)<1;
}
function npcForService(service){return map.npcs.find(npc=>npcMatchesService(npc,service))}
function nearNpc(npc){const p=npcMotionPosition(npc);return !busy&&map.npcs.includes(npc)&&Math.hypot(actor.x-p.x,actor.y-p.y)<=NPC_TALK_RADIUS}
function npcReady(dialog='npc-dialog'){
  return !!conversationNpc&&conversationNpc.map===map.id&&nearNpc(conversationNpc.npc)&&$(dialog).open;
}
function cancelNpcInteraction(){
  pendingNpc=null;conversationNpc=null;pendingPassage=null;guildRoomContext=null;
  for(const id of ['npc-dialog','boat-dialog','passage-dialog','guild-room-dialog'])if($(id)?.open)$(id).close();
}
function npcApproach(npc){
  npc=npcMotionPosition(npc);
  const choices=[],size=map.cellSize;
  for(let y=Math.max(0,Math.floor((npc.y-NPC_TALK_RADIUS)/size));y<=Math.min(map.rows-1,Math.floor((npc.y+NPC_TALK_RADIUS)/size));y++){
    for(let x=Math.max(0,Math.floor((npc.x-NPC_TALK_RADIUS)/size));x<=Math.min(map.cols-1,Math.floor((npc.x+NPC_TALK_RADIUS)/size));x++){
      const point={x:(x+.5)*size,y:(y+.5)*size};
      if(AgoGrid.allowed(map,x,y)&&Math.hypot(point.x-npc.x,point.y-npc.y)<=NPC_TALK_RADIUS-8&&AgoGrid.sameComponent(map,actor,point))choices.push(point);
    }
  }
  choices.sort((a,b)=>Math.hypot(a.x-actor.x,a.y-actor.y)-Math.hypot(b.x-actor.x,b.y-actor.y));
  return choices[0]||null;
}
function beginNpcInteraction(npc,preferred=null){
  if(busy||crossOutBodyLocked()||!map.npcs.includes(npc))return false;
  cancelStrawAttack();
  cancelPlayerAction();
  cancelNpcInteraction();keys.clear();path=[];walkGoal=null;walking=false;
  if(nearNpc(npc)){openNpcConversation(npc,preferred);return true}
  const approach=npcApproach(npc);
  if(!approach||!requestWalk(approach,true)){say('目前無法走到這位 NPC 身旁，請先繞到可通行的一側。');return false}
  pendingNpc={map:map.id,npc,preferred};
  say('正在走近'+(npc.displayName||npcDefs.get(npc.sequence)?.name||'NPC')+'；抵達後才可選擇回答。');return true;
}
function checkNpcInteraction(){
  if(!pendingNpc)return;
  const pending=pendingNpc;
  if(pending.map!==map.id||!map.npcs.includes(pending.npc)){cancelNpcInteraction();return}
  if(nearNpc(pending.npc)){
    pendingNpc=null;path=[];walkGoal=null;keys.clear();walking=false;anim=0;
    openNpcConversation(pending.npc,pending.preferred);
  }else if(!path.length){cancelNpcInteraction();say('尚未抵達 NPC 身旁；請改從可通行處接近。')}
}
function appendNpcAnswer(label,handler){
  const b=document.createElement('button');b.textContent=label;
  b.addEventListener('click',()=>{if(npcReady())handler(b)});$('npc-answers').append(b);
}
function nativeDialogueFor(npc,ident){
  const preview=npc?.dialoguePreview;
  return preview?.allowed.includes(ident)?ROUTE_DATA.npcDialogueLibraries?.[preview.library]?.[ident]:null;
}
function nativeDialogueReady(npc,ident){return npcReady()&&conversationNpc.npc===npc&&!!nativeDialogueFor(npc,ident)}
async function openNpcDialoguePreview(npc,button){
  if(!ROUTE_DATA.npcDialogueLibraries&&typeof loadPreviewPart==='function'){
    const conversation=conversationNpc;
    button.disabled=true;
    try{ROUTE_DATA.npcDialogueLibraries=await loadPreviewPart('npc-dialogue')}
    catch(error){if(conversationNpc===conversation)say('對話載入失敗，請重試。'+error.message);return false}
    finally{button.disabled=false}
    if(conversationNpc!==conversation)return false;
  }
  return showNpcNativeDialogue(npc);
}
function showNpcNativeDialogue(npc,ident=npc.dialoguePreview?.root,history=[]){
  if(!nativeDialogueReady(npc,ident))return false;
  const node=nativeDialogueFor(npc,ident);
  $('npc-line').textContent=node.text||(node.shops.length?'這裡會開啟商店。可先查看下方的商品資料。':node.links.length?'這裡接續另一段對話。':'這段對話已結束，或會開啟尚未接入的遊戲服務。');
  $('npc-note').textContent='原始對話預覽；尚未套用任務條件，不會執行交易、獎勵或轉職。';$('npc-note').hidden=false;
  $('npc-answers').replaceChildren();
  const next=to=>showNpcNativeDialogue(npc,to,[...history,ident]);
  for(const option of node.options)if(nativeDialogueFor(npc,option.to))appendNpcAnswer(option.label,()=>next(option.to));
  for(const to of node.links)if(nativeDialogueFor(npc,to))appendNpcAnswer('繼續對話',()=>next(to));
  for(const shop of node.shops)if(ROUTE_DATA.npcShopCatalogs?.[shop])appendNpcAnswer('查看商品（資料預覽）',()=>showNpcShopPreview(npc,ident,shop,0,history));
  if(node.branches.length)appendNpcAnswer(`其他情境台詞（${node.branches.length}）`,()=>showNpcDialogueBranches(npc,ident,0,history));
  if(history.length)appendNpcAnswer('上一段',()=>showNpcNativeDialogue(npc,history.at(-1),history.slice(0,-1)));
  appendNpcAnswer('返回交談',()=>openNpcConversation(npc));return true;
}
function showNpcDialogueBranches(npc,ident,page=0,history=[]){
  if(!nativeDialogueReady(npc,ident)||!Number.isInteger(page)||page<0)return false;
  const node=nativeDialogueFor(npc,ident),branches=node.branches.filter(to=>nativeDialogueFor(npc,to));
  if(page*8>=branches.length)return false;
  $('npc-line').textContent='選擇要閱讀的情境台詞。這些分支不代表角色目前符合接取條件。';
  $('npc-note').textContent='情境預覽，不執行原始任務或服務動作。';$('npc-note').hidden=false;$('npc-answers').replaceChildren();
  for(const [i,to]of branches.slice(page*8,page*8+8).entries()){
    const text=nativeDialogueFor(npc,to).text.replace(/\s+/g,' ').trim();
    appendNpcAnswer(`${page*8+i+1}. ${text?text.slice(0,35)+(text.length>35?'…':''):'後續情境對話'}`,()=>showNpcNativeDialogue(npc,to,[...history,ident]));
  }
  if(page>0)appendNpcAnswer('上一頁',()=>showNpcDialogueBranches(npc,ident,page-1,history));
  if((page+1)*8<branches.length)appendNpcAnswer('下一頁',()=>showNpcDialogueBranches(npc,ident,page+1,history));
  appendNpcAnswer('返回這段對話',()=>showNpcNativeDialogue(npc,ident,history));appendNpcAnswer('返回交談',()=>openNpcConversation(npc));return true;
}
function showNpcShopPreview(npc,ident,shopId,page=0,history=[]){
  if(!nativeDialogueReady(npc,ident)||!Number.isInteger(page)||page<0)return false;
  const node=nativeDialogueFor(npc,ident),shop=ROUTE_DATA.npcShopCatalogs?.[shopId];
  if(!node.shops.includes(shopId)||!shop?.previewOnly||page*12>=Math.max(1,shop.items.length))return false;
  $('npc-line').textContent='商品清單';$('npc-note').textContent='原始商品資料預覽；尚未提供購買、扣款或裝備功能。';$('npc-note').hidden=false;
  $('npc-answers').replaceChildren();
  const list=document.createElement('div');list.className='npc-shop-list';
  for(const item of shop.items.slice(page*12,page*12+12)){
    const row=document.createElement('div'),name=document.createElement('strong'),detail=document.createElement('small');
    name.textContent=item.name;detail.textContent=[item.category,item.price!==null&&item.price!==undefined?'資料價格 '+item.price:''].filter(Boolean).join(' · ');row.append(name,detail);list.append(row);
  }
  $('npc-answers').append(list);
  if(page>0)appendNpcAnswer('上一頁',()=>showNpcShopPreview(npc,ident,shopId,page-1,history));
  if((page+1)*12<shop.items.length)appendNpcAnswer('下一頁',()=>showNpcShopPreview(npc,ident,shopId,page+1,history));
  appendNpcAnswer('返回對話預覽',()=>showNpcNativeDialogue(npc,ident,history));appendNpcAnswer('返回交談',()=>openNpcConversation(npc));return true;
}
function showNpcGuideTopics(npc){
  if(!npcReady()||conversationNpc.npc!==npc||!npc.dialogueGuide)return false;
  const guide=npc.dialogueGuide;
  $('npc-line').textContent=guide.intro.text;$('npc-note').textContent=guide.notice;$('npc-note').hidden=false;
  $('npc-answers').replaceChildren();
  for(const topic of guide.topics)appendNpcAnswer(topic.label,()=>showNpcGuidePage(npc,topic.id,0));
  appendNpcAnswer('返回交談',()=>openNpcConversation(npc));return true;
}
function showNpcGuidePage(npc,topicId,index=0){
  if(!npcReady()||conversationNpc.npc!==npc)return false;
  const guide=npc.dialogueGuide,topic=guide?.topics.find(t=>t.id===topicId),page=topic?.pages[index];
  if(!topic?.previewOnly||!Number.isInteger(index)||index<0||!page)return false;
  $('npc-line').textContent=page.text;$('npc-note').textContent=guide.notice;$('npc-note').hidden=false;
  $('npc-answers').replaceChildren();
  if(index>0)appendNpcAnswer('上一段',()=>showNpcGuidePage(npc,topicId,index-1));
  if(index+1<topic.pages.length)appendNpcAnswer('繼續閱讀',()=>showNpcGuidePage(npc,topicId,index+1));
  appendNpcAnswer('返回引導內容',()=>showNpcGuideTopics(npc));
  appendNpcAnswer('返回交談',()=>openNpcConversation(npc));return true;
}
function openNpcConversation(npc,preferred=null){
  if(!nearNpc(npc))return false;
  conversationNpc={map:map.id,npc,preferred};pendingNpc=null;
  $('npc-name').textContent=npc.displayName||npcDefs.get(npc.sequence)?.name||'NPC';
  $('npc-line').textContent=npc.introduction||'請選擇回答。以下為目前可用的本機探索服務。';
  $('npc-note').hidden=true;$('npc-note').textContent='';
  $('npc-answers').replaceChildren();
  const answer=appendNpcAnswer;
  if(npc.testService){
    answer(({items:'兌換測試道具',wardrobe:'切換角色／服裝套組',skills:'查閱技能字典',analysis:'查看試打記錄'})[npc.testService],()=>openArenaService(npc));
    if(!$('npc-dialog').open)$('npc-dialog').showModal();return true;
  }
  const boats=ROUTE_DATA.boats.filter(b=>npcMatchesService(npc,b));
  const passages=ROUTE_DATA.passages.filter(p=>npcMatchesService(npc,p));
  const preview=npc.dialoguePreview,nativeRoot=nativeDialogueFor(npc,preview?.root);
  if(nativeRoot&&(nativeRoot.options.length||nativeRoot.branches.length||nativeRoot.links.length||nativeRoot.shops.length)||
    preview&&ROUTE_DATA.npcDialogueMenus?.[preview.library]?.[preview.root]){
    answer('對話選項（預覽）',button=>openNpcDialoguePreview(npc,button));
  }
  for(const option of npc.dialogueGuide?.menu||[])answer(option.label,()=>{
    if(option.kind==='topics')showNpcGuideTopics(npc);
    else if(option.kind==='topic')showNpcGuidePage(npc,option.topicId,0);
    else if(option.kind==='close')cancelNpcInteraction();
  });
  if(npc.guildButler)answer('選擇公會房間（探索）',()=>showGuildRooms({kind:'npc',map:map.id,npc}));
  if(boats.length)answer('搭船',()=>openBoatDialog(npc,preferred?.kind==='boat'?preferred.to:null));
  if(passages.length)answer(npc.guardNpc?'帶路／放行':'傳送／探索通行',()=>openPassageDialog(preferred?.kind==='passage'&&passages.includes(preferred.service)?preferred.service:passages[0]));
  if(npc.role==='town_service')answer('城鎮傳送（探索捷徑）',()=>{
    if(!npcReady())return;
    $('npc-line').textContent='請選擇要前往的城鎮。此處使用探索捷徑，不計原版傳送費用。';$('npc-answers').replaceChildren();
    const select=document.createElement('select');select.id='npc-town-route';
    for(const town of ROUTE_DATA.towns){const o=document.createElement('option');o.value=String(town.id);o.textContent=town.name;select.append(o)}
    select.value=String(ROUTE_DATA.towns.find(t=>t.id!==map.id)?.id||ROUTE_DATA.towns[0].id);
    const go=document.createElement('button');go.textContent='回答：前往城鎮';go.addEventListener('click',()=>takeNpcTown(select.value));$('npc-answers').append(select,go);
  });
  if(npc.role==='guard')answer('詢問通行',()=>{
    if(!npcReady())return;
    const gate=map.blockedPortals.find(p=>p.npcSequence===npc.sequence&&(p.object_index===undefined||p.object_index===npc.object_index));
    if(gate)showBlocked(gate);
  });
  if(!npc.introduction&&!npc.guildButler&&!boats.length&&!passages.length&&!['town_service','guard'].includes(npc.role))$('npc-line').textContent='這位 NPC 的對話尚未接入。';
  if(!$('npc-dialog').open)$('npc-dialog').showModal();return true;
}
async function takeNpcTown(value){
  if(!npcReady()||conversationNpc.npc.role!=='town_service')return false;
  const town=ROUTE_DATA.towns.find(t=>t.id===Number(value));if(!town)return false;
  await visit(town.id);if(!busy)say('經 NPC 交談前往'+town.name+'（探索捷徑）。');return !busy;
}
function boatNotice(){const boat=ROUTE_DATA.boats[Number($('boat-route').value)];$('boat-destination').textContent=boat&&boat.from===map.id?boat.notice:'請選擇船班。';$('boat-confirm').disabled=!boat||!!boat.disabled;}
function openBoatDialog(npc,to=null){
  if(!npcReady()||conversationNpc.npc!==npc)return false;
  const choices=ROUTE_DATA.boats.map((b,index)=>({...b,index})).filter(b=>npcMatchesService(npc,b));if(!choices.length)return false;
  $('boat-route').replaceChildren();
  for(const b of choices){const o=document.createElement('option');o.value=String(b.index);o.textContent=(b.disabled?'未開放 · ':'')+byId.get(b.to).name;o.disabled=!!b.disabled;$('boat-route').append(o)}
  $('boat-route').value=String((choices.find(b=>b.to===to&&!b.disabled)||choices.find(b=>!b.disabled)||choices[0]).index);boatNotice();
  $('npc-dialog').close();$('boat-dialog').showModal();return true;
}
function showBoat(to=null,npc=null){
  const boat=ROUTE_DATA.boats.find(b=>b.from===map.id&&(to===null||b.to===to)&&(!npc||npcMatchesService(npc,b)));
  if(!boat)return false;
  npc=npc||npcForService(boat);if(!npc)return false;
  return beginNpcInteraction(npc,{kind:'boat',to});
}
async function takeBoat(to=null,tag=null){
  const boat=to===null?ROUTE_DATA.boats[Number($('boat-route').value)]:ROUTE_DATA.boats.find(b=>b.from===map.id&&b.to===to&&(tag===null||b.tag===tag));
  if(!boat||boat.disabled||!npcReady('boat-dialog')||!npcMatchesService(conversationNpc.npc,boat))return false;
  const from=map.name,arrival=nearestArrival(byId.get(boat.to),boat.tag);
  await visit(boat.to,{...arrival,tagId:boat.tag},from+'（搭船）');
  if(!busy)say('搭船抵達'+map.name+'，使用原始碼頭 TAG '+boat.tag+'。');return !busy;
}
function openPassageDialog(p){
  if(!npcReady()||!ROUTE_DATA.passages.includes(p)||!npcMatchesService(conversationNpc.npc,p))return false;
  pendingPassage=p;$('passage-route').replaceChildren();
  for(const [index,q] of ROUTE_DATA.passages.entries())if(npcMatchesService(conversationNpc.npc,q)){
    const o=document.createElement('option');o.value=String(index);o.textContent=(q.disabled?'未開放 · ':'')+byId.get(q.to).name;o.disabled=!!q.disabled;$('passage-route').append(o);
  }
  $('passage-route').value=String(ROUTE_DATA.passages.indexOf(p));passageNotice();
  $('npc-dialog').close();$('passage-dialog').showModal();return true;
}
function passageNotice(){
  const p=pendingPassage;
  $('passage-name').textContent=p?.name||'NPC 傳送';$('passage-notice').textContent=p?.disabled?(p.reason||'目前未開放。'):(p?.notice||'請選擇目的地。');
  $('passage-confirm').disabled=!p||!!p.disabled;
}
function showPassage(p){
  if(busy||!ROUTE_DATA.passages.includes(p)||p.from!==map.id)return false;
  const npc=npcForService(p);return npc?beginNpcInteraction(npc,{kind:'passage',service:p}):false;
}
async function takePassage(){
  const p=pendingPassage;
  if(!p||p.disabled||!ROUTE_DATA.passages.includes(p)||!npcReady('passage-dialog')||!npcMatchesService(conversationNpc.npc,p))return false;
  const from=map.name,arrival=nearestArrival(byId.get(p.to),p.tag);
  await visit(p.to,{...arrival,tagId:p.tag},from+'（NPC探索通行）');
  if(!busy)say('經 NPC 交談抵達'+map.name+'，採原始 TAG '+p.tag+'（探索通行）。');return !busy;
}
function interactNpc(npc){return beginNpcInteraction(npc)}
function updateEquipment(){
  if(crossOutBodyLocked()){$('equip-mainhand').value=String(equipment.mainhand);return false}
  const selected=Number($('equip-mainhand').value),check=selected?weaponEligibility(selected):{ok:Number.isInteger(selected)};
  if(!check.ok){$('equip-mainhand').value=String(equipment.mainhand);$('equipment-slot-description').textContent=check.reason||'請選擇可用的武器';return false}
  for(const slot of ROUTE_DATA.items.equipment.slots){
    const ident=Number($('equip-'+slot.id).value);
    equipment[slot.id]=ROUTE_DATA.items.equipment.accessoryItemIds.includes(ident)?ident:0;
  }
  equipment.mainhand=selected;
  void loadPlayerWeapon(equipment.mainhand);refreshEquipmentDisplay();return true;
}
function refreshEquipmentDisplay(){
  const percent=Object.values(equipment).reduce((total,id)=>total+(ROUTE_DATA.items.items.find(i=>i.id===id)?.moveSpeedPercent||0),skillStatus.sum('moveSpeedPercent'));
  speed=baseSpeed*(1+percent/100);
  const count=[equipment.accessory1,equipment.accessory2].filter(Boolean).length,weapon=weaponItem(equipment.mainhand);
  $('equipment-summary').textContent=`${weapon?.name||'未持武'} · 飾品 ${count}/2 · 走速 ${100+percent}%`;
  $('equipment-speed').textContent=`探索走速 ${100+percent}%（${Math.round(speed)} px/s）`;
  $('equipment-weapon-range').textContent=weaponAttackReferenceText(weapon)||'未裝備可計算攻擊範圍的武器';
  for(const [slot,img] of equipmentSlotImages){
    const item=ROUTE_DATA.items.items.find(i=>i.id===equipment[slot]);
    img.hidden=!item;if(item){img.src=item.icon;img.alt=item.name}
  }
  refreshWeaponChoices();
  if(typeof renderLicense==='function')renderLicense();
}
function refreshWeaponChoices(){
  for(const [id,picker]of equipmentPickers){picker.button.textContent=equipment.mainhand===id?'已裝備 · 卸下':'裝備';
    picker.button.disabled=equipment.mainhand!==id&&!weaponEligibility(id).ok;
    picker.button.title=equipment.mainhand===id?'卸下主手武器':weaponEligibility(id).reason||'裝入主手';
  }
}
function setupNativeEquipment(){
  const layout=ROUTE_DATA.nativeUi?.equipment;if(!layout)return;
  const panel=$('equipment-native'),background=document.createElement('img');
  panel.style.width=layout.width+'px';panel.style.height=layout.height+'px';
  background.src=layout.image;background.alt='原版10槽裝備欄';background.className='native-equipment-background';
  panel.append(background);
  for(const slot of layout.slots){
    const isAccessory=slot.id==='accessory1'||slot.id==='accessory2',isWeapon=slot.id==='mainhand';
    const control=document.createElement(isAccessory||isWeapon?'label':'button');
    control.className='native-equipment-slot';control.title=slot.name+'：'+slot.note;
    control.dataset.nativeSlot=slot.nativeSlot;control.setAttribute('aria-label',slot.name+'：'+slot.note);
    Object.assign(control.style,{left:slot.x+'px',top:slot.y+'px',width:slot.width+'px',height:slot.height+'px'});
    if(isAccessory||isWeapon){
      const select=$('equip-'+slot.id),img=document.createElement('img');
      img.hidden=true;img.className='native-equipment-item';
      select.className='native-equipment-picker';select.setAttribute('aria-label',slot.name+'，選擇'+(isWeapon?'武器':'飾品')+'或卸下');
      select.addEventListener('focus',()=>{$('equipment-slot-description').textContent=slot.name+'：點選可裝卸本機'+(isWeapon?'武器。走路收武器，近身攻擊時持武。':'示範飾品。')});
      equipmentSlotImages.set(slot.id,img);control.append(img,select);
    }else{
      control.type='button';control.addEventListener('click',()=>{$('equipment-slot-description').textContent=slot.name+'：'+slot.note+'。此槽尚未接入裝備，沒有套用角色或外觀效果。'});
    }
    panel.append(control);
  }
  $('equipment-controls').hidden=true;
}
function setupEquipment(){
  $('equipment-open')?.addEventListener('click',openEquipmentPanel);
  for(const slot of ROUTE_DATA.items.equipment.slots){
    const select=$('equip-'+slot.id),none=document.createElement('option');none.value='0';none.textContent='未裝備';select.append(none);
    for(const item of ROUTE_DATA.items.items.filter(i=>ROUTE_DATA.items.equipment.accessoryItemIds.includes(i.id))){const option=document.createElement('option');option.value=String(item.id);option.textContent=item.name+'（探索走速 +'+item.moveSpeedPercent+'%）';select.append(option)}
    select.value=String(equipment[slot.id]);select.addEventListener('change',updateEquipment);
  }
  const weaponSelect=$('equip-mainhand');refreshMainhandPicker();weaponSelect.addEventListener('change',updateEquipment);
  for(const item of ROUTE_DATA.items.items){
    const card=document.createElement('article');card.className='item-card';const icon=document.createElement('img');icon.src=item.icon;icon.alt=item.name;icon.width=37;icon.height=37;
    const body=document.createElement('div'),name=document.createElement('strong');name.textContent=item.name;
    const details=document.createElement('p');details.textContent=item.category+' · '+(item.slot==='weapon'?'主手 · Lv.'+item.levelRequirement:item.preparedOnly?'收藏預覽，尚未套用效果':'飾品可裝入兩格，探索走速 +'+item.moveSpeedPercent+'%');
    const stats=document.createElement('small');stats.textContent=Object.entries(item.stats).map(([k,v])=>k+' '+v).join(' · ');
    body.append(name,details,stats);
    if(item.slot==='weapon'){const button=document.createElement('button');button.type='button';
      button.addEventListener('click',()=>{weaponSelect.value=String(equipment.mainhand===item.id?0:item.id);updateEquipment()});
      equipmentPickers.set(item.id,{button});body.append(button)}
    card.append(icon,body);$('item-cards').append(card);
  }
  $('equipment-notice').textContent='各 +5% 依你的記憶作探索預覽；原版百分比與同款疊加公式尚未核實。'+ROUTE_DATA.items.equipment.notice;
  $('equipment-limits').textContent='已備妥十類武器的本機測試品；測試場可切換男女與服裝套組。這些並非原帳號背包。攻擊與受擊沿用原圖，稻草人不會死亡，暫不計傷害、命中與掉落。其他物品的效果與外觀尚未全面接入。';
  setupNativeEquipment();
  updateEquipment();
}
function openEquipmentPanel(){
  if(typeof nativeInventoryUiState!=='undefined'&&nativeInventoryUiState.ready)return openNativeEquipment();
  if(busy||crossOutBodyLocked())return false;
  cancelStrawAttack();cancelPlayerAction();cancelNpcInteraction();keys.clear();path=[];walkGoal=null;walking=false;
  refreshMainhandPicker();refreshEquipmentDisplay();$('equipment-dialog').showModal();return true;
}
function refreshMainhandPicker(){
  const select=$('equip-mainhand');select.replaceChildren();const none=document.createElement('option');none.value='0';none.textContent='未裝備';select.append(none);
  for(const id of testBag.keys()){
    const row=arenaItem(id);if(row?.slot!=='mainhand')continue;
    const item=weaponItem(id),option=document.createElement('option');if(!item)continue;
    option.value=String(item.id);option.textContent=item.name+' · '+playerFamilyLabel(weaponData.families[item.category]);select.append(option);
  }
  select.value=String(equipment.mainhand);
}
function trimImageCache(){
  while(cache.size>3)cache.delete(cache.keys().next().value);
  const keep=new Set([hero.image,...weaponData.presets.map(p=>p.image),...(weaponData.base?.images||[]),ROUTE_DATA.strawHurt?.asset.image]);
  const markers=new Set(),npcs=new Set();
  for(const id of cache.keys()){
    const m=byId.get(id);
    keep.add(m.background);
    for(const item of [...m.objects,...(m.parallaxLayers||[]),...(m.animatedEffects||[])])keep.add(item.image);
    for(const sequence of mapMarkerSequences(m))markers.add(sequence);
    for(const npc of m.npcs)npcs.add(npc.sequence);
  }
  for(const sequence of markers){const def=markerDefs.get(sequence);if(def)keep.add(markerURL(def))}
  for(const sequence of npcs){const def=npcDefs.get(sequence);if(def)keep.add(def.image)}
  for(const sequence of markerImages.keys())if(!markers.has(sequence))markerImages.delete(sequence);
  for(const sequence of npcImages.keys())if(!npcs.has(sequence))npcImages.delete(sequence);
  for(const key of motionActiveAssets)keep.add(motionData.assets[key].image);
  for(const src of imageCache.keys())if(!keep.has(src))imageCache.delete(src);
}
async function visit(id,arrival=null,via=null){
  const next=byId.get(id);if(!next)return;
  clearCommittedSkillFields();
  clearProfessionCasts();
  closeNativeInventoryUI();closeNativeInterfaceWindows();
  cancelNpcInteraction();
  cancelStrawAttack();
  cancelPlayerAction();
  const ticket=++token;busy=true;keys.clear();path=[];walkGoal=null;walking=false;hasMoved=false;blockedFlash=null;
  for(const id of ['gate-dialog','boat-dialog','passage-dialog','npc-dialog','equipment-dialog','license-dialog','player-actions-dialog','arena-dialog'])if($(id)?.open)$(id).close();pendingPassage=null;
  arenaState.context=null;
  updateTravel();
  $('loading').style.display='grid';$('loading').textContent='載入 '+next.name+'…';$('map-name').textContent=next.name;
  renderQuickMaps();
  try{
    if(typeof loadPreviewMap==='function'){
      await loadPreviewMap(id);
      if(ticket!==token)return;
    }
    let loaded=cache.get(id);
    if(!loaded){
      const [bg,h,objects,parallax,effects]=await Promise.all([image(next.background),image(hero.image),
        Promise.all(next.objects.map(o=>image(o.image))),
        Promise.all((next.parallaxLayers||[]).map(o=>image(o.image))),
        Promise.all((next.animatedEffects||[]).map(o=>image(o.image)))]);
      loaded={bg,hero:h,objects,parallax,effects};
    }
    if(ticket!==token)return;
    cache.delete(id);cache.set(id,loaded);trimImageCache();
    map=next;assets=loaded;actor={...(arrival||map.spawn)};gateCooldown=1.5;anim=0;effectTime=0;
    prepareActorMotion(map);
    prepareStrawExercise();
    arrivalBlocked=new Set(map.portals.filter(p=>Math.hypot(actor.x-p.x,actor.y-p.y)<=p.triggerRadius+8).map(p=>p.event));
    blockedNotified=new Set([...map.blockedPortals,...map.conditionalPortals,...(map.guildPortals||[])].filter(p=>Math.hypot(actor.x-p.x,actor.y-p.y)<=p.triggerRadius+8).map(p=>p.key));
    if(!AgoGrid.allowed(map,Math.floor(actor.x/32),Math.floor(actor.y/32)))throw new Error('原生落點不在可走格，已停止套用。');
    gridMask=null;busy=false;followActor();renderLicense();
    $('loading').style.display='none';$('map-id').textContent=`${map.stem} · ${map.cols} × ${map.rows} 原始格`;
    $('kind').textContent=map.category==='guild_hall'?'冒險聯盟公會大廳':map.category==='guild_room'?'個人公會房間・探索預覽':map.category==='scheduled_event_relic'?'活動遺跡・探索展示':map.family|| (map.description?'野外地圖・原始怪物說明':'城鎮／入口地圖');
    $('wild').textContent=map.description||'本圖未在地圖說明列野怪。';
    $('fidelity').textContent='已接入原始阻擋格、物件位置、入口與 TAG 落點。'+(map.category==='scheduled_event_relic'?'活動場景僅供探索，未執行週期開放、佔點、勝負或獎勵。':map.category==='challenge_dungeon'?'挑戰樓層供探索，Boss、資格與獎勵尚未還原。':'')+(map.portals.some(p=>p.conditionNote)?'任務分歧暫採一般探索路線。':'');
    $('counts').textContent=`步行出口 ${map.portals.length} 個 · 條件機關 ${map.conditionalPortals.length} 個 · NPC通行 ${ROUTE_DATA.passages.filter(p=>p.from===map.id).length} 個 · 封閉入口 ${map.blockedPortals.length} 個 · 生成器 ${map.generators.length} 個`;
    $('mini-image').src=map.overview;$('mini-image').alt=map.name+'全景';$('probe-panel').hidden=true;
    mapCoordinatesChanged();
    if(!corridor.ids.includes(id))corridor=corridors.find(r=>r.ids.includes(id))||corridor;
    renderRoute();updateExits();updateTravel();
    say(via?`從${via}傳送抵達${map.name}，採目的地原生 TAG ${arrival.tagId} 落點。`:`檢視 ${map.name}。點地面尋路；點障礙會選附近可達落點，鏡頭固定跟隨角色。`);
    refresh();
    loadMapFallbackImages(map,ticket);
  }catch(error){
    if(ticket!==token)return;
    busy=true;
    const message=document.createElement('p'),retry=document.createElement('button');
    message.textContent=error.message;retry.type='button';retry.textContent='重試載入';
    retry.addEventListener('click',()=>void visit(id,arrival,via));message.append(retry);
    $('loading').replaceChildren(message);say(error.message);
  }
}
function markerURL(def){return def.file.startsWith('starter_research/')?def.file:'starter_research/monster_markers/'+def.file}
function mapMarkerSequences(m){
  const sequences=new Set(m.generators.map(g=>g.sequence));
  for(const group of ROUTE_DATA.motionSpec?.maps?.[m.id]?.monsterGroups||[])sequences.add(group.sequence);
  return sequences;
}
function loadMapFallbackImages(m,ticket){
  const request=(sequence,src,images)=>{
    if(!src||images.has(sequence))return;
    image(src).then(im=>{if(ticket===token)images.set(sequence,im)}).catch(()=>{});
  };
  for(const sequence of mapMarkerSequences(m)){
    const def=markerDefs.get(sequence);
    if(def)request(sequence,markerURL(def),markerImages);
  }
  for(const sequence of new Set(m.npcs.map(n=>n.sequence)))request(sequence,npcDefs.get(sequence)?.image,npcImages);
}
function refresh(){
  refreshResourceHud();
  skillStatus.refresh();
  refreshAttackInspector();
  if(typeof refreshCombatStatistics==='function')refreshCombatStatistics();
  refreshSkillDemo();
  refreshPracticePanel();
  if(typeof monsterBookState!=='undefined'&&monsterBookState.nodes.dialog?.open)refreshMonsterBook();
  refreshSkillHotbar();
  refreshNativeInventoryUI();nativeInterfaceRefresh();
  $('arena-return').hidden=!inTestArena();
  refreshMapCoordinates();
  const dot=$('mini-dot'),left=actor.x/map.width*100+'%',top=actor.y/map.height*100+'%';
  if(dot.style.left!==left)dot.style.left=left;
  if(dot.style.top!==top)dot.style.top=top;
  Object.assign(canvas.dataset,{actorX:actor.x,actorY:actor.y,cameraX:camera.x,cameraY:camera.y,zoom,pathLength:path.length,mapId:map.id});
}
function requestWalk(point,quiet=false){
  if(busy||crossOutBodyLocked())return false;
  cancelNpcInteraction();
  cancelStrawAttack();
  cancelPlayerAction();
  const x=Math.floor(point.x/map.cellSize),y=Math.floor(point.y/map.cellSize);
  const result=AgoGrid.plan(map,actor,point);
  if(!result){blockedFlash={x,y,time:.7};say(path.length?'這裡附近沒有合適落點，繼續原本的行走路徑。':'這裡附近沒有角色可抵達的落點。');return false}
  if(result.snapped&&path.length&&Math.floor(result.target.x/map.cellSize)===Math.floor(actor.x/map.cellSize)&&Math.floor(result.target.y/map.cellSize)===Math.floor(actor.y/map.cellSize)){say('目前已是這個點擊位置附近的可達處，繼續原本路徑。');return false}
  path=result.path;walkGoal=result.target;hasMoved=true;
  if(!quiet)say(result.snapped?'已改走最接近點擊位置、角色能抵達的落點。':`已找到沿原始可走格的路徑，共 ${path.length} 個路點。`);
  return true;
}
function goRoute(direction){
  if(busy||corridor.sequential===false)return;
  const i=corridor.ids.indexOf(map.id),target=byId.get(corridor.ids[i+direction]);if(i<0||!target)return;
  const p=portalTo(target.id);if(!p){const gate=map.conditionalPortals.find(g=>g.choices.some(c=>c.to===target.id&&!c.disabled));if(gate){walkToBlocked(gate);return}const service=ROUTE_DATA.passages.find(p=>p.from===map.id&&p.to===target.id);if(service){showPassage(service);return}if(ROUTE_DATA.boats.some(p=>p.from===map.id&&p.to===target.id)){showBoat(target.id);return}say('沒有核對到這段主線的原生入口。');return}
  walkToPortal(p);
}
function walkToPortal(p){
  if(busy)return;
  if(!AgoGrid.sameComponent(map,actor,p.approach)){say('這個出口位於另一側可走區，請先經其他出口繞行。');return}
  // Explicitly walking back to the entrance is allowed; passive arrival is not.
  arrivalBlocked.delete(p.event);
  if(requestWalk(p.approach,true))say(`正在步行前往${byId.get(p.to).name}。走入放大的入口範圍後換圖。`);
}
function worldPoint(event){const r=canvas.getBoundingClientRect();return AgoCoordinates.screenToWorld(map,{x:event.clientX-r.left,y:event.clientY-r.top},camera,zoom)}
function probe(point){
  const mob=motionMonsterAt(point);
  if(mob&&explorerFlag('spawn')){if(isTestCombatTarget(mob)&&startStrawAttack(mob))return true;const gen=map.generators.find(g=>g.object_index===mob.object_index);$('probe-panel').hidden=false;$('probe-panel').textContent=(gen?.name||mob.name||'魔物')+(mob.practice?'・已倒下，可按敵方重置。':'・游走預覽。原始生成TAG '+mob.tag+'；尚未開放戰鬥、追擊或重生。');return true}
  const gen=map.generators.find(g=>Math.hypot(point.x-g.x,point.y-g.y)<45);
  if(gen&&explorerFlag('spawn')){$('probe-panel').hidden=false;$('probe-panel').textContent=`生成器：${gen.name||gen.definition?.Name||gen.sequence}；生成控制座標 ${coordinateLabel(gen)}。`+(hasLiveGenerator(gen)?'此群已按原始數量及TAG建立游走預覽，控制位置並不是整群出生點。':'代表圖仍是配置參考；重生與範圍規則尚未執行。');return true}
  return false;
}
function enterPortal(p){
  if(p.disabled){showBlocked(p);return}
  const to=byId.get(p.to);if(!to)return;
  const source=map.name,point=nearestArrival(to,p.tag);
  visit(p.to,{...point,tagId:p.tag},source);
}
function canStep(point,previous){
  return AgoGrid.clearSegment(map,previous,point);
}
function checkPortals(){
  for(const p of map.portals)if(Math.hypot(actor.x-p.x,actor.y-p.y)>p.triggerRadius+8)arrivalBlocked.delete(p.event);
  if(!hasMoved||gateCooldown>0||(typeof pendingNpc!=='undefined'&&pendingNpc))return;
  // Enlarged gates may overlap the route to another exit. An explicit exit
  // goal keeps its own gate; ordinary ground/key movement still uses contact.
  const intended=walkGoal?map.portals.filter(p=>Math.hypot(walkGoal.x-p.approach.x,walkGoal.y-p.approach.y)<1):[];
  const nearby=map.portals.filter(p=>(!intended.length||intended.includes(p))&&!arrivalBlocked.has(p.event)&&Math.hypot(actor.x-p.x,actor.y-p.y)<=p.triggerRadius);
  nearby.sort((a,b)=>Math.hypot(actor.x-a.x,actor.y-a.y)-Math.hypot(actor.x-b.x,actor.y-b.y));
  if(nearby.length)enterPortal(nearby[0]);
}
function move(dt){
  let dx=0,dy=0;for(const k of keys){if(k==='a'||k==='arrowleft')dx--;if(k==='d'||k==='arrowright')dx++;if(k==='w'||k==='arrowup')dy--;if(k==='s'||k==='arrowdown')dy++}
  walking=false;
  if(dx||dy){cancelNpcInteraction();cancelStrawAttack();path=[];walkGoal=null;const length=Math.hypot(dx,dy),next={x:actor.x+dx/length*speed*dt,y:actor.y+dy/length*speed*dt};if(canStep(next,actor)){actor=next;walking=true;hasMoved=true}if(dx)facing=dx<0?-1:1}
  else if(path.length){let budget=speed*dt;while(path.length&&budget>0){const p=path[0],x=p.x-actor.x,y=p.y-actor.y,d=Math.hypot(x,y);if(d<.01){path.shift();continue}const amount=Math.min(d,budget),next={x:actor.x+x/d*amount,y:actor.y+y/d*amount};if(!canStep(next,actor)){path=[];say('路徑碰到不可通行格，已停止。');break}actor=next;walking=true;hasMoved=true;if(Math.abs(x)>.1)facing=x<0?-1:1;budget-=amount;if(amount>=d-.001)path.shift()}}
  if(walking)anim+=dt;else anim=0;
  gateCooldown=Math.max(0,gateCooldown-dt);
  checkPortals();
}
function parallaxRects(m,view){
  const groups=new Map(),layers=m.parallaxLayers||[];
  layers.forEach((layer,index)=>{const key=layer.misc_attrib+':'+layer.native_depth;if(!groups.has(key))groups.set(key,[]);groups.get(key).push({...layer,index})});
  const result=[];
  for(const entries of [...groups.values()].sort((a,b)=>a[0].native_depth-b[0].native_depth)){
    const x=Math.min(...entries.map(l=>l.left)),y=Math.min(...entries.map(l=>l.top));
    const width=Math.max(...entries.map(l=>l.left+l.width))-x,height=Math.max(...entries.map(l=>l.top+l.height))-y;
    const ratio=1-entries[0].misc_attrib/100;
    // Native camera ratios are preserved. Responsive coverage is a local
    // display policy: fit the whole original layer group, never invent tiles.
    const span=Math.max(0,m.width-view.width/view.zoom)*view.zoom*Math.abs(ratio);
    const scale=Math.max(view.zoom,(view.width+span)/width,view.height/height);
    const pan=Math.max(0,view.camera.x)*view.zoom*ratio;
    const offset=ratio<0?-span:0;
    for(const layer of entries)result.push({index:layer.index,x:(layer.left-x)*scale-pan+offset,
      y:(layer.top-y)*scale,width:layer.width*scale,height:layer.height*scale});
  }
  return result;
}
function drawParallax(){
  for(const rect of parallaxRects(map,{width:cw,height:ch,zoom,camera})){
    const im=assets.parallax?.[rect.index];if(im)ctx.drawImage(im,rect.x,rect.y,rect.width,rect.height);
  }
}
function mapEffectFrame(effect,time){
  let tick=((time*effect.ticksPerSecond)%effect.totalTicks+effect.totalTicks)%effect.totalTicks;
  for(const frame of effect.frames){if(tick<frame.holdTicks)return frame;tick-=frame.holdTicks}
  return effect.frames[0];
}
function drawMapEffects(){
  for(const [i,effect] of (map.animatedEffects||[]).entries()){
    const im=assets.effects?.[i];if(!im||!visible(effect))continue;
    const f=mapEffectFrame(effect,effectTime);
    ctx.save();ctx.globalCompositeOperation=effect.blend;
    ctx.drawImage(im,f.sx,f.sy,f.width,f.height,effect.left,effect.top,f.width,f.height);ctx.restore();
  }
}
function visible(o){return o.left+o.width>=camera.x&&o.top+o.height>=camera.y&&o.left<=camera.x+cw/zoom&&o.top<=camera.y+ch/zoom}
function text(value,x,y,color='#e9f5ef'){ctx.font='12px "Microsoft JhengHei",sans-serif';ctx.textAlign='center';ctx.strokeStyle='#11232ddc';ctx.lineWidth=3/Math.max(.5,zoom);ctx.fillStyle=color;ctx.strokeText(value,x,y);ctx.fillText(value,x,y)}
function drawActor(){
  if(skillScenes.drawBody()){
    const labelHeight=skillDemoState.active?.scene?.s.effect===232?210:140;
    if(zoom>.3)text(localCharacterName,actor.x,actor.y-labelHeight,'#fff1c7');
    return;
  }
  drawWeaponTrails();
  const pose=playerPose(),definition=pose?.definition||hero,a=pose?.action||hero.actions.find(a=>a.action===(walking?'run':'wait'));
  const f=pose?.frame??(walking?Math.floor(anim/.11)%a.frame_count:0),[w,h]=pose?.canvas||definition.canvas,[px,py]=pose?.pivot||definition.pivot;
  ctx.fillStyle='#12232f44';ctx.beginPath();ctx.ellipse(actor.x,actor.y,22,7,0,0,Math.PI*2);ctx.fill();
  ctx.save();ctx.translate(actor.x,actor.y);ctx.scale(-facing,1);ctx.drawImage(pose?.image||assets.hero,f*w,a.row*h,w,h,-px,-py,w,h);drawHeldWeapon(pose?.weapon);ctx.restore();if(zoom>.3)text(localCharacterName,actor.x,actor.y-py-12,'#fff1c7');
}
function drawGenerator(g){
  const def=markerDefs.get(g.sequence),im=markerImages.get(g.sequence);
  if(g.previewMode==='marker_only'){ctx.strokeStyle='#e6c68b';ctx.lineWidth=2/zoom;ctx.beginPath();ctx.ellipse(g.x,g.y,14,7,0,0,Math.PI*2);ctx.stroke();if(zoom>.45)text(g.displayLabel||((g.name||def?.name||'怪物')+'・配置參考'),g.x,g.y-17,'#e6c68b');return}
  if(g.role==='monster'){
    const pose=drawMotionPose('monsters',g.sequence,g.x,g.y,motionClock+(g.object_index%13)/13);
    if(pose){if(zoom>.45)text(g.displayLabel||(def?.name+'・配置參考'),g.x,pose.top-8,'#ffd7b2');return}
  }
  if(def&&im){ctx.globalAlpha=.85;ctx.drawImage(im,g.x-def.origin_x,g.y-def.origin_y);ctx.globalAlpha=1;if(zoom>.45)text(g.displayLabel||(def.name+'・配置參考'),g.x,g.y-def.origin_y-8,'#ffd7b2')}
  else {ctx.fillStyle='#e9a173';ctx.beginPath();ctx.arc(g.x,g.y,7,0,Math.PI*2);ctx.fill()}
}
function npcAt(point){
  return map.npcs.find(n=>{const d=npcDefs.get(n.sequence),p=npcMotionPosition(n);return Math.hypot(point.x-p.x,point.y-p.y)<42||(d&&point.x>=p.x-d.origin_x&&point.x<=p.x-d.origin_x+d.width&&point.y>=p.y-d.origin_y&&point.y<=p.y-d.origin_y+d.height)})
}
function drawNpc(npc){
  const def=npcDefs.get(npc.sequence);if(!def)return;
  const state=npcMotionState(npc),p=state||npc;
  const pose=drawMotionPose('npcs',npc.sequence,p.x,p.y,state?.clock??(motionClock+(npc.object_index%17)/17),!!state?.walking,state?.hasMoved?state.facing:0);
  if(!pose){
    const im=npcImages.get(npc.sequence);if(!im)return;
    ctx.drawImage(im,p.x-def.origin_x,p.y-def.origin_y);
  }
  text(npc.displayName||def.name,p.x,(pose?.top??(p.y-def.origin_y))-9,'#d0e6ff');
}
function drawWorldMarkers(){
  for(const p of map.portals){
    ctx.fillStyle='#89e4df10';ctx.strokeStyle='#9df6ed88';ctx.lineWidth=1.5/zoom;ctx.beginPath();ctx.arc(p.x,p.y,p.triggerRadius,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.strokeStyle='#b5fff2';ctx.lineWidth=2/zoom;ctx.beginPath();ctx.ellipse(p.x,p.y,24,12,0,0,Math.PI*2);ctx.stroke();
    if(zoom>.3)text('→ '+byId.get(p.to).name,p.x,p.y+34,'#b5fff2');
  }
  for(const p of map.blockedPortals){
    const eventRelic=p.style==='event_relic';ctx.strokeStyle=eventRelic?'#c89bffaa':'#da9a8a88';ctx.fillStyle=eventRelic?'#c89bff18':'#cc6a5610';ctx.lineWidth=1.5/zoom;ctx.setLineDash([7/zoom,6/zoom]);
    ctx.beginPath();ctx.arc(p.x,p.y,p.triggerRadius,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.setLineDash([]);
    ctx.strokeStyle=eventRelic?'#c89bff':'#e8ac97';ctx.beginPath();ctx.moveTo(p.x-9,p.y-9);ctx.lineTo(p.x+9,p.y+9);ctx.moveTo(p.x+9,p.y-9);ctx.lineTo(p.x-9,p.y+9);ctx.stroke();
    text(p.style==='event_relic'?p.name+' · 未開放':'禁止通行 · '+p.name,p.x,p.y+32,p.style==='event_relic'?'#c89bff':'#efc0ad');
  }
  for(const p of map.conditionalPortals){
    ctx.strokeStyle='#ecc889aa';ctx.fillStyle='#ecc88915';ctx.lineWidth=1.5/zoom;ctx.setLineDash([5/zoom,5/zoom]);
    ctx.beginPath();ctx.arc(p.x,p.y,p.triggerRadius,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.setLineDash([]);
    ctx.beginPath();ctx.ellipse(p.x,p.y,25,12,0,0,Math.PI*2);ctx.stroke();text('任務／副本入口',p.x,p.y+33,'#ecc889');
  }
  for(const npc of map.npcs){
    const position=npcMotionPosition(npc);
    const color=npc.role==='guard'||npc.guardNpc?'#e8ac97':npc.role==='boat'?'#a5f4dc':'#abd7ff';
    ctx.strokeStyle=color;ctx.fillStyle=color+'18';ctx.lineWidth=2/zoom;
    ctx.beginPath();ctx.ellipse(position.x,position.y,31,15,0,0,Math.PI*2);ctx.fill();ctx.stroke();
    text(npc.role==='boat'?'交談・搭船':npc.role==='passage'?(npc.guardNpc?'交談・帶路':'交談・通行'):'交談',position.x,position.y+29,color);
  }
  for(const p of map.guildPortals||[]){
    ctx.strokeStyle='#c5c2ffbb';ctx.fillStyle='#b8b0ff18';ctx.lineWidth=1.5/zoom;
    ctx.beginPath();ctx.arc(p.x,p.y,p.triggerRadius,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.beginPath();ctx.ellipse(p.x,p.y,25,12,0,0,Math.PI*2);ctx.stroke();
    text('個人公會・入口',p.x,p.y+33,'#d1c9ff');
  }
}
function render(){
  ctx.fillStyle='#101d25';ctx.fillRect(0,0,cw,ch);if(busy||!assets)return;
  followActor();
  drawParallax();
  ctx.save();ctx.scale(zoom,zoom);ctx.translate(-camera.x,-camera.y);
  const sx=Math.max(0,camera.x),sy=Math.max(0,camera.y),sw=Math.min(map.width-sx,cw/zoom),sh=Math.min(map.height-sy,ch/zoom);
  if(sw>0&&sh>0)ctx.drawImage(assets.bg,sx,sy,sw,sh,sx,sy,sw,sh);
  if(explorerFlag('grid')){gridMask??=maskFor(map);ctx.drawImage(gridMask,0,0,map.width,map.height)}
  drawCoordinateGrid();
  if(path.length){ctx.beginPath();ctx.moveTo(actor.x,actor.y);for(const p of path)ctx.lineTo(p.x,p.y);ctx.strokeStyle='#fff5a9bb';ctx.lineWidth=2/zoom;ctx.stroke()}
  if(walkGoal){ctx.strokeStyle='#ffe5a4';ctx.lineWidth=2/zoom;ctx.beginPath();ctx.ellipse(walkGoal.x,walkGoal.y,9,4.5,0,0,Math.PI*2);ctx.stroke()}
  if(blockedFlash){ctx.strokeStyle='#ff8f9d';ctx.lineWidth=3/zoom;ctx.strokeRect(blockedFlash.x*32,blockedFlash.y*32,32,32)}
  skillScenes.draw(true);
  const entities=[];
  for(const [i,o] of map.objects.entries())if(visible(o))entities.push({y:o.sortY,draw:()=>ctx.drawImage(assets.objects[i],o.left,o.top)});
  if(explorerFlag('spawn')){for(const gen of map.generators)if(!hasLiveGenerator(gen))entities.push({y:gen.y,draw:()=>drawGenerator(gen)});
    for(const monster of motionWorld?.monsters||[])entities.push({y:monster.y,draw:()=>drawLiveMonster(monster)})}
  for(const npc of map.npcs)entities.push({y:npcMotionPosition(npc).y,draw:()=>drawNpc(npc)});
  entities.push({y:actor.y,draw:drawActor});entities.sort((a,b)=>a.y-b.y);for(const e of entities)e.draw();
  drawMapEffects();
  drawCombatVisuals();
  drawCommittedSkillFields();
  drawProfessionCasts();
  skillScenes.draw(false);
  drawMotionRanges();
  drawStrawExercise();
  drawAttackFlights();
  drawWorldMarkers();
  drawTargetLock();
  drawCoordinateMark();
  ctx.restore();
  if(practiceState.feedback?.left>0){
    const feedback=practiceState.feedback;
    const point=AgoCoordinates.worldToScreen(map,actor,camera,zoom);
    ctx.save();ctx.font='bold 14px "Microsoft JhengHei",sans-serif';ctx.textAlign='center';
    const w=ctx.measureText?.(feedback.message)?.width||90;
    const x=Math.min(cw-w/2-12,Math.max(w/2+12,point.x)),y=Math.max(20,point.y-143);
    ctx.globalAlpha=Math.min(1,feedback.left*5);
    ctx.fillStyle='#18120ee3';ctx.fillRect(x-w/2-9,y-17,w+18,25);
    ctx.fillStyle='#ffdf99';ctx.fillText(feedback.message,x,y+1);ctx.restore();
  }
}
function npcUiOpen(){return $('npc-dialog').open||$('boat-dialog').open||$('passage-dialog').open||$('guild-room-dialog').open}
function tick(time){
  const elapsedSeconds=lastTime?Math.max(0,(time-lastTime)/1000):0;
  const dt=Math.min(elapsedSeconds,.08);lastTime=time;
  noteAnimationFrame(time,dt);
  if(typeof stepCombatStatistics==='function')stepCombatStatistics(elapsedSeconds);
  if(!busy)effectTime+=dt;
  if(!busy)stepActorMotion(dt);
  if(!busy)stepResourceRecovery(elapsedSeconds);
  if(!busy&&!$('gate-dialog').open&&!npcUiOpen()&&!$('equipment-dialog').open&&(!$('license-dialog').open||$('license-dialog').dataset.nativeNonmodal==='true')&&!($('player-actions-dialog')?.open)&&!$('arena-dialog').open){
    if(!playerIsSwinging()&&!playerActionState.key)move(dt);else walking=false;
    if(!busy)stepDemoSkill(dt,elapsedSeconds);if(!busy)stepPlayerAction(dt);if(!busy)stepStrawAttack(dt);if(!busy)stepCombatVisuals(dt);if(!busy)stepPracticeEnemy(dt);if(!busy)checkNpcInteraction();
    if(!busy&&!pendingNpc&&!npcUiOpen())checkBlockedPortals();
    if(!busy&&!pendingNpc&&!npcUiOpen()&&!$('gate-dialog').open)checkConditionalPortals();
    if(!busy&&!pendingNpc&&!npcUiOpen()&&!$('gate-dialog').open)checkGuildPortals();
    if(blockedFlash){blockedFlash.time-=dt;if(blockedFlash.time<=0)blockedFlash=null}
  }else if(!busy)skillStatus.step(elapsedSeconds);
  render();if(time-hudTime>100){refresh();hudTime=time}requestAnimationFrame(tick);
}
setupQuickMap();
$('boat-travel').addEventListener('click',()=>showBoat());$('boat-confirm').addEventListener('click',()=>takeBoat());$('boat-route').addEventListener('change',boatNotice);
$('close-boat').addEventListener('click',()=>{cancelNpcInteraction();canvas.focus({preventScroll:true})});
$('passage-confirm').addEventListener('click',takePassage);
$('passage-route').addEventListener('change',()=>{const p=ROUTE_DATA.passages[Number($('passage-route').value)];if(p&&npcReady('passage-dialog')&&npcMatchesService(conversationNpc.npc,p)){pendingPassage=p;passageNotice();}});
$('close-passage').addEventListener('click',()=>{cancelNpcInteraction();canvas.focus({preventScroll:true})});
$('npc-close').addEventListener('click',()=>{cancelNpcInteraction();canvas.focus({preventScroll:true})});
for(const id of ['npc-dialog','boat-dialog','passage-dialog','guild-room-dialog'])$(id).addEventListener('cancel',cancelNpcInteraction);
$('guild-room-confirm').addEventListener('click',()=>takeGuildRoom($('guild-room-select').value));
$('close-guild-room').addEventListener('click',()=>{cancelNpcInteraction();canvas.focus({preventScroll:true})});
$('close-gate').addEventListener('click',()=>{$('gate-dialog').close();canvas.focus({preventScroll:true})});
setupArenaItems();
setupEquipment();
setupCharacterLicense();
setupResourceHud();
setupLocalProfileNames();
setupPlayerActions();
setupTestArena();
setupMapCoordinates();
setupAttackArt();
setupAttackInspector();
if(typeof setupCombatStatistics==='function')setupCombatStatistics();
setupCombatVisuals();
setupSkillDemo();
setupMonsterPractice();
setupMonsterBook();
setupProfessionPanel();
setupSkillHotbar();
skillStatus.setup();
setupNativeInventoryUI();setupNativeInterface();
if(document.baseURI)void skillScenes.load();
$('equipment-close').addEventListener('click',()=>{$('equipment-dialog').close();canvas.focus({preventScroll:true})});
$('fit').addEventListener('click',showOverview);$('close-overview').addEventListener('click',()=>{$('overview-dialog').close()});
canvas.addEventListener('pointerdown',event=>{if(busy||event.button!==0)return;event.preventDefault();canvas.focus({preventScroll:true});const p=worldPoint(event);if(event.shiftKey){markWorldCoordinate(p);return}if(handlePreparedProfessionPoint(p))return;const exitCore=map.portals.find(g=>((p.x-g.x)/40)**2+((p.y-g.y)/28)**2<=1);if(exitCore){walkToPortal(exitCore);return}const npc=npcAt(p);if(npc){interactNpc(npc);return}const blocked=[...map.blockedPortals,...map.conditionalPortals,...(map.guildPortals||[])].find(g=>Math.hypot(p.x-g.x,p.y-g.y)<=g.triggerRadius);if(blocked){walkToBlocked(blocked);return}const gate=map.portals.find(g=>Math.hypot(p.x-g.x,p.y-g.y)<=g.triggerRadius);if(gate)walkToPortal(gate);else if(!probe(p))requestWalk(p)});
canvas.addEventListener('pointermove',event=>{if(!busy)refreshCoordinateHover(event)});
canvas.addEventListener('pointerleave',()=>{coordinateState.hover=null;coordinateState.pointer=null;canvas.style.cursor='crosshair';$('hover').textContent='游標座標 —'});
canvas.addEventListener('wheel',event=>event.preventDefault(),{passive:false});
function handleWorldKeydown(event){
  // Dismissing a native panel must also work from its text field or while a
  // route is active; it must not fall through to opening another system box.
  if(!event.defaultPrevented&&String(event.key).toLowerCase()==='escape'&&!skillHotbarModalOpen()&&handleNativeInterfaceKey(event))return;
  if(event.defaultPrevented||skillHotbarEditingTarget(event.target)||skillHotbarModalOpen())return;
  if(handleSkillHotkey(event))return;
  if(handleNativeInterfaceKey(event))return;
  if(busy||event.altKey||event.ctrlKey||event.metaKey)return;
  const k=String(event.key||'').toLowerCase(),moving=['w','a','s','d','arrowleft','arrowright','arrowup','arrowdown'].includes(k);
  if(crossOutBodyLocked()&&(moving||k==='escape')){event.preventDefault();return}
  if(moving){cancelStrawAttack();cancelPlayerAction();keys.add(k);event.preventDefault()}
  else if(k==='escape'){cancelStrawAttack();cancelPlayerAction();cancelNpcInteraction();path=[];walkGoal=null;keys.clear();event.preventDefault();say('已取消施放並停止行走與攻擊。')}
}
window.addEventListener('keydown',handleWorldKeydown);
window.addEventListener('keyup',event=>keys.delete(event.key.toLowerCase()));for(const receiver of [canvas,window])receiver.addEventListener('blur',()=>keys.clear());
$('mini').addEventListener('pointerdown',event=>{if(busy||event.button!==0)return;const p=minimapWorldPoint(event);if(!p)return;event.preventDefault();if(event.shiftKey)markWorldCoordinate(p);else requestWalk(p)});$('mini').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();followActor()}});
new ResizeObserver(resize).observe(canvas);resize();requestAnimationFrame(tick);visit(map.id);

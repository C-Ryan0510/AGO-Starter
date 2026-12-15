// One map catalogue for the shared world. Filters never move the character.
const quickMapState={mode:'main',filter:'all',query:'',page:0,pageSize:12};
const quickMapTownIds=new Set(ROUTE_DATA.towns.flatMap(t=>t.areas||[t.id]));
const quickMapAlternateIds=new Set(ROUTE_DATA.maps.filter(m=>m.category==='scheduled_event_relic').map(m=>m.id).concat([615,5121]));
const quickMapFilters=[['all','全部'],['town','城鎮'],['field','野外'],['dungeon','迷宮'],['guild','公會']];
function quickMapGroup(m){
  if(quickMapTownIds.has(m.id))return 'town';
  if(['guild_hall','guild_room'].includes(m.category))return 'guild';
  if(['world','outdoor_island'].includes(m.category))return 'field';
  return 'dungeon';
}
function quickMapRows(){
  const q=quickMapState.query.trim().toLocaleLowerCase();
  return maps.filter(m=>(quickMapState.mode==='alternate')===quickMapAlternateIds.has(m.id))
    .filter(m=>quickMapState.filter==='all'||quickMapGroup(m)===quickMapState.filter)
    .filter(m=>!q||(m.name+' '+m.id+' '+m.stem+' '+(m.family||'')).toLocaleLowerCase().includes(q))
    .sort((a,b)=>a.id-b.id);
}
function renderQuickMaps(){
  const list=$('quick-map-list');if(!list)return;
  const rows=quickMapRows(),pages=Math.max(1,Math.ceil(rows.length/quickMapState.pageSize));
  quickMapState.page=Math.max(0,Math.min(quickMapState.page,pages-1));list.replaceChildren();
  const alternate=quickMapState.mode==='alternate';
  for(const m of rows.slice(quickMapState.page*quickMapState.pageSize,(quickMapState.page+1)*quickMapState.pageSize)){
    const button=document.createElement('button'),name=document.createElement('strong'),note=document.createElement('small');
    name.textContent=m.name;note.textContent='No.'+m.id+' · '+(alternate?'其他版本・暫存':m.contentStatus||quickMapFilters.find(f=>f[0]===quickMapGroup(m))?.[1]||'地圖');
    button.append(name,note);button.dataset.mapId=String(m.id);button.setAttribute('aria-current',String(m.id===map.id));
    button.disabled=busy||alternate;button.title=alternate?'此版本獨立保留，暫不列入快速旅行。':'快速前往 '+m.name;
    if(!alternate)button.addEventListener('click',()=>void visit(m.id));list.append(button);
  }
  if(!rows.length){const empty=document.createElement('p');empty.className='quick-note';empty.textContent='沒有符合的地圖。';list.append(empty)}
  $('quick-map-main').setAttribute('aria-selected',String(!alternate));$('quick-map-alternate').setAttribute('aria-selected',String(alternate));
  $('quick-map-summary').textContent=alternate?'活動遺跡與同名另一版本分開保存，之後再使用。':rows.length+' 張地圖 · 搜尋與分類不會移動角色';
  $('quick-map-page').textContent=(quickMapState.page+1)+' / '+pages;
  $('quick-map-prev').disabled=quickMapState.page===0;$('quick-map-next').disabled=quickMapState.page+1>=pages;
  for(const button of $('quick-map-filters').children)button.setAttribute('aria-pressed',String(button.dataset.filter===quickMapState.filter));
}
function renderTownTravel(){
  const block=$('town-buttons');if(!block)return;block.replaceChildren();
  for(const town of ROUTE_DATA.towns){const button=document.createElement('button');button.textContent=town.name;button.dataset.townId=String(town.id);
    button.disabled=busy||town.id===map.id;button.setAttribute('aria-current',String(town.id===map.id));
    button.addEventListener('click',()=>void travelTown(town.id));block.append(button)}
}
function setupQuickMap(){
  for(const [key,label]of quickMapFilters){const button=document.createElement('button');button.textContent=label;button.dataset.filter=key;
    button.addEventListener('click',()=>{quickMapState.filter=key;quickMapState.page=0;renderQuickMaps()});$('quick-map-filters').append(button)}
  $('quick-map-search').addEventListener('input',()=>{quickMapState.query=$('quick-map-search').value;quickMapState.page=0;renderQuickMaps()});
  for(const [id,mode]of [['quick-map-main','main'],['quick-map-alternate','alternate']])$(id).addEventListener('click',()=>{quickMapState.mode=mode;quickMapState.page=0;renderQuickMaps()});
  $('quick-map-prev').addEventListener('click',()=>{quickMapState.page--;renderQuickMaps()});$('quick-map-next').addEventListener('click',()=>{quickMapState.page++;renderQuickMaps()});
  renderQuickMaps();renderTownTravel();
}

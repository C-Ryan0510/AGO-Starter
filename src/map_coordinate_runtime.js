// One local marker per map. Marking never teleports or snaps the actor.
const coordinateState={ready:false,marks:new Map(),hover:null,pointer:null};
function coordinateLabel(point,m=map){return AgoCoordinates.format(AgoCoordinates.fromWorld(m,point))}
function currentCoordinateMark(){return coordinateState.marks.get(map.id)||null}
function setCoordinateMark(coordinate){
  if(busy)return false;
  const world=AgoCoordinates.toWorld(map,coordinate);
  if(!world){say('座標超出本圖範圍，請輸入整數 X、Y。');return false}
  const mark={mapId:map.id,coordinate:{x:coordinate.x,y:coordinate.y},world};
  coordinateState.marks.set(map.id,mark);
  if($('coordinate-x'))$('coordinate-x').value=String(coordinate.x);if($('coordinate-y'))$('coordinate-y').value=String(coordinate.y);
  refreshCoordinateMark();say('已標記 '+map.name+' '+AgoCoordinates.format(coordinate)+'。');return true;
}
function markCoordinateFromInputs(){
  const x=$('coordinate-x').value.trim(),y=$('coordinate-y').value.trim();
  if(!/^\d+$/.test(x)||!/^\d+$/.test(y)){say('請輸入整數 X、Y。');return false}
  return setCoordinateMark({x:Number(x),y:Number(y)});
}
function markWorldCoordinate(point){const c=AgoCoordinates.fromWorld(map,point);return c?setCoordinateMark(c):false}
function walkToCoordinateMark(){
  const mark=currentCoordinateMark();if(busy||!mark||mark.mapId!==map.id)return false;
  if(!requestWalk(mark.world,true))return false;
  const landing=coordinateLabel(walkGoal),requested=AgoCoordinates.format(mark.coordinate);
  say(landing===requested?'正在步行前往 '+requested+'。':'標記 '+requested+'，前往附近可達落點 '+landing+'。');return true;
}
function clearCoordinateMark(){
  if(busy)return false;
  coordinateState.marks.delete(map.id);refreshCoordinateMark();say('已清除本圖標記。');return true;
}
function refreshCoordinateMark(){
  if(!coordinateState.ready)return;
  const mark=currentCoordinateMark();if($('coordinate-walk'))$('coordinate-walk').disabled=busy||!mark;if($('coordinate-clear'))$('coordinate-clear').disabled=busy||!mark;
  if($('coordinate-pin-status'))$('coordinate-pin-status').textContent=mark?'標記 '+AgoCoordinates.format(mark.coordinate):'本圖尚無標記';
  const dot=$('mini-coordinate-pin');dot.hidden=!mark;
  if(mark){dot.style.left=mark.world.x/map.width*100+'%';dot.style.top=mark.world.y/map.height*100+'%';dot.title='標記 '+AgoCoordinates.format(mark.coordinate)}
}
function mapCoordinatesChanged(){
  if(!coordinateState.ready)return;
  const d=AgoCoordinates.describe(map),c=currentCoordinateMark()?.coordinate||AgoCoordinates.fromWorld(map,actor);
  coordinateState.hover=null;coordinateState.pointer=null;
  for(const [key,max]of [['x',d.maxX],['y',d.maxY]]){const input=$('coordinate-'+key);if(input){input.min='0';input.max=String(max);input.step='1';input.value=c?String(c[key]):'';}}
  if($('coordinate-bounds'))$('coordinate-bounds').textContent='X 0–'+d.maxX+' · Y 0–'+d.maxY+' · 左下原點';
  $('hover').textContent='游標座標 —';refreshCoordinateMark();
}
function refreshMapCoordinates(){
  if(!coordinateState.ready)return;
  const coordinate=AgoCoordinates.fromWorld(map,actor),label=AgoCoordinates.format(coordinate);
  $('location').textContent=map.stem+' · 角色 '+label;
  $('mini-position').textContent=label;
  Object.assign(canvas.dataset,{mapCoordinateX:coordinate?String(coordinate.x):'',mapCoordinateY:coordinate?String(coordinate.y):'',coordinateOrigin:'bottom-left'});
  refreshCoordinateHover();
  refreshCoordinateMark();
}
function refreshCoordinateHover(event){
  if(event)coordinateState.pointer={clientX:event.clientX,clientY:event.clientY};
  if(busy||!coordinateState.pointer)return;
  const p=worldPoint(coordinateState.pointer),coordinate=AgoCoordinates.fromWorld(map,p),x=Math.floor(p.x/map.cellSize),y=Math.floor(p.y/map.cellSize);
  const ok=AgoGrid.allowed(map,x,y),entrance=[...map.portals,...map.blockedPortals,...map.conditionalPortals,...(map.guildPortals||[])].find(g=>Math.hypot(p.x-g.x,p.y-g.y)<=g.triggerRadius);
  const npc=npcAt(p),mob=explorerFlag('spawn')?motionMonsterAt(p):null;
  coordinateState.hover=coordinate;
  const detail=npc?(npc.displayName||'NPC')+' '+coordinateLabel(npcMotionPosition(npc))+'・交談':mob?((map.generators.find(g=>g.object_index===mob.object_index)?.name||'魔物')+' '+coordinateLabel(mob)+(mob.monsterId===189?'・點選試打':'・游走預覽，尚無戰鬥')):entrance?'入口：'+(entrance.name||byId.get(entrance.to)?.name||'通行')+' '+coordinateLabel(entrance):coordinate?(ok?'可走':'將尋找附近可達落點'):'地圖外';
  canvas.style.cursor=npc?'pointer':attackHoverCursor(mob)||'crosshair';$('hover').textContent='游標 '+AgoCoordinates.format(coordinate)+' · '+detail;
}
function minimapWorldPoint(event){
  const rect=$('mini-image').getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
  if(rect.width<=0||rect.height<=0||x<0||y<0||x>=rect.width||y>=rect.height)return null;
  return {x:x/rect.width*map.width,y:y/rect.height*map.height};
}
function drawCoordinateGrid(){
  if(!explorerFlag('coordinate-grid'))return;
  const s=map.cellSize,left=Math.max(0,camera.x),right=Math.min(map.width,camera.x+cw/zoom),top=Math.max(0,camera.y),bottom=Math.min(map.height,camera.y+ch/zoom);
  if(right<=left||bottom<=top)return;
  ctx.save();ctx.lineWidth=1/zoom;ctx.strokeStyle='#b8e6e52c';ctx.beginPath();
  for(let x=Math.ceil(left/s)*s;x<=right;x+=s){ctx.moveTo(x,top);ctx.lineTo(x,bottom)}
  for(let y=Math.ceil(top/s)*s;y<=bottom;y+=s){ctx.moveTo(left,y);ctx.lineTo(right,y)}ctx.stroke();
  const step=zoom*s>=65?1:zoom*s>=30?2:5;
  for(let x=Math.floor(left/s);x<Math.ceil(right/s);x++)if(x%step===0)text('X'+x,(x+.5)*s,top+15/zoom,'#c8f3e8');
  for(let row=Math.floor(top/s);row<Math.ceil(bottom/s);row++){
    const y=map.rows-1-row;if(y%step===0)text('Y'+y,left+23/zoom,(row+.5)*s,'#c8f3e8');
  }
  ctx.restore();
}
function drawCoordinateMark(){
  const mark=currentCoordinateMark();if(!mark)return;
  const bounds=AgoCoordinates.cellBounds(map,mark.coordinate),p=mark.world;
  ctx.save();ctx.fillStyle='#f2b95a33';ctx.strokeStyle='#ffce7e';ctx.lineWidth=2/zoom;
  ctx.fillRect(bounds.left,bounds.top,bounds.width,bounds.height);ctx.strokeRect(bounds.left,bounds.top,bounds.width,bounds.height);
  ctx.beginPath();ctx.moveTo(p.x-9/zoom,p.y);ctx.lineTo(p.x+9/zoom,p.y);ctx.moveTo(p.x,p.y-9/zoom);ctx.lineTo(p.x,p.y+9/zoom);ctx.stroke();
  text('標記 '+AgoCoordinates.format(mark.coordinate),p.x,p.y-18/zoom,'#ffe0a3');ctx.restore();
}
function setupMapCoordinates(){
  coordinateState.ready=true;
  $('coordinate-mark')?.addEventListener('click',markCoordinateFromInputs);
  $('coordinate-walk')?.addEventListener('click',walkToCoordinateMark);
  $('coordinate-clear')?.addEventListener('click',clearCoordinateMark);
  for(const id of ['coordinate-x','coordinate-y'])$(id)?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();markCoordinateFromInputs()}});
}

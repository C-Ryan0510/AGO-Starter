// WINDOW1061 source art; MP/SP is one magic pool, OCP is the third pool.
const resourceHud={ready:false,variant:null,bars:new Map(),fields:new Map()};
function hudRect(node,rect){
  const [x,y,width,height]=Array.isArray(rect)?rect:[rect.x,rect.y,rect.width,rect.height];
  Object.assign(node.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'});
}
function buildResourceHud(variant){
  const layout=ROUTE_DATA.resourceHud.variants[variant],panel=$('resource-hud');
  resourceHud.variant=variant;resourceHud.bars.clear();resourceHud.fields.clear();panel.replaceChildren();
  panel.style.width=layout.width+'px';panel.style.height=layout.height+'px';panel.dataset.variant=variant;
  const frame=document.createElement('img');frame.src=layout.frame.image;frame.alt='原版HP、魔力SP及OCP狀態框';frame.className='resource-hud-frame';panel.append(frame);
  for(const bar of layout.bars){
    const clip=document.createElement('div');clip.className='resource-hud-clip';hudRect(clip,bar);
    const fill=document.createElement('img');fill.src=bar.image;fill.alt='';fill.style.width=bar.width+'px';fill.style.height=bar.height+'px';clip.append(fill);
    const value=document.createElement('span');value.className='resource-hud-value';hudRect(value,bar.text);
    value.style.lineHeight=bar.text.height+'px';value.style.fontSize=variant==='small'?'9px':'11px';value.setAttribute('role','progressbar');
    value.setAttribute('aria-label',{hp:'HP血量',sp:'魔力，MP與SP為同一資源',ocp:'OCP氣力'}[bar.key]);
    panel.append(clip,value);resourceHud.bars.set(bar.key,{clip,value,bar});
  }
  for(const key of ['name','level','jobLevel']){
    const def=layout.fields[key];if(!def)continue;
    const node=document.createElement('span');node.className='resource-hud-field';hudRect(node,def.rect);
    node.style.lineHeight=def.rect[3]+'px';if(key!=='name')node.style.textAlign='right';
    panel.append(node);resourceHud.fields.set(key,node);
  }
  const legend=$('movement-legend');legend.style.top=(layout.height+18)+'px';
  const effects=$('active-buffs');if(effects)effects.style.top=(layout.height+12)+'px';
}
function refreshResourceHud(){
  if(!resourceHud.ready)return;
  for(const [key,{clip,value,bar}]of resourceHud.bars){
    const resource=characterResources[key],known=Number.isFinite(resource.max)&&Number.isFinite(resource.current);
    const ratio=known&&resource.max>0?Math.min(1,Math.max(0,resource.current/resource.max)):0;
    clip.style.width=(bar.width*ratio)+'px';value.textContent=known?resource.current+' / '+resource.max:'— / —';
    value.setAttribute('aria-valuemin','0');
    if(known){value.setAttribute('aria-valuemax',String(resource.max));value.setAttribute('aria-valuenow',String(resource.current));value.setAttribute('aria-valuetext',value.textContent)}
    else{value.removeAttribute('aria-valuemax');value.removeAttribute('aria-valuenow');value.setAttribute('aria-valuetext','HP公式待確認');}
    value.title=known?({hp:'血量',sp:'魔力（MP／SP）',ocp:'氣力（OCP）'}[key])+' '+value.textContent:'HP最大值公式尚未確認';
  }
  const job=licenseState.jobs.find(j=>j.id===licenseState.currentJob);
  resourceHud.fields.get('name').textContent=localCharacterName.replace('（測試角色）','').replace('（本機試裝）','');
  resourceHud.fields.get('level').textContent=licenseState.level;resourceHud.fields.get('jobLevel').textContent=job?.level??'—';
  refreshResourceRecovery();
}
function setupResourceHud(){
  if(!ROUTE_DATA.resourceHud)return;
  const resize=()=>{const variant=(window.innerHeight||900)<720?'small':'normal';
    if(resourceHud.variant!==variant)buildResourceHud(variant);refreshResourceHud();};
  resourceHud.ready=true;resize();window.addEventListener('resize',resize);
}

// Original LogWnd controls, child references and bitmap states. Generic panels
// expose recovered layout; online services are never simulated by fake results.
const nativeInterfaceData=ROUTE_DATA.nativeInterface||{};
const nativeInterfaceState={ready:false,windows:new Map(),z:60,drag:null,nodes:{},chat:[],channel:'一般頻道',indexPage:0,indexQuery:'',lastMap:null};
function nativeUiElement(tag,className,text){const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=String(text);return n}
function nativeUiRecord(id){return nativeInterfaceData.windowsById?.[String(id)]||null}
function nativeUiArt(id,state='normal'){const icon=nativeInterfaceData.icons?.[String(id)];return icon?.states?.[state]||icon?.states?.normal||null}
function nativeUiFamily(id){return (nativeInterfaceData.families||[]).find(row=>Number(row.rootWindowId)===Number(id))||null}
function nativeUiFamilyAlias(pattern,fallback){return (nativeInterfaceData.families||[]).find(row=>(row.aliases||[]).some(value=>pattern.test(value)))?.rootWindowId||fallback}
function nativeUiDimensions(id){
  const record=nativeUiRecord(id),family=nativeUiFamily(id),initial=[Math.max(0,family?.width||record?.range?.[2]||0),Math.max(0,family?.height||record?.range?.[3]||0)];
  if(initial[0]>1&&initial[1]>1)return initial;let width=initial[0],height=initial[1];
  function scan(key,x,y,seen){const row=nativeUiRecord(key);if(!row||seen.has(String(key)))return;seen=new Set(seen);seen.add(String(key));const art=nativeUiArt(row.iconId),r=row.range||[0,0,0,0];const left=x+r[0],top=y+r[1];width=Math.max(width,left+Math.max(r[2],art?.width||0));height=Math.max(height,top+Math.max(r[3],art?.height||0));for(const child of row.childIds||[])scan(child,left,top,seen)}
  for(const child of record?.childIds||[])scan(child,0,0,new Set([String(id)]));return [Math.max(1,width),Math.max(1,height)];
}
function nativeUiText(value){return String(value||'').replace(/\\n/g,'\n').replace(/\/c#[0-9a-f]{6}|\/c\*/gi,'')}
function nativeUiVisible(record){return record.styles?.includes('wsVisible')||String(record.attributes?.style||'').includes('wsVisible')}
function nativeUiSetImage(image,id,state){const art=nativeUiArt(id,state);if(art?.image){image.src=art.image;return true}return false}
function nativeUiNotice(message){if(typeof say==='function')say(message)}
function nativeUiDismissCommand(name,control){return /^(OnSysChange(?:Cancel|OK)(?:Ex|_X)?)$/.test(name)||/close|cancel|quitwnd|destroy/i.test(name)||(!name&&/^(關閉|取消|離開)$/.test(control.title||''))}
function nativeUiClose(id){const instance=nativeInterfaceState.windows.get(String(id));if(!instance)return false;instance.node.hidden=true;return true}
function closeNativeInterfaceWindows(){for(const instance of nativeInterfaceState.windows.values())if(!instance.persistent)instance.node.hidden=true;if(nativeInterfaceState.nodes.index)nativeInterfaceState.nodes.index.hidden=true;nativeInterfaceState.drag=null}
function nativeUiTop(){return [...nativeInterfaceState.windows.values()].filter(row=>!row.node.hidden&&!row.persistent).sort((a,b)=>Number(b.node.style.zIndex)-Number(a.node.style.zIndex))[0]||null}
function nativeUiCloseTop(){
  const index=nativeInterfaceState.nodes.index;if(index&&!index.hidden){index.hidden=true;return true}
  if(typeof nativeInventoryUiState!=='undefined'&&(nativeInventoryUiState.catalogOpen||nativeInventoryUiState.bagOpen||nativeInventoryUiState.equipmentOpen)){closeNativeInventoryUI();return true}
  const top=nativeUiTop();return top?nativeUiClose(top.id):false;
}
function nativeUiCommand(name,control,instance){
  // Lua CreateWnd references describe possible layouts, not button semantics.
  // In particular, system Cancel handlers also create save-confirmation boxes.
  // Only explicitly connected local actions may open another window.
  if(name==='OnCommandSeasonPass')return false;
  if(/^(PopChangeCharWnd|PopQuitWnd)$/.test(name)){nativeUiNotice('本機試玩沒有登入帳號可切換；可從冒險執照切換本機職業。');return false}
  if(nativeUiDismissCommand(name,control))return nativeUiClose(instance.id);
  const native={OnCommandSkill:()=>openCharacterLicense(),OnCommandEquip:()=>openNativeEquipment(),OnCommandItem:()=>openNativeBag(),
    OnCommandEmotion:()=>openNativeInterfaceWindow(3001),OnOpenSaleInterface:()=>openNativeInterfaceWindow(nativeUiFamilyAlias(/^WND_SALE$/,1261)),
    OnCommandGuild:()=>openNativeInterfaceWindow(572),OnCommandQuest:()=>openNativeInterfaceWindow(1411),OnCommandFriend:()=>openNativeInterfaceWindow(2301),
    OnCommandMall:()=>openNativeInterfaceWindow(4100),OnCommandSystem:()=>openNativeInterfaceWindow(12002),OnCommandMap:()=>showOverview(),
    OnCommandChatroom:()=>openNativeInterfaceWindow(nativeUiFamilyAlias(/^WND_CHATROOM$/,2901)),OnCreateGroupInviteWnd:()=>openNativeInterfaceWindow(6000),
    OnCommandMail:()=>openNativeInterfaceWindow(nativeUiFamilyAlias(/^WND_MAIL$/,2701)),OnCommandGroup:()=>openNativeInterfaceWindow(1201),
    OnCommandPetInfo:()=>openNativeInterfaceWindow(4789),OnCommandSetKey:()=>nativeUiNotice('技能快捷鍵固定為1～0。'),
    OnSetupFilter:()=>openNativeInterfaceWindow(1109),OnSwitchChannelSize:()=>{const node=nativeInterfaceState.nodes.chatLog;if(node)node.hidden=!node.hidden},
    OnGetSubsetList:()=>nativeUiNotice('本機探索沒有連線分流。')};
  if(native[name])return native[name]();
  if(name==='Setting_ChangePage'||name==='Setting_ChangePageEx'){
    const selected=Number(control.attributes?.appdata),pages=instance.id===12002?[12011,12031,12081]:[722,723];
    if(pages.includes(selected))for(const id of pages){const page=instance.controls.get(String(id));if(page)page.hidden=id!==selected}
    return true;
  }
  if(name==='OnChangeSpeech'){nativeInterfaceState.channel=control.attributes.tooltext?.split('(')[0]||'一般頻道';const channel=nativeInterfaceState.nodes.chatChannel;if(channel)channel.value=nativeInterfaceState.channel;return true}
  if(/CreateSystemWndEx|SystemShow|SetDisplay/i.test(name))return openNativeInterfaceWindow(712);
  const styles=control.styles||[];
  if(styles.includes('bsCheck')||styles.includes('bsRadio')){const node=instance.controls.get(String(control.id));if(node){const checked=node.getAttribute?.('aria-pressed')!=='true';node.setAttribute('aria-pressed',String(checked));return true}}
  nativeUiNotice((control.title||control.attributes.tooltext||'此功能')+'：原版介面已保留；所需的'+(/friend|tell|mail|trade|guild|group|net|sale|mall/i.test(name)?'線上服務':'遊戲規則')+'尚未接入。');return false;
}
function nativeUiPuzzle(record,node){
  const parts=record.nineSlice?.parts||{},range=record.range||[0,0,1,1],w=range[2],h=range[3];if(!Object.keys(parts).length)return;
  const imageAt=index=>nativeUiArt(parts['puzzle'+index]??parts[index]??parts[String(index)]);
  const tl=imageAt(1),tr=imageAt(3),bl=imageAt(7),br=imageAt(9),left=tl?.width||bl?.width||0,right=tr?.width||br?.width||0,top=tl?.height||tr?.height||0,bottom=bl?.height||br?.height||0;
  const xs=[0,left,w-right],ys=[0,top,h-bottom],ws=[left,Math.max(0,w-left-right),right],hs=[top,Math.max(0,h-top-bottom),bottom];
  for(let i=1;i<=9;i++){const art=imageAt(i);if(!art?.image)continue;const x=(i-1)%3,y=Math.floor((i-1)/3),im=nativeUiElement('img','native-ui-art');im.src=art.image;Object.assign(im.style,{left:xs[x]+'px',top:ys[y]+'px',width:ws[x]+'px',height:hs[y]+'px'});node.append(im)}
}
function nativeUiBuildControl(id,parent,instance,seen=new Set(),root=false){
  const record=nativeUiRecord(id);if(!record||seen.has(String(id)))return null;seen=new Set(seen);seen.add(String(id));
  const a=record.attributes||{},range=record.range||[0,0,1,1],button=record.class?.includes('BUTTON'),edit=record.class?.includes('EDIT');
  const node=nativeUiElement(edit?'input':button?'button':'div','native-ui-control');node.dataset.nativeWindow=String(id);
  Object.assign(node.style,{left:(root?0:range[0])+'px',top:(root?0:range[1])+'px',width:Math.max(1,range[2])+'px',height:Math.max(1,range[3])+'px'});
  node.style.zIndex=button||edit?'3':record.iconId&&range[2]>80&&range[3]>40?'0':'1';
  // A popup's visible flag describes its opened state; it is not a startup
  // instruction. The season-pass event is retained only in the source pack.
  if(!root&&(!nativeUiVisible(record)||record.styles?.includes('wsPopup')||Number(id)===29036))node.hidden=true;
  instance.controls.set(String(id),node);
  if(button){node.type='button';node.title=a.tooltext||record.title||nativeUiMenuLabel(id)||'原生按鈕';node.setAttribute('aria-label',node.title);node.addEventListener('click',event=>{event.stopPropagation?.();nativeUiCommand(record.events?.OnCommand||'',record,instance)});}
  // Minimap FRAME269 already contains these three complete button pictures.
  const bakedMapButton=instance.id===1181&&[1186,1185,1090].includes(Number(id));
  const art=nativeUiArt(record.iconId);if(art?.image&&!bakedMapButton){const im=nativeUiElement('img','native-ui-art');im.src=art.image;im.alt='';Object.assign(im.style,{left:'0px',top:'0px',width:art.width+'px',height:art.height+'px'});node.append(im);
    if(button)for(const [event,state]of [['pointerenter','focus'],['pointerleave','normal'],['pointerdown','down'],['pointerup','focus']])node.addEventListener(event,()=>nativeUiSetImage(im,record.iconId,state));
  }
  nativeUiPuzzle(record,node);
  const rawText=nativeUiText(record.title),text=/^(?:9{2,}|(?:999[^a-z]*)+)$/i.test(rawText)?'':rawText;
  const color=nativeInterfaceData.colors?.[String(a.fcolor)]?.normal,cssColor=color?'rgb('+color+')':null;
  const center=record.styles?.some(style=>/HCenter/.test(style));
  if(edit){node.value=text;node.maxLength=Number(a.limit)||200;node.style.color=cssColor||'#fff';node.style.textAlign=center?'center':'left';node.setAttribute('aria-label',a.tooltext||text||'原版文字輸入');
    if(record.events?.OnEditInput==='OnChatInput')node.addEventListener('keydown',event=>{event.stopPropagation?.();if(event.key==='Enter'){event.preventDefault();const value=node.value.trim();if(value){nativeSystemLine(localCharacterName+'：'+value,true);node.value=''}}});
  }else if(text){const label=nativeUiElement('span','native-ui-label',text),position=String(a.tpos||'0,0').split(',').map(Number),multiline=/MSTATIC|MEDIT/.test(record.class||'');Object.assign(label.style,{left:(position[0]||0)+'px',top:(position[1]||0)+'px',color:cssColor||'#f7e7bd',textAlign:center?'center':'left',width:range[2]>1?Math.max(1,range[2]-(position[0]||0))+'px':'max-content',whiteSpace:multiline?'pre-wrap':'pre'});node.nativeLabel=label;node.append(label)}
  for(const child of record.childIds||[])nativeUiBuildControl(child,node,instance,seen);
  parent.append(node);return node;
}
function nativeUiMenuLabel(id){return ({1012:'狀態／冒險執照',1013:'裝備',1014:'道具',1015:'表情',1016:'開店',1017:'公會',1021:'任務',1018:'好友',1019:'商城',1020:'系統'})[Number(id)]||''}
function nativeUiInstance(id,{persistent=false}={}){
  const key=String(id);if(nativeInterfaceState.windows.has(key))return nativeInterfaceState.windows.get(key);
  const definition=nativeUiRecord(id);if(!definition)return null;const family=nativeUiFamily(id),range=definition.range||[0,0,1,1];
  const holder=nativeUiElement('section','native-ui-window');holder.dataset.nativeRoot=key;holder.hidden=true;holder.setAttribute('aria-label',family?.title||definition.title||'原版視窗 '+id);
  const [width,height]=nativeUiDimensions(id);Object.assign(holder.style,{width:width+'px',height:height+'px'});
  const instance={id:Number(id),node:holder,controls:new Map(),persistent};nativeUiBuildControl(id,holder,instance,new Set(),true);
  if(instance.id===12002||instance.id===712)for(const key of instance.id===12002?['12031','12081']:['723']){const page=instance.controls.get(key);if(page)page.hidden=true}
  if(!persistent){
    const hasClose=[...instance.controls.keys()].some(key=>{const row=nativeUiRecord(key);return row.class?.includes('BUTTON')&&nativeUiDismissCommand(row.events?.OnCommand||'',row)});
    // Some atlas entries are tooltips or server prompts with no native X.
    // Always give these previews an independent local dismissal control.
    if(!hasClose){const close=nativeUiElement('button','native-ui-dismiss','×');close.type='button';close.setAttribute('aria-label','關閉介面預覽');close.title='關閉介面預覽';close.addEventListener('click',event=>{event.stopPropagation?.();nativeUiClose(instance.id)});holder.append(close);instance.dismiss=close;}
  }
  holder.addEventListener('pointerdown',event=>{holder.style.zIndex=String(++nativeInterfaceState.z);if(persistent||event.button!==0||skillHotbarEditingTarget(event.target)||String(event.target?.tagName||'').toLowerCase()==='button')return;
    const rect=holder.getBoundingClientRect();if(event.clientY-rect.top>25)return;nativeInterfaceState.drag={instance,x:event.clientX,y:event.clientY,left:parseFloat(holder.style.left)||0,top:parseFloat(holder.style.top)||0};event.preventDefault();});
  nativeInterfaceState.nodes.layer.append(holder);nativeInterfaceState.windows.set(key,instance);return instance;
}
function openNativeInterfaceWindow(id){
  if(busy||crossOutBodyLocked())return false;
  if(Number(id)===28001)return false;
  if(Number(id)===1301)return openNativeBag();if(Number(id)===1351)return openNativeEquipment();if(Number(id)===9000)return openCharacterLicense();
  const instance=nativeUiInstance(id);if(!instance){nativeUiNotice('這個原版視窗尚未找到完整的定義。');return false}
  if(instance.persistent){instance.node.hidden=false;return true}
  if(!instance.node.hidden){instance.node.hidden=true;return true}
  const stage=nativeInterfaceState.nodes.layer.getBoundingClientRect(),record=nativeUiRecord(id),range=record.range||[0,0,1,1],[w,h]=nativeUiDimensions(id);
  const x=Math.max(4,Math.min(range[0]||Math.round((stage.width-w)/2),stage.width-w-4)),y=Math.max(4,Math.min(range[1]||40,stage.height-h-4));
  Object.assign(instance.node.style,{left:x+'px',top:y+'px',zIndex:String(++nativeInterfaceState.z)});instance.node.hidden=false;return true;
}
function nativeSystemLine(message,local=false){
  const state=nativeInterfaceState;if(!message)return;state.chat.push({message:String(message),local});if(state.chat.length>60)state.chat.shift();
  const log=state.nodes.chatLog;if(log){log.textContent=state.chat.slice(-8).map(row=>row.message).join('\n');log.scrollTop=log.scrollHeight}
}
function nativeInterfaceRefresh(){
  const state=nativeInterfaceState;if(!state.ready)return;
  const mini=state.nodes.minimap;
  if(mini){
    const title=mini.controls.get('1182')?.nativeLabel,position=mini.controls.get('1183')?.nativeLabel;
    const label=coordinateLabel(actor);
    if(title&&title.textContent!==map.name)title.textContent=map.name;
    if(position&&position.textContent!==label)position.textContent=label;
  }
  if(state.nodes.mapImage&&state.lastMap!==map.id){state.nodes.mapImage.src=map.overview;state.lastMap=map.id}
  if(state.nodes.mapDot&&(state.dotMap!==map.id||state.dotX!==actor.x||state.dotY!==actor.y)){
    state.nodes.mapDot.style.left=(actor.x/map.width*100)+'%';state.nodes.mapDot.style.top=(actor.y/map.height*100)+'%';
    state.dotMap=map.id;state.dotX=actor.x;state.dotY=actor.y;
  }
}
function nativeUiIndexRows(){const q=nativeInterfaceState.indexQuery.toLocaleLowerCase();return (nativeInterfaceData.families||[]).filter(row=>!q||[row.title,row.id,...(row.aliases||[]),...(row.scriptNames||[])].join(' ').toLocaleLowerCase().includes(q))}
function renderNativeUiIndex(){
  const s=nativeInterfaceState,n=s.nodes,rows=nativeUiIndexRows(),pages=Math.max(1,Math.ceil(rows.length/24));s.indexPage=Math.max(0,Math.min(s.indexPage,pages-1));n.indexList.replaceChildren();
  for(const row of rows.slice(s.indexPage*24,(s.indexPage+1)*24)){const b=nativeUiElement('button','',row.title+' · '+row.id);b.type='button';b.addEventListener('click',()=>{closeNativeInterfaceWindows();openNativeInterfaceWindow(row.rootWindowId)});n.indexList.append(b)}
  n.indexCount.textContent=(s.indexPage+1)+' / '+pages+' · '+rows.length+' 組原版介面';n.indexPrev.disabled=s.indexPage===0;n.indexNext.disabled=s.indexPage>=pages-1;
}
function openNativeInterfaceIndex(){closeNativeInterfaceWindows();const n=nativeInterfaceState.nodes;n.index.hidden=false;renderNativeUiIndex();return true}
function handleNativeInterfaceKey(event){
  if(!nativeInterfaceState.ready||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return false;
  const key=event.code||event.key;
  if(['F2','F3','F4'].includes(key)){
    event.preventDefault();if(event.repeat)return true;if(busy||crossOutBodyLocked())return true;
    if(key==='F2'){if($('license-dialog').open)$('license-dialog').close();else openCharacterLicense()}
    else{const kind=key==='F3'?'equipment':'bag',state=nativeInventoryUiState;if(state[kind+'Open']){state.nodes[kind].hidden=true;state[kind+'Open']=false}else if(kind==='bag')openNativeBag();else openNativeEquipment()}
    return true;
  }
  if(String(event.key).toLowerCase()==='escape'){
    if($('license-dialog').open){event.preventDefault();$('license-dialog').close();return true}
    if(nativeUiCloseTop()){event.preventDefault();return true}
    if(!crossOutBodyLocked()&&!skillDemoState.active&&professionCastState.preparedId===null&&!professionCastState.nextSlide&&!professionCastState.loading&&!playerActionState.key&&!keys.size&&!path.length){event.preventDefault();openNativeInterfaceWindow(12002);return true}
  }
  return false;
}
function setupNativeInterface(){
  const s=nativeInterfaceState;if(s.ready||!nativeInterfaceData.windowsById||!$('native-interface-layer'))return;
  s.nodes.layer=$('native-interface-layer');const style=nativeUiElement('style');style.textContent=`
#native-interface-layer{position:absolute;inset:0;z-index:8;pointer-events:none}.native-ui-window{position:absolute;pointer-events:auto;font:12px "Microsoft JhengHei",sans-serif;color:#fff;user-select:none}.native-ui-window[hidden],.native-ui-control[hidden]{display:none!important}.native-ui-control{position:absolute;box-sizing:content-box;overflow:visible;margin:0;padding:0;border:0;border-radius:0;background:transparent;color:inherit;font:inherit}.native-ui-control[type=button]{cursor:pointer}.native-ui-control[type=button]:hover{background:transparent}.native-ui-control input{background:transparent}.native-ui-control input:focus{outline:1px solid #c6b99c}.native-ui-art{position:absolute;pointer-events:none;image-rendering:pixelated;max-width:none}.native-ui-label{position:absolute;white-space:pre;line-height:14px;pointer-events:none}.native-ui-map-image{position:absolute;width:100%;height:100%;object-fit:fill}.native-ui-map-dot{position:absolute;width:4px;height:4px;border:1px solid #fff;background:#59f4db;border-radius:50%;transform:translate(-50%,-50%);pointer-events:none}.native-ui-chat-log{position:absolute;left:8px;top:7px;width:365px;height:72px;white-space:pre-line;overflow:auto;color:#f7f0de;font:11px/15px "Microsoft JhengHei",sans-serif;text-shadow:1px 1px #000;pointer-events:auto}.native-ui-index{position:fixed;right:24px;top:80px;width:420px;max-width:90vw;max-height:80vh;overflow:auto;padding:12px;background:#241e18f5;color:#f7e8c5;border:1px solid #97734b;z-index:160}.native-ui-index[hidden]{display:none}.native-ui-index input{width:100%;padding:7px;background:#f9efd7;color:#302316}.native-ui-index-list{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:9px 0}.native-ui-index button{font-size:11px;padding:5px}.native-ui-index-nav{display:flex;gap:8px;align-items:center;justify-content:space-between}
.native-interface-active .viewport>.toolbar{display:none}.native-interface-active #skill-hotbar{position:absolute;bottom:8px;left:8px;z-index:9;overflow:visible;margin:0;width:540px;max-width:calc(100% - 16px);background:none}.native-interface-active .skill-hotbar-head,.native-interface-active .skill-hotbar-status{display:none}.native-interface-active .skill-hotbar-row{margin:0}.native-interface-active #movement-legend{display:none}.native-interface-active .world-panel{position:relative}.native-interface-active .viewport{overflow:hidden;min-height:650px}.native-interface-active .world-panel>.info .mini{display:none}.native-interface-active .world-panel .status,.native-interface-active .world-panel>.message{font-size:11px}
.native-ui-dismiss{position:absolute;right:1px;top:1px;z-index:100;min-width:22px;height:22px;padding:0;border:1px solid #b99c70;border-radius:2px;background:#35291f;color:#fff;font:18px/20px sans-serif;cursor:pointer}
@media(max-width:1000px){.native-interface-active #skill-hotbar{transform:scale(.8);transform-origin:left bottom}.native-ui-window[data-native-root="1011"],.native-ui-window[data-native-root="1101"]{transform:scale(.8);transform-origin:right bottom}.native-ui-window[data-native-root="1181"]{transform:scale(.85);transform-origin:right top}}
`;document.body.append(style);document.body.classList?.add('native-interface-active');
  // HTMLElement classList is absent in the offline fixture; setAttribute also
  // makes the class explicit without affecting original native child styles.
  document.body.setAttribute('class',((document.body.getAttribute?.('class')||'')+' native-interface-active').trim());
  const dock=nativeUiInstance(1011,{persistent:true});if(dock){Object.assign(dock.node.style,{left:'auto',right:'8px',bottom:'6px',zIndex:'12'});dock.node.hidden=false;s.nodes.dock=dock;}
  const chat=nativeUiInstance(1101,{persistent:true});if(chat){Object.assign(chat.node.style,{left:'auto',right:'19px',bottom:'57px',height:'25px',zIndex:'11'});chat.node.hidden=false;s.nodes.chat=chat;
    const frame=chat.controls.get('1102');if(frame){const log=nativeUiElement('div','native-ui-chat-log');frame.append(log);s.nodes.chatLog=log;}s.nodes.chatChannel=chat.controls.get('1142');if(s.nodes.chatChannel)s.nodes.chatChannel.value=s.channel;
    for(const id of ['1104','1105','1106','1107'])if(chat.controls.get(id))chat.controls.get(id).hidden=true;
  }
  const mini=nativeUiInstance(1181,{persistent:true});if(mini){Object.assign(mini.node.style,{left:'auto',right:'8px',top:'8px',zIndex:'12'});mini.node.hidden=false;s.nodes.minimap=mini;
    const body=mini.controls.get('1184');if(body){const im=nativeUiElement('img','native-ui-map-image');im.draggable=false;const dot=nativeUiElement('i','native-ui-map-dot');body.append(im,dot);s.nodes.mapImage=im;s.nodes.mapDot=dot;body.addEventListener('pointerdown',event=>{event.preventDefault();event.stopPropagation?.();const r=body.getBoundingClientRect();requestWalk({x:(event.clientX-r.left)/r.width*map.width,y:(event.clientY-r.top)/r.height*map.height})})}
  }
  const index=nativeUiElement('section','native-ui-index');index.hidden=true;const heading=nativeUiElement('strong','','原版介面圖集'),close=nativeUiElement('button','','關閉');close.addEventListener('click',()=>{index.hidden=true});const query=nativeUiElement('input');query.type='search';query.placeholder='搜尋原版視窗、腳本或編號';query.addEventListener('input',()=>{s.indexQuery=query.value;s.indexPage=0;renderNativeUiIndex()});
  const list=nativeUiElement('div','native-ui-index-list'),nav=nativeUiElement('div','native-ui-index-nav'),prev=nativeUiElement('button','','上一頁'),count=nativeUiElement('span'),next=nativeUiElement('button','','下一頁');prev.addEventListener('click',()=>{s.indexPage--;renderNativeUiIndex()});next.addEventListener('click',()=>{s.indexPage++;renderNativeUiIndex()});nav.append(prev,count,next);index.append(heading,close,query,list,nav);document.body.append(index);Object.assign(s.nodes,{index,indexList:list,indexCount:count,indexPrev:prev,indexNext:next});$('native-interface-open')?.addEventListener('click',openNativeInterfaceIndex);
  window.addEventListener('pointermove',event=>{const d=s.drag;if(!d)return;const r=s.nodes.layer.getBoundingClientRect();d.instance.node.style.left=Math.max(0,Math.min(r.width-30,d.left+event.clientX-d.x))+'px';d.instance.node.style.top=Math.max(0,Math.min(r.height-25,d.top+event.clientY-d.y))+'px'});window.addEventListener('pointerup',()=>{s.drag=null});s.ready=true;nativeInterfaceRefresh();
}

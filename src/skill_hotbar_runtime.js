// One native ten-cell bar uses the fixed number keys 1 through 0;
// placing a skill here never grants a profession, a learned rank, or equipment.
const skillHotbarState={ready:false,pages:Array.from({length:14},()=>Array(10).fill(null)),rows:[0],
  bindings:[],pending:new Set(),message:'',nodes:{},slots:[],assigningId:null,drag:null};
const skillHotbarStorageKey='ago.skillHotbar.v1';
function skillHotbarDefaultBindings(){return Array.from({length:10},(_,index)=>({code:'Digit'+((index+1)%10),alt:false,shift:false}))}
function skillHotbarSkill(id){const rows=ROUTE_DATA.professionSkills?.skills||{};return Array.isArray(rows)?rows.find(row=>Number(row.id)===Number(id)):rows[String(id)]||null}
function skillHotbarBindable(skill){return !!skill&&!skill.passive&&skill.execution?.supported!==false}
function skillHotbarElement(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=String(text);return node}
function skillHotbarButton(text,handler,className=''){const node=skillHotbarElement('button',className,text);node.type='button';node.addEventListener('click',handler);return node}
function skillHotbarBindingLabel(binding){return binding?.code?.replace(/^Digit/,'')||''}
function skillHotbarSave(){
  try{localStorage.setItem(skillHotbarStorageKey,JSON.stringify({version:1,pages:skillHotbarState.pages,rows:skillHotbarState.rows}));return true}
  catch(_){return false} // Some file: origins deny storage. The current session still works.
}
function skillHotbarLoad(){
  const state=skillHotbarState;state.bindings=skillHotbarDefaultBindings();let saved;
  try{saved=JSON.parse(localStorage.getItem(skillHotbarStorageKey)||'null')}catch(_){return}
  if(!saved||saved.version!==1)return;
  if(Array.isArray(saved.pages))state.pages=Array.from({length:14},(_,page)=>Array.from({length:10},(_,cell)=>{
    const id=saved.pages[page]?.[cell],skill=skillHotbarSkill(id);
    // The optional scene pack enables Phantom Sword after storage is read.
    // Keep its slot, but still check availability on assignment and use.
    return skillHotbarBindable(skill)||(skill?.groupId===24&&!skill.passive)?Number(skill.id):null;
  }));
  // Migrate the first visible page, but never restore custom key bindings.
  const page=saved.rows?.[0];if(Number.isInteger(page)&&page>=0&&page<14)state.rows=[page];
}

function skillHotbarCell(index){if(!Number.isInteger(index)||index<0||index>=10)return null;return {row:0,cell:index,page:skillHotbarState.rows[0]}}
function skillHotbarSlotSkill(index){const cell=skillHotbarCell(index);return cell?skillHotbarSkill(skillHotbarState.pages[cell.page][cell.cell]):null}
function skillHotbarAccess(skill){
  if(!skillHotbarBindable(skill))return {ok:false,reason:skill?.passive?'被動技能無法施放。':'這個技能尚未提供施放。'};
  if(typeof professionSkillAccess!=='function')return {ok:false,reason:'職業技能控制器尚未準備完成。'};
  const result=professionSkillAccess(skill);return typeof result==='boolean'?{ok:result,reason:result?'':'目前職業或武器不符合。'}:result||{ok:false,reason:'目前無法施放。'};
}
function skillHotbarSetMessage(message,announce=false){skillHotbarState.message=String(message||'');if(skillHotbarState.nodes.status)skillHotbarState.nodes.status.textContent=skillHotbarState.message;if(announce&&typeof say==='function')say(skillHotbarState.message)}
function skillHotbarEditingTarget(target){
  for(let node=target;node;node=node.parentElement){const tag=String(node.tagName||node.tag||'').toLowerCase();if(['input','select','textarea'].includes(tag)||node.isContentEditable||node.contentEditable==='true')return true}
  return false;
}
function skillHotbarModalOpen(){
  if(skillHotbarState.nodes.assignDialog?.open)return true;
  if(typeof professionPanelState!=='undefined'&&professionPanelState.nodes?.dialog?.open&&professionPanelState.nodes.dialog.dataset?.nativeNonmodal!=='true')return true;
  try{const rows=document.querySelectorAll?Array.from(document.querySelectorAll('dialog[open]')):[document.querySelector?.('dialog[open]')].filter(Boolean);return rows.some(node=>node.open&&node.dataset?.nativeNonmodal!=='true')}catch(_){return false}
}
function skillHotbarBlocked(){return !!(typeof busy!=='undefined'&&busy)||!!(typeof crossOutBodyLocked==='function'&&crossOutBodyLocked())}
function skillHotbarChangePage(row,direction){
  if(row!==0||!direction)return false;
  const state=skillHotbarState;state.rows[0]=(state.rows[0]+(direction<0?-1:1)+14)%14;
  skillHotbarSave();refreshSkillHotbar();return true;
}
function assignSkillToHotbar(skillId,slotIndex){
  const state=skillHotbarState,skill=skillHotbarSkill(skillId);
  if(!skillHotbarBindable(skill)){skillHotbarSetMessage(skill?.passive?'被動技能不放入施放快捷列。':'此技能尚未提供施放。',true);return false}
  if(!state.ready&&!setupSkillHotbar())return false;
  if(slotIndex===undefined||slotIndex===null){
    const existing=Array.from({length:10},(_,index)=>index).find(index=>Number(skillHotbarSlotSkill(index)?.id)===Number(skill.id));
    if(existing!==undefined){skillHotbarSetMessage(skill.name+' 已在目前快捷列。');return true}
    slotIndex=Array.from({length:10},(_,index)=>index).find(index=>!skillHotbarSlotSkill(index));
    if(slotIndex===undefined){skillHotbarOpenAssignment(skill.id);return false}
  }
  const cell=skillHotbarCell(slotIndex);if(!cell){skillHotbarSetMessage('快捷格編號必須是 0–9。');return false}
  state.pages[cell.page][cell.cell]=Number(skill.id);skillHotbarSave();refreshSkillHotbar();
  skillHotbarSetMessage('已放入 '+skill.name+' · '+skillHotbarBindingLabel(state.bindings[slotIndex]));return true;
}
function removeSkillFromHotbar(index){
  const cell=skillHotbarCell(index),skill=skillHotbarSlotSkill(index);if(!cell||!skill)return false;
  skillHotbarState.pages[cell.page][cell.cell]=null;
  if(typeof professionCastState!=='undefined'&&professionCastState.preparedId===skill.id&&typeof cancelProfessionPreparation==='function')cancelProfessionPreparation();
  skillHotbarSave();refreshSkillHotbar();skillHotbarSetMessage('已從快捷列移除 '+skill.name+'。');return true;
}
function dropSkillOnHotbar(event,index){
  event.preventDefault();event.stopPropagation?.();const state=skillHotbarState;
  const id=Number(event.dataTransfer?.getData('application/x-ago-skill')||event.dataTransfer?.getData('text/ago-skill')||state.drag?.id);
  if(!skillHotbarBindable(skillHotbarSkill(id))||!assignSkillToHotbar(id,index))return false;
  const source=state.drag,target=skillHotbarCell(index);
  if(source&&(source.page!==target.page||source.cell!==target.cell))state.pages[source.page][source.cell]=null;
  if(source)source.accepted=true;skillHotbarSave();refreshSkillHotbar();return true;
}
function skillHotbarOpenAssignment(skillId){
  const state=skillHotbarState,n=state.nodes,skill=skillHotbarSkill(skillId);if(!skill||!n.assignDialog)return false;
  state.assigningId=Number(skill.id);n.assignTitle.textContent='選擇要替換的快捷格 · '+skill.name;n.assignChoices.replaceChildren();
  for(let index=0;index<10;index++){
    const current=skillHotbarSlotSkill(index),button=skillHotbarButton(String((index+1)%10)+' '+(current?.name||'空白'),()=>{
      if(assignSkillToHotbar(state.assigningId,index)){n.assignDialog.close();state.assigningId=null}
    });button.title='替換這格，不更動其他頁。';n.assignChoices.append(button);
  }
  skillHotbarSetMessage('目前快捷列已滿，請選擇要替換的格子。');n.assignDialog.showModal();return true;
}
async function activateHotbarSlot(index){
  const state=skillHotbarState,skill=skillHotbarSlotSkill(index);if(!skill)return false;
  if(skillHotbarModalOpen()){return false}
  if(skillHotbarBlocked()){skillHotbarSetMessage('目前動作尚未結束，暫時不能施放。',true);return false}
  if(state.pending.has(index))return false;
  const access=skillHotbarAccess(skill);if(!access.ok){skillHotbarSetMessage(access.reason||'目前職業或武器不符合。',true);return false}
  state.pending.add(index);refreshSkillHotbar();
  try{
    const mode=access.targetMode||skill.targetMode,friendly=['heal','buff'].includes(skill.execution?.kind);let accepted;
    if(mode==='SELF')accepted=typeof castProfessionSkill==='function'&&await castProfessionSkill(skill.id,null);
    else{
      const target=mode==='ENTITY'&&!friendly?((typeof selectedStraw==='function'?selectedStraw():null)||(typeof practiceEnemy==='function'?practiceEnemy():null)):null;
      if(target)accepted=typeof castProfessionSkill==='function'&&await castProfessionSkill(skill.id,target);
      else if(access.canPrepare===false){skillHotbarSetMessage(access.reason||'此技能目前沒有可用目標。',true);return false}
      else accepted=typeof prepareProfessionSkill==='function'&&await prepareProfessionSkill(skill.id);
    }
    if(accepted){skillHotbarSetMessage(skill.name+(mode==='SELF'?' 已施放。':'：已送出施放操作。'));if(typeof canvas!=='undefined')canvas.focus?.({preventScroll:true})}
    else skillHotbarSetMessage(access.reason||'未能施放；請確認目標、資源或技能後置時間。');
    return !!accepted;
  }catch(error){skillHotbarSetMessage('技能操作未完成：'+(error?.message||'請再試一次'),true);return false}
  finally{state.pending.delete(index);refreshSkillHotbar()}
}
function handleSkillHotkey(event){
  const state=skillHotbarState;
  if(!state.ready||event.defaultPrevented||skillHotbarEditingTarget(event.target)||skillHotbarModalOpen()||event.altKey||event.shiftKey||event.ctrlKey||event.metaKey)return false;
  const code=event.code||(/^[0-9]$/.test(event.key||'')?'Digit'+event.key:'');
  if(!/^Digit[0-9]$/.test(code))return false;
  const index=(Number(code.slice(5))+9)%10;event.preventDefault();if(event.repeat)return true;
  if(!skillHotbarSlotSkill(index)){skillHotbarSetMessage('這個快捷格還沒有技能。');return true}
  void activateHotbarSlot(index);return true;
}
function refreshSkillHotbar(){
  const state=skillHotbarState;if(!state.ready)return;
  const n=state.nodes,pageLabel='頁 '+(state.rows[0]+1)+'/14';
  if(n.pageLabels[0].textContent!==pageLabel)n.pageLabels[0].textContent=pageLabel;
  for(let index=0;index<10;index++){
    const slot=state.slots[index],skill=skillHotbarSlotSkill(index),binding=state.bindings[index],access=skill?skillHotbarAccess(skill):null;
    const keyLabel=skillHotbarBindingLabel(binding),icon=typeof skill?.icon==='string'?skill.icon:skill?.icon?.image;
    if(slot.key.textContent!==keyLabel)slot.key.textContent=keyLabel;
    const cd=skill?skillStatus.cooldownSeconds(skill):0;
    if(slot.seconds!==cd){
      slot.seconds=cd;slot.timer.hidden=!cd;slot.timer.textContent=cd?String(cd):'';
    }
    const signature=JSON.stringify([skill?.id,icon,skill?.rank,skill?.name]);
    if(signature!==slot.contentSignature){
      slot.contentSignature=signature;slot.content.replaceChildren();
      if(skill){
        if(icon){const img=skillHotbarElement('img');img.src=icon;img.alt='';img.draggable=false;slot.content.append(img)}
        else slot.content.append(skillHotbarElement('span','skill-hotbar-abbr',skill.name.replace(/LV\d+/i,'').slice(0,2)));
        const rank=skillHotbarElement('small','skill-hotbar-rank',skill.rank||'');slot.content.append(rank);
      }
    }
    const applied=!!skillStatus.get(skill?.groupId);
    const queueable=skill&&canQueueSlide(skill);
    const availability=JSON.stringify([skill?.id,access?.ok,access?.reason,keyLabel,state.pending.has(index),applied,queueable]);
    if(availability!==slot.availabilitySignature){
      slot.availabilitySignature=availability;
      slot.button.dataset.applied=String(applied);
      slot.button.dataset.skillId=skill?String(skill.id):'';slot.button.dataset.unavailable=String(!!skill&&!access?.ok);
      slot.button.disabled=state.pending.has(index);slot.button.setAttribute('aria-label',(skill?.name||'空白快捷格')+'，'+keyLabel);
      const ready=queueable?'可預選下一個落點':applied?'可重施，會再消耗資源並刷新時間':'可施放';
      slot.button.title=(skill?skill.name+' · '+(access?.ok?ready:access?.reason||'目前無法施放'):'空白快捷格')+'\n'+keyLabel+(skill?' · 右鍵或拖出移除':'');slot.button.draggable=!!skill;
    }
  }
  if(n.status.textContent!==state.message)n.status.textContent=state.message;
}
function setupSkillHotbar(){
  const state=skillHotbarState;if(state.ready)return true;const host=document.getElementById('skill-hotbar');if(!host)return false;
  skillHotbarLoad();
  const style=skillHotbarElement('style');style.textContent=`
#active-buffs{position:absolute;left:12px;z-index:8;display:flex;gap:4px;align-items:center;flex-wrap:wrap;max-width:min(278px,70%);pointer-events:none}
#active-buffs .effect-badge{position:relative;width:35px;height:35px;border-radius:4px;box-sizing:content-box;border:1px solid #f7d899;background:#161922;box-shadow:0 1px 3px #0009;pointer-events:auto;cursor:help}
.effect-badge img{width:35px;height:35px;display:block;image-rendering:pixelated;border-radius:3px}
.effect-badge b{position:absolute;bottom:0;right:0;background:#140f0dd9;padding:0 3px;border-radius:3px;font:700 11px/14px Arial;color:#fff4d2}
.effect-badge[data-inactive=true] img{filter:grayscale(1);opacity:.55}
.effect-badge .effect-detail{display:none;position:absolute;top:41px;left:0;width:min(226px,48vw);padding:9px 11px;border:1px solid #a5895a;border-radius:6px;background:#171310f5;box-shadow:0 3px 10px #0006;color:#fff1cd;white-space:pre-line;pointer-events:none;font:13px/1.6 "Microsoft JhengHei",sans-serif}
.effect-badge:is(:hover,:focus-visible){z-index:2;outline:2px solid #ffeabe}
.effect-badge:is(:hover,:focus-visible) .effect-detail{display:block}
#test-incoming{order:1;pointer-events:auto;padding:5px 8px;border:1px solid #d2ab6c;background:#2d211aed;border-radius:4px;font:700 12px/18px "Microsoft JhengHei",sans-serif;color:#ffe6a2}
#test-incoming:hover{background:#503925}
.skill-hotbar-timer:not([hidden]){position:absolute;inset:0;display:grid;place-items:center;pointer-events:none;background:#15131988;color:white;text-shadow:1px 1px 2px black;font:700 18px/1 Arial}
.skill-hotbar-cell[data-applied=true]::after{content:"";position:absolute;inset:0;border:2px solid #96efc3;pointer-events:none;border-radius:2px}
#skill-hotbar{max-width:100%;margin:10px 0;color:#e9eeee;font:13px/1.4 "Microsoft JhengHei",sans-serif;overflow-x:auto}
.skill-hotbar-head{display:flex;align-items:center;gap:12px;margin-bottom:6px}.skill-hotbar-head strong{font-size:14px}.skill-hotbar-head button{padding:5px 9px}
.skill-hotbar-row{display:flex;align-items:flex-end;gap:9px;margin:7px 0}.skill-hotbar-frame{width:427px;height:67px;flex:none;position:relative;background-size:427px 49px;background-repeat:no-repeat;background-position:left bottom;image-rendering:pixelated}
.skill-hotbar-cell{position:absolute;top:25px;width:35px;height:35px;padding:0;border:0;background:transparent;border-radius:3px;color:#f3e2b8;cursor:pointer}
.skill-hotbar-cell:hover,.skill-hotbar-cell:focus-visible{outline:2px solid #d3f5c0;outline-offset:1px}.skill-hotbar-cell[data-unavailable="true"] .skill-hotbar-content{filter:grayscale(1);opacity:.48}
.skill-hotbar-key{position:absolute;bottom:38px;left:50%;transform:translateX(-50%);font:10px/15px sans-serif;color:#f4e7bd;white-space:nowrap;pointer-events:none;text-shadow:0 1px 2px #000}
.skill-hotbar-content{width:35px;height:35px;position:relative;display:grid;place-items:center}.skill-hotbar-content img{max-width:35px;max-height:35px;object-fit:contain;image-rendering:pixelated;pointer-events:none}.skill-hotbar-abbr{font-size:12px;font-weight:bold}.skill-hotbar-rank{position:absolute;bottom:0;right:1px;color:white;text-shadow:0 1px 2px #000}
.skill-hotbar-pages{display:grid;grid-template-columns:24px 58px 24px;gap:3px;align-items:center;height:49px}.skill-hotbar-pages span{text-align:center;font-size:11px}.skill-hotbar-pages button{padding:2px;min-height:29px}.skill-hotbar-status{margin:5px 0;min-height:18px;color:#b8cdd0;font-size:12px}
.skill-hotbar-dialog{max-width:650px;width:min(650px,calc(100vw - 40px));padding:22px;background:#1b303b;color:#edf4f4;border:1px solid #567481;border-radius:12px}.skill-hotbar-dialog::backdrop{background:#061017aa}.skill-hotbar-dialog h3{margin:0 0 12px;font-size:17px}.skill-hotbar-dialog p{margin:10px 0}.skill-hotbar-dialog button{padding:8px 12px}.skill-hotbar-dialog-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:15px}.skill-hotbar-assign{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.skill-hotbar-assign button{font-size:12px;min-height:52px;overflow-wrap:anywhere}
`;
  host.append(style);const head=skillHotbarElement('div','skill-hotbar-head'),title=skillHotbarElement('strong','','技能快捷列');
  head.append(title);host.append(head);
  const native=ROUTE_DATA.nativeUi?.shortcuts||{},frame=typeof native.image==='string'?native.image:'starter_research/native_ui/icon_203.png',pageLabels=[];
  for(let row=0;row<1;row++){
    const line=skillHotbarElement('div','skill-hotbar-row'),bar=skillHotbarElement('div','skill-hotbar-frame');bar.style.backgroundImage='url("'+frame.replace(/"/g,'%22')+'")';
    for(let cell=0;cell<10;cell++){
      const index=row*10+cell,button=skillHotbarButton('',()=>void activateHotbarSlot(index),'skill-hotbar-cell');
      button.style.left=(7+cell*42)+'px';const key=skillHotbarElement('span','skill-hotbar-key'),content=skillHotbarElement('span','skill-hotbar-content');button.append(key,content);
      button.addEventListener('contextmenu',event=>{event.preventDefault();event.stopPropagation?.();removeSkillFromHotbar(index)});
      button.addEventListener('dragstart',event=>{const skill=skillHotbarSlotSkill(index),at=skillHotbarCell(index);if(!skill){event.preventDefault();return}state.drag={...at,id:skill.id,accepted:false};event.dataTransfer?.setData('application/x-ago-skill',String(skill.id));if(event.dataTransfer)event.dataTransfer.effectAllowed='move'});
      button.addEventListener('dragover',event=>event.preventDefault());button.addEventListener('drop',event=>dropSkillOnHotbar(event,index));
      button.addEventListener('dragend',event=>{const source=state.drag;if(source&&!source.accepted&&(!event.dataTransfer||event.dataTransfer.dropEffect==='none')){state.pages[source.page][source.cell]=null;if(typeof professionCastState!=='undefined'&&professionCastState.preparedId===source.id)cancelProfessionPreparation();skillHotbarSave();refreshSkillHotbar();skillHotbarSetMessage('已移除快捷技能。')}state.drag=null});
      const timer=skillHotbarElement('span','skill-hotbar-timer');timer.hidden=true;
      button.append(timer);bar.append(button);state.slots.push({button,key,content,timer});
    }
    const controls=skillHotbarElement('div','skill-hotbar-pages'),previous=skillHotbarButton('‹',()=>skillHotbarChangePage(row,-1)),label=skillHotbarElement('span'),next=skillHotbarButton('›',()=>skillHotbarChangePage(row,1));
    previous.setAttribute('aria-label','第'+(row+1)+'列上一頁');next.setAttribute('aria-label','第'+(row+1)+'列下一頁');controls.append(previous,label,next);pageLabels.push(label);line.append(bar,controls);host.append(line);
  }
  const status=skillHotbarElement('p','skill-hotbar-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');host.append(status);
  const assignDialog=skillHotbarElement('dialog','skill-hotbar-dialog'),assignTitle=skillHotbarElement('h3'),assignChoices=skillHotbarElement('div','skill-hotbar-assign'),assignClose=skillHotbarButton('取消',()=>{assignDialog.close();state.assigningId=null});assignDialog.append(assignTitle,assignChoices,assignClose);
  document.body.append(assignDialog);Object.assign(state.nodes,{host,pageLabels,status,assignDialog,assignTitle,assignChoices});
  state.ready=true;state.message='從職業技能面板放入技能；點格子或按固定1～0施放。';refreshSkillHotbar();return true;
}

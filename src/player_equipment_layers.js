// Native weapon layers shared across all body/clothing profiles.
const weaponLayers=ROUTE_DATA.weaponLayers||{models:{},assets:{}};
const assembledWeapons=new Map(),heldWeaponImages=new Map(),heldWeaponPending=new Map();
// Native #N values are frame weights, not a verified universal player clock.
// Keep the already-correct idle clock separate from local locomotion / attack timing.
// User-confirmed reference: the former 1.2x option (50ms/tick) is now 1x.
const PLAYER_TIMING={idleTicksPerSecond:60,walkTicksPerSecond:20,attackTicksPerSecond:20};
function currentPlayerProfile(){return weaponData.profiles?.find(p=>p.id===activePlayerProfile)||weaponData.profiles?.[0]}
function weaponModelFor(item){const gender=currentPlayerProfile()?.gender||'male',appearance=item.appearance??Number(item.nativeAttributes?.['原型外觀']);return weaponLayers.models[gender+':'+appearance]||null}
function assemblePlayerWeapon(item){
  const key=activePlayerProfile+':'+item.id;if(assembledWeapons.has(key))return assembledWeapons.get(key);
  const family=weaponData.families[item.category];if(!family)return null;
  const base=playerBaseDefinition(),model=weaponModelFor(item),actions=[];
  for(const source of base.actions){
    const native=source.nativeAction.toLowerCase(),primary=native.startsWith(family.toLowerCase()),held=model?.actions[native];
    if(source.group!=='common'&&!primary&&!held)continue;
    let action=source.action;
    if(primary)action=native.endsWith('fight')?'fight':'attack'+Number(native.split('at')[1]);
    const basic=attackRules?.weapons[family]?.basicActions||[1];
    actions.push({...source,action,weaponVisible:!!held,basicAttack:primary&&basic.some(n=>action==='attack'+n)});
  }
  const fight=actions.find(a=>a.action==='fight');if(!fight)return null;
  const result={...base,itemId:item.id,name:item.name,profileId:activePlayerProfile,actionFamily:family,
    image:fight.image,canvas:fight.canvas,pivot:fight.pivot,actions,layerModel:model,dynamicLayers:true,
    visualAvailable:!!model?.actions[(family+'Fight').toLowerCase()]};
  assembledWeapons.set(key,result);return result;
}
function requestHeldWeaponAsset(key){
  if(!key||!weaponLayers.assets[key])return Promise.resolve(null);
  if(heldWeaponImages.has(key))return Promise.resolve(heldWeaponImages.get(key));
  if(heldWeaponPending.has(key))return heldWeaponPending.get(key);
  const promise=image(weaponLayers.assets[key].image).then(im=>{heldWeaponImages.set(key,im);return im})
    .catch(error=>{say(error.message);return null}).finally(()=>heldWeaponPending.delete(key));
  heldWeaponPending.set(key,promise);return promise;
}
async function prepareEquippedPoses(definition){
  const selected=definition.actions.filter(a=>a.action==='fight'||a.action==='run'||a.basicAttack);
  const bodyImages=new Set(selected.map(a=>a.image));
  const layers=new Set(selected.map(a=>definition.layerModel?.actions[a.nativeAction.toLowerCase()]?.asset).filter(Boolean));
  await Promise.all([...Array.from(bodyImages,requestPlayerPose),...Array.from(layers,requestHeldWeaponAsset)]);
}
function heldWeaponPose(action,time,loop){
  const layer=playerWeapon?.layerModel?.actions[action.nativeAction.toLowerCase()];if(!layer)return null;
  const asset=weaponLayers.assets[layer.asset],im=heldWeaponImages.get(layer.asset);
  if(!im){void requestHeldWeaponAsset(layer.asset);return null}
  const frame=asset.frames[originalActionFrame(layer,time,loop,playerActionTickRate(action))];return {asset,im,frame};
}
function drawHeldWeapon(pose){
  if(!pose)return;const {asset,im,frame}=pose;
  ctx.drawImage(im,frame.sx,frame.sy,frame.width,frame.height,-asset.origin_x,-asset.origin_y,frame.width,frame.height);
}
function primaryUnarmedFamily(){
  const job=ROUTE_DATA.skillDictionary?.jobs.find(j=>j.id===licenseState.currentJob);
  return job?.primaryFamily||'W02';
}

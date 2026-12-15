// Observation only: effective HP deltas, never inferred damage or game rules.
// A fixed 101-bucket ring keeps ten seconds of samples at 100ms resolution.
(function(root){
  'use strict';
  const WINDOW_MS=10000,BIN_MS=100,SIZE=101;
  const empty=()=>({damage:0,enemyHealing:0,selfHealing:0,hits:0,unknownHits:0,knownHits:0});
  function create(){return {nowMs:0,total:empty(),buckets:Array.from({length:SIZE},()=>({epoch:-1,...empty()}))}}
  function reset(state){state.nowMs=0;state.total=empty();for(const b of state.buckets)Object.assign(b,{epoch:-1,...empty()})}
  function advance(state,seconds){if(Number.isFinite(seconds)&&seconds>0)state.nowMs+=seconds*1000}
  function add(state,key,amount){
    if(!Object.hasOwn(state.total,key)||!Number.isFinite(amount)||amount<0)return false;
    const epoch=Math.floor(state.nowMs/BIN_MS),b=state.buckets[epoch%SIZE];
    if(b.epoch!==epoch)Object.assign(b,{epoch,...empty()});
    b[key]+=amount;state.total[key]+=amount;return true;
  }
  function contact(state,{beforeHP,afterHP,damageKnown=false}={}){
    add(state,'hits',1);
    const known=damageKnown&&Number.isFinite(beforeHP)&&Number.isFinite(afterHP);
    add(state,known?'knownHits':'unknownHits',1);
    if(known)add(state,'damage',Math.max(0,beforeHP-afterHP));
  }
  function snapshot(state){
    const recent=empty(),epoch=Math.floor(state.nowMs/BIN_MS);
    for(const b of state.buckets)if(b.epoch>=0&&b.epoch<=epoch&&b.epoch>epoch-WINDOW_MS/BIN_MS)
      for(const key of Object.keys(recent))recent[key]+=b[key];
    return {windowSeconds:10,precisionMs:BIN_MS,elapsedSeconds:state.nowMs/1000,
      dps:recent.damage/10,enemyHps:recent.enemyHealing/10,selfHps:recent.selfHealing/10,
      recent,total:{...state.total}};
  }
  const api={create,reset,advance,add,contact,snapshot};root.AgoCombatStatistics=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

const combatStatistics={meter:AgoCombatStatistics.create(),mapId:null,ready:false,nodes:{}};
function syncCombatStatisticsMap(){if(combatStatistics.mapId!==map.id){AgoCombatStatistics.reset(combatStatistics.meter);combatStatistics.mapId=map.id}}
function noteCombatContact(target,result,context,beforeHP){
  syncCombatStatisticsMap();
  AgoCombatStatistics.contact(combatStatistics.meter,{beforeHP,afterHP:target.hp,
    damageKnown:result?.damageKnown===true});
}
function noteCombatRecovery(kind,restored){
  syncCombatStatisticsMap();
  if(kind==='player')AgoCombatStatistics.add(combatStatistics.meter,'selfHealing',restored);
  else if(kind==='enemy')AgoCombatStatistics.add(combatStatistics.meter,'enemyHealing',restored);
}
function stepCombatStatistics(seconds){
  if(busy)return;
  syncCombatStatisticsMap();
  AgoCombatStatistics.advance(combatStatistics.meter,seconds);
}
function refreshCombatStatistics(){
  const state=combatStatistics;if(!state.ready)return;
  const s=AgoCombatStatistics.snapshot(state.meter),format=value=>value.toLocaleString('zh-TW',{maximumFractionDigits:1,minimumFractionDigits:1});
  const damage=s.total.knownHits?format(s.dps):s.total.hits?'—':'0.0';
  const ownHP=Number.isFinite(characterResources.hp.max)?format(s.selfHps):'—';
  const fps=attackInspector.frameMs?format(1000/attackInspector.frameMs):'—';
  const pose=attackInspectorSnapshot(),tick=pose?format(pose.rate):'—';
  const text='對敵 DPS '+damage+'（已結算）\n魔物 HPS '+format(s.enemyHps)+' · 自身 HPS '+ownHP+
    '\n總傷 '+s.total.damage.toLocaleString('zh-TW')+' · 魔物回血 '+s.total.enemyHealing.toLocaleString('zh-TW')+
    '\nHIT '+s.total.hits+' · 未計傷 '+s.total.unknownHits+'\n'+fps+' FPS · '+tick+' tick/s';
  if(state.nodes.values.textContent!==text)state.nodes.values.textContent=text;
}
function setupCombatStatistics(){
  const state=combatStatistics,host=$('combat-statistics');if(state.ready||!host)return;
  const style=document.createElement('style');style.textContent=`
#combat-statistics{position:absolute;left:12px;bottom:88px;z-index:4;min-width:245px;max-width:calc(100% - 24px);padding:8px 10px;background:#101f2ce8;border:1px solid #466474;border-radius:6px;color:#e5f2f2;font:11px/1.6 Consolas,"Microsoft JhengHei",monospace;pointer-events:none;user-select:text;font-variant-numeric:tabular-nums}
#combat-statistics strong{font:inherit;color:#e6c68b}#combat-statistics button{pointer-events:auto;float:right;padding:0 5px;margin-left:10px;min-height:20px;font:11px/18px "Microsoft JhengHei",sans-serif}#combat-statistics pre{font:inherit;white-space:pre-wrap;margin:4px 0 0}
`;
  const title=document.createElement('strong');title.textContent='測試統計 · 近10秒';
  const reset=document.createElement('button');reset.type='button';reset.textContent='重置';reset.setAttribute('aria-label','重置本次DPS、HPS與HIT統計');
  reset.addEventListener('click',()=>{AgoCombatStatistics.reset(state.meter);refreshCombatStatistics();canvas.focus({preventScroll:true})});
  const values=document.createElement('pre');
  host.title='近10秒的實際HP變化，每100毫秒彙總；累計自重置或換圖起算。SP不計入HPS；溢補、過量傷害不列入。普攻目前為本機基準傷害，技能與稻草人只有HIT時列為未計傷。';
  host.append(style,title,reset,values);state.nodes={values,reset};state.ready=true;refreshCombatStatistics();
}

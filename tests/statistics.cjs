// Small isolated tests: no game payload, atlas, browser or whole-world fixture.
process.chdir(require('node:path').resolve(__dirname, '../src'));
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const Stats=require('../src/combat_statistics_runtime.js'),Recovery=require('../src/ago_resource_recovery.js');
let meter=Stats.create();Stats.contact(meter,{beforeHP:3,afterHP:0,damageKnown:true});
assert.equal(Stats.snapshot(meter).dps,.3,'Only effective HP loss, not overkill');
Stats.advance(meter,9.9);assert.equal(Stats.snapshot(meter).dps,.3);
Stats.advance(meter,.1);assert.equal(Stats.snapshot(meter).dps,0,'Ten-second window expires');
assert.equal(Stats.snapshot(meter).total.damage,3);
for(let i=0;i<100000;i++){Stats.advance(meter,.01);Stats.add(meter,'damage',1)}
assert.equal(meter.buckets.length,101,'Storage is fixed, never a growing hit log');
assert.equal(Stats.add(meter,'damage',Infinity),false);assert.equal(Stats.add(meter,'damage',-1),false);
Stats.reset(meter);assert.equal(Stats.snapshot(meter).total.damage,0);
const rule={enabled:true,intervalMs:10000,percentMaximum:5},
  target={practice:true,id:'enemy',hp:3,maxHp:100,definition:{recovery:{hp:{...rule,percentMaximum:2}}}};
const noop=()=>{},elements=new Map();
function node(tag='div'){return {tag,style:{},children:[],handlers:{},textContent:'',append(...items){this.children.push(...items)},setAttribute(){},addEventListener(name,fn){this.handlers[name]=fn}}}
elements.set('combat-statistics',node());
const context={console,Map,AgoRecovery:Recovery,ROUTE_DATA:{resourceRules:{naturalRecovery:{playerHP:rule,playerSP:rule,monsterHP:rule}}},
  map:{id:41},busy:false,practiceEnemy:()=>target,practiceProbe:()=>({display:5,raw:5}),practiceState:{},
  isTestCombatTarget:t=>t.hp===undefined||t.hp>0,facing:1,strawExercise:{contacts:new Map(),feedback:new Map()},
  AgoResources:require('../src/ago_resource_model.js'),characterResources:{hp:{current:98,max:100},sp:{current:50,max:100},ocp:{current:0}},
  updateStrawStatus:noop,beginImpactVisual:noop,document:{createElement:node},$:id=>elements.get(id),canvas:{focus:noop},
  attackInspector:{frameMs:1000/60},attackInspectorSnapshot:()=>({rate:20})};
vm.createContext(context);const run=code=>vm.runInContext(code,context);
run(fs.readFileSync('combat_statistics_runtime.js','utf8'));
run(fs.readFileSync('skill_status_runtime.js','utf8'));
function sourceFunction(file,name){const code=fs.readFileSync(file,'utf8'),start=code.indexOf('function '+name+'('),end=code.indexOf('\nfunction ',start+1);assert(start>=0);return code.slice(start,end<0?undefined:end)}
run(sourceFunction('monster_practice_runtime.js','applyPracticeContact'));
run(sourceFunction('attack_projectile_runtime.js','recordStrawContact'));
context.target=target;run('recordStrawContact(target)');
assert.equal(target.hp,0);assert.equal(run('AgoCombatStatistics.snapshot(combatStatistics.meter).total.damage'),3);
assert.equal(context.characterResources.ocp.current,10,'Observer does not alter OCP rules');
target.hp=100;target.dead=false;run('recordStrawContact(target,1,{skillId:42})');
assert.equal(target.hp,100);assert.equal(run('AgoCombatStatistics.snapshot(combatStatistics.meter).total.unknownHits'),1,'Skill HIT-only stays unknown');
context.straw={id:'straw',practice:false};run('recordStrawContact(straw)');
assert.equal(run('AgoCombatStatistics.snapshot(combatStatistics.meter).total.unknownHits'),2);
target.hp=0;target.dead=true;assert.equal(run('recordStrawContact(target)'),false);
assert.equal(run('AgoCombatStatistics.snapshot(combatStatistics.meter).total.hits'),3,'Rejected contact is not counted');
target.hp=95;target.dead=false;
run(fs.readFileSync('resource_recovery_runtime.js','utf8'));
run('AgoCombatStatistics.reset(combatStatistics.meter);stepCombatStatistics(10);stepResourceRecovery(10)');
assert.equal(context.characterResources.hp.current,100);assert.equal(context.characterResources.sp.current,55);assert.equal(target.hp,97);
assert.equal(run('AgoCombatStatistics.snapshot(combatStatistics.meter).selfHps'),.2,'Overheal is excluded');
assert.equal(run('AgoCombatStatistics.snapshot(combatStatistics.meter).enemyHps'),.2,'Monster regeneration is counted');
run('setupCombatStatistics()');const values=run('combatStatistics.nodes.values');
assert(values.textContent.includes('魔物 HPS 0.2'));assert(values.textContent.includes('60.0 FPS'));
context.characterResources.hp.max=null;run('refreshCombatStatistics()');assert(values.textContent.includes('自身 HPS —'));
run('combatStatistics.nodes.reset.handlers.click()');assert.equal(run('AgoCombatStatistics.snapshot(combatStatistics.meter).total.enemyHealing'),0);
run('noteCombatContact(target,{damageKnown:true},{},100);map.id=42;stepCombatStatistics(0)');
assert.equal(run('AgoCombatStatistics.snapshot(combatStatistics.meter).total.damage'),0,'Map change starts a new test');
console.log(JSON.stringify({smallFixture:true,effectiveDamage:true,noOverkillOrOverheal:true,hitOnlyNotInvented:true,spExcluded:true,tenSecondWindow:true,bounded101Buckets:true,resetAndMapChange:true,unknownHpShownAsDash:true,existingRulesUnchanged:true,fullPayloadLoaded:false,browserUsed:false}));

// Local license state. Native placement/rules and reference formulas are versioned separately.
(function(root){
  'use strict';
  const keys=['strength','vitality','intelligence','faith','agility','dexterity'];
  const sum=obj=>keys.reduce((v,k)=>v+(obj[k]||0),0);
  const statCaps=[99,120,140,170];
  const formulaVersions={
    '2010_jp':{name:'2010 歷史參考（現行後段成長／上限未核實）',source:'https://wikiwiki.jp/lecielbleu/ステータス',thresholds:true,currentServiceVerified:false},
    agodata_legacy:{name:'先前百科參考',source:'https://www.agodata.fun/',thresholds:false}
  };
  const spiritAttributes={'彌賽亞':'faith','梅希雅':'vitality','晴末':'dexterity','雨未':'agility'};
  const zeroAttributes=()=>Object.fromEntries(keys.map(k=>[k,0]));
  function create(level=50,options={}){
    if(!Number.isInteger(level)||level<1||level>150)throw new Error('Invalid local demonstration level');
    const formulaVersion=options.formulaVersion||'2010_jp',unlockedStatCap=options.unlockedStatCap||99;
    if(!formulaVersions[formulaVersion]||!statCaps.includes(unlockedStatCap))throw new Error('Unknown formula version or attribute unlock stage');
    if(options.creation&&level!==1)throw new Error('Creation allocation is only available at level 1');
    return {version:2,level,formulaVersion,unlockedStatCap,allocationMode:options.creation?'creation':'growth',
      sourceEnabled:{equipment:true,job:true,title:true,buff:true,spirit:true,...options.sourceEnabled},
      base:Object.fromEntries(keys.map(k=>[k,1])),pending:zeroAttributes(),
      jobs:[{id:1,level:1,earned:0,learned:{}}],currentJob:1};
  }
  function reserve(s){return 33+2*(s.level-1)-sum(s.base)}
  function available(s){return reserve(s)-sum(s.pending)}
  function statCap(s){return statCaps.includes(s.unlockedStatCap)?s.unlockedStatCap:99}
  function allocationCap(s){return s.allocationMode==='creation'?Math.min(10,statCap(s)):statCap(s)}
  function setUnlockedStatCap(s,cap){
    if(!statCaps.includes(cap)||keys.some(k=>s.base[k]+s.pending[k]>cap))return false;
    s.unlockedStatCap=cap;return true;
  }
  function finishCreation(s){if(s.allocationMode!=='creation')return false;s.allocationMode='growth';return true}
  function setFormulaVersion(s,id){if(!formulaVersions[id])return false;s.formulaVersion=id;return true}
  function setSourceEnabled(s,kind,enabled){
    if(!['equipment','job','title','buff','spirit'].includes(kind)||typeof enabled!=='boolean')return false;
    s.sourceEnabled={...s.sourceEnabled,[kind]:enabled};return true;
  }
  function plan(s,key,delta){
    if(!keys.includes(key)||![1,-1].includes(delta))return false;
    if(delta>0&&(available(s)<=0||s.base[key]+s.pending[key]>=allocationCap(s)))return false;
    if(delta<0&&s.pending[key]<=0)return false;
    s.pending[key]+=delta;return true;
  }
  function commit(s){
    if(available(s)<0||keys.some(k=>!Number.isInteger(s.pending[k])||s.pending[k]<0||s.base[k]+s.pending[k]>allocationCap(s)))return false;
    if(!sum(s.pending))return false;
    for(const k of keys){s.base[k]+=s.pending[k];s.pending[k]=0}return true;
  }
  function cancel(s){for(const k of keys)s.pending[k]=0}
  function levelUp(s){if(s.level>=150||s.allocationMode==='creation')return false;s.level++;return true}
  function jobUp(s,id,catalog){const j=s.jobs.find(j=>j.id===id),d=catalog.find(j=>j.id===id);if(!j||!d||j.level>=d.maxLevel)return false;j.level++;j.earned++;return true}
  function jobPoints(j){return j.earned-Object.values(j.learned).reduce((a,b)=>a+b,0)}
  function nextSkill(s,id,group,catalog){
    const job=s.jobs.find(j=>j.id===id),definition=catalog.find(j=>j.id===id),g=definition?.groups.find(g=>g.id===group);
    if(!job||!g)return {ok:false,reason:'未登錄此職業'};
    const current=job.learned[group]||0,target=g.levels.find(l=>l.rank===current+1);
    if(g.locked)return {ok:false,reason:'轉生／特殊資格尚未接入'};
    if(!target)return {ok:false,reason:'已達原設定上限'};
    if(target.review)return {ok:false,reason:'額外學習條件尚待核對'};
    if(target.prerequisite&&!definition.groups.some(other=>other.levels.some(l=>l.id===target.prerequisite&&(job.learned[other.id]||0)>=l.rank)))return {ok:false,reason:'尚未學會前置技能'};
    if(current>0&&target.replaces&&target.replaces!==g.levels.find(l=>l.rank===current)?.id)return {ok:false,reason:'技能覆蓋前置尚待核對'};
    if(job.level<target.jobLevel)return {ok:false,reason:'職業等級不足'};
    if(jobPoints(job)<1)return {ok:false,reason:'此職業進化點不足'};
    return {ok:true,target};
  }
  function learn(s,id,group,catalog){const n=nextSkill(s,id,group,catalog);if(!n.ok)return false;const j=s.jobs.find(j=>j.id===id);j.learned[group]=n.target.rank;return true}
  function switchJob(s,id){if(!s.jobs.some(j=>j.id===id))return false;s.currentJob=id;return true}
  function stats(s,modifiers=[],options={}){
    const version=options.formulaVersion||s.formulaVersion||'2010_jp';
    if(!formulaVersions[version])throw new Error('Unknown attribute formula version');
    const enabled={...s.sourceEnabled,...options.sourceEnabled};
    const active=modifiers.filter(m=>m.enabled!==false&&enabled[m.kind||'equipment']!==false);
    const ordinaryBonus=zeroAttributes(),spiritPercent=zeroAttributes(),flat={},percent={};
    for(const m of active){
      for(const k of keys){ordinaryBonus[k]+=Number(m.attributes?.[k]||0);spiritPercent[k]+=Number(m.attributePercent?.[k]||0)}
      if(m.kind==='spirit'&&spiritAttributes[m.spirit])spiritPercent[spiritAttributes[m.spirit]]+=20;
      for(const [k,v]of Object.entries(m.flatStats||{}))flat[k]=(flat[k]||0)+Number(v);
      for(const [k,v]of Object.entries(m.percentStats||{}))percent[k]=(percent[k]||0)+Number(v);
    }
    const spiritBonus=zeroAttributes(),thresholdBonus=zeroAttributes(),effectiveAttributes=zeroAttributes(),bonus=zeroAttributes();
    for(const k of keys){
      const ordinary=s.base[k]+ordinaryBonus[k];
      const withSpirit=Math.floor(ordinary*(1+spiritPercent[k]/100));
      spiritBonus[k]=withSpirit-ordinary;
      // Each threshold is applied once, after spirit rounding. Its own bonus cannot trigger another threshold.
      if(formulaVersions[version].thresholds&&['agility','dexterity'].includes(k))thresholdBonus[k]=Math.floor(withSpirit/4);
      effectiveAttributes[k]=withSpirit+thresholdBonus[k];bonus[k]=effectiveAttributes[k]-s.base[k];
    }
    const b=s.base,a=bonus,e=effectiveAttributes,zero=zeroAttributes(),bow=options.weaponFamily==='W04'||options.weaponCategory==='弓箭';
    const atk=(base,add)=>Math.floor(base.strength*1.8)+Math.floor(add.strength*1.8)+Math.floor((base.strength+add.strength)/10)**2+
      (bow?Math.floor(base.dexterity*.55)+Math.floor(add.dexterity*.6):0);
    const matk=(base,add)=>Math.floor(base.intelligence*1.8)+Math.floor(add.intelligence*1.8)+Math.floor((base.intelligence+add.intelligence)/10)*5;
    const def=(base,add)=>Math.floor(base.vitality*1.8)+Math.floor(add.vitality*1.8)+Math.floor((base.vitality+add.vitality)/4)*3;
    const mdef=(base,add)=>Math.floor(base.faith*1.8)+Math.floor(add.faith*1.8)+Math.floor((base.faith+add.faith)/7)*3;
    let base,withAttributes;
    if(version==='agodata_legacy'){
      const oldAtk=(base,add)=>Math.floor(1.8*(base.strength+add.strength)+Math.floor((base.strength+add.strength)/10)**2+Math.floor(.55*base.dexterity)+Math.floor(.6*add.dexterity));
      const oldMatk=(base,add)=>Math.floor(1.5*(base.intelligence+add.intelligence)+Math.floor((base.intelligence+add.intelligence)/10)*(5+Math.floor(s.level/7)));
      base={attack:oldAtk(b,zero),magicAttack:oldMatk(b,zero)};
      withAttributes={attack:oldAtk(b,a),magicAttack:oldMatk(b,a)};
    }else{
      // Native/reference 素ATK/素MATK/素DEF/素MDEF contain only black-stat
      // growth. Thresholds belong to 仮 values and therefore the additional
      // column; putting them in base made equal attributes look inconsistent.
      base={attack:Math.floor(b.strength*1.8),magicAttack:Math.floor(b.intelligence*1.8),
        defense:Math.floor(b.vitality*1.8),magicDefense:Math.floor(b.faith*1.8),
        dodge:b.agility+s.level,hit:b.dexterity+s.level,critical:Math.floor(b.dexterity/3),weight:2000+b.strength*25};
      withAttributes={attack:atk(b,a),magicAttack:matk(b,a),defense:def(b,a),magicDefense:mdef(b,a),
        dodge:e.agility+s.level,hit:e.dexterity+s.level,critical:Math.floor(b.dexterity/3)+Math.floor(a.dexterity/7),weight:base.weight};
    }
    const mapped={};
    for(const k of Object.keys(base)){
      const final=Math.floor((withAttributes[k]+(flat[k]||0))*(1+(percent[k]||0)/100));
      mapped[k]={base:base[k],attributeDelta:withAttributes[k]-base[k],flat:flat[k]||0,percent:percent[k]||0,final,additional:final-base[k]};
    }
    if(version==='agodata_legacy')for(const k of ['defense','magicDefense','dodge','hit','critical','weight'])mapped[k]={base:null,final:null,additional:flat[k]||0};
    const effects=version==='2010_jp'?{
      hpItemBonusRate:Math.floor(e.vitality/3)*.01,spItemBonusRate:Math.floor(e.faith/3)*.01,
      castTimeReductionReferenceRate:Math.floor(e.dexterity/10)*.05,
      attackSpeed:null,hpNaturalRecovery:null,spNaturalRecovery:null,criticalChance:null,
      castTimePolicy:'Historical approximate reference only; no animation, cooldown or cast-time mutation.'
    }:{hpItemBonusRate:null,spItemBonusRate:null,castTimeReductionReferenceRate:null,attackSpeed:null,hpNaturalRecovery:null,spNaturalRecovery:null,criticalChance:null};
    return {formulaVersion:version,formula:formulaVersions[version],attributeBonus:bonus,ordinaryBonus,spiritBonus,thresholdBonus,effectiveAttributes,mapped,effects,modifiers:active};
  }
  const api={keys,statCaps,formulaVersions,spiritAttributes,create,reserve,available,statCap,allocationCap,setUnlockedStatCap,finishCreation,setFormulaVersion,setSourceEnabled,
    plan,commit,cancel,levelUp,jobUp,jobPoints,nextSkill,learn,switchJob,stats};
  root.AgoCharacter=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

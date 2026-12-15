// HP, the versioned SP reference formula, and OCP are separate resource rules.
(function(root){
  'use strict';
  const OCP_MAX=1000;
  const policies={
    sp:{id:'2010_jp',source:'https://wikiwiki.jp/lecielbleu/ステータス',
      rounding:'floor_at_end_local_policy',nativeRoundingVerified:false},
    ocp:{max:OCP_MAX,hitRecovery:10,hitRecoverySource:'user_confirmed_2026-10-29',healRecovery:10,healRecoverySource:'user_version_memory',jpWikiHealRecovery:20}
  };
  function finite(value,name){if(!Number.isFinite(value))throw new Error('Invalid '+name);return value}
  // One replaceable rounding boundary; preserve the unrounded reference result.
  function roundMaximum(raw){return Math.max(0,Math.floor(finite(raw,'resource maximum')))}
  function calculateHP(inputs={}){
    return {known:false,max:null,raw:null,inputs:{...inputs},reason:'complete_hp_formula_unknown'};
  }
  function calculateSP({level,intelligence,faith,flatSPBonus=0,spBonusRate=0,jobSPMultiplier=1}){
    if(!Number.isInteger(level)||level<1)throw new Error('Invalid BaseLv');
    for(const [name,value]of Object.entries({intelligence,faith,flatSPBonus,spBonusRate,jobSPMultiplier}))finite(value,name);
    if(jobSPMultiplier<0)throw new Error('Invalid job SP multiplier');
    const temp=154+level*10+intelligence*4+faith*2+4*Math.floor(intelligence/10)**2+flatSPBonus;
    const raw=(temp+temp*spBonusRate)*jobSPMultiplier;
    return {known:true,temp,raw,max:roundMaximum(raw),formulaVersion:policies.sp.id,
      rounding:policies.sp.rounding,nativeRoundingVerified:false,
      inputs:{level,intelligence,faith,flatSPBonus,spBonusRate,jobSPMultiplier}};
  }
  function create(){return {hp:{current:null,max:null},sp:{current:null,max:null},ocp:{current:OCP_MAX,max:OCP_MAX}}}
  function sync(state,calculated){
    for(const key of ['hp','sp']){
      const maximum=calculated[key]?.max??null,resource=state[key];
      if(maximum===null){resource.max=null;resource.current=null;continue}
      resource.max=maximum;resource.current=resource.current===null?maximum:Math.min(maximum,Math.max(0,resource.current));
    }
    state.ocp.max=OCP_MAX;state.ocp.current=Math.min(OCP_MAX,Math.max(0,finite(state.ocp.current,'current OCP')));
    return state;
  }
  function spendOcp(state,amount){
    if(!Number.isFinite(amount)||amount<0||amount>state.ocp.current)return false;
    state.ocp.max=OCP_MAX;state.ocp.current-=amount;return true;
  }
  function restoreOcp(state,amount){
    if(!Number.isFinite(amount)||amount<0)return false;
    state.ocp.max=OCP_MAX;state.ocp.current=Math.min(OCP_MAX,state.ocp.current+amount);return true;
  }
  function healingOcp(state,settings=policies.ocp){return restoreOcp(state,settings.healRecovery)}
  function hitOcp(state){return restoreOcp(state,policies.ocp.hitRecovery)}
  const api={policies,OCP_MAX,roundMaximum,calculateHP,calculateSP,create,sync,spendOcp,restoreOcp,healingOcp,hitOcp};
  root.AgoResources=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

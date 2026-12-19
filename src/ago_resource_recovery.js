// Resource pulses use elapsed seconds, never sprite frames. Unknown rates are
// disabled instead of borrowing an unrelated skill's tick or guessing a rate.
(function(root){
  'use strict';
  const clock=()=>({elapsedMs:0,signature:null});
  function step(resource,timer,dt,rule,{dead=false,amountBonus=0}={}){
    if(!Number.isFinite(dt*1000)||typeof dt!=='number'||dt<0)throw new TypeError('Invalid recovery elapsed time');
    const configured=rule?.enabled===true&&Number.isFinite(rule.intervalMs)&&rule.intervalMs>0&&
      (Number.isFinite(rule.flatAmount)||Number.isFinite(rule.percentMaximum));
    if(!configured||!Number.isFinite(resource?.current)||!Number.isFinite(resource?.max)||resource.max<=0||dead){
      timer.elapsedMs=0;timer.signature=null;return {configured:!!configured,pulses:0,restored:0};
    }
    const flat=rule.flatAmount??0,percent=rule.percentMaximum??0;
    if(!Number.isFinite(flat)||!Number.isFinite(percent))throw new TypeError('Invalid recovery amount');
    if(flat<0||percent<0)throw new RangeError('Recovery amounts must be nonnegative');
    const signature=JSON.stringify([rule.intervalMs,flat,percent,rule.source||'']);
    if(timer.signature!==signature){timer.elapsedMs=0;timer.signature=signature}
    timer.elapsedMs+=dt*1000;
    const pulses=Math.floor((timer.elapsedMs+1e-7)/rule.intervalMs);
    timer.elapsedMs=Math.max(0,timer.elapsedMs-pulses*rule.intervalMs);
    // Amount bonuses do not reset the interval or modify the tick clock.
    const amount=Math.floor((flat+resource.max*percent/100)*(1+amountBonus)),before=resource.current;
    resource.current=Math.min(resource.max,Math.max(0,before)+pulses*amount);
    return {configured:true,pulses,restored:resource.current-before};
  }
  const api={clock,step};root.AgoRecovery=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

// update5/setting/big5/MAGIC.XML, six base jobs, 19 friendly status groups.
// 持續時間 is in seconds. 後置時間 is already skill.recoveryMs in the preview.
// Neither the cast animation nor cooldown sets a status's lifetime. Excludes
// traps, hostile effects, instant heals/cleanses and 隱藏狀態 movement locks.
(function(root){
  'use strict';
  // Group -> first skill ID, rank count, duration (seconds or per-rank list).
  const durations={
    9:   [10046,5,[20,30,40,50,60]],                // 魔物偽裝
    12:  [10066,5,[12,24,36,48,60]],                // 忘卻痛覺
    15:  [10091,5,30],                              // 鬥志燃燒
    16:  [10101,5,[20,30,40,50,60]],                // 全心全力
    17:  [10111,5,60],                              // 活氧呼吸
    18:  [10121,5,60],                              // 鼓舞士氣
    21:  [10421,5,30],                              // 順流格檔
    22:  [10426,10,15],                             // 逆流斬切
    29:  [10491,10,[15,20,25,30,35,40,45,50,55,60]],// 殘影劍技
    30:  [10501,10,60],                             // 滴血開鋒
    34:  [10831,10,[30,30,60,60,90,90,120,120,150,150]], // 心神集中
    63:  [11636,5,180],                             // 輕靈術
    65:  [11703,10,60],                             // 痊癒賜福
    67:  [11652,5,300],                             // 威力賜福
    68:  [11657,5,300],                             // 鐵壁賜福
    69:  [11662,5,300],                             // 精巧賜福
    72:  [11673,10,60],                             // 背德之勢
    79:  [12041,5,[20,30,40,50,60]],                // 潛伏
    190: [11723,5,60]                               // 信念賜福
  };
  function get(skill){
    if(!skill||skill.passive)return null;
    const {groupId,rank}=skill,entry=durations[groupId];
    if(!Number.isInteger(groupId)||!entry||!Number.isInteger(rank)||rank<1||rank>entry[1])return null;
    if(skill.id!=null&&skill.id!==entry[0]+rank-1)return null;
    const seconds=Array.isArray(entry[2])?entry[2][rank-1]:entry[2];
    const rule={durationMs:seconds*1000,trigger:null};
    const buff={kind:'buff',source:skill.name};
    switch(groupId){
      case 9:rule.breakOnHit=true;break;
      case 12:rule.preventStagger=true;break;
      case 15:rule.ocpPerHitBonus=2*rank;break;
      case 16:rule.maxBasicDamage=true;break;
      case 17:rule.hpRecoveryRate=rank/5;break;
      case 18:rule.spRecoveryRate=rank/10;break;
      // Both active buffs react only to an incoming physical attack. The
      // linked action for 22 is 16541..16550, applying stun status 17684.
      case 21:
        return {...rule,trigger:'block',chance:(20+10*rank)/100,once:false};
      case 22:
        return {...rule,trigger:'counter',chance:1,once:true,linkedId:16540+rank,
          counterRange:4,counterHitMs:284,counterActionMs:334,stunMs:2000,
          counterDamagePercent:170+33*rank};
      // 29 has no confirmed per-rank ASPD multiplier.
      case 30:
        rule.modifierWeaponFamilies=['W02','W03','W14','W07','W17'];
        rule.modifier={...buff,percentStats:{attack:rank}};
        rule.intervalMs=1000;rule.hpPerTick=-rank;break;
      case 34:{
        const value=Math.ceil(rank/2);
        rule.moveSpeedPercent=-30;
        rule.modifier={...buff,percentStats:{attack:rank,hit:rank},
          resources:{HP:value,HP定義:'最大值百分比',MP:value,MP定義:'最大值百分比'}};
        break;
      }
      case 63:rule.moveSpeedPercent=5+5*rank;break;
      // 作用間隔 is in tenths of a second. Formula 1 also depends on FAI.
      case 65:rule.intervalMs=1500;rule.baseHeal=4*rank;break;
      case 67:rule.modifier={...buff,attributes:{strength:2*rank,intelligence:2*rank}};break;
      case 68:rule.modifier={...buff,attributes:{vitality:2*rank,faith:2*rank}};break;
      case 69:rule.modifier={...buff,attributes:{dexterity:2*rank,agility:2*rank}};break;
      // Applies only to basic attacks, separate from the panel CRITICAL.
      case 72:rule.basicCriticalBonusPercent=5*rank;break;
      case 79:rule.moveSpeedPercent=-25;rule.breakOnHit=true;rule.breakOnAction=true;break;
      // Lower ranks have a chance to avoid stagger. Its exact roll is unknown.
      case 190:if(rank===5)rule.preventStagger=true;break;
    }
    return rule;
  }
  const api={get};root.AgoBuffRules=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

// Versioned numeric probe, not a full combat/official-server implementation.
// Source: saved https://www.agodata.fun/game-tools/damageCalculator window.dmgdsp.
// Workspace snapshot: ago_local_preview/starter_research/damage_reference/original_dmgdsp.js
// Snapshot SHA256: a55ea2b1eacb0e816e34b3874016e195065430a4b8b7493af88943a6018f4c69
// Its physical skill multiplier is fixed to100%, magical skill bonus to0;
// training/race/analysis/combo/other modifiers are all0. No MAGIC formula-code
// semantics, random weapon variation, criticals, HIT/AVOID or regeneration here.
(function(root){
  'use strict';
  const provenance=Object.freeze({
    page:'https://www.agodata.fun/game-tools/damageCalculator',
    snapshot:'ago_local_preview/starter_research/damage_reference/original_dmgdsp.js',
    sha256:'a55ea2b1eacb0e816e34b3874016e195065430a4b8b7493af88943a6018f4c69',
    authority:'saved_public_fan_calculator_not_official_server',
    physicalSkillPercent:100,magicalSkillBonus:0,auxiliaryBonuses:0
  });
  function referenceBase({channel,attack,defense,resistance=0,elementAttack=0,flatDamageReduction=0}={}){
    if(channel!=='physical'&&channel!=='spell')throw new TypeError('Unknown practice damage channel');
    for(const [name,value]of Object.entries({attack,defense,resistance,elementAttack,flatDamageReduction})){
      if(!Number.isFinite(value))throw new TypeError('Practice damage requires finite '+name);
    }
    if(flatDamageReduction<0)throw new RangeError('Flat damage reduction must be nonnegative');
    // Under the fixed reference inputs above both channels reduce to this base.
    // Preserve source rounding order: floor attack-minus-defense, clamp that
    // intermediate base to1, then floor again AFTER the element factor.
    const postDefenseBase=Math.max(1,Math.floor(attack-defense));
    const elementFactor=(100+elementAttack*(100-resistance)/100-resistance)/100;
    const raw=Math.floor(postDefenseBase*elementFactor);
    if(!Number.isFinite(raw))throw new RangeError('Practice damage result is not finite');
    // User-confirmed game display/application rule, deliberately separate from
    // the preserved fan-calculator raw result. A percentage resistance does
    // not bypass the physical minimum; an explicit fixed reduction can.
    const minimum=channel==='physical'?1:0,beforeFlatReduction=Math.max(minimum,raw);
    return {raw,display:Math.max(0,beforeFlatReduction-Math.floor(flatDamageReduction)),
      minimumPolicy:channel==='physical'?'physical_one_before_flat_reduction':'spell_zero_floor',
      minimum,beforeFlatReduction,flatDamageReduction,minimumSource:'user_gameplay_correction_2026-10-28',accuracyChance:null,
      source:'agodata_saved_reference_base',channel,postDefenseBase,elementFactor,provenance};
  }
  const api=Object.freeze({referenceBase,provenance});
  root.AgoPracticeDamage=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

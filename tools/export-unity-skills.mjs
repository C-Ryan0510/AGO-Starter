// Run offline with the Starter bundles. Emit portable values, no sprites, audio,
// Windows paths, executable game scripts or player-specific state.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import buffRules from '../src/ago_buff_rules.js';

const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8').replace(/\r\n?/g, '\n');
const { bundle } = JSON.parse(read('resources.json'));
let source;
runInNewContext(read('starter_web/' + bundle + '/core.js'), {
  registerPreviewPart(key, part) { source = part.professionSkills; }
});
const sandbox = { window: {} };
runInNewContext(read('player_assets/skill-scenes/scenes.js'), sandbox);
const scenes = sandbox.window.agoScenePack.data.skills;
const byRank = new Map(scenes.flatMap(scene => scene.levels.map(level => [level.id, { scene, level }])));
const base = [1,2,3,4,5,6].map(id => source.jobs.find(j => j.id === id));
const jobs = [], groups = [], ranks = [], excluded = [];
const doc = ['# 六職技能索引', '',
  '從 [職業手冊](professions.md) 查施放流程，從 [逐級資料](skills.json) 查任一等級。表中技能編號、前置與 JLv 均取該基礎職業的第一級。前置欄的數字是技能編號。箭頭只連接首級與末級，中間級請逐筆查表。', '',
  '射程以格計。自身方向技的數值可能是向前距離。範圍形狀另查 [動畫與判定筆記](animation-review.md)。費用順序為 SP／OCP，後置為資料欄毫秒，持續為本機已建模的增益秒數。空白以「—」表示。', '',
  '「跨職」仍要求已學及裝備相容。可用欄的數字為限定職業 ID。被動欄不作主動施放檢查，裝備欄保留來源條件。', ''];
const actions = { attack:'攻擊', buff:'增益', heal:'治療', special:'特殊', movement:'移動', passive:'被動' };
const target = { SELF:'自身', ENTITY:'對象', GROUND:'地面', PARTY:'隊伍', UNKNOWN:'待查' };
const span = (rows, get) => get(rows[0]) === get(rows.at(-1)) ? get(rows[0]) : get(rows[0])+' → '+get(rows.at(-1));
const modes = {18:'SELF',38:'ENTITY'};
for (const job of base) {
  const {id, name, maxLevel, primaryFamily} = job;
  const groupIds = [];
  jobs.push({id, name, maxLevel, primaryFamily, groupIds});
  doc.push('## '+name+' · 職業 '+id, '',
    '| 組 | 技能 | 首級 ID | 滿級 | JLv | 前置 | 輸入 | 可用 | 裝備 | 射程 | SP／OCP | 後置 ms | 持續秒 |',
    '|---:|---|---:|---:|---:|---|---|---|---|---|---|---:|---:|');
  for (const groupId of job.groupIds) {
    const group = source.groups[groupId];
    const levels = group.levelsByJob[id].map(key => source.skills[key]).sort((a,b) => a.rank-b.rank);
    if ([500,501].includes(groupId)) {
      excluded.push({groupId,name:group.name,skillId:levels[0].id});
      continue;
    }
    groupIds.push(groupId);
    const first = levels[0], scene = byRank.get(first.id)?.scene;
    const {passive, targetMode, usableJobs, learnJobs, equipment, weaponFamilies} = first;
    const previewTarget = passive ? 'PASSIVE' : modes[groupId] ?? targetMode;
    const previewKind = groupId === 70 ? 'buff' : first.execution.kind;
    const trigger = buffRules.get(first)?.trigger ?? '';
    groups.push({groupId, jobId:id, name:group.name, passive, learnJobs, usableJobs,
      equipment, weaponFamilies, targetMode, previewTarget, kind:first.execution.kind, previewKind,
      trigger, effectId:scene?.effect ?? 0, rankIds:levels.map(s => s.id)});
    const rows = [];
    for (const [i,s] of levels.entries()) {
      assert.equal(s.rank, i+1);
      assert.equal(s.groupId, groupId);
      for (const key of ['passive','targetMode','usableJobs','learnJobs','equipment','weaponFamilies','execution']) {
        assert.deepEqual(s[key], first[key], 'Rank-specific '+key+' requires schema review at '+s.id);
      }
      const {scene:match, level} = byRank.get(s.id) ?? {};
      if (!passive) assert.equal(match?.group, groupId, 'Missing or mismatched scene '+s.id);
      const rule = buffRules.get(s);
      const row = {
        id:s.id, groupId, rank:s.rank, prerequisiteId:s.prerequisiteId, previousRankId:levels[i-1]?.id ?? 0,
        spCost:s.spCost, ocpCost:s.ocpCost, hpCost:s.hpCost, range:s.range, area:level?.area ?? -1,
        prepareMs:s.prepareMs, bodyMs:s.bodyMs, recoveryMs:s.recoveryMs, buffMs:rule?.durationMs ?? 0,
        hitTimes:s.hitTimes, releaseMs:s.releaseMs, nativeAction:s.nativeAction ?? '', prepareAction:s.prepareAction ?? '',
        physical:s.physical, sceneCount:level?.count ?? -1
      };
      rows.push(row);
      ranks.push(row);
    }
    const req = source.skills[first.prerequisiteId];
    const pre = req ? source.groups[req.groupId].name+' '+req.rank+'（'+req.id+'）' : '—';
    const access = passive ? '—' : usableJobs.join('、') || '跨職';
    const input = passive ? '被動' : trigger ? '自身·待受擊' : groupId===70 ? '對象·淨化' : target[previewTarget]+'·'+actions[previewKind];
    doc.push('| '+[groupId,group.name,first.id,rows.length,learnJobs.find(j=>j.jobId===id).jobLevel,pre,
      input,access,equipment.join('／')||'—',passive?'—':span(rows,r=>r.range||'—'),
      passive?'—':span(rows,r=>r.spCost+'／'+r.ocpCost),passive?'—':span(rows,r=>Number.isInteger(r.recoveryMs)?r.recoveryMs:'約 '+r.recoveryMs.toFixed(2)),
      span(rows,r=>r.buffMs ? r.buffMs/1000 : '—')].join(' | ')+' |');
  }
  doc.push('');
}
const ids = new Set(ranks.map(s=>s.id));
assert.equal(ids.size, ranks.length);
assert.equal(new Set(groups.map(g=>g.groupId)).size, groups.length);
for (const r of ranks) {
  assert(!r.prerequisiteId || ids.has(r.prerequisiteId), 'Unresolved prerequisite '+r.id);
  for (const v of [r.spCost,r.ocpCost,r.hpCost,r.prepareMs,r.bodyMs,r.recoveryMs,r.buffMs,r.range]) assert(Number.isFinite(v) && v>=0);
}
const referenced = new Set(groups.flatMap(g=>g.learnJobs.map(j=>j.jobId).concat(g.usableJobs)));
const jobNames = source.jobs.filter(j=>referenced.has(j.id)).map(({id,name})=>({id,name}));
doc.push('## 職業代號與版本邊界','',jobNames.map(j=>j.id+' '+j.name).join('、')+'。','',
  '以下為另列的後期任務技能，未納入基礎樹或技能等級表。','',
  ...excluded.map(e=>'- '+e.name+'，組 '+e.groupId+'，技能 '+e.skillId+'。'),'',
  '資料包 `'+bundle+'`。產生與欄位說明見 [Unity 交接入口](README.md)。','');
const catalog = {schemaVersion:1, bundle, jobs, jobNames, groups, ranks, excluded};
const out = new URL('docs/unity/', root);
const check = process.argv.includes('--check');
if (!check) mkdirSync(out, {recursive:true});
for (const [name, text] of [['skills.json',JSON.stringify(catalog,null,2)+'\n'],['skills.md',doc.join('\n')]]) {
  if (check) assert(read('docs/unity/'+name)===text, name+' is out of date');
  else writeFileSync(new URL(name,out), text);
}
console.log((check?'Checked':'Exported')+' '+jobs.length+' jobs, '+groups.length+' groups, '+ranks.length+' ranks, '+excluded.length+' excluded.');

// The native license owns profession switching and the original skill list.
// Metadata helpers remain shared with casts and the fixed skill bar.
const professionPanelData=ROUTE_DATA.professionSkills||{};
const professionPanelState={ready:false,nativeMode:true,selectedJobId:null,busy:false,ranks:new Map(),message:'',nodes:{},cards:[]};
function professionPanelJobs(){return Array.isArray(professionPanelData.jobs)?professionPanelData.jobs:Object.values(professionPanelData.jobs||{})}
function professionPanelJob(id){return professionPanelJobs().find(job=>Number(job.id)===Number(id))||null}
function professionPanelCurrentId(){return Number(professionCurrentJob()?.id||licenseState.currentJob||1)}
function professionPanelSkill(id){return professionPanelData.skills?.[String(id)]||null}
function professionPanelGroups(jobId=professionPanelState.selectedJobId){const job=professionPanelJob(jobId);return (job?.groupIds||[]).map(id=>professionPanelData.groups?.[String(id)]).filter(g=>g&&![500,501].includes(g.id))}
function professionPanelLevels(group,jobId){return (group.levelsByJob?.[String(jobId)]||group.levelIds||[]).map(id=>typeof id==='object'?id:professionPanelSkill(id)).filter(Boolean).sort((a,b)=>a.rank-b.rank)}
function professionPanelRank(group,jobId=professionPanelState.selectedJobId){const levels=professionPanelLevels(group,jobId),stored=professionPanelState.ranks.get(jobId+':'+group.id)||0;return {levels,index:Math.max(0,Math.min(stored,levels.length-1))}}
function professionPanelLocked(){return professionPanelState.busy||!!busy||crossOutBodyLocked()}
function professionPanelAccess(skill){return skill?professionSkillAccess(skill):{ok:false,reason:'沒有這個技能'} }
function professionPanelTarget(){return selectedStraw()||practiceEnemy()}
function professionPanelFriendlySelection(skill){return skill.targetMode==='ENTITY'&&['heal','buff'].includes(skill.execution?.kind)}
function professionPanelPrimaryLabel(skill){return skill.targetMode==='SELF'?'施放':skill.targetMode==='ENTITY'&&!professionPanelFriendlySelection(skill)&&professionPanelTarget()?'施放':'選擇目標'}
function professionPanelUsage(skill){
  if(skill.passive)return '';
  const usage=professionSkillUsage(skill);
  const status=usage.learned?'已學':usage.learnedRank?'已學至 Lv.'+usage.learnedRank:'試用';
  if(usage.shared)return usage.learned?'已學 · 可跨職施放':usage.learnedRank?status+' · 已學等級可跨職施放':'可跨職試用';
  return status+' · '+(usage.restrictedTo.length?professionJobNames(usage.restrictedTo)+'限定':'無可用職業');
}
function professionPanelRequirements(skill,jobId){
  const source=(skill.learnJobs||[]).find(row=>Number(row.jobId)===Number(jobId));
  return ['JLv.'+(source?.jobLevel||1),skill.prerequisiteId?'前置 '+(professionPanelSkill(skill.prerequisiteId)?.name||skill.prerequisiteId):'',
    skill.equipment?.length?'武器 '+skill.equipment.join('／'):'',professionPanelUsage(skill)].filter(Boolean).join(' · ');
}
function refreshProfessionPanel(){if(!professionPanelState.ready)return;professionPanelState.selectedJobId=licenseUiState.skillJobId||licenseState.currentJob;if(licenseNodes.ready)renderNativeLicenseSkills()}
function closeProfessionPanel(){$('license-dialog')?.close();canvas.focus({preventScroll:true})}
function openProfessionPanel(jobId){return openNativeLicenseSkills(jobId)}
function selectProfessionPanelJob(id){if(!professionPanelJob(id)||professionPanelLocked())return false;openNativeJobPicker(id);return true}
async function switchProfessionPanelJob(){return switchNativeLicenseJob(professionPanelState.selectedJobId)}
async function equipProfessionPanelWeapon(family){return equipProfessionWeapon(family)}
async function assignProfessionPanelSkill(id){return assignSkillToHotbar(id)}
async function activateProfessionPanelSkill(id){return useNativeLicenseSkill(id)}
function adjustProfessionPanelRank(groupId,delta){return changeNativeLicenseRank(groupId,delta)}
function setupProfessionPanel(){if(professionPanelState.ready)return;professionPanelState.ready=true;professionPanelState.selectedJobId=licenseState.currentJob;professionPanelState.nodes.dialog=$('license-dialog');$('profession-open')?.addEventListener('click',()=>openNativeLicenseSkills());}

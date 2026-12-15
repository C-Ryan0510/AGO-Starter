// Presentation defaults survive removal of the old debug form. They are local
// view state, not hidden DOM controls or recovered server parameters.
const explorerSettings={spawn:true,'monster-roam':true,grid:false,'motion-ranges':false,'coordinate-grid':false,
  'source-markers':false,'source-tags':false};
function explorerFlag(id){const node=document.getElementById(id);return node?!!node.checked:!!explorerSettings[id]}
function setExplorerFlag(id,value){explorerSettings[id]=!!value;const node=document.getElementById(id);if(node)node.checked=!!value;return !!value}

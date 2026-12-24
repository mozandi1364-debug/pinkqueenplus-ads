export const QUALITY_HANDOFF_STAGES = Object.freeze(["evidence_review","independent_verification","root_cause","remediation_proposal","test_design","independent_review","report"]);
export const STAGE_AGENT_FACTORS = Object.freeze({
 evidence_review:"audit_trail",
 independent_verification:"output_validation",
 root_cause:"error_handling",
 remediation_proposal:"deployment_rollback",
 test_design:"regression_testing",
 independent_review:"privacy_controls",
 report:"observability"
});
const safeId = value => typeof value === "string" && /^[A-Za-z0-9:_-]{1,160}$/.test(value);
export function deriveStageAgentIds(scopeKey) {
 if(!safeId(scopeKey)) throw new TypeError("INVALID_SCOPE_KEY");
 return Object.freeze(Object.fromEntries(QUALITY_HANDOFF_STAGES.map(stage=>[stage,"ai-quality:"+scopeKey+":"+STAGE_AGENT_FACTORS[stage]])));
}
export function buildQualityHandoff({workflowId,sourceAgentId,scopeKey,factorKey,evidence,agentByStage=deriveStageAgentIds(scopeKey)}) {
 if (![workflowId,sourceAgentId,scopeKey,factorKey].every(safeId)) throw new TypeError("INVALID_WORKFLOW_IDENTITY");
 if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) throw new TypeError("EVIDENCE_OBJECT_REQUIRED");
 const assigned=QUALITY_HANDOFF_STAGES.map(stage=>agentByStage[stage]);
 if(assigned.some(id=>!safeId(id))||new Set(assigned).size!==QUALITY_HANDOFF_STAGES.length) throw new TypeError("DISTINCT_STAGE_AGENTS_REQUIRED");
 return Object.freeze(QUALITY_HANDOFF_STAGES.map((stage,index)=>{
  const assignedAgentId=assigned[index],taskId=workflowId+":"+stage;
  return Object.freeze({workflowTaskId:taskId,workflowId,stageKey:stage,sequenceNo:index+1,assignedAgentId,
   dependsOn:index?[workflowId+":"+QUALITY_HANDOFF_STAGES[index-1]]:[],status:index?"blocked":"queued",
   idempotencyKey:taskId,input:Object.freeze({scopeKey,factorKey,sourceAgentId,evidence})});
 }));
}
export function readyWorkflowTasks(tasks,limit=5) {
 if(!Array.isArray(tasks)) throw new TypeError("TASK_ARRAY_REQUIRED");
 const completed=new Set(tasks.filter(t=>t.status==="completed").map(t=>t.workflowTaskId));
 const cap=Math.max(1,Math.min(5,Number.isInteger(limit)?limit:5));
 return tasks.filter(t=>t.status==="queued"&&t.dependsOn.every(id=>completed.has(id))).slice(0,cap);
}
export function canCompleteWorkflowTask(task,tasks) {
 if(!task||!Array.isArray(tasks)||task.status!=="running") return false;
 const byId=new Map(tasks.map(t=>[t.workflowTaskId,t]));
 return task.dependsOn.every(id=>byId.get(id)?.status==="completed");
}
export function advanceWorkflowTask(tasks,workflowTaskId,output) {
 if(!Array.isArray(tasks)||!output||typeof output!=="object"||Array.isArray(output)) throw new TypeError("INVALID_TASK_OUTPUT");
 const index=tasks.findIndex(t=>t.workflowTaskId===workflowTaskId);
 if(index<0) throw new Error("WORKFLOW_TASK_NOT_FOUND");
 if(!canCompleteWorkflowTask(tasks[index],tasks)) throw new Error("DEPENDENCY_NOT_SATISFIED");
 const updated=tasks.map((task,i)=>i===index?Object.freeze({...task,status:"completed",output:Object.freeze({...output})}):task);
 const next=updated.find(t=>t.dependsOn.includes(workflowTaskId)&&t.status==="blocked");
 if(next){const nextIndex=updated.indexOf(next);updated[nextIndex]=Object.freeze({...next,status:"queued"});}
 return Object.freeze(updated);
}

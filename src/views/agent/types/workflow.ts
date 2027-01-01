import type {AgentContextStatus} from '@/views/agent/types/session'

export type PlanStatus='pending'|'in_progress'|'completed'|'blocked'|'cancelled'
export interface WorkflowPlan {plan:Array<{step:string;status:PlanStatus;id?:string;depends_on?:string[];artifacts?:string[]}>;explanation:string;version:number}
export interface WorkflowGoal {goal_id:number;objective:string;success_criteria:string;status:'active'|'blocked'|'completed'|'abandoned';blocked_reason?:string;budget:Record<string,number>;consumed:Record<string,number>;remaining_ratio?:number}
export interface AgentWorkflow {interrupted_run_id?:string|null;subagents?:Array<{subagent_id:number;role:string;task:string;status:string;result:string;error:string}>;session_id:string;plan:WorkflowPlan;goals:WorkflowGoal[];tasks:Array<{task_id:string;status:string;command:string;output_cursor:number}>;context:AgentContextStatus | null}

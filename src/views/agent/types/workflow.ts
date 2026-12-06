import type {AgentContextStatus} from '@/views/agent/types/session'

export type PlanStatus='pending'|'in_progress'|'completed'|'blocked'|'cancelled'
export interface WorkflowPlan {plan:Array<{step:string;status:PlanStatus}>;explanation:string;version:number}
export interface WorkflowGoal {goal_id:number;objective:string;success_criteria:string;status:'active'|'blocked'|'completed'|'abandoned';blocked_reason?:string;budget:Record<string,number>;consumed:Record<string,number>;remaining_ratio?:number}
export interface AgentWorkflow {session_id:string;plan:WorkflowPlan;goals:WorkflowGoal[];tasks:Array<{task_id:string;status:string;command:string;output_cursor:number}>;context:AgentContextStatus | null}

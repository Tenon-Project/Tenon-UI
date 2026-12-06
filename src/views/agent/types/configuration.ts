import type {AgentModelOption} from '@/views/agent/types/api'
import type {AgentThinkingMode} from '@/views/agent/types/session'

export type ConfigScope='system'|'user'
export interface SubagentProfileData {scope:ConfigScope;name:string;description:string;color:string;provider_key:string;model_name:string;thinking_mode:AgentThinkingMode;tool_mode:'all'|'custom';allowed_tools:string[];system_prompt:string;inject_instructions:boolean;enabled:boolean}
export interface SubagentProfile extends SubagentProfileData {id:string;role_key:string;builtin_key:string;version:number}
export interface SubagentOptions {models:AgentModelOption[];tools:Array<{name:string;description:string;category:string;risk_level:string}>;can_manage_system:boolean}
export interface InstructionDocument {name:'AGENTS.md';scope:ConfigScope;content:string;version:number;can_edit:boolean}

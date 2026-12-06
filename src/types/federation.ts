/**
 * Shared type definitions for federation data structures.
 */

export type FederationRole = 'canary' | 'staging' | 'production'
export type FederationAbortPolicy = 'on_failure' | 'continue'

export interface Federation {
  uuid: string
  name: string
  description?: string
  abort_policy?: FederationAbortPolicy
  members?: FederationMember[]
  created_at?: string
}

export interface FederationMember {
  node_uuid?: string
  node_name?: string
  group_id?: number
  group_name?: string
  role?: FederationRole
  order?: number
}

export interface FederationPayloadMember {
  group_id: number
  role: FederationRole
  order: number
}

export interface CreateFederationPayload {
  name: string
  description?: string
  abort_policy?: FederationAbortPolicy
  members?: FederationPayloadMember[]
}

export type UpdateFederationPayload = CreateFederationPayload

export interface ExecuteFederationPayload {
  shell: string
  base_path?: string
  strategy?: Record<string, unknown>
  abort_on_failure?: boolean
  idempotency_key: string
}

export interface FederationExecutionMember {
  group_id?: number
  group_name?: string
  role?: FederationRole
  phase?: string
  succeeded?: number
  failed?: number
  skipped?: number
  task_uuid?: string
}

export interface FederationExecutionResult {
  task_id?: string
  status?: string
  federation_uuid?: string
  phase?: string
  completed_groups?: number
  total_groups?: number
  duration_ms?: number
  abort_reason?: string
  members?: FederationExecutionMember[]
}

import axios from '@/shared/api/http'

export type RuntimeHostKind = 'panel_local' | 'dedicated' | 'node'
export type RuntimePoolTargetKind = 'panel_local' | 'dedicated_hosts' | 'node_group' | 'fixed_node'
export type RuntimeSecurityMode = 'trusted_single_tenant' | 'hostile_multi_tenant'
export type RuntimeStorageMode = 'node_local' | 'shared'

export interface RuntimeHost {
  id: string
  display_name: string
  host_kind: RuntimeHostKind
  node_id: string | null
  host_instance_id: string
  status: string
  architecture: string
  labels: Record<string, string>
  storage_modes: readonly RuntimeStorageMode[]
  agent_version: string
  capability_verified_at: string | null
  probe_expires_at: string | null
  last_seen_at: string | null
  cpu_capacity_millicores: number
  memory_capacity_bytes: number
  disk_capacity_bytes: number
  allocated_cpu_millicores: number
  allocated_memory_bytes: number
  allocated_disk_bytes: number
  max_running: number
  max_starting: number
  running_count: number
  starting_count: number
  draining: boolean
  drain_reason: string
}

export interface RuntimeHostWrite {
  display_name: string
  host_kind: RuntimeHostKind
  node_id: string | null
  architecture: string
  labels: Record<string, string>
  storage_modes: RuntimeStorageMode[]
  cpu_capacity_millicores: number
  memory_capacity_bytes: number
  disk_capacity_bytes: number
  max_running: number
  max_starting: number
}

export interface RuntimePool {
  id: string
  name: string
  enabled: boolean
  priority: number
  target_kind: RuntimePoolTargetKind
  node_group_id: number | null
  fixed_node_id: string | null
  architectures: readonly string[]
  label_selector: Record<string, string>
  security_mode: RuntimeSecurityMode
  security_profile_version: number
  storage_mode: RuntimeStorageMode
  allowed_image_digests: readonly string[]
  pre_pull_images: boolean
  cpu_capacity_millicores: number
  memory_capacity_bytes: number
  disk_capacity_bytes: number
  max_running: number
  max_starting: number
  network_policy: Record<string, unknown>
  health: string
  draining: boolean
  drain_reason: string
  allow_fallback: boolean
  fallback_pool_id: string | null
  dedicated_host_ids: readonly string[]
}

export type RuntimePoolWrite = Omit<RuntimePool, 'id' | 'security_profile_version' | 'health' | 'draining' | 'drain_reason'>

export interface RuntimePlacementTargets {
  nodes: ReadonlyArray<{ id: string; name: string }>
  node_groups: ReadonlyArray<{ id: number; name: string }>
}

export interface RuntimeReadyImage {
  digest: string
  label: string
}

export interface RuntimeEnrollmentDocument {
  host_id: string
  host_instance_id: string
  architecture: string
  storage_modes: readonly RuntimeStorageMode[]
  token: string
  challenge: string
  expires_at: string
}

const id = (value: string) => encodeURIComponent(value)

const RUNTIME_API_PREFIX = '/api/runtime'

export const listRuntimeHostsApi = () => axios.get<RuntimeHost[]>(`${RUNTIME_API_PREFIX}/hosts`)
export const listRuntimePoolsApi = () => axios.get<RuntimePool[]>(`${RUNTIME_API_PREFIX}/pools`)
export const listRuntimePlacementTargetsApi = () => axios.get<RuntimePlacementTargets>(`${RUNTIME_API_PREFIX}/placement-targets`)
export const listRuntimeReadyImagesApi = () => axios.get<RuntimeReadyImage[]>(`${RUNTIME_API_PREFIX}/ready-images`)
export const createRuntimeHostApi = (payload: RuntimeHostWrite) => axios.post<RuntimeHost>(`${RUNTIME_API_PREFIX}/hosts/create`, payload)
export const updateRuntimeHostApi = (hostId: string, payload: RuntimeHostWrite) => axios.post<RuntimeHost>(`${RUNTIME_API_PREFIX}/hosts/${id(hostId)}/update`, payload)
export const setRuntimeHostDrainApi = (hostId: string, draining: boolean, reason: string) => axios.post<RuntimeHost>(`${RUNTIME_API_PREFIX}/hosts/${id(hostId)}/drain`, { draining, reason })
export const issueRuntimeEnrollmentApi = (hostId: string) => axios.post<RuntimeEnrollmentDocument>(`${RUNTIME_API_PREFIX}/hosts/${id(hostId)}/enrollment-token`, { ttl_seconds: 600 })
export const revokeRuntimeHostApi = (hostId: string, reason: string) => axios.post<{ host_id: string; status: string }>(`${RUNTIME_API_PREFIX}/hosts/${id(hostId)}/revoke`, { reason })
export const createRuntimePoolApi = (payload: RuntimePoolWrite) => axios.post<RuntimePool>(`${RUNTIME_API_PREFIX}/pools/create`, payload)
export const updateRuntimePoolApi = (poolId: string, payload: RuntimePoolWrite) => axios.post<RuntimePool>(`${RUNTIME_API_PREFIX}/pools/${id(poolId)}/update`, payload)
export const setRuntimePoolDrainApi = (poolId: string, draining: boolean, reason: string) => axios.post<RuntimePool>(`${RUNTIME_API_PREFIX}/pools/${id(poolId)}/drain`, { draining, reason })

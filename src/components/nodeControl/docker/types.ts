export type DockerPayload = Record<string, unknown>

export interface ApiListResponse<T> {
  data?: { list?: T[] }
}

export interface DockerInfo extends DockerPayload {
  Name?: string
  Containers?: number
  ContainersRunning?: number
  ContainersStopped?: number
  Images?: number
  ServerVersion?: string
  NCPU?: number
  MemTotal?: number
  OperatingSystem?: string
  Driver?: string
}

export interface DockerContainer extends DockerPayload {
  id?: string
  short_id?: string
  name?: string
  image?: string
  status?: string
  labels?: Record<string, unknown> | null
  ports?: Record<string, ReadonlyArray<Record<string, unknown>> | null> | null
  networks?: Record<string, unknown> | null
  created?: string
  started_at?: string
  restart_count?: number | null
  exit_code?: number | null
}

export interface DockerImage extends DockerPayload {
  id?: string
  tags?: string[]
  short_id?: string
  size?: number
  architecture?: string
  created?: string
  labels?: Record<string, unknown> | null
}

export interface DockerNetwork extends DockerPayload {
  id?: string
  name?: string
  driver?: string
  scope?: string
  containers?: Record<string, unknown>
  container_count?: number
}

export interface DockerVolume extends DockerPayload {
  name?: string
  driver?: string
  mountpoint?: string
  scope?: string
  created_at?: string
}

export interface ComposeProject extends DockerPayload {
  project?: string
  path?: string
  content?: string
  container_count?: number
  running_count?: number
  updated_at?: number
  managed?: boolean
  config_files?: string | string[]
  working_dir?: string
  status?: string
}

export interface RegistryImage extends DockerPayload {
  id?: string | number
  push_reference?: string
  repository?: string
  tag?: string
  architecture?: string
}

export interface ImageChoice extends DockerPayload {
  title: string
  value: string
  source: string
  registryImageId?: string | number
  registryRepository?: string
  registryTag?: string
}

export interface RegistryAccountOption {
  id: number
  name: string
  registry_url: string
  auth_enabled: boolean
  is_default: boolean
}

export interface DockerRestPayload extends DockerPayload {
  request_id?: string
  ok?: boolean
  resource?: string
  operation?: string
  result?: unknown
  data?: unknown
  error?: string
  message?: unknown
}

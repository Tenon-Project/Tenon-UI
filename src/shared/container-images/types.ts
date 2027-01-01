export type ContainerImageId = string | number
export type I18nParams = Record<string, unknown>

export interface PageResult<T> {
  list?: T[]
  currentPage?: number
  maxPage?: number
}

export interface ApiResponse<T> {
  data?: T
}

// Registry accounts historically return a bare array, unlike paginated images.
export function registryAccountList<T>(data: T[] | PageResult<T> | undefined): T[] | undefined {
  return Array.isArray(data) ? data : Array.isArray(data?.list) ? data.list : undefined
}

export interface LocalizedText {
  description?: string
  descriptionKey?: string
  descriptionParams?: I18nParams
}

export interface ContainerImageArtifact {
  id: ContainerImageId
  artifact_type: string
  file_name?: string
  size?: number
  uploaded?: boolean
  object_name?: string
}

export interface ContainerImagePlatform {
  digest: string
  os: string
  architecture: string
  variant?: string
}

export interface ContainerImageLayer {
  index: number
  digest: string
  command: string
  size: number
  empty: boolean
}

export interface ContainerImageLayerInfo {
  status: 'ready' | 'unavailable' | 'error'
  selected_digest: string
  created_at?: string
  platforms: ContainerImagePlatform[]
  layers: ContainerImageLayer[]
}

export interface ContainerImage extends LocalizedText {
  id: ContainerImageId
  name?: string
  repository: string
  tag: string
  architecture: string
  digest?: string
  status: string
  source_type: string
  source_reference?: string
  artifact_count?: number
  uploaded_artifact_count?: number
  total_size?: number
  updated_at?: string
  vulnerability_count: number
  immutable?: boolean
  media_type?: string
  push_reference?: string
  manifest_object?: string
  artifacts?: ContainerImageArtifact[]
  layer_info?: ContainerImageLayerInfo
  created_at?: string
  scan_status?: string
  scan_timestamp?: string | null
  total_vulnerabilities?: number
  critical_count?: number
  high_count?: number
  medium_count?: number
  low_count?: number
}

export interface ContainerImageVulnerability {
  id?: string
  vulnerability_id?: string
  severity?: string
  package_name?: string
  pkg_name?: string
  description?: string
}

export interface ContainerImageTaskProgress {
  stage?: string
  stageKey?: string
  stageParams?: I18nParams
  current?: number
  total?: number
}

export interface ContainerImageTask {
  id: ContainerImageId
  source_reference?: string
  target_repository?: string
  target_tag?: string
  architecture?: string
  status?: string
  progress?: ContainerImageTaskProgress
  created_at?: string
  finished_at?: string
  errorKey?: string
  errorParams?: I18nParams
  error_message?: string
  runner?: string
  node_uuid?: string
  group_id?: string | number
  context_url?: string
  dockerfile?: string
  build_context?: BuildContext
  build_context_version?: BuildContextVersion
}

export interface RegistryInfo {
  registry_url?: string
  registry_host?: string
  auth_configured?: boolean
  commandKeys?: string[]
  commands?: string[]
  noteKey?: string
}

export interface PushSession {
  id?: ContainerImageId
  repository?: string
  tag?: string
  architecture?: string
  auto_scope?: boolean
  published_pushes?: Record<string, { image_id: string, digest: string }>
  status?: string
  username?: string
  password?: string
  image?: string
  expires_at?: string
  created_at?: string
  last_used_at?: string
  registry_url?: string
  registry_host?: string
  commandKeys?: string[]
  commands?: string[]
}

export interface PullSession {
  registry_host?: string
  username?: string
  password?: string
  image?: string
}

export interface StsCredentialPayload {
  endpoint?: string
  bucket?: string
  prefix?: string
  mode?: string
  expires?: string | number
  credentials?: {
    access_key?: string
    secret_key?: string
    session_token?: string
  }
}

export interface BuildContext extends LocalizedText {
  id: ContainerImageId
  name: string
  default_branch?: string
  default_dockerfile?: string
  head_commit?: string
}

export interface BuildContextVersion {
  id: ContainerImageId
  version: string
  branch?: string
  dockerfile?: string
  status?: string
  commit_sha?: string
  commit_message?: string
  created_at?: string
}

export interface BuildContextFile {
  path: string
  size?: number
}

export interface BuildContextVersionUploadPrepare {
  upload_url: string
  version: {
    id: ContainerImageId
  }
}

export interface BuildTargetNode {
  label?: string
  name?: string
  value?: string
  uuid?: string
  description?: string
}

export interface BuildTargetGroup {
  label?: string
  name?: string
  value?: string | number
  id?: string | number
  description?: string
}

export interface BuildTaskPayload extends Record<string, unknown> {
  context_url?: string
  build_context_version_id?: ContainerImageId
  dockerfile: string
  target_repository: string
  target_tag: string
  architecture: string
  runner?: string
  node_uuid?: string
  group_id?: number
}

/** Docker 镜像仓库账户 */
export interface RegistryAccount {
  id: number
  name: string
  registry_url: string
  protocol: 'https' | 'http'
  auth_enabled: boolean
  username: string
  password?: string
  proxy_url?: string
  has_proxy_credentials?: boolean
  is_default: boolean
  is_insecure: boolean
  scope: 'global' | 'node'
  node_uuid?: string | null
  node_name?: string | null
  status: 'active' | 'failed'
  status_message: string
  last_verified_at?: string | null
  created_at?: string
  updated_at?: string
}

/** 创建仓库账户请求 */
export interface RegistryAccountCreatePayload {
  name: string
  registry_url: string
  protocol?: 'https' | 'http'
  auth_enabled?: boolean
  username?: string
  password?: string
  scope?: 'global' | 'node'
  node_uuid?: string | null
  is_insecure?: boolean
}

/** 更新仓库账户请求 */
export interface RegistryAccountUpdatePayload {
  name?: string
  registry_url?: string
  protocol?: 'https' | 'http'
  auth_enabled?: boolean
  username?: string
  password?: string
  proxy_url?: string
  proxy_username?: string
  proxy_secret?: string
  scope?: 'global' | 'node'
  node_uuid?: string | null
  is_insecure?: boolean
}

/**
 * Shared type definitions for install/setup wizard data structures.
 */

export interface InstallStatus {
  installed: boolean
  step?: string
  [key: string]: unknown
}

/** 单个后端安装步骤的状态（/api/install/status·state 的 progress.steps）。 */
export interface InstallProgressStep {
  step: string
  status: 'pending' | 'complete' | 'failed' | string
  data?: Record<string, unknown>
  updated_at?: string
}

/** 后端安装进度载荷：current_step 为后端步骤名（字符串），不是向导步号。 */
export interface InstallProgress {
  session_key: string
  current_step: string
  current_status: string
  steps: InstallProgressStep[]
}

/** /api/install/status 与 /api/install/state 的统一载荷。 */
export interface InstallStatePayload {
  installed: boolean
  installing: boolean
  webSite_name: string
  forceOTP_Bind: boolean
  progress: InstallProgress
}

export interface InstallInitialData {
  [key: string]: unknown
}

export interface CheckEnvPayload {
  [key: string]: unknown
}

export interface ValidateAdminPayload {
  username?: string
  password?: string
  email?: string
  [key: string]: unknown
}

export interface ValidateBasicConfigPayload {
  site_name?: string
  [key: string]: unknown
}

export interface ValidateDatabasePayload {
  type?: string
  host?: string
  port?: number
  name?: string
  user?: string
  password?: string
  [key: string]: unknown
}

export interface ValidateRedisPayload {
  host?: string
  port?: number
  password?: string
  db?: number
  [key: string]: unknown
}

export interface ValidateSecurityPayload {
  secret_key?: string
  [key: string]: unknown
}

export interface TestEmailPayload {
  host?: string
  port?: number
  user?: string
  password?: string
  from?: string
  use_tls?: boolean
  [key: string]: unknown
}

export interface ValidateExternalServicesPayload {
  [key: string]: unknown
}

export interface CompleteInstallPayload {
  [key: string]: unknown
}

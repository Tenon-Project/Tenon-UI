/**
 * Shared type definitions for settings-related data structures.
 */

export interface ServerConfig {
  init?: boolean
  installed: boolean | null
  webSite_name: string | null
  forceTwoFactorBind: boolean | null
  email_configured: boolean | null
  [key: string]: unknown
}

export interface SettingSchema {
  [key: string]: unknown
}

export interface EditSettingPayload {
  [key: string]: unknown
}

export interface ScreenConfig {
  layout?: Record<string, unknown>
  modules?: unknown[]
  [key: string]: unknown
}

export interface DashboardConfig {
  id: string
  name: string
  is_active?: boolean
  [key: string]: unknown
}

export interface DashboardConfigPayload {
  name?: string
  [key: string]: unknown
}

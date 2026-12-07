/**
 * Shared type definitions for auth-related data structures.
 */

export interface LoginPayload {
  username: string
  encrypted_password?: string
  /** 仅 http://localhost 且浏览器没有 WebCrypto 时允许的本地开发兼容字段。 */
  password?: string
  two_factor_code?: string
  two_factor_method?: string
  captcha?: Record<string, unknown>
  device_name?: string
}

export interface LoginResponse {
  access: string
  refresh: string
  user?: {
    id: number | string
    userName: string
    realName: string
    email: string
    permissions: string[]
    enable2FA: boolean
    roleId?: number | string | null
    roleIds?: Array<number | string>
    roleName?: string | null
    isNewUser?: boolean
  }
}

export interface TokenResponse {
  access: string
  refresh: string
}

export interface AuthStatus {
  authenticated: boolean
}

export interface PublicKeyResponse {
  algorithm?: string
  envelope_version?: string
  key_id: string
  public_key: string
  expires_at?: number
}

export interface WsTicketRequest {
  path?: string
  purpose?: string
  session_id?: string
}

export interface WsTicketResponse {
  ticket: string
}

export type NodeWsTicketKind = 'terminal' | 'live'

export interface NodeWsTicketRequest {
  kind: NodeWsTicketKind
  host?: string
  port?: number
  username?: string
  encrypted_password?: string
  cols?: number
  rows?: number
}

export interface NodeWsTicketResponse {
  ticket: string
  ws_url: string
  expires_in: number
}

export interface DownloadTicketResponse {
  ticket: string
}

export interface CaptchaChallengeResponse {
  id: string
  site_key?: string
  client_config?: Record<string, unknown>
  [key: string]: unknown
}

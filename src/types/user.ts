/**
 * Shared type definitions for user-related data structures.
 */

import type { UserPermissionSnapshot } from '@/types/permission'

export interface UserGroupBrief {
  id: number
  key: string
  name: string
  nameKey?: string
  weight: number
  badgeColor?: string
  builtin?: boolean
  contexts?: Record<string, string>
  expiresAt?: string | null
  expiresAtTs?: number | null
}

export interface UserProfile {
  id: number | string
  userName: string
  realName: string
  email: string
  phone?: string | null
  permissions: string[]
  enable2FA: boolean
  isSuperuser?: boolean
  maxWeight?: number
  groups?: UserGroupBrief[]
  groupIds?: number[]
  permissionSnapshot?: UserPermissionSnapshot | null
  roleId?: number | string | null
  roleIds?: Array<number | string>
  roleName?: string | null
  isNewUser?: boolean
  avatar?: string | null
  created_at?: string
  updated_at?: string
  [key: string]: unknown
}

export interface UserListItem {
  id: number | string
  userName: string
  realName: string
  email: string
  roleName?: string | null
  enable2FA?: boolean
  is_active?: boolean
  last_login?: string
  [key: string]: unknown
}

export interface UpdateUserInfoPayload {
  userName?: string
  realName?: string
  email?: string
  roleId?: number | string | null
  password?: string
  encrypted_password?: string
  [key: string]: unknown
}

export interface EditCurrentUserInfoPayload {
  data: {
    userName?: string
    email?: string | null
    phone?: string | null
  }
}

export interface AddUserPayload {
  userName: string
  password?: string
  encrypted_password?: string
  realName?: string
  email?: string
  phone?: string
  roleId?: number | string | null
  [key: string]: unknown
}

export interface LoginDevice {
  session_id: string
  device_name: string
  ip: string
  user_agent: string
  last_active: string
  is_current?: boolean
  [key: string]: unknown
}

export interface InitSendEmailPayload {
  email: string
  [key: string]: unknown
}

export interface SaveUserInfoPayload {
  userName?: string
  realName?: string
  email?: string
  password?: string
  code?: string
  [key: string]: unknown
}

export interface UpdatePasswordPayload {
  oldPassword?: string
  newPassword?: string
  oldEncryptedPassword?: string
  newEncryptedPassword?: string
  code?: string
  [key: string]: unknown
}

export type PasswordResetRequestId = string

export interface PasswordResetRequestListItem {
  id: PasswordResetRequestId
  userId: number
  userName?: string | null
  realName?: string | null
  email?: string | null
  requestIp?: string | null
  status: 'pending' | 'approved' | 'rejected' | 'used' | 'expired' | string
  createdAt: string
  expiresAt: string
}

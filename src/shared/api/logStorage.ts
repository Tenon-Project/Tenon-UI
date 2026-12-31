/** 系统设置 - 业务日志多后端存储与迁移 API 客户端。 */
import http from '@/shared/api/http'

const BASE = '/api/settings/log-storage'

export interface LogStorageConfig {
  profile_id: string
  driver: 'django' | 'clickhouse' | 'victorialogs'
  profile_revision: string
  endpoint: string | null
  database_name: string | null
  tenant_ref: string | null
  tls_profile: string | null
  credential_configured: boolean
  epoch: string
  active_migration_id: string | null
  capabilities: string[]
}

export interface LogStorageHealth {
  epoch: string
  read_state: 'up' | 'down' | 'degraded'
  write_state: 'up' | 'down' | 'recovering' | 'degraded'
  pending_count: string
  pending_bytes: string
  oldest_pending_at: string | null
  last_error_code: string | null
  confirmed_through: string | null
}

export interface LogMigrationJob {
  id: string
  source_ref: string
  source_kind: string
  target_epoch: string
  dry_run: boolean
  state: string
  version: string
  copied: string
  duplicates: string
  excluded: string
  failed: string
  checkpoint: Record<string, unknown> | null
  created_at: string
  finished_at: string | null
  errors: unknown[]
}

export function getLogStorageConfig() {
  return http.get(`${BASE}/config`)
}

export function getLogStorageHealth() {
  return http.get(`${BASE}/health`)
}

export function createLogProfile(payload: Record<string, unknown>, idempotencyKey: string, guardReceipt?: string) {
  const headers: Record<string, string> = { 'Idempotency-Key': idempotencyKey }
  if (guardReceipt) headers['X-Guard-Receipt'] = guardReceipt
  return http.post(`${BASE}/profiles`, payload, { headers })
}

export function updateLogProfile(profileId: string, payload: Record<string, unknown>, idempotencyKey: string, guardReceipt?: string) {
  const headers: Record<string, string> = { 'Idempotency-Key': idempotencyKey }
  if (guardReceipt) headers['X-Guard-Receipt'] = guardReceipt
  return http.post(`${BASE}/profiles/${encodeURIComponent(profileId)}`, payload, { headers })
}

export function submitLogProbe(profileId: string, profileRevision: string, idempotencyKey: string) {
  return http.post(
    `${BASE}/probes`,
    { profile_id: profileId, profile_revision: profileRevision },
    { headers: { 'Idempotency-Key': idempotencyKey } },
  )
}

export function getLogProbe(probeId: string) {
  return http.get(`${BASE}/probes/${encodeURIComponent(probeId)}`)
}

export function switchLogBackend(payload: Record<string, unknown>, idempotencyKey: string, guardReceipt?: string) {
  const headers: Record<string, string> = { 'Idempotency-Key': idempotencyKey }
  if (guardReceipt) headers['X-Guard-Receipt'] = guardReceipt
  return http.post(`${BASE}/switches`, payload, { headers })
}

export function createLogMigration(payload: Record<string, unknown>, idempotencyKey: string, guardReceipt?: string) {
  const headers: Record<string, string> = { 'Idempotency-Key': idempotencyKey }
  if (guardReceipt) headers['X-Guard-Receipt'] = guardReceipt
  return http.post(`${BASE}/migrations`, payload, { headers })
}

export function getLogMigration(jobId: string) {
  return http.get(`${BASE}/migrations/${encodeURIComponent(jobId)}`)
}

export function transitionLogMigration(
  jobId: string,
  action: 'pause' | 'resume' | 'cancel' | 'retry',
  expectedVersion: string,
  idempotencyKey: string,
  code?: string,
) {
  return http.post(
    `${BASE}/migrations/${encodeURIComponent(jobId)}/${action}`,
    code ? { expected_version: expectedVersion, code } : { expected_version: expectedVersion },
    { headers: { 'Idempotency-Key': idempotencyKey } },
  )
}

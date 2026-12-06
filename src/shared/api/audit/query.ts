import type { AuditLogQueryParams } from "@/types/audit";

type QueryValue = string | number | boolean | Array<string | number | boolean>

const isBlank = (value: unknown) => value === null || value === undefined || value === ''

export const normalizeAuditQueryParams = (
  params: AuditLogQueryParams = {},
): Record<string, QueryValue> => {
  const normalized: Record<string, QueryValue> = {}

  Object.entries(params).forEach(([key, value]) => {
    if (isBlank(value)) return

    if ((key === 'date_range' || key === 'date') && value && typeof value === 'object' && !Array.isArray(value)) {
      const range = value as { start?: unknown; end?: unknown }
      if (!isBlank(range.start)) normalized[`${key}[start]`] = String(range.start)
      if (!isBlank(range.end)) normalized[`${key}[end]`] = String(range.end)
      return
    }

    if (Array.isArray(value)) {
      if (value.length) normalized[key] = value.join(',')
      return
    }

    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      normalized[key] = value
    }
  })

  return normalized
}

import operationLogApi from '@/shared/api/audit/operation_log'
import { unwrapApiResponse } from '@/shared/api/response'
import type { AuditRegistry, AuditRegistryAction, AuditRegistryModule } from '@/types/audit'

export type AuditFilterOption = {
  label: string
  value: string
}

export const emptyAuditRegistry = (): AuditRegistry => ({
  categories: [],
  modules: [],
  actions: [],
  schemas: [],
})

export function auditRegistryLabel(item: { label?: string; labelKey?: string; id?: string }, translate: (key: string) => string): string {
  if (item.label) return item.label
  if (item.labelKey) {
    const translated = translate(item.labelKey)
    if (translated && translated !== item.labelKey) return translated
  }
  return item.id || ''
}

export async function loadAuditRegistryOptions(): Promise<AuditRegistry> {
  const data = unwrapApiResponse(await operationLogApi.loadAuditRegistry())
  return {
    categories: Array.isArray(data?.categories) ? data.categories : [],
    modules: Array.isArray(data?.modules) ? data.modules : [],
    actions: Array.isArray(data?.actions) ? data.actions : [],
    schemas: Array.isArray(data?.schemas) ? data.schemas : [],
  }
}

export function legacyModuleOptions(
  registry: AuditRegistry,
  translate: (key: string) => string,
  category?: string,
): AuditFilterOption[] {
  return (registry.modules || [])
    .filter((item: AuditRegistryModule) => !category || item.category === category)
    .map((item: AuditRegistryModule) => {
      const label = auditRegistryLabel(item, translate)
      return { label, value: label || item.id }
    })
    .filter((item) => Boolean(item.value))
}

export function legacyActionOptions(
  registry: AuditRegistry,
  translate: (key: string) => string,
  moduleLabel?: string,
): AuditFilterOption[] {
  const modules = registry.modules || []
  const selectedModuleIds = moduleLabel
    ? modules
        .filter((item) => auditRegistryLabel(item, translate) === moduleLabel)
        .map((item) => item.id)
    : []

  return (registry.actions || [])
    .filter((item: AuditRegistryAction) => !selectedModuleIds.length || selectedModuleIds.includes(item.auditModuleId))
    .map((item: AuditRegistryAction) => {
      const label = auditRegistryLabel(item, translate)
      return { label, value: label || item.id }
    })
    .filter((item) => Boolean(item.value))
}

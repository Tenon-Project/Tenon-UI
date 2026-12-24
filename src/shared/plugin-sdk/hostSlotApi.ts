import httpClient from '../api/http'
import { apiPluginsPath } from '../api/paths'

export interface HostSlotContribution {
  plugin_id: string
  slot_id: string
  component_path: string
  component_path_url: string
  frontend_version?: string
  frontend_dependencies?: string[]
  required_permissions: string[]
  props_schema: Record<string, unknown>
  slot_priority: number
}

export const RESERVED_HOST_SLOT_IDS = [
  'settings.workspace-runtime.environment-images',
  'node.detail.tabs',
  'dashboard.sections',
  'group.detail.tabs',
  'user.profile.tabs',
] as const

export type ReservedHostSlotId = typeof RESERVED_HOST_SLOT_IDS[number]

export function isReservedHostSlotId(value: string): value is ReservedHostSlotId {
  return (RESERVED_HOST_SLOT_IDS as readonly string[]).includes(value)
}

export async function fetchSlotContributions(slotId: string): Promise<HostSlotContribution[]> {
  if (!slotId) return []
  const url = apiPluginsPath(`/slots/${encodeURIComponent(slotId)}/`)
  try {
    const response = await httpClient.get(url)
    const list = response?.data
    if (!Array.isArray(list)) return []
    return list.filter((item: any) => item && typeof item === 'object') as HostSlotContribution[]
  } catch {
    return []
  }
}

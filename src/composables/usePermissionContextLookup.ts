/**
 * 权限上下文名称解析与资源选项加载 Composable。
 *
 * 将 `node_group` ID 与 `node` UUID 映射为可读名称，避免在权限规则表、
 * 成员关系表与排查表单中暴露原始内部标识；支持 60s TTL 刷新与大分页加载。
 */
import { ref } from 'vue'

export interface ContextTargetOption {
  value: string
  title: string
  subtitle: string
}

const CACHE_TTL_MS = 60_000

const nodeGroupNameMap = ref<Record<string, string>>({})
const nodeNameMap = ref<Record<string, string>>({})
let nodeGroupsLoadedAt = 0
let nodesLoadedAt = 0
let nodeGroupInflight: Promise<ContextTargetOption[]> | null = null
let nodeInflight: Promise<ContextTargetOption[]> | null = null

export function clearPermissionContextCache(): void {
  nodeGroupNameMap.value = {}
  nodeNameMap.value = {}
  nodeGroupsLoadedAt = 0
  nodesLoadedAt = 0
}

export function usePermissionContextLookup() {
  async function loadNodeGroupOptions(search = '', force = false): Promise<ContextTargetOption[]> {
    const keyword = search.trim()
    if (!keyword && !force && nodeGroupInflight) {
      return nodeGroupInflight
    }
    const run = async (): Promise<ContextTargetOption[]> => {
      try {
        const { default: nodeGroupApi } = await import('@/shared/api/node_group')
        const res = typeof nodeGroupApi.getNodeGroupListApi === 'function'
          ? await nodeGroupApi.getNodeGroupListApi({ search: keyword, page: 1, pageSize: 200 }, { suppressErrorToast: true })
          : await nodeGroupApi.get_node_group_list(keyword, 1)
        const list = Array.isArray(res?.data?.list) ? res.data.list : []
        const nextMap = { ...nodeGroupNameMap.value }
        const options: ContextTargetOption[] = []
        for (const item of list as Array<Record<string, unknown>>) {
          const rawId = item.id ?? item.group_id
          if (rawId === undefined || rawId === null || rawId === '') continue
          const value = String(rawId)
          const name = String(item.name || item.group_name || `#${value}`).trim()
          const desc = String(item.description || item.group_desc || '').trim()
          nextMap[value] = name
          options.push({
            value,
            title: name,
            subtitle: desc || `#${value}`,
          })
        }
        nodeGroupNameMap.value = nextMap
        if (!keyword) nodeGroupsLoadedAt = Date.now()
        return options
      } catch {
        return []
      }
    }
    if (!keyword) {
      nodeGroupInflight = run().finally(() => {
        nodeGroupInflight = null
      })
      return nodeGroupInflight
    }
    return run()
  }

  async function loadNodeOptions(search = '', force = false): Promise<ContextTargetOption[]> {
    const keyword = search.trim()
    if (!keyword && !force && nodeInflight) {
      return nodeInflight
    }
    const run = async (): Promise<ContextTargetOption[]> => {
      try {
        const { default: nodeManager } = await import('@/shared/api/node_manager')
        const res = await nodeManager.get_base_node_list(keyword, 1, 200, { suppressErrorToast: true })
        const list = Array.isArray(res?.data?.list) ? res.data.list : []
        const nextMap = { ...nodeNameMap.value }
        const options: ContextTargetOption[] = []
        for (const item of list as Array<Record<string, unknown>>) {
          const uuid = String(item.uuid || '').trim()
          if (!uuid) continue
          const name = String(item.name || (typeof item.hostname === 'string' ? item.hostname : '') || uuid).trim()
          const host = (typeof item.hostname === 'string' && item.hostname.trim())
            || (typeof item.group === 'string' && item.group.trim())
            || ''
          nextMap[uuid] = name
          options.push({
            value: uuid,
            title: name,
            subtitle: host && host !== name ? host : uuid.slice(0, 8),
          })
        }
        nodeNameMap.value = nextMap
        if (!keyword) nodesLoadedAt = Date.now()
        return options
      } catch {
        return []
      }
    }
    if (!keyword) {
      nodeInflight = run().finally(() => {
        nodeInflight = null
      })
      return nodeInflight
    }
    return run()
  }

  function warmContextLabels(contextsList: Array<Record<string, string> | undefined>): void {
    const now = Date.now()
    let needGroups = false
    let needNodes = false
    for (const ctx of contextsList) {
      if (!ctx) continue
      if (ctx.node_group && (!nodeGroupNameMap.value[ctx.node_group] || now - nodeGroupsLoadedAt > CACHE_TTL_MS)) {
        needGroups = true
      }
      if (ctx.node && (!nodeNameMap.value[ctx.node] || now - nodesLoadedAt > CACHE_TTL_MS)) {
        needNodes = true
      }
    }
    if (needGroups) void loadNodeGroupOptions('', true)
    if (needNodes) void loadNodeOptions('', true)
  }

  function formatContextValue(key: string, value: string): string {
    if (key === 'node_group' && nodeGroupNameMap.value[value]) {
      return nodeGroupNameMap.value[value]
    }
    if (key === 'node' && nodeNameMap.value[value]) {
      return nodeNameMap.value[value]
    }
    return value
  }

  function formatContextBadge(
    key: string,
    value: string,
    translate?: (i18nKey: string) => string,
  ): string {
    const displayValue = formatContextValue(key, value)
    if (key === 'node_group') {
      const label = translate ? translate('permissionManagement.contexts.nodeGroupShort') : 'node_group'
      return `${label}: ${displayValue}`
    }
    if (key === 'node') {
      const label = translate ? translate('permissionManagement.contexts.nodeShort') : 'node'
      return `${label}: ${displayValue}`
    }
    return `${key}: ${displayValue}`
  }

  return {
    nodeGroupNameMap,
    nodeNameMap,
    loadNodeGroupOptions,
    loadNodeOptions,
    warmContextLabels,
    formatContextValue,
    formatContextBadge,
  }
}

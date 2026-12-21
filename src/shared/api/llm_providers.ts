/**
 * LLM 供应商与模型目录 API。
 *
 * 供应商是宿主级共享配置：Agent 对话、行内补全、终端审计与 Guard 语义评估
 * 共用同一份目录。本模块只做请求与选项投影，不导入任何 UI 层。
 */
import axios from '@/shared/api/http'
import { apiPath } from '@/shared/api/paths'

/** 供应商下拉选项。 */
export interface LlmProviderOption {
  /** 供应商标识（provider_key），提交给配置字段的值。 */
  value: string
  /** 展示文案；停用供应商带状态后缀。 */
  title: string
  /** 是否启用。 */
  enabled: boolean
  /** 模型目录条数。 */
  model_count: number
}

/** 某个供应商目录里的模型选项。 */
export interface LlmProviderModelOption {
  /** 模型名，提交给配置字段的值。 */
  value: string
  /** 展示文案；含上下文窗口提示。 */
  title: string
  /** 上下文窗口；未声明为 0。 */
  context_window: number
}

function normalizeProviderOption(item: unknown): LlmProviderOption | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null
  const record = item as Record<string, unknown>
  const value = String(record.value ?? record.id ?? '').trim()
  if (!value) return null
  const title = String(record.title ?? record.name ?? value).trim() || value
  return {
    value,
    title,
    enabled: record.enabled !== false,
    model_count: Number(record.model_count) || 0,
  }
}

function normalizeModelOption(item: unknown): LlmProviderModelOption | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null
  const record = item as Record<string, unknown>
  const value = String(record.value ?? record.name ?? record.id ?? '').trim()
  if (!value) return null
  const title = String(record.title ?? record.name ?? value).trim() || value
  return {
    value,
    title,
    context_window: Number(record.context_window) || 0,
  }
}

function extractOptions(payload: unknown): unknown[] {
  const queue: unknown[] = [payload]
  const visited = new Set<unknown>()
  while (queue.length > 0) {
    const candidate = queue.shift()
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate) || visited.has(candidate)) continue
    visited.add(candidate)
    const record = candidate as Record<string, unknown>
    for (const key of ['options', 'items']) {
      const value = record[key]
      if (Array.isArray(value)) return value
    }
    if (record.data !== undefined && record.data !== candidate) queue.push(record.data)
  }
  return []
}

/** 读取全部 LLM 供应商选项。 */
export async function listLlmProviders(): Promise<LlmProviderOption[]> {
  const res = await axios.get(apiPath('/llm/providers'))
  return extractOptions(res)
    .map(normalizeProviderOption)
    .filter((item): item is LlmProviderOption => Boolean(item))
}

/** 读取指定供应商目录里已启用的模型选项。 */
export async function listLlmProviderModels(providerKey: string): Promise<LlmProviderModelOption[]> {
  const key = String(providerKey || '').trim()
  if (!key) return []
  const res = await axios.get(apiPath('/llm/providers/models'), {
    params: { provider_key: key },
  })
  return extractOptions(res)
    .map(normalizeModelOption)
    .filter((item): item is LlmProviderModelOption => Boolean(item))
}

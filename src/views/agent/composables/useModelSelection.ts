/**
 * 会话的模型选择。
 *
 * 一个供应商可以挂多个模型，因此选中值用 `provider::model` 复合键；
 * 未配置模型目录的旧数据回退为纯 `provider_key`。这份逻辑与布局无关，
 * 抽出来后便于单独测试，也让工作区组件只做接线。
 */
import { computed, ref, type ComputedRef, type Ref } from 'vue'

import type { AgentModelOption, AgentApiClient } from '../types/api.ts'
import { modelSelectionKey, splitModelSelectionKey } from '../types/api.ts'
import type { AgentSession } from '../types/session.ts'

export interface UseModelSelectionOptions {
  api: AgentApiClient
  /** 当前会话；无会话时为 null。 */
  session: () => AgentSession | null
  /** 当前会话 ID；空表示无会话。 */
  sessionId: () => string
  /**
   * 会话的 provider/model 已在服务端更新后同步本地状态。
   *
   * @param sessionId 目标会话。
   * @param providerKey 供应商键。
   * @param modelName 模型名。
   * @param updated 服务端返回的最新会话投影；用于回写乐观版本号。
   */
  onProviderReplaced: (sessionId: string, providerKey: string, modelName: string, updated?: AgentSession) => void
  /** 失败提示。 */
  notify: (text: string, type: 'success' | 'error' | 'warning' | 'info') => void
  /** 失败文案。 */
  switchFailedText: string
}

export interface UseModelSelectionResult {
  /** 可选模型列表。 */
  options: Ref<AgentModelOption[]>
  /** 当前选中的复合键。 */
  selected: Ref<string>
  /** 选择器是否可用（列表非空）。 */
  hasOptions: ComputedRef<boolean>
  /** 读取模型列表并按会话/服务端默认值初始化选中项。 */
  load: () => Promise<void>
  /** 切换模型。 */
  change: (selection: string) => Promise<void>
  /** 把当前选择同步到刚物化的会话（草稿态改过模型后生效）。 */
  sync: () => Promise<void>
}

/**
 * 管理会话的模型选择。
 *
 * @param options 依赖注入。
 * @returns 可选模型、选中项与操作方法。
 */
export function useModelSelection(options: UseModelSelectionOptions): UseModelSelectionResult {
  const list = ref<AgentModelOption[]>([])
  const selected = ref('')

  const hasOptions = computed(() => list.value.length > 0)

  async function load() {
    try {
      const payload = await options.api.listModels()
      list.value = Array.isArray(payload.models) ? payload.models : []
      if (selected.value) return

      const session = options.session()
      // 会话已记录选择时优先用它（含具体模型），否则退回服务端默认模型。
      if (session?.provider_key) {
        selected.value = modelSelectionKey({
          provider_key: session.provider_key,
          model_name: session.model_name || '',
          display_name: '',
          context_window: 0,
          supports_tools: true,
        })
        return
      }
      const defaultKey = String(payload.default_selection || payload.default_provider_key || '')
      if (!defaultKey) return
      const defaultOption = list.value.find(
        (item) => item.selection_key === defaultKey || modelSelectionKey(item) === defaultKey,
      )
      selected.value = defaultOption ? modelSelectionKey(defaultOption) : defaultKey
    } catch {
      // 列表拉取失败时选择器自行隐藏，不影响会话主流程。
      list.value = []
    }
  }

  async function change(selection: string) {
    if (!selection || selection === selected.value) return
    const sessionId = options.sessionId()
    const previous = selected.value
    selected.value = selection
    if (!sessionId) return
    try {
      const { providerKey, modelName } = splitModelSelectionKey(selection)
      const updated = await options.api.updateSessionProvider(sessionId, selection, options.session()?.version)
      options.onProviderReplaced(sessionId, providerKey, modelName, updated)
    } catch {
      selected.value = previous
      options.notify(options.switchFailedText, 'error')
    }
  }

  /**
   * 把当前已选模型同步到刚物化的会话。
   *
   * 草稿态下 `change` 只更新本地选中项（没有会话可写）；会话创建后调用
   * 本方法补写。仅当会话还没有自己的选择、且本地选择与服务端不一致时
   * 才发起更新，避免覆盖会话已有选择或做无谓写入。
   */
  async function sync() {
    const session = options.session()
    if (!session || (session.provider_key && session.model_name)) return
    if (!selected.value) return
    const sessionKey = session.provider_key ? modelSelectionKey({
      provider_key: session.provider_key,
      model_name: session.model_name || '',
      display_name: '',
      context_window: 0,
      supports_tools: true,
    }) : ''
    if (sessionKey === selected.value) return
    try {
      const { providerKey, modelName } = splitModelSelectionKey(selected.value)
      const updated = await options.api.updateSessionProvider(session.id, selected.value, session.version)
      options.onProviderReplaced(session.id, providerKey, modelName, updated)
    } catch {
      options.notify(options.switchFailedText, 'error')
    }
  }

  return { options: list, selected, hasOptions, load, change, sync }
}
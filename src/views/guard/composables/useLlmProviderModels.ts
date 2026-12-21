/**
 * 供应商 / 模型联动状态管理。
 *
 * 供应商列表与模型目录都来自宿主 LLM 配置。供应商切换时模型必须清空并
 * 重拉新供应商的目录——旧模型名不属于新供应商，提交上去会在运行期报错。
 */
import { ref, type Ref } from 'vue'

import {
  listLlmProviderModels,
  listLlmProviders,
  type LlmProviderModelOption,
  type LlmProviderOption,
} from '@/shared/api/llm_providers'

export interface UseLlmProviderModelsOptions {
  /** 当前已保存或正在编辑的供应商标识。 */
  providerKey: () => string
  /** 供应商或模型需要被清空时回调（例如切换供应商）。 */
  onProviderChanged?: () => void
}

export interface UseLlmProviderModelsResult {
  /** 供应商选项。 */
  providers: Ref<LlmProviderOption[]>
  /** 当前供应商的模型选项。 */
  models: Ref<LlmProviderModelOption[]>
  /** 供应商列表加载中。 */
  providersLoading: Ref<boolean>
  /** 模型列表加载中。 */
  modelsLoading: Ref<boolean>
  /** 供应商列表加载失败信息；空串表示正常。 */
  providersError: Ref<string>
  /** 模型列表加载失败信息；空串表示正常。 */
  modelsError: Ref<string>
  /** 重新加载供应商列表与当前供应商的模型目录。 */
  reload: () => Promise<void>
  /** 仅重拉指定供应商的模型目录，不清空当前已选模型。 */
  reloadModels: (providerKey: string) => Promise<void>
  /** 供应商变化后清空模型并重拉模型目录。 */
  handleProviderChange: (providerKey: string) => Promise<void>
}

/** 生成错误提示文案。 */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * 管理一对「供应商 → 模型」联动下拉的状态。
 *
 * @param options 依赖注入：读取当前供应商并处理切换回调。
 * @returns 选项、加载状态与联动方法。
 */
export function useLlmProviderModels(options: UseLlmProviderModelsOptions): UseLlmProviderModelsResult {
  const providers = ref<LlmProviderOption[]>([])
  const models = ref<LlmProviderModelOption[]>([])
  const providersLoading = ref(false)
  const modelsLoading = ref(false)
  const providersError = ref('')
  const modelsError = ref('')

  let providersRequestId = 0
  let modelsRequestId = 0

  async function loadModels(providerKey: string): Promise<void> {
    const requestId = ++modelsRequestId
    modelsLoading.value = true
    modelsError.value = ''
    try {
      const items = await listLlmProviderModels(providerKey)
      if (requestId !== modelsRequestId) return
      models.value = items
    } catch (error) {
      if (requestId !== modelsRequestId) return
      // 刷新失败时保留上次成功的模型列表，只剩错误提示可重试。
      modelsError.value = errorMessage(error)
    } finally {
      if (requestId === modelsRequestId) modelsLoading.value = false
    }
  }

  async function loadProviders(): Promise<boolean> {
    const requestId = ++providersRequestId
    providersLoading.value = true
    providersError.value = ''
    try {
      const items = await listLlmProviders()
      if (requestId !== providersRequestId) return false
      providers.value = items
      return true
    } catch (error) {
      if (requestId !== providersRequestId) return false
      // 刷新失败时保留上次成功的供应商选项，避免下拉条目整批消失。
      providersError.value = errorMessage(error)
      return true
    } finally {
      if (requestId === providersRequestId) providersLoading.value = false
    }
  }

  async function reload(): Promise<void> {
    if (!(await loadProviders())) return
    await loadModels(options.providerKey())
  }

  async function handleProviderChange(providerKey: string): Promise<void> {
    options.onProviderChanged?.()
    models.value = []
    modelsError.value = ''
    await loadModels(providerKey)
  }

  return {
    providers,
    models,
    providersLoading,
    modelsLoading,
    providersError,
    modelsError,
    reload,
    reloadModels: loadModels,
    handleProviderChange,
  }
}

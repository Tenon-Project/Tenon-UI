<template>
  <component :is="component" :tool="renderedTool" @action="handleAction" />
</template>

<script setup lang="ts">
import { computed, markRaw, onBeforeUnmount, shallowRef, watch } from 'vue'
import type { Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { agentApiPath } from '@/shared/api/paths'
import { resolveToolCardLoader } from '@/components/agent/toolCardsRegistry'
import GenericToolCard from './GenericToolCard.vue'
import { normalizeToolCall } from './toolCardUtils.ts'

/** 工具调用入参是事件载荷的宽松形态，字段由 normalizeToolCall 归一。 */
type ToolCallLike = Record<string, unknown>

/** 后端 `/api/agent/tool-cards` 下发的卡片元数据。 */
interface ToolCardSpec {
  card_key: string
  kind?: string
  tool_names: string[]
  operation_ids: string[]
  statuses: string[]
  priority: number
  label_key?: string
}

/** 业务信封的内层数据：`{ list }`。 */
interface ToolCardPayload {
  list?: ToolCardSpec[]
}

/** 卡片元数据是宿主启动期拉一次就够的静态数据。 */
let specsPromise: Promise<ToolCardSpec[]> | null = null

function loadSpecs(): Promise<ToolCardSpec[]> {
  if (!specsPromise) {
    specsPromise = import('@/shared/api/http')
      .then(({ default: http }) => http.get<unknown>(agentApiPath('/tool-cards')))
      .then((response) => {
        // http 拦截器返回业务响应，卡片列表位于 response.data.list。
        const payload = response?.data as ToolCardPayload | undefined
        const list = payload?.list
        return Array.isArray(list) ? list : []
      })
      .catch(() => {
        // 注册表拉取失败时全部退化为通用卡，不影响会话可用性。
        specsPromise = null
        return [] as ToolCardSpec[]
      })
  }
  return specsPromise
}

const props = withDefaults(defineProps<{
  call: ToolCallLike
  index?: number
}>(), {
  index: 0,
})
const emit = defineEmits<{
  action: [payload: Record<string, unknown>]
}>()

const { t } = useI18n()
const tool = computed(() => normalizeToolCall(props.call, props.index))
const component = shallowRef<Component>(markRaw(GenericToolCard))
let resolutionVersion = 0

//: 旧 ops 工具用 operation 承载动作标识，这些工具名共用同一组动作卡。
const operationModuleToolNames = new Set([
  'read_operation_module',
  'write_operation_module',
  'system_operation_module',
])

/** 归一化后的工具调用形态。 */
type NormalizedTool = ReturnType<typeof normalizeToolCall>

function operationId(item: NormalizedTool): string {
  const candidates = [
    item.args.operation_id,
    item.resultRecord.operation_id,
    item.metadata.operation_id,
  ]
  return candidates.find((value) => typeof value === 'string' && value.trim())?.trim() || ''
}

function presentationTool(item: NormalizedTool): NormalizedTool {
  if (!operationModuleToolNames.has(item.key)) return item
  const invocationArguments = item.args.arguments
  if (!invocationArguments || typeof invocationArguments !== 'object' || Array.isArray(invocationArguments)) return item
  return {
    ...item,
    args: {
      ...(invocationArguments as Record<string, unknown>),
      operation_id: operationId(item),
    },
  }
}

/**
 * 判断卡片是否匹配当前工具调用。
 *
 * 内容卡按工具名或动作标识匹配，状态卡只按状态匹配。
 *
 * @param spec 后端下发的卡片元数据。
 * @returns 是否匹配。
 */
function matchesRenderer(spec: ToolCardSpec): boolean {
  const current = tool.value
  const currentOperationId = operationId(current)

  if (spec.kind === 'status') {
    return spec.statuses.includes(String(current.status || ''))
  }

  const matchesTool = spec.tool_names.includes(current.key)
  const matchesOperation = operationModuleToolNames.has(current.key)
    && spec.tool_names.includes('operation_module')
  // 工具名未匹配时，使用动作标识匹配只带该标识的历史载荷。
  if (!matchesTool && !matchesOperation) {
    if (!spec.operation_ids.length || !spec.operation_ids.includes(currentOperationId)) return false
  }

  if (spec.statuses.length && !spec.statuses.includes(String(current.status || ''))) return false
  return true
}

const renderedTool = computed(() => ({
  ...presentationTool(tool.value),
  // 卡片注册表可以给更贴切的标题文案（后端 label_key），没命中就沿用原标题。
  title: matchedLabelKey.value ? t(matchedLabelKey.value) : tool.value.title,
}))

const matchedLabelKey = shallowRef('')

async function resolveComponent() {
  const currentVersion = ++resolutionVersion
  component.value = markRaw(GenericToolCard)
  matchedLabelKey.value = ''

  const specs = await loadSpecs()
  if (currentVersion !== resolutionVersion) return

  const match = specs
    .filter(matchesRenderer)
    .sort((left, right) => right.priority - left.priority)[0]
  if (!match) return

  const loader = resolveToolCardLoader(match.card_key)
  if (!loader) {
    console.warn(`工具卡片 ${match.card_key} 未编译进宿主，使用通用样式`)
    return
  }

  try {
    const loaded = await loader()
    if (currentVersion !== resolutionVersion) return
    matchedLabelKey.value = String(match.label_key || '')
    component.value = markRaw(loaded.default as Component)
  } catch (error) {
    console.warn(`工具卡片 ${match.card_key} 加载失败，使用通用样式`, error)
  }
}

function handleAction(payload: Record<string, unknown>) {
  emit('action', {
    ...(payload || {}),
    tool: payload?.tool || renderedTool.value,
  })
}

watch(() => [
  tool.value.key,
  operationId(tool.value),
  tool.value.status,
  tool.value.sourcePluginId,
], resolveComponent, {
  immediate: true,
})

onBeforeUnmount(() => {
  resolutionVersion += 1
})
</script>

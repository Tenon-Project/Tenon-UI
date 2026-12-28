<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
/**
 * 供应商（模型服务）管理面板。
 *
 * 交互对照用户给定的产品形态：
 * - 顶部列表：一眼看到每个供应商的协议、默认与启用状态；
 * - 编辑表单：API 密钥直接填（明文只提交一次，后端写入宿主 Secret 库
 *   并回填引用），Base URL / API 协议 / 模型目录分组呈现；
 * - 模型目录：每个模型可配上下文窗口、最大输出 token、输入类型（文本/图片）
 *   与启用开关，支持逐条增删。
 */
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import notify from '@/scripts/utils/message'
import {
  createAgentProvider,
  deleteAgentProvider,
  listAgentProviders,
  testAgentProvider,
  testAgentProviderConfig,
  updateAgentProvider,
} from '../services/agentConfigApi.ts'
import AgentDangerConfirmDialog from './AgentDangerConfirmDialog.vue'

/** 供应商目录里的一个模型。 */
interface ProviderModel {
  id: string
  name: string
  display_name: string
  context_window: number
  max_output_tokens: number
  input_types: string[]
  supports_tools: boolean
  enabled: boolean
  /** 是否支持思考（reasoning）；False 时调用方不得传思考参数。 */
  supports_reasoning: boolean
  /** 声明支持的思考档位（与适配器 thinking_mode 取值一致）。 */
  reasoning_levels: string[]
}

interface ProviderRecord {
  id: string
  provider_key: string
  display_name: string
  endpoint_type: string
  base_url?: string
  model_name?: string
  models?: ProviderModel[]
  has_secret?: boolean
  is_default: boolean
  enabled: boolean
  version: number
  created_at?: string
}

interface Props {
  apiBase: string
  canManageGlobal?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  canManageGlobal: false,
})
const { t } = useI18n()
const emit=defineEmits<{dirty:[value:boolean];busy:[value:boolean];saved:[]}>()

const providers = ref<ProviderRecord[]>([])
const loading = ref(false)
const saving = ref(false)
const formOpen = ref(false)
const deleteOpen = ref(false)
const editingId = ref<string | null>(null)
const editingVersion = ref<number | null>(null)
const pendingDelete = ref<ProviderRecord | null>(null)
const formError = ref('')
const message = ref<{ text: string; type: 'success' | 'error' | 'info' }>({ text: '', type: 'info' })
watch(message,({text,type})=>{if(!text) return;if(type==='success') void notify.showSuccess(null,text);else if(type==='error') void notify.showError(null,text);else void notify.showInfo(null,text)})

/**
 * API 协议选项。
 *
 * 必须与后端 `AgentProviderCreateSerializer.endpoint_type` 的 ChoiceField
 * 白名单严格一致：多一个选项就等于给用户一个必然 400 的表单值。
 * 「OpenAI 兼容」已覆盖自建/第三方端点，无需再单列 custom。
 */
const endpointTypes = computed(() => [
  { title: t('agent.config.providers.protocolOpenai'), value: 'openai' },
  { title: t('agent.config.providers.protocolAnthropic'), value: 'anthropic' },
])

/** 思考档位白名单（与后端 REASONING_LEVELS 一致），按低到高排列。 */
const REASONING_LEVELS: readonly string[] = ['off', 'low', 'medium', 'high', 'max', 'xhigh']

/** 思考档位下拉多选的选项。 */
const reasoningLevelItems = computed(() => REASONING_LEVELS.map((level) => ({
  title: reasoningLevelLabel(level),
  value: level,
})))

/** 新建/编辑表单；apiKey 只在本次提交时存在，不回填。 */
const form = ref({
  provider_key: '',
  display_name: '',
  endpoint_type: 'openai',
  base_url: '',
  apiKey: '',
  model_name: '',
  models: [] as ProviderModel[],
  is_default: false,
  enabled: true,
})

function i18nText(key: string, fallback: string, params?: Record<string, unknown>) {
  const translated = t(key, params || {})
  const value = typeof translated === 'string' ? translated : String(translated ?? '')
  const text = value && value !== key ? value : fallback
  if (!params) return text
  return Object.entries(params).reduce(
    (result, [name, paramValue]) => result.replace(new RegExp(`\\{${name}\\}`, 'g'), String(paramValue ?? '')),
    text,
  )
}

/** 归一化服务端返回的模型条目，补齐前端渲染需要的字段。 */
function normalizeModel(raw: Partial<ProviderModel>): ProviderModel {
  const name = String(raw.name || '').trim()
  const inputTypes = Array.isArray(raw.input_types) && raw.input_types.length ? raw.input_types : ['text']
  const levels = Array.isArray(raw.reasoning_levels) ? raw.reasoning_levels.filter((item) => REASONING_LEVELS.includes(item)) : []
  return {
    id: String(raw.id || name),
    name,
    display_name: String(raw.display_name || name),
    context_window: Number(raw.context_window || 0),
    max_output_tokens: Number(raw.max_output_tokens || 0),
    input_types: inputTypes,
    supports_tools: raw.supports_tools !== false,
    enabled: raw.enabled !== false,
    // 支持思考由档位派生：有档位即支持
    supports_reasoning: levels.length > 0,
    reasoning_levels: levels,
  }
}

let formGeneration=0
let creationKey=''

function invalidateFormRequests():void {
  formGeneration+=1
  probing.value=false
  fetchingModels.value=false
}

function resetForm() {
  invalidateFormRequests()
  creationKey=crypto.randomUUID()
  editingId.value = null
  editingVersion.value = null
  formError.value = ''
  form.value = {
    provider_key: '',
    display_name: '',
    endpoint_type: 'openai',
    base_url: '',
    apiKey: '',
    model_name: '',
    models: [],
    is_default: false,
    enabled: true,
  }
}

function openCreate() {
  resetForm()
  formOpen.value = true
}

function openEdit(provider: ProviderRecord) {
  invalidateFormRequests()
  editingId.value = provider.id
  editingVersion.value = provider.version
  formError.value = ''
  form.value = {
    provider_key: provider.provider_key || '',
    display_name: provider.display_name || '',
    endpoint_type: provider.endpoint_type || 'openai',
    base_url: provider.base_url || '',
    // 密钥永不回填：留空表示沿用已保存的密钥。
    apiKey: '',
    model_name: provider.model_name || '',
    models: (provider.models || []).map(normalizeModel),
    is_default: Boolean(provider.is_default),
    enabled: Boolean(provider.enabled),
  }
  formOpen.value = true
}

function closeFormDialog() {
  if (saving.value) return
  invalidateFormRequests()
  formOpen.value = false
  form.value.apiKey=''
}

/** 勾选框布尔值：v-checkbox 用数组 model，这里做单项开关。 */
function hasInputType(model: ProviderModel, type: string): boolean {
  return model.input_types.includes(type)
}

function setInputType(model: ProviderModel, type: string, enabled: boolean) {
  const next = new Set(model.input_types)
  if (enabled) next.add(type)
  else next.delete(type)
  // 至少保留文本输入，避免出现无法接收任何内容能力的模型。
  if (next.size === 0) next.add('text')
  model.input_types = Array.from(next)
}

/** 思考档位的展示名（低到高）。 */
function reasoningLevelLabel(level: string): string {
  const titles: Record<string, string> = {
    off: i18nText('agent.config.providers.reasoningOff', '关闭 (off)'),
    low: i18nText('agent.config.providers.reasoningLow', '低 (low)'),
    medium: i18nText('agent.config.providers.reasoningMedium', '中 (medium)'),
    high: i18nText('agent.config.providers.reasoningHigh', '高 (high)'),
    max: i18nText('agent.workspace.thinking.max.label', '最高'),
    xhigh: i18nText('agent.config.providers.reasoningXhigh', '极高 (xhigh)'),
  }
  return titles[level] || level
}

/** 思考档位下拉更新：levels 非空即声明支持思考（supports_reasoning 派生）。 */
function setReasoningLevels(levels: string[]) {
  modelForm.value.reasoning_levels = levels.filter((level) => REASONING_LEVELS.includes(level))
}

async function fetchProviders() {
  loading.value = true
  try {
    const rows = await listAgentProviders(
      props.apiBase,
      i18nText('agent.config.providers.loadFailed', '供应商加载失败'),
    )
    providers.value = rows.map((row) => ({
      ...row,
      models: (row.models || []).map(normalizeModel),
    }))
  } catch (error) {
    message.value = { text: error instanceof Error ? error.message : i18nText('agent.config.providers.loadFailed', '供应商加载失败'), type: 'error' }
  } finally {
    loading.value = false
  }
}

/** 只提交后端声明的字段，避免未知字段被拒。 */
function buildPayload(): Record<string, unknown> {
  const models = form.value.models
    .map(normalizeModel)
    .filter((item) => item.name.trim())
    .map((item, index) => ({
      id: item.id || item.name,
      name: item.name.trim(),
      display_name: item.display_name.trim() || item.name.trim(),
      context_window: Math.max(0, Math.trunc(item.context_window || 0)),
      max_output_tokens: Math.max(0, Math.trunc(item.max_output_tokens || 0)),
      input_types: item.input_types.length ? item.input_types : ['text'],
      supports_tools: item.supports_tools,
      enabled: item.enabled,
      // 支持思考由档位派生：选了档位即支持，全空即不支持
      supports_reasoning: item.reasoning_levels.length > 0,
      reasoning_levels: item.reasoning_levels,
      _order: index,
    }))
    .map(({ _order, ...rest }) => rest)
  // 字段集必须与后端 serializer 白名单严格一致：多一个键会被
  // RejectUnknownFieldsMixin 直接判 400。`model_name` 由后端从
  // models[0] 推导，`secret_ref` 是插件时代的遗留（宿主用 provider_key
  // 关联凭据），都不该提交。
  return {
    display_name: form.value.display_name.trim(),
    endpoint_type: form.value.endpoint_type || 'openai',
    base_url: form.value.base_url.trim(),
    api_key: form.value.apiKey,
    models,
    is_default: form.value.is_default,
    enabled: form.value.enabled,
  }
}

async function saveProvider() {
  // 防重入：表单 submit 与保存按钮都会触发本函数，双击也会。
  if (saving.value) return
  formError.value = ''
  if (!form.value.provider_key.trim() && !editingId.value) {
    formError.value = i18nText('agent.config.providers.providerKeyRequired', '供应商标识必填')
    return
  }
  if (!editingId.value && !form.value.apiKey.trim()) {
    formError.value = i18nText('agent.config.providers.apiKeyRequired', '请填写 API 密钥')
    return
  }
  saving.value = true
  try {
    const payload = buildPayload()
    const saveFailed = i18nText('agent.config.providers.saveFailed', '供应商保存失败')
    if (!editingId.value) {
      payload.provider_key = form.value.provider_key.trim()
      payload.idempotency_key = `provider-create:${form.value.provider_key.trim()}:${creationKey}`
      await createAgentProvider(props.apiBase, payload, saveFailed)
    } else {
      const expectedVersion = editingVersion.value
      if (typeof expectedVersion !== 'number' || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
        throw new Error(i18nText('agent.config.providers.invalidVersion', '供应商数据版本无效，请刷新后重试'))
      }
      payload.expected_version = expectedVersion
      await updateAgentProvider(props.apiBase, editingId.value, payload, saveFailed)
    }
    invalidateFormRequests()
    form.value.apiKey=''
    formOpen.value = false
    message.value = { text: i18nText('agent.config.providers.saved', '供应商已保存'), type: 'success' }
    emit('saved')
    await fetchProviders()
  } catch (error) {
    formError.value = error instanceof Error ? error.message : i18nText('agent.config.providers.saveFailed', '供应商保存失败')
  } finally {
    saving.value = false
  }
}

function requestDelete(provider: ProviderRecord) {
  pendingDelete.value = provider
  deleteOpen.value = true
}

async function testProvider(provider: ProviderRecord) {
  if (!provider.id) {
    message.value = { text: i18nText('agent.config.providers.invalidProvider', '供应商数据无效，请刷新后重试'), type: 'error' }
    return
  }
  saving.value = true
  try {
    await testAgentProvider(
      props.apiBase,
      String(provider.id),
      i18nText('agent.config.providers.testFailed', '供应商测试失败'),
    )
    message.value = { text: i18nText('agent.config.providers.testSuccess', '连接测试成功'), type: 'success' }
  } catch (error) {
    message.value = { text: error instanceof Error ? error.message : i18nText('agent.config.providers.testFailed', '供应商测试失败'), type: 'error' }
  } finally {
    saving.value = false
  }
}

function closeDeleteDialog() {
  deleteOpen.value = false
  pendingDelete.value = null
}

async function deleteProvider() {
  if (!pendingDelete.value?.id) return
  saving.value = true
  try {
    if (!Number.isSafeInteger(pendingDelete.value.version) || pendingDelete.value.version < 1) {
      throw new Error(i18nText('agent.config.providers.invalidVersion', '供应商数据版本无效，请刷新后重试'))
    }
    await deleteAgentProvider(
      props.apiBase,
      String(pendingDelete.value.id),
      pendingDelete.value.version,
      i18nText('agent.config.providers.deleteFailed', '供应商删除失败'),
    )
    deleteOpen.value = false
    pendingDelete.value = null
    message.value = { text: i18nText('agent.config.providers.deleted', '供应商已删除'), type: 'success' }
    emit('saved')
    await fetchProviders()
  } catch (error) {
    message.value = { text: error instanceof Error ? error.message : i18nText('agent.config.providers.deleteFailed', '供应商删除失败'), type: 'error' }
  } finally {
    saving.value = false
  }
}

/** 列表里展示模型数量，避免用户点进表单才知道配了几个模型。 */
function modelSummary(provider: ProviderRecord): string {
  const total = (provider.models || []).length
  if (!total) return provider.model_name || i18nText('agent.config.common.notSet', '未设置')
  return i18nText('agent.config.providers.modelCount', '{count} 个模型', { count: total })
}

const probing = ref(false)
const fetchingModels = ref(false)

/** 表单当前值是否够发起探测：API 地址必填，密钥编辑态可沿用已保存凭据。 */
const canProbe = computed(() => Boolean(form.value.base_url.trim()))

/** 汇总表单当前值 + 编辑态的供应商标识，供探测端点回退已保存凭据。 */
function buildProbePayload(): { base_url: string; endpoint_type: string; api_key?: string; provider_key?: string } {
  const payload: { base_url: string; endpoint_type: string; api_key?: string; provider_key?: string } = {
    base_url: form.value.base_url.trim(),
    endpoint_type: form.value.endpoint_type || 'openai',
  }
  if (form.value.apiKey.trim()) payload.api_key = form.value.apiKey.trim()
  if (editingId.value && form.value.provider_key.trim()) payload.provider_key = form.value.provider_key.trim()
  return payload
}

/** 用表单当前值真实探测上游（编辑弹窗内的「测试连接」）。 */
async function testFromForm() {
  if (probing.value || !canProbe.value) return
  const generation=formGeneration
  const payload=buildProbePayload()
  formError.value = ''
  probing.value = true
  try {
    const result = await testAgentProviderConfig(
      props.apiBase,
      payload,
      i18nText('agent.config.providers.probeFailed', '连接测试失败'),
    )
    if(generation!==formGeneration || JSON.stringify(payload)!==JSON.stringify(buildProbePayload())) return
    message.value = {
      text: i18nText('agent.config.providers.probeSuccess', '连接成功：{message}', { message: result.message || '' }),
      type: 'success',
    }
  } catch (error) {
    if(generation!==formGeneration) return
    message.value = { text: error instanceof Error ? error.message : i18nText('agent.config.providers.probeFailed', '连接测试失败'), type: 'error' }
  } finally {
    if(generation===formGeneration) probing.value = false
  }
}

/** 把上游模型清单合并进目录：同名保留本地配置，只追加新增项。 */
function mergeRemoteModels(remote: Array<{ name?: string; display_name?: string }>): { added: number; skipped: number } {
  const existing = new Set(form.value.models.map((item) => item.name.trim()).filter(Boolean))
  let added = 0
  let skipped = 0
  for (const item of remote) {
    const name = String(item.name || '').trim()
    if (!name) continue
    if (existing.has(name)) {
      skipped += 1
      continue
    }
    existing.add(name)
    form.value.models.push(normalizeModel({
      name,
      display_name: String(item.display_name || name),
      input_types: ['text'],
      enabled: true,
    }))
    added += 1
  }
  return { added, skipped }
}

/** 从上游拉取模型清单并入目录（编辑弹窗内的「获取模型列表」）。 */
async function fetchRemoteModels() {
  if (fetchingModels.value || !canProbe.value) return
  const generation=formGeneration
  const payload=buildProbePayload()
  formError.value = ''
  fetchingModels.value = true
  try {
    const result = await testAgentProviderConfig(
      props.apiBase,
      payload,
      i18nText('agent.config.providers.fetchModelsFailed', '获取模型列表失败'),
    )
    if(generation!==formGeneration || JSON.stringify(payload)!==JSON.stringify(buildProbePayload())) return
    const { added, skipped } = mergeRemoteModels(result.models || [])
    if (!added && !skipped) {
      message.value = { text: i18nText('agent.config.providers.fetchModelsEmpty', '上游没有返回任何模型'), type: 'info' }
    } else if (!added) {
      message.value = { text: i18nText('agent.config.providers.fetchModelsAllKnown', '没有新模型：{count} 个已在目录中', { count: skipped }), type: 'info' }
    } else {
      message.value = {
        text: i18nText('agent.config.providers.fetchModelsDone', '已添加 {added} 个模型{known}', {
          added,
          known: skipped ? i18nText('agent.config.providers.fetchModelsSkipped', '，{count} 个已存在被跳过', { count: skipped }) : '',
        }),
        type: 'success',
      }
    }
  } catch (error) {
    if(generation!==formGeneration) return
    message.value = { text: error instanceof Error ? error.message : i18nText('agent.config.providers.fetchModelsFailed', '获取模型列表失败'), type: 'error' }
  } finally {
    if(generation===formGeneration) fetchingModels.value = false
  }
}

const modelDialogOpen = ref(false)
const modelDialogError = ref('')
/** 高级配置默认折叠（参考既有表单习惯：高级项不干扰主流程）。 */
const modelAdvancedOpen = ref(false)
/** 正在编辑的模型行下标；null 表示新增。 */
const editingModelIndex = ref<number | null>(null)

/** 模型编辑弹窗的本地副本：保存时才写回目录行。 */
const modelForm = ref<ProviderModel>(normalizeModel({ name: '', input_types: ['text'], enabled: true }))

/** 打开新增模型弹窗。 */
function openCreateModel() {
  editingModelIndex.value = null
  modelForm.value = normalizeModel({ name: '', input_types: ['text'], enabled: true })
  modelDialogError.value = ''
  modelAdvancedOpen.value = false
  modelDialogOpen.value = true
}

/** 打开编辑既有模型弹窗。 */
function openEditModel(index: number) {
  const model = form.value.models[index]
  if (!model) return
  editingModelIndex.value = index
  modelForm.value = normalizeModel(model)
  modelDialogError.value = ''
  modelAdvancedOpen.value = false
  modelDialogOpen.value = true
}

/** 重置模型弹窗表单：编辑态恢复目录里的原值，新增态清空。 */
function resetModelDialogForm() {
  if (editingModelIndex.value === null) {
    modelForm.value = normalizeModel({ name: '', input_types: ['text'], enabled: true })
  } else {
    const original = form.value.models[editingModelIndex.value]
    if (original) modelForm.value = normalizeModel(original)
  }
  modelDialogError.value = ''
}

/** 保存模型弹窗：校验后写回目录行。 */
function saveModelDialog() {
  const name = modelForm.value.name.trim()
  if (!name) {
    modelDialogError.value = i18nText('agent.config.providers.modelIdRequired', '模型标识必填')
    return
  }
  const stored = normalizeModel({ ...modelForm.value, name })
  if (editingModelIndex.value === null) {
    const duplicate = form.value.models.some((item) => item.name.trim() === name)
    if (duplicate) {
      modelDialogError.value = i18nText('agent.config.providers.modelIdDuplicated', '目录里已有同名模型')
      return
    }
    form.value.models.push(stored)
  } else {
    const target = form.value.models[editingModelIndex.value]
    if (target) Object.assign(target, stored)
  }
  modelDialogOpen.value = false
}

function removeModelByIndex(index: number) {
  form.value.models.splice(index, 1)
}

/**
 * 把上下文窗口 token 数格式化成徽标文案：0/无效返回空串（不显示徽标）。
 *
 * 1M / 262.1K 这种量级人类一眼可比；原始 token 数只保留三位有效数字。
 */
function formatContextWindow(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return ''
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000
    const text = millions >= 10 ? String(Math.round(millions)) : String(Math.round(millions * 10) / 10)
    return `${text}M`
  }
  if (tokens >= 1_000) {
    const thousands = tokens / 1_000
    const text = thousands >= 100 ? String(Math.round(thousands)) : String(Math.round(thousands * 10) / 10)
    return `${text}K`
  }
  return String(tokens)
}

/** 模型行的徽标集合：上下文窗口 + 视觉/思考能力标记。 */
function modelBadges(model: ProviderModel): string[] {
  const badges: string[] = []
  const context = formatContextWindow(model.context_window)
  if (context) badges.push(context)
  if (model.input_types.includes('image')) badges.push(i18nText('agent.config.providers.badgeVisual', '视觉'))
  if (model.supports_reasoning) badges.push(i18nText('agent.config.providers.badgeReasoning', '思考'))
  return badges
}

const baseline=ref('')
const modelBaseline=ref('')
watch(formOpen,open=>{if(open) baseline.value=JSON.stringify(form.value)},{flush:'sync'})
watch(modelDialogOpen,open=>{if(open) modelBaseline.value=JSON.stringify(modelForm.value)},{flush:'sync'})
watch(()=>formOpen.value && (JSON.stringify(form.value)!==baseline.value || modelDialogOpen.value && JSON.stringify(modelForm.value)!==modelBaseline.value),value=>emit('dirty',value))
watch(()=>saving.value || probing.value || fetchingModels.value,value=>emit('busy',value))
onBeforeUnmount(()=>{invalidateFormRequests();form.value.apiKey='';emit('dirty',false);emit('busy',false)})
onMounted(fetchProviders)
</script>

<template>
  <section class="aui-settings-panel" data-test="provider-manager">
    <template v-if="modelDialogOpen">
      <header class="aui-settings-page-header"><h2>{{ editingModelIndex===null ? t('agent.config.providers.addModelTitle') : t('agent.config.providers.editModelTitle') }}</h2></header>
      <form data-test="provider-model-dialog" @submit.prevent="saveModelDialog">
        <fieldset class="aui-settings-form-fields"><legend class="aui:sr-only">{{ t('agent.config.providers.model') }}</legend>
          <p v-if="modelDialogError" role="alert" class="aui-settings-error">{{ modelDialogError }}</p>
          <label class="aui-settings-field"><span>{{ t('agent.config.providers.modelId') }}</span><input v-model="modelForm.name" name="model-name" required maxlength="200" data-test="provider-model-name" autocapitalize="none" autocorrect="off" :spellcheck="false"></label>
          <label class="aui-settings-field"><span>{{ t('agent.config.providers.modelDisplayName') }}</span><input v-model="modelForm.display_name" name="model-display-name" maxlength="200"></label>
          <div class="aui-settings-two-columns">
            <label class="aui-settings-field"><span>{{ t('agent.config.providers.contextWindow') }}</span><input v-model.number="modelForm.context_window" name="context-window" type="number" min="0" max="9007199254740991" step="1" data-test="provider-model-context"></label>
            <label class="aui-settings-field"><span>{{ t('agent.config.providers.maxOutputTokens') }}</span><input v-model.number="modelForm.max_output_tokens" name="output-tokens" type="number" min="0" max="9007199254740991" step="1" data-test="provider-model-output"></label>
          </div>
          <details class="aui-settings-details"><summary>{{ t('agent.config.providers.modelAdvanced') }}</summary>
            <fieldset class="aui-settings-inline-checks"><legend>{{ t('agent.config.providers.inputTypes') }}</legend><label><input type="checkbox" name="input-text" :checked="hasInputType(modelForm,'text')" @change="setInputType(modelForm,'text',($event.target as HTMLInputElement).checked)">{{ t('agent.config.providers.inputText') }}</label><label><input type="checkbox" name="input-image" :checked="hasInputType(modelForm,'image')" @change="setInputType(modelForm,'image',($event.target as HTMLInputElement).checked)">{{ t('agent.config.providers.inputImage') }}</label></fieldset>
            <label class="aui-settings-toggle-row"><span>{{ t('agent.config.providers.supportsTools') }}</span><input v-model="modelForm.supports_tools" type="checkbox" name="supports-tools" role="switch"></label>
            <fieldset class="aui-settings-inline-checks"><legend>{{ t('agent.config.providers.reasoningLevels') }}</legend><label v-for="level in REASONING_LEVELS" :key="level"><input v-model="modelForm.reasoning_levels" type="checkbox" name="reasoning-levels" :value="level">{{ reasoningLevelLabel(level) }}</label></fieldset>
          </details>
        </fieldset>
        <footer class="aui-settings-form-actions"><button type="button" class="aui-settings-text-button" @click="resetModelDialogForm">{{ t('agent.config.providers.resetForm') }}</button><button type="button" class="aui-settings-text-button" @click="modelDialogOpen=false">{{ t('agent.config.actions.cancel') }}</button><button type="submit" class="aui-settings-primary" data-test="provider-model-save">{{ t('agent.config.actions.save') }}</button></footer>
      </form>
    </template>
    <template v-else-if="formOpen">
      <header class="aui-settings-page-header"><h2>{{ editingId ? t('agent.config.providers.editTitle') : t('agent.config.providers.createTitle') }}</h2></header>
      <form data-test="provider-form-dialog" :aria-busy="saving" @submit.prevent="saveProvider">
        <fieldset class="aui-settings-form-fields" :disabled="saving"><legend class="aui:sr-only">{{ t('agent.config.providers.title') }}</legend>
          <p v-if="formError" role="alert" class="aui-settings-error">{{ formError }}</p>
          <div class="aui-settings-two-columns"><label class="aui-settings-field"><span>{{ t('agent.config.providers.displayName') }}</span><input v-model="form.display_name" name="display-name" maxlength="200" required data-test="provider-display-name"></label><label class="aui-settings-field"><span>{{ t('agent.config.providers.providerKey') }}</span><input v-model="form.provider_key" name="provider-key" :disabled="Boolean(editingId)" required maxlength="100" pattern="[a-z][a-z0-9_-]*" data-test="provider-key" autocapitalize="none" autocorrect="off" :spellcheck="false"></label></div>
          <label class="aui-settings-field"><span>{{ t('agent.config.providers.apiKey') }}</span><input v-model="form.apiKey" name="api-key" type="password" autocomplete="new-password" :required="!editingId" data-test="provider-api-key"><small class="aui-settings-muted">{{ t(editingId ? 'agent.config.providers.apiKeyHint' : 'agent.config.providers.apiKeyCreateHint') }}</small></label>
          <label class="aui-settings-field"><span>{{ t('agent.config.providers.baseUrl') }}</span><input v-model="form.base_url" name="base-url" type="url" maxlength="2048" data-test="provider-base-url" autocapitalize="none" autocorrect="off" :spellcheck="false"></label>
          <label class="aui-settings-field"><span>{{ t('agent.config.providers.apiProtocol') }}</span><select v-model="form.endpoint_type" name="endpoint-type"><option v-for="item in endpointTypes" :key="item.value" :value="item.value">{{ item.title }}</option></select></label>
          <div class="aui-settings-inline-actions"><button type="button" class="aui-settings-text-button" :disabled="probing || !canProbe" data-test="provider-test-from-form" @click="testFromForm">{{ t(probing ? 'agent.assistantUi.loading' : 'agent.config.providers.test') }}</button><button type="button" class="aui-settings-text-button" :disabled="fetchingModels || !canProbe" data-test="provider-fetch-models-2" @click="fetchRemoteModels">{{ t(fetchingModels ? 'agent.assistantUi.loading' : 'agent.config.providers.fetchModels') }}</button></div>
          <div class="aui-settings-section-heading"><h3>{{ t('agent.config.providers.modelCatalog') }}</h3><button type="button" class="aui-settings-text-button" data-test="provider-add-model" @click="openCreateModel">{{ t('agent.config.providers.addModel') }}</button></div>
          <p v-if="!form.models.length" class="aui-settings-muted">{{ t('agent.config.providers.noModels') }}</p>
          <div v-else class="aui-settings-resource-list">
            <article v-for="(model,index) in form.models" :key="model.id+':'+index" class="aui-settings-resource-row"><button type="button" class="aui-settings-resource-main" @click="openEditModel(index)"><strong>{{ model.display_name || model.name }}</strong><span class="aui-settings-resource-meta"><span v-if="model.display_name!==model.name">{{ model.name }}</span><small v-for="badge in modelBadges(model)" :key="badge" class="aui-settings-badge">{{ badge }}</small></span></button><div class="aui-settings-resource-actions"><label class="aui-settings-native-switch"><input v-model="model.enabled" type="checkbox" name="model-enabled" role="switch" :aria-label="t('agent.config.common.enabled')+' '+model.name"></label><button type="button" class="aui-settings-text-button" :aria-label="t('agent.config.actions.delete')+' '+model.name" @click="removeModelByIndex(index)">{{ t('agent.config.actions.delete') }}</button></div></article>
          </div>
          <label class="aui-settings-toggle-row"><span>{{ t('agent.config.providers.default') }}</span><input v-model="form.is_default" type="checkbox" name="is-default" role="switch"></label>
          <label class="aui-settings-toggle-row"><span>{{ t('agent.config.common.enabled') }}</span><input v-model="form.enabled" type="checkbox" name="enabled" role="switch"></label>
        </fieldset>
        <footer class="aui-settings-form-actions"><button type="button" class="aui-settings-text-button" :disabled="saving" @click="closeFormDialog">{{ t('agent.config.actions.cancel') }}</button><button type="submit" class="aui-settings-primary" :disabled="saving">{{ t(saving ? 'agent.settings.saving' : 'agent.config.actions.save') }}</button></footer>
      </form>
    </template>
    <template v-else>
      <header class="aui-settings-page-header"><h2>{{ t('agent.config.providers.title') }}</h2></header>
      <div class="aui-settings-list-actions"><span>{{ t('agent.settings.configuredCount',{count:providers.length}) }}</span><button type="button" class="aui-icon-button" :disabled="loading || saving" :aria-label="t('agent.config.actions.refresh')" @click="fetchProviders"><i class="mdi mdi-refresh" aria-hidden="true" /></button><button v-if="canManageGlobal" type="button" class="aui-settings-primary" :disabled="saving" @click="openCreate">{{ t('agent.config.providers.addProvider') }}</button></div>
      <p v-if="loading" role="status" class="aui-settings-muted">{{ t('agent.config.common.loading') }}</p>
      <p v-else-if="!providers.length" class="aui-settings-empty text-center">
        <StateIllustration name="no-ai-providers" :width="140" class="mb-3" />
        {{ t('agent.config.providers.emptyTitle') }}
      </p>
      <div v-else class="aui-settings-resource-list">
        <article v-for="provider in providers" :key="provider.id" class="aui-settings-resource-row">
          <button type="button" class="aui-settings-resource-main" :disabled="saving" @click="openEdit(provider)"><span class="aui-settings-resource-title"><strong>{{ provider.display_name || provider.provider_key }}</strong><small v-if="provider.is_default" class="aui-settings-badge">{{ t('agent.config.providers.default') }}</small><small class="aui-settings-badge">{{ provider.endpoint_type }}</small></span><span class="aui-settings-resource-meta"><span>{{ modelSummary(provider) }}</span><span>{{ t(provider.enabled ? 'agent.config.common.enabled' : 'agent.config.common.disabled') }}</span></span></button>
          <div class="aui-settings-resource-actions"><button type="button" class="aui-settings-text-button" :disabled="saving" @click="testProvider(provider)">{{ t('agent.config.providers.test') }}</button><button type="button" class="aui-settings-text-button" :disabled="saving" @click="openEdit(provider)">{{ t('agent.config.actions.edit') }}</button><button type="button" class="aui-settings-text-button" :disabled="saving" @click="requestDelete(provider)">{{ t('agent.config.actions.delete') }}</button></div>
        </article>
      </div>
    </template>
    <AgentDangerConfirmDialog v-model="deleteOpen" :title="t('agent.config.providers.deleteTitle')" :text="t('agent.config.providers.deleteText',{name:pendingDelete?.display_name || pendingDelete?.provider_key || ''})" :cancel-text="t('agent.config.actions.cancel')" :confirm-text="t('agent.config.actions.delete')" :loading="saving" @cancel="closeDeleteDialog" @confirm="deleteProvider" />
  </section>
</template>

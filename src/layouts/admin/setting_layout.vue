<script setup lang="ts">
import { ref, computed, nextTick, onBeforeMount, watch, onBeforeUnmount, shallowRef, defineAsyncComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { fetchSlotContributions, type HostSlotContribution } from '@/shared/plugin-sdk/hostSlotApi'
import bus from 'vue3-eventbus'
import busConstant from '@/scripts/constant/bus_constant'
import { hasPermission } from "@/shared/session/user"
import message from "@/scripts/utils/message.js"
import dialogs from "@/scripts/utils/dialogs"
import { isSettingOtpChallenge } from '@/shared/api/settingChallenge'
import {
  editSettingApi,
  getSettingApi,
  getSettingSchemaApi,
  runPluginSettingsActionApi,
  type PluginSettingUiAction,
  type PluginSettingsActionPayload,
} from "@/shared/api/setting"
import http from "@/shared/api/http"
import { unwrapApiResponse } from "@/shared/api/response"
import ScreenEditor from "@/components/setting/ScreenEditor.vue"
import SettingCodeField from "@/components/settings/fields/SettingCodeField.vue"
import SettingSortableList, { type SortableListEntry } from "@/components/settings/fields/SettingSortableList.vue"
import SettingTagsInput from "@/components/settings/fields/SettingTagsInput.vue"
import SettingKeyValueEditor from "@/components/settings/fields/SettingKeyValueEditor.vue"
import { requestSettingLlmAssist } from "@/components/settings/fields/settingLlmAssist"
import type { EditorLanguage, EditorSchemaId } from "@/shared/editor/types"
import PluginConfigPanel from "@/components/settings/PluginConfigPanel.vue"
import { getPluginsApi } from "@/shared/api/plugins"
import { preloadPluginMenuI18n, pluginI18nRevision } from "@/scripts/plugins/runtimeLoader"
import type { PluginInfo } from "@/types/api"
import { getApiMessage, resolveI18nText } from "@/scripts/utils/apiMessage"

const { t, te } = useI18n()
const route = useRoute()
const router = useRouter()

type SettingActionPlacement = 'append' | 'inline' | 'header'
type ButtonVariant = 'flat' | 'text' | 'elevated' | 'outlined' | 'plain' | 'tonal'
type VuetifyDensity = 'default' | 'comfortable' | 'compact'
type InputVariant = 'outlined' | 'plain' | 'filled' | 'solo' | 'solo-filled' | 'solo-inverted' | 'underlined'
type UnknownRecord = Record<string, unknown>
type SettingsState = Record<string, unknown>
type SelectOptionValue = string | number | boolean
type SettingInputValue = SelectOptionValue | SelectOptionValue[] | null | undefined
type SettingSectionValues = Record<string, SettingInputValue>
type SettingSectionSchema = Record<string, SettingFieldSchema>
type SettingsSchema = Record<string, SettingSectionSchema>

interface ApiResponse<T> {
  data?: T
}

interface RemoteOptionsConfig extends UnknownRecord {
  url?: string
  params?: UnknownRecord
  search_param?: string
  page_param?: string
  pageSizeParam?: string
  pageSize?: string | number
  items_path?: string
  label_fields?: unknown[]
  value_field?: string
  fallback_value_field?: string
}

interface SettingComponentProps extends UnknownRecord {
  remote_options?: RemoteOptionsConfig
}

interface SettingPresetItem {
  label: string
  value?: unknown
  values?: Record<string, unknown>
}

interface SettingAutofillRule {
  target?: string
  template?: string
  overwrite?: boolean
  map?: Record<string, Record<string, unknown>>
}

interface SettingLlmAssistConfig {
  enabled?: boolean
  prompt?: string
  language?: string
  mode?: 'append' | 'replace'
}

interface SettingFieldUi extends UnknownRecord {
  label?: unknown
  hintKey?: string
  hint?: unknown
  help?: unknown
  help_text?: unknown
  readonly?: boolean
  required?: boolean
  visible_if?: UnknownRecord
  component?: string
  component_props?: SettingComponentProps
  options?: unknown[]
  actions?: unknown[]
  presets?: unknown[]
  autofill?: SettingAutofillRule | SettingAutofillRule[]
  llm_assist?: boolean | SettingLlmAssistConfig
  no_data_text?: string
  section_label?: unknown
}

interface SettingFieldSchema extends UnknownRecord {
  data_type?: string
  default_value?: unknown
  plugin_id?: string
  plugin_name?: unknown
  ui?: SettingFieldUi
}

interface SelectOption extends UnknownRecord {
  title: string
  value: SelectOptionValue
}

interface SettingComponentRuntimeProps extends UnknownRecord {
  placeholder?: string
  variant?: InputVariant
  flat?: boolean
  density?: VuetifyDensity
  label?: string
  thumbLabel?: boolean | 'always'
  showTicks?: boolean | 'always'
  trackSize?: number
  disabled?: boolean
  type?: string
  autocomplete?: string
  items?: SelectOption[]
  loading?: boolean
}

interface ResolvedSettingAction extends PluginSettingUiAction {
  pluginId: string
  sourceField: string
  fields: string[]
  payload: Record<string, unknown>
  placement: SettingActionPlacement
  kind: 'test' | 'fetch_options'
  label: string
  path: string
  url?: string
  icon: string
  color: string
  variant: ButtonVariant
  success_message: string
  error_message: string
}

function isRecord(value: unknown): value is UnknownRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function toRecord(value: unknown): UnknownRecord {
  return isRecord(value) ? value : {}
}

function toSettingSectionValues(value: unknown): SettingSectionValues {
  return isRecord(value) ? value as SettingSectionValues : {}
}

function toSettingsSchema(value: unknown): SettingsSchema {
  const payload = isRecord(value) ? value : {}
  const result: SettingsSchema = {}
  const rawSections = isRecord(payload.sections) ? payload.sections : {}
  Object.entries(rawSections).forEach(([sectionKey, sectionValue]) => {
    const sectionSchema: SettingSectionSchema = {}
    if (isRecord(sectionValue)) {
      Object.entries(sectionValue).forEach(([fieldKey, fieldValue]) => {
        sectionSchema[fieldKey] = isRecord(fieldValue) ? fieldValue as SettingFieldSchema : {}
      })
    }
    result[sectionKey] = sectionSchema
  })
  return result
}

/** 解析后端下发的导航分组契约；畸形条目跳过，保证导航不受脏数据影响。 */
function toSettingsNavigation(value: unknown): SettingNavGroup[] {
  if (!isRecord(value) || !Array.isArray(value.navigation)) return []
  const groups: SettingNavGroup[] = []
  for (const rawGroup of value.navigation) {
    if (!isRecord(rawGroup)) continue
    const key = String(rawGroup.key || '').trim()
    const title = String(rawGroup.title || '').trim() || key
    const titleKey = String(rawGroup.title_key || '').trim()
    const order = Number(rawGroup.order)
    const rawSections = Array.isArray(rawGroup.sections) ? rawGroup.sections : []
    const sections: SettingNavSection[] = []
    for (const rawSection of rawSections) {
      if (!isRecord(rawSection)) continue
      const sectionKey = String(rawSection.key || '').trim()
      if (!sectionKey) continue
      sections.push({
        key: sectionKey,
        title: String(rawSection.title || '').trim() || sectionKey,
        titleKey: String(rawSection.title_key || '').trim(),
      })
    }
    if (!key || sections.length === 0) continue
    groups.push({ key, title, titleKey, order: Number.isFinite(order) ? order : 999, sections })
  }
  return groups.sort((a, b) => a.order - b.order)
}

function getApiErrorData(error: unknown): unknown {
  if (isRecord(error)) {
    const response = error.response
    if (isRecord(response) && 'data' in response) return response.data
  }
  return undefined
}

function getValidationErrors(error: unknown): UnknownRecord[] | null {
  const data = getApiErrorData(error)
  if (!isRecord(data) || data.code !== 'CONFIG_VALIDATION_ERROR' || !Array.isArray(data.errors)) return null
  return data.errors.filter(isRecord)
}

function stringList(value: unknown, fallback: string[] = []): string[] {
  if (!Array.isArray(value)) return fallback
  const items = value
    .map((item) => String(item || '').trim())
    .filter((item) => Boolean(item))
  return items.length ? items : fallback
}

function stringMessage(value: unknown, fallback: string): string {
  return typeof value === 'string' && value ? value : fallback
}

function toOptionValue(value: unknown): SelectOptionValue {
  const normalized = optionPrimitiveValue(value)
  if (typeof normalized === 'number' || typeof normalized === 'boolean') return normalized
  return String(normalized ?? '')
}

const COMPONENT_MAP: Record<string, string> = {
  text: 'v-text-field',
  password: 'v-text-field',
  number: 'v-text-field',
  switch: 'v-switch',
  select: 'v-select',
  autocomplete: 'v-autocomplete',
  textarea: 'v-textarea',
  combobox: 'v-combobox',
  slider: 'v-slider',
  sortable_list: 'setting-sortable-list',
  tags: 'setting-tags-input',
  key_value: 'setting-key-value-editor',
  code: 'setting-code-field',
  json: 'setting-code-field',
  segmented: 'v-btn-toggle',
}

// 设置中心导航契约由后端下发（getSettingSchema → { sections, navigation }）：
// 分组键、标题、顺序、组内分块全部来自后端声明，前端只渲染，不做任何分组推断。
// 标题按后端下发的 title_key 走宿主语言包，缺失翻译时回退后端中文标题。
interface SettingNavSection {
  key: string
  title: string
  titleKey: string
}

interface SettingNavGroup {
  key: string
  title: string
  titleKey: string
  order: number
  sections: SettingNavSection[]
}

const BUTTON_VARIANTS = new Set<ButtonVariant>(['flat', 'text', 'elevated', 'outlined', 'plain', 'tonal'])

const activeSection = ref<string | null>(null)
const settings = ref<SettingsState | null>(null)
const schema = ref<SettingsSchema | null>(null)
const navGroups = ref<SettingNavGroup[]>([])
const loadError = ref<string>('')
const saving = ref<boolean>(false)
const originalSettings = ref<string>('')
const settingActionLoading = ref<Record<string, boolean>>({})
const remoteOptions = ref<Record<string, SelectOption[]>>({})
const remoteOptionLoading = ref<Record<string, boolean>>({})
const remoteOptionSearch = ref<Record<string, string>>({})
const fieldErrors = ref<Record<string, string[]>>({})
const sidebarSearch = ref<string>('')
const settingContentRef = ref<HTMLElement | null>(null)
const revealedPasswords = ref<Record<string, boolean>>({})
const fieldLlmLoading = ref<Record<string, boolean>>({})
const fieldLlmUndo = ref<Record<string, unknown>>({})
const isDirty = computed(() => {
  if (!settings.value || !originalSettings.value) return false
  return JSON.stringify(settings.value) !== originalSettings.value
})

/** 导航标题渲染：后端下发的 title_key 命中语言包时走 i18n，否则用中文回退标题。 */
function navTitle(item: { title: string, titleKey: string }): string {
  if (item.titleKey && te(item.titleKey)) return t(item.titleKey)
  return item.title
}

// 宿主导航分组 = 后端 navigation 中排除"插件配置"组（该组由前端并入
// 插件配置聚合区，与 plugin_configs 分区的嵌入页面、config_entry 并列展示）。
// 以插件语言包合并版本号为渲染依赖：标题键翻译合并完成后跟随语言重算。
const hostNavGroups = computed<SettingNavGroup[]>(() => {
  void pluginI18nRevision.value
  return navGroups.value.filter(group => group.key !== 'plugin_configs')
})

const pluginSettingSections = computed<SettingNavSection[]>(() => {
  void pluginI18nRevision.value
  return navGroups.value.find(group => group.key === 'plugin_configs')?.sections || []
})

// 已集成进核心分组的插件 ID 集合（如 login_security / message 内的适配器），
// 在设置中心侧栏的"插件配置"区不再重复列出其冗余 config_entry。
const integratedPluginIds = computed<Set<string>>(() => {
  const ids = new Set<string>()
  for (const group of hostNavGroups.value) {
    for (const section of group.sections) {
      if (section.key.startsWith('plugin.')) {
        ids.add(section.key.slice('plugin.'.length))
      }
    }
  }
  return ids
})

// 通用嵌入分区
// 任何路由在 meta.settingsEmbed 声明 { order, titleKey, section } 即被设置中心
// 自动发现为内嵌分区：渲染其路由组件、生成导航项，无需在设置布局硬编码
// 具体路由或组件（宿主不感知具体业务模块）。
interface SettingsEmbedSection {
  key: string
  titleKey: string
  order: number
  section: string
  view: ReturnType<typeof defineAsyncComponent>
  /** 可选可见性权限码：声明后仅持有该权限的会话可见本导航项。 */
  permission?: string | string[]
  group?: string
  preferred?: boolean
  contributionSlot?: string
}

const allEmbedSections = shallowRef<SettingsEmbedSection[]>([])
const slotContributions = shallowRef<Record<string, HostSlotContribution[]>>({})
let slotRequestVersion = 0
async function refreshEmbedSlots() {
  const version = ++slotRequestVersion
  const slots = [...new Set(allEmbedSections.value.map(section => section.contributionSlot).filter(Boolean))] as string[]
  const entries = await Promise.all(slots.map(async slot => [slot, await fetchSlotContributions(slot)] as const))
  if (version === slotRequestVersion) slotContributions.value = Object.fromEntries(entries)
}
function visibleEmbedContributions(section: SettingsEmbedSection) {
  return (slotContributions.value[section.contributionSlot || ''] || []).filter(
    contribution => contribution.required_permissions.every(permission => hasPermission(permission)),
  )
}
function embedProps(section: SettingsEmbedSection) {
  return section.contributionSlot ? { slotContributions: visibleEmbedContributions(section) } : {}
}

/**
 * 扫描路由表，收集声明了 meta.settingsEmbed 的嵌入分区，
 * 并按「声明的可见性权限码」过滤（未声明的分区对所有设置中心访问者可见，
 * 与其深链路由的 meta.permission 守卫形成双层防线）。
 * 用 computed 保证会话权限变更后导航项响应式增删。
 */
function collectEmbedSections(): void {
  const collected: SettingsEmbedSection[] = []
  for (const record of router.getRoutes()) {
    const embed = record.meta?.settingsEmbed
    if (!isRecord(embed)) continue
    const path = String(record.path || '')
    if (!path) continue
    const titleKey = String(embed.titleKey || record.meta?.titleKey || '')
    if (!titleKey) continue
    // 优先使用内嵌专用组件（无页面级标题/外壳）；否则复用路由组件
    const embedComponent = embed.component
    const resolver = (typeof embedComponent === 'function'
      ? embedComponent
      : record.components?.default) as (() => Promise<unknown>) | undefined
    if (typeof resolver !== 'function') continue
    collected.push({
      key: `embed:${path}`,
      titleKey,
      order: Number.isFinite(Number(embed.order)) ? Number(embed.order) : 900,
      section: String(embed.section || 'other'),
      group: typeof embed.group === 'string' ? embed.group : undefined,
      preferred: embed.preferred === true,
      contributionSlot: typeof embed.contributionSlot === 'string' ? embed.contributionSlot : undefined,
      view: defineAsyncComponent(resolver as () => Promise<never>),
      permission: Array.isArray(embed.permission)
        ? embed.permission.filter((code): code is string => typeof code === 'string' && !!code.trim())
        : typeof embed.permission === 'string' ? embed.permission.trim() : undefined,
    })
  }
  allEmbedSections.value = collected.sort((a, b) => a.order - b.order)
  void refreshEmbedSlots()
}

/** 当前会话可见的嵌入分区（中性权限过滤，宿主不感知具体模块）。 */
const embedSections = computed<SettingsEmbedSection[]>(() =>
  allEmbedSections.value.filter((section) =>
    (Array.isArray(section.permission)
      ? section.permission.some(code => hasPermission(code))
      : !section.permission || hasPermission(section.permission))
      || visibleEmbedContributions(section).length > 0),
)

/** 声明非插件分区的内嵌功能归入上方核心设置导航。 */
const hostEmbedSections = computed<SettingsEmbedSection[]>(() =>
  embedSections.value.filter(section => section.section !== 'plugin_configs'),
)

/** 显式声明 plugin_configs 的内嵌分区留在下方"插件配置"分组。 */
const pluginEmbedSections = computed<SettingsEmbedSection[]>(() =>
  embedSections.value.filter(section => section.section === 'plugin_configs'),
)

interface HostSidebarItem {
  key: string
  order: number
  label: string
}

/** 核心区侧栏条目 = 宿主设置分组 + 核心内嵌分区，按 order 统一排序。 */
const hostNavItems = computed<HostSidebarItem[]>(() => {
  const items: HostSidebarItem[] = hostNavGroups.value
    .filter(group => group.key !== 'screen' || !hostNavGroups.value.some(item => item.key === 'node_ops'))
    .map(group => ({ key: group.key, order: group.order, label: navTitle(group) }))
  for (const embed of hostEmbedSections.value) {
    if (embed.group) {
      if (!items.some(item => item.key === embed.group)) {
        items.push({ key: embed.group, order: embed.order, label: embedTitle(embed) })
      }
    } else {
      items.push({ key: embed.key, order: embed.order, label: embedTitle(embed) })
    }
  }
  if (hasPluginNavItems.value && !items.some(item => item.key === 'plugin')) {
    items.push({ key: 'plugin', order: 90, label: t('settings.nav.plugin') })
  }
  return items.sort((a, b) => a.order - b.order)
})

const normalizedSidebarSearch = computed(() => String(sidebarSearch.value ?? '').trim().toLowerCase())

interface SidebarSearchResult {
  key: string
  kind: 'group' | 'section' | 'field' | 'embed' | 'pluginSection' | 'pluginField' | 'pluginEmbed' | 'pluginConfig'
  label: string
  context: string
  hint: string
  icon: string
  targetSection: string
  sectionKey: string
  fieldKey: string
}

const sidebarSearchResults = computed<SidebarSearchResult[]>(() => {
  const query = normalizedSidebarSearch.value
  if (!query) return []
  const tokens = query.split(/\s+/).filter(Boolean)
  const results: SidebarSearchResult[] = []
  const seen = new Set<string>()
  const push = (result: SidebarSearchResult) => {
    if (seen.has(result.key)) return
    seen.add(result.key)
    results.push(result)
  }

  for (const group of hostNavGroups.value) {
    const groupLabel = navTitle(group)
    const groupMatches = matchesSidebarSearch([groupLabel, group.key, group.title, group.titleKey], tokens)
    if (groupMatches) {
      push({
        key: `group:${group.key}`,
        kind: 'group',
        label: groupLabel,
        context: '',
        hint: '',
        icon: sidebarIconForKey(group.key),
        targetSection: group.key,
        sectionKey: '',
        fieldKey: '',
      })
    }
    for (const section of group.sections) {
      const sectionSchema = schema.value?.[section.key]
      if (!sectionSchema) continue
      const sectionLabel = navTitle(section)
      if (!groupMatches && matchesSidebarSearch([sectionLabel, section.key, section.title, section.titleKey], tokens)) {
        push({
          key: `section:${group.key}:${section.key}`,
          kind: 'section',
          label: sectionLabel,
          context: groupLabel,
          hint: '',
          icon: sidebarIconForKey(section.key),
          targetSection: group.key,
          sectionKey: section.key,
          fieldKey: '',
        })
      }
      for (const [fieldName, fieldSchema] of Object.entries(sectionSchema)) {
        if (String(fieldSchema?.ui?.component || '').trim() === 'hidden') continue
        if (!isFieldVisible(fieldSchema)) continue
        const compositeKey = `${section.key}.${fieldName}`
        const label = getFieldLabel(compositeKey, fieldSchema)
        const hint = getFieldHint(fieldSchema)
        if (!matchesSidebarSearch([label, hint, fieldName], tokens)) continue
        push({
          key: `field:${compositeKey}`,
          kind: 'field',
          label,
          context: `${groupLabel} · ${sectionLabel}`,
          hint,
          icon: sidebarIconForKey(section.key),
          targetSection: section.key === 'guard' && approvalEmbed.value ? approvalEmbed.value.key : group.key,
          sectionKey: section.key === 'guard' && approvalEmbed.value ? '' : section.key,
          fieldKey: section.key === 'guard' && approvalEmbed.value ? '' : compositeKey,
        })
      }
    }
  }

  for (const embed of hostEmbedSections.value) {
    const label = embedTitle(embed)
    if (!matchesSidebarSearch([label, embed.key, embed.titleKey], tokens)) continue
    push({
      key: `embed:${embed.key}`,
      kind: 'embed',
      label,
      context: '',
      hint: '',
      icon: sidebarIconForKey(embed.key),
      targetSection: embed.key,
      sectionKey: '',
      fieldKey: '',
    })
  }

  const pluginGroupLabel = t('settings.pluginConfigs.groupTitle')
  for (const section of pluginSettingSections.value) {
    const sectionLabel = navTitle(section)
    const sectionSchema = schema.value?.[section.key]
    const config = pluginConfigBySection.value.get(section.key)
    if (matchesSidebarSearch([sectionLabel, section.key, section.title, section.titleKey, config ? navTitle(config) : ''], tokens)) {
      push({
        key: `pluginSection:${section.key}`,
        kind: 'pluginSection',
        label: sectionLabel,
        context: pluginGroupLabel,
        hint: '',
        icon: 'mdi-puzzle-outline',
        targetSection: section.key,
        sectionKey: section.key,
        fieldKey: '',
      })
    }
    if (!sectionSchema) continue
    for (const [fieldName, fieldSchema] of Object.entries(sectionSchema)) {
      if (String(fieldSchema?.ui?.component || '').trim() === 'hidden') continue
      if (!isFieldVisible(fieldSchema)) continue
      const compositeKey = `${section.key}.${fieldName}`
      const label = getFieldLabel(compositeKey, fieldSchema)
      const hint = getFieldHint(fieldSchema)
      if (!matchesSidebarSearch([label, hint, fieldName], tokens)) continue
      push({
        key: `pluginField:${compositeKey}`,
        kind: 'pluginField',
        label,
        context: `${pluginGroupLabel} · ${sectionLabel}`,
        hint,
        icon: 'mdi-puzzle-outline',
        targetSection: section.key,
        sectionKey: section.key,
        fieldKey: compositeKey,
      })
    }
  }

  for (const embed of pluginEmbedSections.value) {
    const label = embedTitle(embed)
    if (!matchesSidebarSearch([label, embed.key, embed.titleKey], tokens)) continue
    push({
      key: `pluginEmbed:${embed.key}`,
      kind: 'pluginEmbed',
      label,
      context: pluginGroupLabel,
      hint: '',
      icon: 'mdi-puzzle-outline',
      targetSection: embed.key,
      sectionKey: '',
      fieldKey: '',
    })
  }

  for (const entry of visiblePluginConfigEntries.value) {
    const label = navTitle(entry)
    if (!matchesSidebarSearch([label, entry.pluginId, entry.key, entry.titleKey], tokens)) continue
    push({
      key: `pluginConfig:${entry.key}`,
      kind: 'pluginConfig',
      label,
      context: pluginGroupLabel,
      hint: '',
      icon: 'mdi-puzzle-outline',
      targetSection: entry.key,
      sectionKey: '',
      fieldKey: '',
    })
  }

  return results
})

/** 侧栏搜索匹配：所有词元都需命中候选文本（不区分大小写）。 */
function matchesSidebarSearch(candidates: string[], tokens: string[]): boolean {
  const haystack = candidates.filter(Boolean).join(' ').toLowerCase()
  return tokens.length > 0 && tokens.every(token => haystack.includes(token))
}

const highlightedFieldKey = ref<string>('')
const highlightedSectionKey = ref<string>('')
let settingHighlightTimer: ReturnType<typeof setTimeout> | null = null

/** 清理侧栏搜索定位产生的设置项/小节高亮。 */
function clearSettingHighlight() {
  highlightedFieldKey.value = ''
  highlightedSectionKey.value = ''
  if (settingHighlightTimer) {
    clearTimeout(settingHighlightTimer)
    settingHighlightTimer = null
  }
}

/** 切换到目标分区后滚动到字段或小节并短暂高亮，便于从搜索结果直接定位。 */
async function focusSettingTarget(fieldKey: string, sectionKey: string) {
  clearSettingHighlight()
  highlightedFieldKey.value = fieldKey
  highlightedSectionKey.value = sectionKey
  settingHighlightTimer = setTimeout(clearSettingHighlight, 2600)
  await nextTick()
  const root = settingContentRef.value
  if (!root || typeof root.querySelectorAll !== 'function') return
  let target: HTMLElement | null = null
  if (fieldKey) {
    const fields = Array.from(root.querySelectorAll<HTMLElement>('[data-setting-field]'))
    target = fields.find(node => node.dataset.settingField === fieldKey) || null
  }
  if (!target && sectionKey) {
    const sections = Array.from(root.querySelectorAll<HTMLElement>('[data-setting-section]'))
    target = sections.find(node => node.dataset.settingSection === sectionKey) || null
  }
  if (target && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
}

/** 选中搜索结果：切到目标分区（有未保存修改时走原有确认），定位高亮目标设置项。 */
async function selectSearchResult(result: SidebarSearchResult) {
  await requestSectionChange(result.targetSection)
  if (activeSection.value !== result.targetSection) return
  if (result.fieldKey || result.sectionKey) {
    await focusSettingTarget(result.fieldKey, result.sectionKey)
  }
}

function sidebarIconForKey(key: string): string {
  const lower = key.toLowerCase()
  if (lower.includes('base') || lower.includes('site') || lower.includes('general')) return 'mdi-web'
  if (lower.includes('security') || lower.includes('login') || lower.includes('auth')) return 'mdi-shield-lock-outline'
  if (lower.includes('approval')) return 'mdi-check-decagram-outline'
  if (lower.includes('message') || lower.includes('mail') || lower.includes('notify')) return 'mdi-bell-outline'
  if (lower.includes('node')) return 'mdi-server-network-outline'
  if (lower.includes('editor')) return 'mdi-code-tags'
  if (lower.includes('screen')) return 'mdi-monitor-dashboard'
  if (lower.includes('workspace') || lower.includes('runtime')) return 'mdi-application-brackets-outline'
  if (lower.includes('mcp') || lower.includes('api') || lower.includes('token')) return 'mdi-api'
  if (lower.includes('container') || lower.includes('registry') || lower.includes('docker')) return 'mdi-docker'
  if (lower.includes('plugin')) return 'mdi-puzzle-outline'
  return 'mdi-tune-variant'
}

/** 当前选中的嵌入分区（key 与路由 path 对应）。 */
const activeEmbedSection = computed<SettingsEmbedSection | null>(() => {
  const current = activeSection.value
  if (!current) return null
  return embedSections.value.find(section => section.key === current) || null
})

/** 嵌入分区导航标题：优先走后端/宿主语言包，缺失时回退键名。 */
function embedTitle(section: SettingsEmbedSection): string {
  return te(section.titleKey) ? t(section.titleKey) : section.titleKey
}

const containerRegistrySection = computed<SettingSectionValues>(() => toSettingSectionValues(settings.value?.container_registry))
const containerRegistryConfigured = computed(() => {
  const section = containerRegistrySection.value || {}
  return Boolean(String(section.username || '').trim() && String(section.password || '').trim())
})

// 插件配置聚合（设置中心统一入口）
// 收集已启用且声明 config_entry 的插件，在左侧导航追加"插件配置"分组；
// 选中后内容区渲染对应插件的配置组件，与插件管理详情共用同一契约。

interface SettingsPluginConfigEntry {
  key: string
  pluginId: string
  title: string
  titleKey: string
}

const pluginConfigEntries = ref<SettingsPluginConfigEntry[]>([])

const pluginConfigBySection = computed(() => new Map<string, SettingsPluginConfigEntry>(
  pluginConfigEntries.value.map(entry => [`plugin.${entry.pluginId}`, entry] as const),
))

const mergedPluginConfig = computed(() => pluginConfigBySection.value.get(activeSection.value || ''))

const visiblePluginConfigEntries = computed<SettingsPluginConfigEntry[]>(() =>
  pluginConfigEntries.value.filter(entry => !integratedPluginIds.value.has(entry.pluginId)
    && !pluginSettingSections.value.some(section => section.key === `plugin.${entry.pluginId}`)),
)

const hasPluginNavItems = computed<boolean>(() =>
  pluginSettingSections.value.length > 0
  || pluginEmbedSections.value.length > 0
  || visiblePluginConfigEntries.value.length > 0,
)

const activePluginConfig = computed<SettingsPluginConfigEntry | null>(() =>
  pluginConfigEntries.value.find(entry => entry.key === activeSection.value) || null
)

const approvalEmbed = computed(() => hostEmbedSections.value.find(section => section.group === 'approval'))
function sectionNavigationGroup(section: string | null): string {
  if (!section) return ''
  if (section === 'screen' && hostNavGroups.value.some(group => group.key === 'node_ops')) return 'node_ops'
  if (section.startsWith('plugin.') || section.startsWith('plugin:') || pluginEmbedSections.value.some(embed => embed.key === section)) return 'plugin'
  return hostEmbedSections.value.find(embed => embed.key === section)?.group || section
}
const activeNavigationGroup = computed(() => sectionNavigationGroup(activeSection.value))
const settingNavList = shallowRef<{ $el?: HTMLElement } | HTMLElement | null>(null)
async function revealActiveSettingGroup() {
  await nextTick()
  if (typeof window === 'undefined' || window.innerWidth > 960) return
  const instance = settingNavList.value
  const list = instance instanceof HTMLElement ? instance : instance?.$el
  const selected = list?.querySelector<HTMLElement>('.v-list-item--active')
  if (!list || !selected) return
  const listBox = list.getBoundingClientRect()
  const box = selected.getBoundingClientRect()
  // Scroll only the horizontal list, not the settings page.
  if (box.left < listBox.left || box.right > listBox.right) {
    list.scrollLeft += (box.left + box.right - listBox.left - listBox.right) / 2
  }
}
watch(activeNavigationGroup, revealActiveSettingGroup)

interface GroupOption { key: string; label: string; preferred?: boolean }
function optionsForGroup(group: string): GroupOption[] {
  const options: GroupOption[] = []
  const base = hostNavGroups.value.find(item => item.key === group)
  if (base) {
    const label = group === 'approval' && approvalEmbed.value ? t('settings.nav.legacyApproval')
      : group === 'runtime_resources' ? t('settings.nav.storageDisks')
      : group === 'editor_assist' ? t('settings.nav.editorAssistSection')
      : group === 'node_ops' ? t('settings.nav.nodeMonitoring')
      : group === 'plugin' ? t('settings.nav.pluginRuntime')
      : navTitle(base)
    options.push({ key: base.key, label })
  }
  if (group === 'node_ops' && hostNavGroups.value.some(item => item.key === 'screen')) {
    options.push({ key: 'screen', label: t('settings.nav.screen') })
  }
  for (const embed of hostEmbedSections.value.filter(item => item.group === group)) {
    options.push({ key: embed.key, label: embedTitle(embed), preferred: embed.preferred })
  }
  if (group === 'plugin') {
    options.push(...pluginSettingSections.value.map(section => ({ key: section.key, label: navTitle(section) })))
    options.push(...pluginEmbedSections.value.map(embed => ({ key: embed.key, label: embedTitle(embed) })))
    options.push(...visiblePluginConfigEntries.value.map(entry => ({ key: entry.key, label: navTitle(entry) })))
  }
  return options
}
const activeGroupOptions = computed(() => optionsForGroup(activeNavigationGroup.value))
function selectGroupOption(key: unknown) {
  // Vuetify may emit a stale selected item during a group change while
  // tab children are re-registered. Never treat that as navigation.
  if (typeof key !== 'string' || !activeGroupOptions.value.some(option => option.key === key)) return
  void requestSectionChange(key)
}

watch([embedSections, pluginConfigEntries], () => {
  const key = activeSection.value
  if (!key) return
  const removedEmbed = key.startsWith('embed:') && !embedSections.value.some(section => section.key === key)
  const removedConfig = key.startsWith('plugin:') && !pluginConfigEntries.value.some(entry => entry.key === key)
  if (removedEmbed || removedConfig) {
    activeSection.value = hostNavGroups.value[0]?.key || null
  }
})

async function requestNavigationGroup(group: string) {
  const options = optionsForGroup(group)
  if (activeNavigationGroup.value === group) return
  await requestSectionChange(options.find(item => item.preferred)?.key || options[0]?.key || group)
}


/** 预加载插件语言包：领域分组内的适配器与插件配置入口都依赖插件语言包翻译标题。 */
function preloadPluginSectionI18n(): void {
  const items = [
    ...navGroups.value.flatMap(group =>
      group.sections
        .filter(section => section.key.startsWith('plugin.'))
        .map(section => ({ plugin_id: section.key.replace(/^plugin\./, ''), menu_title_key: section.titleKey })),
    ),
    ...pluginConfigEntries.value.map(entry => ({ plugin_id: entry.pluginId, menu_title_key: entry.titleKey })),
  ].filter(item => Boolean(item.plugin_id && item.menu_title_key))
  if (items.length === 0) return
  void preloadPluginMenuI18n(items).catch(() => {})
}

/** 拉取插件清单并聚合出带自定义配置入口的插件列表。 */
function loadPluginConfigs() {
  getPluginsApi()
    .then((res: ApiResponse<PluginInfo[]>) => {
      const list = Array.isArray(res?.data) ? res.data : []
      pluginConfigEntries.value = list
        .filter(plugin => {
          const entry = plugin.config_entry
          return (plugin.desired_status || plugin.status) === 'enabled'
            && Boolean(plugin.loaded)
            && Boolean(entry && (entry.entry || entry.entry_file))
        })
        .map(plugin => ({
          key: `plugin:${plugin.id}`,
          pluginId: plugin.id,
          title: String(plugin.config_entry?.title || plugin.name || plugin.id),
          titleKey: String(plugin.config_entry?.title_key || ''),
        }))
      preloadPluginSectionI18n()
    })
    .catch((err: unknown) => {
      console.error('Failed to load plugin configs:', err)
      pluginConfigEntries.value = []
    })
}

// 聚合渲染层：导航分组（后端声明）→ 复合键字段视图
// 面板按后端 navigation 的组内分块渲染多个 section，字段键统一为
// `section.field` 复合键；保存（buildSavePayload）与可见性
// （getSettingPathValue）本就以真实 section 键工作，不受聚合影响。
// activeSection 值为后端导航分组 key 或插件设置段 key。

interface RenderSection {
  key: string
  title: string
  titleKey: string
}

const activeRenderSections = computed<RenderSection[]>(() => {
  const current = activeSection.value
  if (!current) return []
  const group = navGroups.value.find(item => item.key === current)
  if (group) {
    return group.sections
      .filter(section => Boolean(schema.value?.[section.key]) && !(section.key === 'guard' && approvalEmbed.value))
      .map(section => ({ key: section.key, title: section.title, titleKey: section.titleKey }))
  }
  // 插件设置段以段键直选（作为"插件配置"组的组内条目），按段自身渲染
  if (current.startsWith('plugin.')) {
    const navSection = pluginSettingSections.value.find(section => section.key === current)
    if (navSection) return [{ key: current, title: navSection.title, titleKey: navSection.titleKey }]
    return [{ key: current, title: getSectionLabel(current), titleKey: '' }]
  }
  return []
})

const activeNavGroup = computed<SettingNavGroup | null>(() =>
  navGroups.value.find(group => group.key === activeSection.value) || null
)

// 内容区标题：导航分组走契约标题；插件设置段走各自标题
const activeHeadingLabel = computed<string>(() => {
  if (activeNavGroup.value) return navTitle(activeNavGroup.value)
  return getSectionLabel(String(activeSection.value || ''))
})

/** 取单个后端段的字段视图，键为 `section.field` 复合键，供分块渲染使用。 */
function fieldsOfSection(sectionKey: string): SettingSectionSchema {
  const result: SettingSectionSchema = {}
  const sectionFields = schema.value?.[sectionKey] || {}
  for (const [fieldKey, fieldSchema] of Object.entries(sectionFields)) {
    if (String(fieldSchema?.ui?.component || '').trim() === 'hidden') continue
    result[`${sectionKey}.${fieldKey}`] = fieldSchema
  }
  return result
}

/** 从复合键反查所属段键：段键本身可含点（plugin.<id>），须按当前渲染段前缀匹配。 */
function sectionOfField(compositeFieldKey: string): string {
  for (const renderSection of activeRenderSections.value) {
    if (compositeFieldKey.startsWith(`${renderSection.key}.`)) return renderSection.key
  }
  return ''
}

const currentFields = computed<SettingSectionSchema>(() => {
  const merged: SettingSectionSchema = {}
  for (const renderSection of activeRenderSections.value) {
    const sectionFields = schema.value?.[renderSection.key] || {}
    for (const [fieldKey, fieldSchema] of Object.entries(sectionFields)) {
      merged[`${renderSection.key}.${fieldKey}`] = fieldSchema
    }
  }
  return merged
})

const currentValues = computed<SettingSectionValues>(() => {
  const merged: SettingSectionValues = {}
  for (const renderSection of activeRenderSections.value) {
    const sectionValues = toSettingSectionValues(settings.value?.[renderSection.key])
    for (const [fieldKey, value] of Object.entries(sectionValues)) {
      merged[`${renderSection.key}.${fieldKey}`] = value
    }
  }
  return merged
})

const currentRemoteSelectKeys = computed<string[]>(() => {
  if (!currentFields.value) return []
  return Object.entries(currentFields.value)
    .filter(([, fieldSchema]) => Boolean(fieldSchema?.ui?.component_props?.remote_options))
    .map(([fieldKey]) => String(fieldKey))
})

const sectionHeaderActions = computed<ResolvedSettingAction[]>(() => {
  if (!activeSection.value || !currentFields.value) return []
  return Object.entries(currentFields.value)
    .flatMap(([fieldKey, fieldSchema]) => getFieldActions(fieldSchema, String(fieldKey), 'header'))
})

function getFieldErrors(fieldKey: string): string[] {
  // 字段键已是 `section.field` 复合键，与保存校验错误的写入键（`${段}.${字段}`）对齐
  return fieldErrors.value[fieldKey] || []
}

function clearFieldError(fieldKey: string) {
  delete fieldErrors.value[fieldKey]
}

function loadData() {
  loadError.value = ''; settings.value = null; schema.value = null; navGroups.value = []; fieldErrors.value = {}
  Promise.all([
    getSettingApi(),
    getSettingSchemaApi(),
  ]).then(([settingsRes, schemaRes]: [ApiResponse<unknown>, ApiResponse<unknown>]) => {
    const loadedSchema = toSettingsSchema(schemaRes?.data || {})
    schema.value = loadedSchema
    navGroups.value = toSettingsNavigation(schemaRes?.data || {})
    settings.value = normalizeSettingsForSchema(settingsRes?.data || {}, loadedSchema)
    originalSettings.value = JSON.stringify(settings.value)
    if (!activeSection.value) {
      // 默认落在后端声明的首个导航分组（宿主分组按契约排在前）
      const fallback = navGroups.value[0]?.key
      if (fallback) activeSection.value = fallback
    }
    preloadPluginSectionI18n()
  }).catch((err: unknown) => {
    console.error('Failed to load settings:', err)
    loadError.value = getApiMessage(err, 'settings.messages.unknownError')
    schema.value = {}; settings.value = {}; navGroups.value = []
  })
}

function save() {
  if (saving.value || !settings.value || !originalSettings.value) return
  const snapshot = JSON.stringify(settings.value)
  const payload = buildSavePayload(JSON.parse(snapshot))
  if (!Object.keys(payload).length) return
  saving.value = true
  fieldErrors.value = {}
  editSettingApi(payload)
    .catch(async (error: unknown) => {
      if (!isRecord(error) || !isRecord(error.response) || !isSettingOtpChallenge(error.response.status, error.response.data)) throw error
      const code = await dialogs.showVerifyTwoFactorDialog({ collectOnly: true })
      if (!code) throw 'close'
      return editSettingApi({ ...payload, code })
    })
    .then(() => {
      message.showSuccess(null, t('settings.messages.saved'))
      originalSettings.value = snapshot
      // 保存后刷新远程选项缓存（如 LLM 连接器列表），使配置状态立即生效
      remoteOptions.value = {}
      currentRemoteSelectKeys.value.forEach((fieldKey) => {
        const fieldSchema = currentFields.value?.[fieldKey]
        loadRemoteOptions(fieldKey, fieldSchema, remoteOptionSearch.value[settingFieldKey(fieldKey)] || '')
      })
    })
    .catch((err: unknown) => {
      if (err === 'close') return
      const validationErrors = getValidationErrors(err)
      if (validationErrors) {
        const newErrors: Record<string, string[]> = {}
        for (const e of validationErrors) {
          const key = `${String(e.section)}.${String(e.field)}`
          if (!newErrors[key]) newErrors[key] = []
          newErrors[key].push(String(e.message || ''))
        }
        fieldErrors.value = newErrors
        const firstError = validationErrors[0]
        if (firstError?.section) {
          // 校验错误定位到真实段键，导航跳转到其所属分组（后端契约声明）
          const groupKey = navGroups.value.find(
            group => group.sections.some(section => section.key === String(firstError.section)),
          )?.key
          if (groupKey) activeSection.value = groupKey
        }
        message.showError(null, `${t('settings.messages.validationFailed')} (${validationErrors.length} ${t('settings.messages.validationFailedUnit')})`)
      } else {
        message.showError(null, getApiMessage(err, 'settings.messages.unknownError'))
      }
    })
    .finally(() => { saving.value = false })
}

function buildSavePayload(snapshot: SettingsState): Record<string, unknown> {
  const payload: Record<string, unknown> = {}
  const original = JSON.parse(originalSettings.value || '{}') as SettingsState
  Object.entries(snapshot).forEach(([sectionKey, sectionValues]) => {
    if (!isRecord(sectionValues)) return
    const sectionSchema = schema.value?.[sectionKey] || {}
    const sectionPayload: Record<string, unknown> = {}
    Object.entries(sectionValues).forEach(([fieldKey, value]) => {
      const fieldSchema = sectionSchema[fieldKey]
      if (!fieldSchema) return
      if (fieldSchema?.ui?.readonly) return
      if (JSON.stringify(toRecord(original[sectionKey])[fieldKey]) === JSON.stringify(value)) return
      sectionPayload[fieldKey] = normalizeSettingValueForField(fieldSchema, value)
    })
    if (Object.keys(sectionPayload).length > 0) payload[sectionKey] = sectionPayload
  })
  return payload
}

function getSectionLabel(sectionKey: string): string {
  // 段标题以后端 navigation 契约为唯一来源；未进导航的段（理论上不存在）
  // 回退到段键本身
  return navGroups.value.find(group => group.sections.some(section => section.key === sectionKey))
    ?.sections.find(section => section.key === sectionKey)?.title || sectionKey
}

function getFieldLabel(fieldKey: string, fieldSchema?: SettingFieldSchema): string {
  const schemaLabel = resolveI18nText(fieldSchema?.ui?.label)
  if (schemaLabel) return schemaLabel
  // 复合键 `section.field` 的 i18n 回退与原 section 粒度一致
  const i18nKey = `settings.fields.${fieldKey}`
  if (t(i18nKey) !== i18nKey) return t(i18nKey)
  return fieldKey.slice(fieldKey.indexOf('.') + 1)
}

function getFieldHint(fieldSchema?: SettingFieldSchema): string {
  const hintKey = fieldSchema?.ui?.hintKey
  if (hintKey) return t(hintKey)
  return resolveI18nText(fieldSchema?.ui?.hint ?? fieldSchema?.ui?.help ?? fieldSchema?.ui?.help_text)
}

function isFieldRequired(fieldSchema?: SettingFieldSchema): boolean {
  return Boolean(fieldSchema?.ui?.required) && !fieldSchema?.ui?.readonly
}

function isFieldVisible(fieldSchema?: SettingFieldSchema): boolean {
  if (String(fieldSchema?.ui?.component || '').trim() === 'hidden') return false
  const visibleIf = fieldSchema?.ui?.visible_if
  if (!isRecord(visibleIf) || Object.keys(visibleIf).length === 0) return true
  return Object.entries(visibleIf).every(([path, expected]) => {
    const current = getSettingPathValue(path)
    if (Array.isArray(expected)) return expected.includes(current)
    return current === expected
  })
}

function getSettingPathValue(path: string): unknown {
  const valuePath = String(path || '').trim()
  if (!valuePath) return undefined
  const parts = valuePath.split('.')
  if (parts.length < 2) return undefined
  const field = parts.pop()
  const section = parts.join('.')
  return toRecord(settings.value?.[section])[field as string]
}

function settingFieldKey(fieldKey: string): string {
  // 字段键已是 `section.field` 复合键，天然全局唯一，直接作为选项/错误缓存键
  return fieldKey
}

function optionTitle(item: unknown, labelFields: string[]): string {
  if (!isRecord(item)) return resolveI18nText(item)
  const values = labelFields
    .map((field) => item[field])
    .filter((value) => value !== undefined && value !== null && String(value).trim() !== '')
    .map((value) => resolveI18nText(value))
  // label_fields 声明为多字段时按「 / 」拼接展示；来源端若把同一文案填进
  // 多个字段（如 title 与 name 同值），去重避免渲染成「自有中转 / 自有中转」。
  const unique = values.filter((value, index) => values.indexOf(value) === index)
  return unique.length ? unique.join(' / ') : resolveI18nText(item.title ?? item.display_name ?? item.label ?? item.value ?? '')
}

function readPath(source: unknown, path: string): unknown {
  if (!path) return source
  return path.split('.').reduce<unknown>((current, part) => {
    if (!isRecord(current)) return undefined
    return current[part]
  }, source)
}

function parseSerializedOptionObject(value: string): UnknownRecord | null {
  const text = String(value || '').trim()
  if (!text.startsWith('{') || !text.endsWith('}')) return null
  try {
    const parsed = JSON.parse(text)
    if (isRecord(parsed)) return parsed
  } catch {
    // 旧版本可能把 Python repr 写进设置表，例如 {'title': 'x', 'value': 'x'}。
  }
  for (const key of ['value', 'id', 'model_name', 'model', 'name', 'title']) {
    const pattern = new RegExp(`['"]${key}['"]\\s*:\\s*['"]([^'"]+)['"]`)
    const match = text.match(pattern)
    if (match) return { value: match[1] }
  }
  return null
}

function optionPrimitiveValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.length ? optionPrimitiveValue(value[0]) : ''
  if (isRecord(value)) {
    for (const key of ['value', 'id', 'model_name', 'model', 'name', 'title']) {
      const candidate = value[key]
      if (candidate !== undefined && candidate !== null && String(candidate).trim() !== '') {
        return optionPrimitiveValue(candidate)
      }
    }
    return ''
  }
  if (typeof value === 'string') {
    const parsed = parseSerializedOptionObject(value)
    if (parsed) return optionPrimitiveValue(parsed)
  }
  return value
}

function hasFetchOptionsAction(fieldSchema?: SettingFieldSchema): boolean {
  const actions = Array.isArray(fieldSchema?.ui?.actions) ? fieldSchema.ui.actions : []
  return actions.some((action) => isRecord(action) && String(action.kind || '').trim() === 'fetch_options')
}

function shouldNormalizeOptionValue(fieldSchema?: SettingFieldSchema): boolean {
  const component = String(fieldSchema?.ui?.component || '').trim()
  return (
    fieldSchema?.data_type === 'str'
    && (
      component === 'select'
      || component === 'combobox'
      || Boolean(fieldSchema?.ui?.component_props?.remote_options)
      || hasFetchOptionsAction(fieldSchema)
    )
  )
}

/**
 * 按字段声明的数值类型把输入归一为 number。
 *
 * Vuetify 的数字输入没有声明 `.number` 时回传字符串；插件设置校验按
 * Python 类型判断（如 ssh_port 必须严格等于 int 443），字符串 "443"
 * 会被判为非法并阻断整份设置保存。这里在写回表单状态时统一转成数字，
 * 空值保持空串以便后端按“未填写”处理。
 *
 * @param fieldSchema 字段 schema，用于读取 data_type。
 * @param value 输入事件的原始值。
 * @returns 归一化后的数字；非数值字段返回 undefined 交由其它归一化逻辑。
 */
function normalizeNumericSettingValue(fieldSchema: SettingFieldSchema | undefined, value: unknown): unknown {
  const dataType = String(fieldSchema?.data_type || '').toLowerCase()
  if (!['int', 'integer', 'float', 'number'].includes(dataType)) return undefined
  if (value === '' || value === null || value === undefined) return ''
  const numeric = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numeric) ? numeric : value
}

function normalizeSettingValueForField(fieldSchema: SettingFieldSchema | undefined, value: unknown): unknown {
  const numeric = normalizeNumericSettingValue(fieldSchema, value)
  if (numeric !== undefined) return numeric
  if (!shouldNormalizeOptionValue(fieldSchema)) return value
  const normalized = optionPrimitiveValue(value)
  return normalized === undefined || normalized === null ? '' : String(normalized)
}

function normalizeSettingsForSchema(rawSettings: unknown, rawSchema: SettingsSchema): SettingsState {
  const normalized: SettingsState = {}
  if (!isRecord(rawSettings)) return normalized
  Object.entries(rawSettings).forEach(([sectionKey, sectionValues]) => {
    if (!isRecord(sectionValues)) {
      normalized[sectionKey] = sectionValues
      return
    }
    const sectionSchema = rawSchema?.[sectionKey] || {}
    const normalizedSection: Record<string, unknown> = {}
    Object.entries(sectionValues).forEach(([fieldKey, value]) => {
      normalizedSection[fieldKey] = normalizeSettingValueForField(sectionSchema[fieldKey], value)
    })
    normalized[sectionKey] = normalizedSection
  })
  return normalized
}

function onFieldModelValueUpdate(fieldKey: string, fieldSchema: SettingFieldSchema, value: unknown) {
  clearFieldError(fieldKey)
  if (!settings.value) return
  // 复合键 `section.field`：按当前渲染段反查真实 section（段键可含点），
  // 写回其值对象，保存仍按 section 提交
  const sectionKey = sectionOfField(fieldKey)
  if (!sectionKey) return
  const realFieldKey = fieldKey.slice(sectionKey.length + 1)
  const sectionValues = settings.value[sectionKey]
  if (!isRecord(sectionValues)) return
  const changed = sectionValues[realFieldKey] !== value
  sectionValues[realFieldKey] = normalizeSettingValueForField(fieldSchema, value)
  if (changed) {
    refreshDependentRemoteOptions(fieldKey)
    applyAutofillRules(fieldKey, fieldSchema, sectionValues[realFieldKey])
  }
}

/**
 * 写入指定路径（`section.field` 或同段 `field`）的设置值。
 */
function setSettingPathValue(sourceSectionKey: string, targetPath: string, value: unknown, overwrite = false) {
  if (!settings.value) return
  const trimmed = targetPath.trim()
  if (!trimmed) return
  let targetSection = sourceSectionKey
  let targetField = trimmed
  if (trimmed.includes('.')) {
    const idx = trimmed.lastIndexOf('.')
    const candidateSection = trimmed.slice(0, idx)
    if (isRecord(settings.value[candidateSection])) {
      targetSection = candidateSection
      targetField = trimmed.slice(idx + 1)
    }
  }
  const sectionValues = settings.value[targetSection]
  if (!isRecord(sectionValues)) return
  const existing = sectionValues[targetField]
  const isEmpty = existing === undefined || existing === null || existing === '' || (Array.isArray(existing) && existing.length === 0)
  if (!overwrite && !isEmpty) return
  const targetSchema = schema.value?.[targetSection]?.[targetField]
  if (targetSchema?.ui?.readonly) return
  sectionValues[targetField] = normalizeSettingValueForField(targetSchema, value)
}

/**
 * 自动填充联动（ui.autofill）：当源字段值变更时，按模板或映射表自动填充关联字段。
 */
function applyAutofillRules(fieldKey: string, fieldSchema: SettingFieldSchema, newValue: unknown) {
  const rawAutofill = fieldSchema?.ui?.autofill
  if (!rawAutofill) return
  const rules = Array.isArray(rawAutofill) ? rawAutofill : [rawAutofill]
  const sourceSection = sectionOfField(fieldKey)
  if (!sourceSection) return
  const valueStr = newValue === null || newValue === undefined ? '' : String(newValue)
  for (const rule of rules) {
    if (!isRecord(rule)) continue
    if (isRecord(rule.map) && valueStr && isRecord(rule.map[valueStr])) {
      for (const [target, mappedVal] of Object.entries(rule.map[valueStr])) {
        setSettingPathValue(sourceSection, target, mappedVal, Boolean(rule.overwrite))
      }
    }
    if (typeof rule.target === 'string' && rule.target.trim() && typeof rule.template === 'string') {
      const filled = rule.template.replace(/\{\{\s*value\s*\}\}/g, valueStr)
      setSettingPathValue(sourceSection, rule.target, filled, Boolean(rule.overwrite))
    }
  }
}

/** 解析字段预设快捷填充项（ui.presets）。 */
function getFieldPresets(fieldSchema?: SettingFieldSchema): SettingPresetItem[] {
  const raw = fieldSchema?.ui?.presets
  if (!Array.isArray(raw)) return []
  return raw
    .map((item): SettingPresetItem | null => {
      if (!isRecord(item)) {
        const text = String(item ?? '').trim()
        return text ? { label: text, value: text } : null
      }
      const label = resolveI18nText(item.label ?? item.title ?? item.value ?? '')
      if (!label) return null
      return {
        label,
        value: 'value' in item ? item.value : undefined,
        values: isRecord(item.values) ? item.values : undefined,
      }
    })
    .filter((item): item is SettingPresetItem => Boolean(item))
}

/** 应用字段快捷预设（支持同时填充本字段与关联字段）。 */
function applyFieldPreset(fieldKey: string, fieldSchema: SettingFieldSchema, preset: SettingPresetItem) {
  if (fieldSchema.ui?.readonly) return
  const sourceSection = sectionOfField(fieldKey)
  if (preset.value !== undefined) {
    onFieldModelValueUpdate(fieldKey, fieldSchema, preset.value)
  }
  if (preset.values && sourceSection) {
    for (const [target, val] of Object.entries(preset.values)) {
      setSettingPathValue(sourceSection, target, val, true)
    }
  }
}

/** 读取字段的 LLM 智能补充配置（ui.llm_assist）。 */
function getFieldLlmConfig(fieldSchema?: SettingFieldSchema): SettingLlmAssistConfig | null {
  const raw = fieldSchema?.ui?.llm_assist
  if (raw === true) return { enabled: true, mode: 'replace' }
  if (isRecord(raw) && raw.enabled !== false) {
    return {
      enabled: true,
      prompt: typeof raw.prompt === 'string' ? raw.prompt : '',
      language: typeof raw.language === 'string' ? raw.language : '',
      mode: raw.mode === 'append' ? 'append' : 'replace',
    }
  }
  return null
}

/** 构造同分区的脱敏上下文摘要，供 LLM 智能补充参考（跳过密码/密钥字段）。 */
function buildSectionContextSummary(excludeFieldKey: string): string {
  const lines: string[] = []
  for (const [key, fieldSchema] of Object.entries(currentFields.value || {})) {
    if (key === excludeFieldKey) continue
    if (fieldSchema?.ui?.component === 'password' || /password|secret|token|api_key/i.test(key)) continue
    const val = currentValues.value[key]
    if (val === undefined || val === null || val === '') continue
    const rendered = typeof val === 'object' ? JSON.stringify(val) : String(val)
    if (rendered.length > 200) continue
    lines.push(`${getFieldLabel(key, fieldSchema)}: ${rendered}`)
    if (lines.length >= 8) break
  }
  return lines.join('\n')
}

async function runFieldLlmAssist(fieldKey: string, fieldSchema: SettingFieldSchema) {
  if (fieldSchema.ui?.readonly || fieldLlmLoading.value[fieldKey]) return
  const cfg = getFieldLlmConfig(fieldSchema)
  if (!cfg) return
  fieldLlmLoading.value = { ...fieldLlmLoading.value, [fieldKey]: true }
  try {
    const currentVal = currentValues.value[fieldKey]
    const res = await requestSettingLlmAssist({
      fieldKey,
      fieldLabel: getFieldLabel(fieldKey, fieldSchema),
      currentValue: currentVal === undefined || currentVal === null ? '' : String(currentVal),
      language: cfg.language || codeEditorLanguage(fieldSchema) || 'plaintext',
      prompt: cfg.prompt,
      contextSummary: buildSectionContextSummary(fieldKey),
    })
    if (!res.ok || !res.text) {
      message.showWarning(null, res.message || t('settings.fieldWidgets.llmUnavailable'))
      return
    }
    fieldLlmUndo.value = { ...fieldLlmUndo.value, [fieldKey]: currentVal }
    const nextValue = cfg.mode === 'append' && currentVal
      ? `${String(currentVal)}\n${res.text}`
      : res.text
    onFieldModelValueUpdate(fieldKey, fieldSchema, nextValue)
    message.showSuccess(null, t('settings.fieldWidgets.llmApplied'))
  } finally {
    fieldLlmLoading.value = { ...fieldLlmLoading.value, [fieldKey]: false }
  }
}

function undoFieldLlmAssist(fieldKey: string, fieldSchema: SettingFieldSchema) {
  if (!(fieldKey in fieldLlmUndo.value)) return
  const prev = fieldLlmUndo.value[fieldKey]
  const nextUndo = { ...fieldLlmUndo.value }
  delete nextUndo[fieldKey]
  fieldLlmUndo.value = nextUndo
  onFieldModelValueUpdate(fieldKey, fieldSchema, prev)
}

function canResetFieldToDefault(fieldKey: string, fieldSchema: SettingFieldSchema): boolean {
  if (fieldSchema.ui?.readonly || fieldSchema.default_value === undefined) return false
  return JSON.stringify(currentValues.value[fieldKey]) !== JSON.stringify(fieldSchema.default_value)
}

function resetFieldToDefault(fieldKey: string, fieldSchema: SettingFieldSchema) {
  if (!canResetFieldToDefault(fieldKey, fieldSchema)) return
  onFieldModelValueUpdate(fieldKey, fieldSchema, fieldSchema.default_value)
}

function togglePasswordVisibility(fieldKey: string) {
  revealedPasswords.value = {
    ...revealedPasswords.value,
    [fieldKey]: !revealedPasswords.value[fieldKey],
  }
}

function getSegmentedOptions(fieldSchema: SettingFieldSchema): SelectOption[] {
  return (fieldSchema.ui?.options || []).map((item): SelectOption => {
    if (!isRecord(item)) return { title: resolveI18nText(item), value: toOptionValue(item) }
    return {
      ...item,
      title: resolveI18nText(item.title ?? item.display_name ?? item.label ?? item.value ?? ''),
      value: toOptionValue(item.value ?? item.id ?? item.name ?? item),
    }
  })
}

function resolveCodeLanguage(fieldSchema?: SettingFieldSchema): EditorLanguage {
  const declared = codeEditorLanguage(fieldSchema)
  if (declared) return declared as EditorLanguage
  if (String(fieldSchema?.ui?.component || '').trim() === 'json') return 'json'
  return 'plaintext'
}

function resolveCodeHeight(fieldSchema?: SettingFieldSchema): number {
  const h = Number(fieldSchema?.ui?.component_props?.height)
  return Number.isFinite(h) && h >= 100 ? h : 200
}

function discardUnsavedChanges() {
  if (!isDirty.value) return
  restoreSavedSettings()
  fieldErrors.value = {}
}

/**
 * 字段值变化后刷新依赖它的远程选项字段。
 *
 * remote_options.params 里引用了该字段的联动下拉（如模型列表引用供应商）
 * 需要用新值重新拉取选项；旧选中值可能已不属于新选项集合（供应商 A 的
 * 模型不该提交给供应商 B），重拉时一并清空。
 *
 * @param changedFieldKey 发生变化的字段复合键。
 */
function refreshDependentRemoteOptions(changedFieldKey: string) {
  const fields = currentFields.value || {}
  for (const [fieldKey, fieldSchema] of Object.entries(fields)) {
    const remote = fieldSchema?.ui?.component_props?.remote_options
    const params = remote?.params
    if (!remote?.url || !isRecord(params)) continue
    const depends = Object.values(params).some((value) => value === changedFieldKey)
    if (!depends) continue
    const sectionKey = sectionOfField(fieldKey)
    const realFieldKey = sectionKey ? fieldKey.slice(sectionKey.length + 1) : ''
    const sectionValues = settings.value?.[sectionKey]
    if (sectionKey && isRecord(sectionValues) && sectionValues[realFieldKey] !== undefined && sectionValues[realFieldKey] !== '') {
      sectionValues[realFieldKey] = ''
    }
    loadRemoteOptions(fieldKey, fieldSchema, remoteOptionSearch.value[settingFieldKey(fieldKey)] || '')
  }
}

function actionKey(action: ResolvedSettingAction, fieldKey: string): string {
  return `${action.pluginId}:${fieldKey}:${action.placement}:${action.kind}:${action.url || action.path}`
}

function normalizeSettingAction(fieldSchema: SettingFieldSchema, fieldKey: string, action: unknown): ResolvedSettingAction | null {
  if (!isRecord(action)) return null
  const rawKind = String(action.kind || '').trim()
  if (rawKind !== 'test' && rawKind !== 'fetch_options') return null
  const kind: PluginSettingUiAction['kind'] = rawKind
  const label = String(action.label || '').trim()
  const url = String(action.url || '').trim()
  const path = url || String(action.path || '').trim().replace(/^\/+/, '')
  if (!kind || !label || !path) return null
  const pluginId = String(fieldSchema?.plugin_id || '').trim()
  if (!pluginId) return null
  const rawFields = Array.isArray(action.fields) ? action.fields : []
  const fields = rawFields
    .map((field: unknown) => String(field || '').trim())
    .filter((field: string) => Boolean(field))
  const payload = action.payload && typeof action.payload === 'object' && !Array.isArray(action.payload)
    ? { ...action.payload }
    : {}
  const placement = String(action.placement || '').trim() || (kind === 'test' ? 'header' : 'inline')
  const normalizedPlacement: SettingActionPlacement = ['append', 'inline', 'header'].includes(placement)
    ? placement as SettingActionPlacement
    : 'inline'
  const actionVariant = String(action.variant || '').trim() as ButtonVariant
  return {
    kind,
    label,
    path,
    url,
    fields,
    payload,
    placement: normalizedPlacement,
    icon: String(action.icon || '').trim() || (kind === 'test' ? 'mdi-flask-outline' : 'mdi-cloud-search-outline'),
    color: String(action.color || '').trim() || (kind === 'test' ? 'success' : 'primary'),
    variant: BUTTON_VARIANTS.has(actionVariant) ? actionVariant : 'tonal',
    success_message: String(action.success_message || '').trim(),
    error_message: String(action.error_message || '').trim(),
    pluginId,
    sourceField: fieldKey,
  }
}

function getFieldActions(fieldSchema: SettingFieldSchema, fieldKey: string, placement?: SettingActionPlacement): ResolvedSettingAction[] {
  if (!isFieldVisible(fieldSchema)) return []
  const actions = Array.isArray(fieldSchema?.ui?.actions) ? fieldSchema.ui.actions : []
  return actions
    .map((action) => normalizeSettingAction(fieldSchema, fieldKey, action))
    .filter((action: ResolvedSettingAction | null): action is ResolvedSettingAction => Boolean(action))
    .filter((action: ResolvedSettingAction) => (placement ? action.placement === placement : true))
}

function hasDynamicFieldOptions(fieldSchema?: SettingFieldSchema): boolean {
  if (fieldSchema?.ui?.component_props?.remote_options) return true
  return hasFetchOptionsAction(fieldSchema)
}

/**
 * 判断设置项是否应以代码编辑器渲染。
 *
 * 由后端 `component_props.language` 声明，前端据此选择 Monaco 编辑器；
 * 未声明时仍渲染普通 textarea。宿主不识别任何具体业务字段。
 *
 * @param fieldSchema 设置项 Schema。
 * @returns 声明的语言标识，未声明返回空串。
 */
function codeEditorLanguage(fieldSchema?: SettingFieldSchema): string {
  const language = fieldSchema?.ui?.component_props?.language
  return typeof language === 'string' ? language.trim() : ''
}

/**
 * 把设置值收敛成滑块可用的数值。
 *
 * 滑块的 modelValue 不接受 null：值缺失或不可解析时回退到 schema 声明的
 * 默认值，连默认值都没有时交给滑块自身的初始行为。
 *
 * @param value 当前设置值。
 * @param fieldSchema 字段 schema（用于取 default_value）。
 * @returns 数值；无法收敛时为 undefined。
 */
function coerceSliderValue(value: unknown, fieldSchema?: SettingFieldSchema): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value)
  const fallback = fieldSchema?.default_value
  if (typeof fallback === 'number' && Number.isFinite(fallback)) return fallback
  return undefined
}

function getComponentType(fieldSchema?: SettingFieldSchema): string {
  const component = String(fieldSchema?.ui?.component || '').trim()
  const hasDynamicOptions = hasDynamicFieldOptions(fieldSchema)
  if (component === 'select') return 'v-select'
  if (component === 'autocomplete') return 'v-autocomplete'
  if (component === 'tags') return 'setting-tags-input'
  if (component === 'sortable_list') return 'setting-sortable-list'
  if (component === 'key_value') return 'setting-key-value-editor'
  if (component === 'code' || component === 'json') return 'setting-code-field'
  if (component === 'segmented') return 'v-btn-toggle'
  if (hasDynamicOptions) return 'v-combobox'
  if (component) return COMPONENT_MAP[component] || 'v-text-field'
  switch (fieldSchema?.data_type) {
    case 'bool': return 'v-switch'
    case 'int':
    case 'float':
      return 'v-text-field'
    default:
      return 'v-text-field'
  }
}

function getComponentProps(fieldSchema: SettingFieldSchema, fieldKey: string): SettingComponentRuntimeProps {
  const props: SettingComponentRuntimeProps = { placeholder: getFieldLabel(fieldKey, fieldSchema), variant: 'solo-filled', flat: true, density: 'comfortable' }
  const componentType = getComponentType(fieldSchema)
  if (componentType === 'v-switch') { delete props.variant; delete props.density; delete props.flat; delete props.placeholder }
  if (componentType === 'v-slider') {
    delete props.placeholder
    delete props.variant
    delete props.flat
    // 字段名已由卡片标题展示，不再赋 label，避免滑块上方重复一行
    props.thumbLabel = true
    props.showTicks = 'always'
    props.trackSize = 6
  }
  if (fieldSchema.ui?.readonly) props.disabled = true
  if ((fieldSchema.data_type === 'int' || fieldSchema.data_type === 'float') && componentType !== 'v-slider') props.type = 'number'
  if (fieldSchema.ui?.component === 'password') {
    props.type = revealedPasswords.value[fieldKey] ? 'text' : 'password'
    props.autocomplete = 'new-password'
  }
  if (['v-select', 'v-autocomplete', 'v-combobox'].includes(componentType)) {
    const optionKey = settingFieldKey(fieldKey)
    const hasDynamicOptions = hasDynamicFieldOptions(fieldSchema)
    const staticOptions = (fieldSchema.ui?.options || []).map((item): SelectOption => {
      if (!isRecord(item)) return { title: resolveI18nText(item), value: toOptionValue(item) }
      return {
        ...item,
        title: resolveI18nText(item.title ?? item.display_name ?? item.label ?? item.value ?? ''),
        value: toOptionValue(item.value ?? item.id ?? item.name ?? item),
      }
    })
    props.items = hasDynamicOptions
      ? (remoteOptions.value[optionKey] || [])
      : staticOptions
    props['item-title'] = 'title'
    props['item-value'] = 'value'
    props['return-object'] = false
    props['no-data-text'] = fieldSchema.ui?.no_data_text || t('settings.messages.noOptions')
    if (fieldSchema.ui?.component_props?.remote_options) {
      props.loading = Boolean(remoteOptionLoading.value[optionKey])
    }
  }
  if (fieldSchema.ui?.component_props) {
    const { remote_options: _remoteOptions, ...componentProps } = fieldSchema.ui.component_props
    Object.assign(props, componentProps)
  }
  return props
}

function extractOptionsPayload(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload
  if (isRecord(payload)) {
    const data = payload.data
    if (Array.isArray(data)) return data
    if (isRecord(data)) {
      for (const key of ['items', 'options', 'providers', 'results', 'models', 'list']) {
        if (Array.isArray(data[key])) return data[key]
      }
    }
    for (const key of ['items', 'options', 'providers', 'results', 'models', 'list']) {
      if (Array.isArray(payload[key])) return payload[key]
    }
  }
  return []
}

function normalizeActionOptions(items: unknown[]): SelectOption[] {
  return (items || [])
    .map((item): SelectOption | null => {
      if (!isRecord(item)) {
        const value = String(item ?? '')
        return value ? { title: value, value } : null
      }
      const value = toOptionValue(item.value ?? item.id ?? item.name ?? '')
      const title = resolveI18nText(item.title ?? item.display_name ?? item.name ?? item.label ?? value ?? '')
      if (String(value).trim() === '' || !title) return null
      return { title, value }
    })
    .filter((item: SelectOption | null): item is SelectOption => Boolean(item))
}

/**
 * 解析 remote_options.params 中的字段引用。
 *
 * 参数值为字符串且恰好是当前 schema 的复合键（`section.field`）时，
 * 取该字段的当前值；否则按字面量透传。模型列表这类联动下拉通过它
 * 引用供应商字段的实时值（如 provider_key → editor_assist.connector）。
 *
 * @param params 声明的静态参数表。
 * @returns 解析后的实际请求参数。
 */
function resolveRemoteParams(params: UnknownRecord | undefined): Record<string, unknown> {
  const declared = params || {}
  const schemaKeys = new Set(Object.keys(currentFields.value || {}))
  const resolved: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(declared)) {
    if (typeof value === 'string' && schemaKeys.has(value)) {
      const sectionKey = sectionOfField(value)
      const realFieldKey = sectionKey ? value.slice(sectionKey.length + 1) : ''
      const sectionValues = sectionKey ? toSettingSectionValues(settings.value?.[sectionKey]) : {}
      resolved[key] = normalizeSettingValueForField(currentFields.value?.[value], sectionValues[realFieldKey])
      continue
    }
    resolved[key] = value
  }
  return resolved
}

async function loadRemoteOptions(fieldKey: string, fieldSchema: SettingFieldSchema | undefined, search = '') {
  const remote = fieldSchema?.ui?.component_props?.remote_options
  if (!remote?.url) return
  const optionKey = settingFieldKey(fieldKey)
  remoteOptionLoading.value = { ...remoteOptionLoading.value, [optionKey]: true }
  try {
    const params: Record<string, unknown> = resolveRemoteParams(remote.params)
    params[remote.search_param || 'search'] = search
    params[remote.page_param || 'page'] = 1
    params[remote.pageSizeParam || 'pageSize'] = remote.pageSize || 20
    const res = await http.get(remote.url, { params })
    const data = unwrapApiResponse<unknown>(res) || {}
    const pathItems = readPath(data, remote.items_path || 'list')
    const rawItems = Array.isArray(data) ? data : (Array.isArray(pathItems) ? pathItems : [])
    const labelFields = stringList(remote.label_fields, ['display_name', 'name', 'title', 'label', 'id'])
    const valueField = remote.value_field || 'value'
    const fallbackValueField = remote.fallback_value_field || 'id'
    remoteOptions.value = {
      ...remoteOptions.value,
      [optionKey]: rawItems.map((item): SelectOption => {
        const itemRecord = toRecord(item)
        return {
          title: optionTitle(item, labelFields),
          value: toOptionValue(itemRecord[valueField] ?? itemRecord[fallbackValueField] ?? item),
        }
      }).filter((item): item is SelectOption => item.value !== undefined && item.value !== null && Boolean(item.title)),
    }
  } catch (err) {
    console.warn('Failed to load remote setting options:', err)
    remoteOptions.value = { ...remoteOptions.value, [optionKey]: [] }
  } finally {
    remoteOptionLoading.value = { ...remoteOptionLoading.value, [optionKey]: false }
  }
}

function onSelectSearch(fieldKey: string, fieldSchema: SettingFieldSchema, value: string | null) {
  const remote = fieldSchema?.ui?.component_props?.remote_options
  if (!remote?.url) return
  const optionKey = settingFieldKey(fieldKey)
  remoteOptionSearch.value = { ...remoteOptionSearch.value, [optionKey]: value || '' }
  loadRemoteOptions(fieldKey, fieldSchema, value || '')
}

function buildSettingActionPayload(action: ResolvedSettingAction): PluginSettingsActionPayload {
  // sourceField 为 `section.field` 复合键：按渲染段反查真实 section，
  // 取该段的值与字段 schema 构造 action 载荷
  const sectionKey = sectionOfField(action.sourceField)
  const values = sectionKey ? toRecord(settings.value?.[sectionKey]) : {}
  const fields = action.fields.length ? action.fields : Object.keys(values)
  const payload: PluginSettingsActionPayload = { ...(action.payload || {}) }
  fields.forEach((field: string) => {
    payload[field] = normalizeSettingValueForField(currentFields.value?.[`${sectionKey}.${field}`], values[field])
  })
  return payload
}

async function runSettingAction(action: ResolvedSettingAction) {
  const key = actionKey(action, action.sourceField)
  if (settingActionLoading.value[key]) return
  settingActionLoading.value = { ...settingActionLoading.value, [key]: true }
  try {
    const res = await runPluginSettingsActionApi(action.pluginId, action.path, buildSettingActionPayload(action))
    const data = toRecord(unwrapApiResponse<unknown>(res) || {})
    if (action.kind === 'fetch_options') {
      if (data.ok === false) {
        message.showError(null, stringMessage(data.message, action.error_message || t('settings.messages.optionsFetchFailed')))
        return
      }
      const optionKey = settingFieldKey(action.sourceField)
      const items = normalizeActionOptions(extractOptionsPayload(data))
      remoteOptions.value = { ...remoteOptions.value, [optionKey]: items }
      if (items.length) {
        message.showSuccess(null, stringMessage(data.message, action.success_message || t('settings.messages.optionsFetched', { count: items.length })))
      } else {
        message.showWarning(null, stringMessage(data.message, action.error_message || t('settings.messages.optionsFetchFailed')))
      }
      return
    }
    if (data.ok) {
      message.showSuccess(null, stringMessage(data.message, action.success_message || t('settings.messages.apiTestPassed')))
    } else {
      message.showError(null, stringMessage(data.message, action.error_message || t('settings.messages.apiTestFailed')))
    }
  } catch (err: unknown) {
    message.showError(null, getApiMessage(err, 'settings.messages.apiTestFailed'))
  } finally {
    settingActionLoading.value = { ...settingActionLoading.value, [key]: false }
  }
}

function onPluginsChanged() { loadPluginConfigs(); void refreshEmbedSlots() }
onBeforeMount(() => {
  loadData(); loadPluginConfigs(); collectEmbedSections()
  bus.on(busConstant.UPDATE_PLUGIN_MENU, onPluginsChanged)
  window.addEventListener('resize', revealActiveSettingGroup)
})
onBeforeUnmount(() => {
  slotRequestVersion++
  bus.off(busConstant.UPDATE_PLUGIN_MENU, onPluginsChanged)
  window.removeEventListener('resize', revealActiveSettingGroup)
})

/** 把表单恢复到最近一次保存的快照，用于确认丢弃未保存修改。 */
function restoreSavedSettings() {
  if (!originalSettings.value) return
  try {
    settings.value = JSON.parse(originalSettings.value) as SettingsState
  } catch {
    // 快照不可解析时保留当前输入，避免把表单清空
  }
}

/**
 * 切换设置分区。
 *
 * 存在未保存修改时先用模态框确认；用户取消则停留原分区并且不写回
 * activeSection，避免“写回旧值再次触发监听”造成的反复弹窗。
 *
 * @param target 目标分区键；与当前分区相同时直接忽略
 */
const embedView = ref<{ canLeaveSection?: () => Promise<boolean> } | null>(null)

async function requestSectionChange(target: string | null) {
  if (!target || target === activeSection.value) return
  if (embedView.value?.canLeaveSection && !await embedView.value.canLeaveSection()) return
  if (isDirty.value) {
    try {
      await dialogs.confirm(
        t('settings.messages.unsavedChangesTitle'),
        t('settings.messages.unsavedChanges'),
        'warning',
      )
    } catch {
      return
    }
    restoreSavedSettings()
  }
  activeSection.value = target
  clearSettingHighlight()
}

watch(activeSection, () => {
  if (settingContentRef.value) {
    settingContentRef.value.scrollTop = 0
  }
})

watch([activeSection, currentRemoteSelectKeys], () => {
  currentRemoteSelectKeys.value.forEach((fieldKey) => {
    const fieldSchema = currentFields.value?.[fieldKey]
    loadRemoteOptions(fieldKey, fieldSchema, remoteOptionSearch.value[settingFieldKey(fieldKey)] || '')
  })
}, { immediate: true })

const removeBeforeUnloadListener = () => {
  const handler = (e: BeforeUnloadEvent) => {
    if (isDirty.value) {
      e.preventDefault()
    }
  }
  const keydownHandler = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      if (!activeEmbedSection.value && !activePluginConfig.value && activeSection.value !== 'screen' && isDirty.value) {
        e.preventDefault()
        save()
      }
    }
  }
  window.addEventListener('beforeunload', handler)
  window.addEventListener('keydown', keydownHandler)
  return () => {
    window.removeEventListener('beforeunload', handler)
    window.removeEventListener('keydown', keydownHandler)
  }
}
let cleanupBeforeUnload: (() => void) | null = null
onBeforeMount(() => { cleanupBeforeUnload = removeBeforeUnloadListener() })
onBeforeUnmount(() => {
  cleanupBeforeUnload?.()
  clearSettingHighlight()
})
</script>

<template>
  <div v-if="loadError" class="d-flex flex-column justify-center align-center flex-grow-1" style="min-height: 0;">
    <v-icon size="48" color="error" class="mb-4">mdi-alert-circle-outline</v-icon>
    <div class="text-h6 mb-2">{{ t('settings.messages.loadFailed') }}</div>
    <div class="text-body-2 text-medium-emphasis mb-4">{{ loadError }}</div>
    <v-btn @click="loadData" color="primary" variant="outlined" rounded="pill">{{ t('common.actions.retry') }}</v-btn>
  </div>
  <div v-else-if="settings && schema" class="setting-shell">
    <v-sheet class="setting-sidebar" width="260" color="transparent">
      <div class="setting-sidebar__search">
        <v-text-field
          v-model="sidebarSearch"
          density="compact"
          variant="outlined"
          hide-details
          clearable
          prepend-inner-icon="mdi-magnify"
          :placeholder="t('settings.sidebar.searchPlaceholder')"
          class="setting-sidebar__search-input"
        />
      </div>
      <v-list ref="settingNavList" nav bg-color="transparent" class="setting-sidebar__list" density="compact">
        <template v-if="normalizedSidebarSearch">
          <v-list-item
            v-for="result in sidebarSearchResults"
            :key="result.key"
            :active="activeSection === result.targetSection"
            :value="result.key"
            :prepend-icon="result.icon"
            @click="selectSearchResult(result)"
            color="primary"
            rounded="lg"
            class="setting-sidebar__item setting-sidebar__result"
            :data-test="`settings-search-result-${result.kind}`"
          >
            <v-list-item-title class="text-body-2 font-weight-medium">{{ result.label }}</v-list-item-title>
            <v-list-item-subtitle v-if="result.context" class="text-caption text-medium-emphasis">
              {{ result.context }}
            </v-list-item-subtitle>
            <v-list-item-subtitle v-if="result.hint" class="text-caption text-medium-emphasis text-truncate">
              {{ result.hint }}
            </v-list-item-subtitle>
          </v-list-item>
          <div
            v-if="!sidebarSearchResults.length"
            class="setting-sidebar__empty"
          >
            {{ t('settings.sidebar.noMatches') }}
          </div>
        </template>
        <template v-else>
          <v-list-item
            v-for="item in hostNavItems"
            :key="item.key"
            :active="activeNavigationGroup === item.key"
            :value="item.key"
            :prepend-icon="sidebarIconForKey(item.key)"
            @click="requestNavigationGroup(item.key)"
            color="primary"
            rounded="lg"
            class="setting-sidebar__item"
          >
            <v-list-item-title class="text-body-2 font-weight-medium">{{ item.label }}</v-list-item-title>
          </v-list-item>

        </template>
      </v-list>
    </v-sheet>

    <div ref="settingContentRef" class="setting-content">
      <div v-if="activeGroupOptions.length > 1" class="settings-group-nav mx-auto w-100">
        <v-select v-if="activeNavigationGroup === 'plugin'"
          :model-value="activeSection" :items="activeGroupOptions" item-title="label" item-value="key"
          :label="t('settings.nav.pluginConfigs')" variant="outlined" density="compact" hide-details
          @update:model-value="selectGroupOption" />
        <v-tabs v-else :key="activeNavigationGroup" :model-value="activeSection" :mandatory="false" color="primary" density="compact" show-arrows
          :aria-label="hostNavItems.find(item => item.key === activeNavigationGroup)?.label || ''"
          @update:model-value="selectGroupOption">
          <v-tab v-for="option in activeGroupOptions" :key="option.key" :value="option.key">{{ option.label }}</v-tab>
        </v-tabs>
      </div>
      <!-- 内嵌分区：渲染由 meta.settingsEmbed 声明的专用内容组件 -->
      <div v-if="activeEmbedSection" class="settings-panel settings-panel--embed mx-auto w-100">
        <div class="settings-section-heading">
          <span class="settings-section-heading__title">{{ embedTitle(activeEmbedSection) }}</span>
        </div>
        <section class="setting-card setting-card--embed">
          <component :is="activeEmbedSection.view" ref="embedView" v-bind="embedProps(activeEmbedSection)" />
        </section>
      </div>
      <!-- 插件配置：渲染选中插件的 config_entry 组件 -->
      <div v-else-if="activePluginConfig" class="settings-panel mx-auto w-100">
        <div class="settings-section-heading">
          <span class="settings-section-heading__title">{{ navTitle(activePluginConfig) }}</span>
        </div>
        <section class="setting-card">
          <PluginConfigPanel
            :plugin-id="activePluginConfig.pluginId"
            :plugin-name="navTitle(activePluginConfig)"
          />
        </section>
      </div>
      <div v-else class="settings-panel mx-auto w-100" :class="{ 'settings-panel-screen': activeSection === 'screen' }">
        <div class="settings-section-heading">
          <span class="settings-section-heading__title">
            {{ activeHeadingLabel }}
          </span>
          <v-chip v-if="isDirty" color="warning" size="x-small" variant="tonal" class="ml-2">
            {{ t('settings.actions.unsaved') }}
          </v-chip>
          <div v-if="sectionHeaderActions.length" class="settings-section-heading__actions">
            <v-btn
              v-for="action in sectionHeaderActions"
              :key="actionKey(action, action.sourceField)"
              class="settings-section-action-btn"
              :color="action.color || 'primary'"
              :variant="action.variant || 'tonal'"
              size="small"
              rounded="lg"
              :prepend-icon="action.icon"
              :loading="settingActionLoading[actionKey(action, action.sourceField)]"
              :disabled="settingActionLoading[actionKey(action, action.sourceField)]"
              @click="runSettingAction(action)"
            >
              {{ action.label }}
            </v-btn>
          </div>
        </div>

        <v-alert
          v-if="activeSection === 'container_registry' && !containerRegistryConfigured"
          type="warning"
          variant="tonal"
          density="comfortable"
          class="mb-4"
        >
          {{ t('settings.messages.containerRegistryMissing') }}
        </v-alert>
        
        <section class="setting-card" :class="{ 'screen-setting-card': activeSection === 'screen' }">
          <template v-if="activeSection === 'screen'">
            <ScreenEditor />
          </template>
          <template v-else>
          <!-- 按后端导航契约的分块渲染：多段聚合面板内每段一个带分隔的小节 -->
          <template v-for="renderSection in activeRenderSections" :key="renderSection.key">
            <div
              class="setting-block"
              :class="{
                'setting-block--grouped': activeRenderSections.length > 1,
                'setting-block--highlighted': highlightedSectionKey === renderSection.key && !highlightedFieldKey,
              }"
              :data-setting-section="renderSection.key"
            >
              <div v-if="activeRenderSections.length > 1" class="setting-block__title">
                {{ navTitle(renderSection) }}
              </div>
              <div
                v-for="(fieldSchema, fieldKey) in fieldsOfSection(renderSection.key)"
                :key="String(fieldKey)"
                v-show="isFieldVisible(fieldSchema)"
                class="setting-field mb-8"
                :class="{ 'setting-field--highlighted': highlightedFieldKey === String(fieldKey) }"
                :data-setting-field="String(fieldKey)"
              >
              <div v-if="getComponentType(fieldSchema) === 'v-switch'" class="setting-field__switch px-1">
                <div class="setting-field__meta">
                  <div class="text-subtitle-1 font-weight-bold">
                    {{ getFieldLabel(String(fieldKey), fieldSchema) }}
                    <span v-if="isFieldRequired(fieldSchema)" class="sm-required-star" aria-hidden="true">*</span>
                  </div>
                  <div v-if="getFieldHint(fieldSchema)" class="text-caption text-medium-emphasis mt-1">{{ getFieldHint(fieldSchema) }}</div>
                </div>
                <v-switch
                    v-model="currentValues[fieldKey]"
                    v-bind="getComponentProps(fieldSchema, String(fieldKey))"
                    color="primary"
                    inset
                    hide-details
                    class="mt-0"
                    @update:model-value="onFieldModelValueUpdate(String(fieldKey), fieldSchema, $event)"
                />
                <div v-if="getFieldErrors(String(fieldKey)).length" class="text-error text-caption mt-1 px-1">
                  <v-icon icon="mdi-alert-circle" size="13" class="mr-1" style="vertical-align: middle;" />
                  {{ getFieldErrors(String(fieldKey))[0] }}
                </div>
                <div
                  v-if="getFieldPresets(fieldSchema).length && !fieldSchema.ui?.readonly"
                  class="setting-field-presets"
                >
                  <span class="setting-field-presets__label">{{ t('settings.fieldWidgets.quickPresets') }}</span>
                  <v-chip
                    v-for="(preset, presetIndex) in getFieldPresets(fieldSchema)"
                    :key="`${String(fieldKey)}-preset-${presetIndex}`"
                    size="x-small"
                    variant="tonal"
                    color="primary"
                    class="setting-field-presets__chip"
                    @click="applyFieldPreset(String(fieldKey), fieldSchema, preset)"
                  >
                    {{ preset.label }}
                  </v-chip>
                </div>
                <div
                  v-if="getFieldActions(fieldSchema, String(fieldKey), 'inline').length"
                  class="setting-field-actions setting-field-actions--inline"
                >
                  <v-btn
                    v-for="action in getFieldActions(fieldSchema, String(fieldKey), 'inline')"
                    :key="actionKey(action, String(fieldKey))"
                    class="setting-field-action-btn"
                    :color="action.color || 'primary'"
                    :variant="action.variant || 'tonal'"
                    size="small"
                    rounded="lg"
                    :prepend-icon="action.icon"
                    :loading="settingActionLoading[actionKey(action, String(fieldKey))]"
                    :disabled="settingActionLoading[actionKey(action, String(fieldKey))]"
                    @click="runSettingAction(action)"
                  >
                    {{ action.label }}
                  </v-btn>
                </div>
              </div>

              <div v-else>
                <div class="setting-field__header px-1 mb-2">
                  <div class="setting-field__header-main">
                    <div class="text-subtitle-1 font-weight-bold d-flex align-center flex-wrap ga-2">
                      <span>
                        {{ getFieldLabel(String(fieldKey), fieldSchema) }}
                        <span v-if="isFieldRequired(fieldSchema)" class="sm-required-star" aria-hidden="true">*</span>
                      </span>
                      <v-chip
                        v-if="getComponentType(fieldSchema) === 'v-slider'"
                        size="x-small"
                        variant="tonal"
                        color="primary"
                        class="setting-slider-readout"
                      >
                        {{ coerceSliderValue(currentValues[fieldKey], fieldSchema) ?? '--' }}
                      </v-chip>
                    </div>
                    <div v-if="getFieldHint(fieldSchema)" class="text-caption text-medium-emphasis mt-1">{{ getFieldHint(fieldSchema) }}</div>
                  </div>
                  <div class="setting-field__header-tools">
                    <v-btn
                      v-if="String(fieldKey) in fieldLlmUndo && !fieldSchema.ui?.readonly"
                      size="x-small"
                      variant="text"
                      prepend-icon="mdi-undo"
                      @click="undoFieldLlmAssist(String(fieldKey), fieldSchema)"
                    >
                      {{ t('settings.fieldWidgets.undo') }}
                    </v-btn>
                    <v-btn
                      v-if="getFieldLlmConfig(fieldSchema) && getComponentType(fieldSchema) !== 'setting-code-field' && !(getComponentType(fieldSchema) === 'v-textarea' && codeEditorLanguage(fieldSchema)) && !fieldSchema.ui?.readonly"
                      size="x-small"
                      variant="tonal"
                      color="primary"
                      prepend-icon="mdi-auto-fix"
                      :loading="Boolean(fieldLlmLoading[String(fieldKey)])"
                      @click="runFieldLlmAssist(String(fieldKey), fieldSchema)"
                    >
                      {{ t('settings.fieldWidgets.llmAssist') }}
                    </v-btn>
                    <v-btn
                      v-if="canResetFieldToDefault(String(fieldKey), fieldSchema)"
                      size="x-small"
                      variant="text"
                      icon="mdi-restore"
                      :title="t('settings.actions.resetFieldDefault')"
                      @click="resetFieldToDefault(String(fieldKey), fieldSchema)"
                    />
                  </div>
                </div>
                <template v-if="getComponentType(fieldSchema) === 'v-autocomplete'">
                  <v-autocomplete
                    v-model="currentValues[fieldKey]"
                    v-bind="getComponentProps(fieldSchema, String(fieldKey))"
                    :return-object="false"
                    :error-messages="getFieldErrors(String(fieldKey))"
                    clearable
                    hide-details="auto"
                    class="custom-input rounded-lg"
                    @update:model-value="onFieldModelValueUpdate(String(fieldKey), fieldSchema, $event)"
                    @update:search="onSelectSearch(String(fieldKey), fieldSchema, $event)"
                    @focus="loadRemoteOptions(String(fieldKey), fieldSchema, remoteOptionSearch[settingFieldKey(String(fieldKey))] || '')"
                  >
                    <template v-if="getFieldActions(fieldSchema, String(fieldKey), 'append').length" #append>
                      <div class="setting-field-actions setting-field-actions--append">
                        <v-btn
                          v-for="action in getFieldActions(fieldSchema, String(fieldKey), 'append')"
                          :key="actionKey(action, String(fieldKey))"
                          class="setting-field-action-icon"
                          :color="action.color || 'primary'"
                          :variant="action.variant || 'tonal'"
                          :icon="action.icon"
                          size="small"
                          density="comfortable"
                          :title="action.label"
                          :loading="settingActionLoading[actionKey(action, String(fieldKey))]"
                          :disabled="settingActionLoading[actionKey(action, String(fieldKey))]"
                          @mousedown.prevent
                          @click.stop="runSettingAction(action)"
                        />
                      </div>
                    </template>
                  </v-autocomplete>
                </template>
                <template v-else-if="getComponentType(fieldSchema) === 'v-select'">
                  <v-select
                    v-model="currentValues[fieldKey]"
                    v-bind="getComponentProps(fieldSchema, String(fieldKey))"
                    :return-object="false"
                    :error-messages="getFieldErrors(String(fieldKey))"
                    :clearable="hasDynamicFieldOptions(fieldSchema)"
                    hide-details="auto"
                    class="custom-input rounded-lg"
                    @update:model-value="onFieldModelValueUpdate(String(fieldKey), fieldSchema, $event)"
                  >
                    <template v-if="getFieldActions(fieldSchema, String(fieldKey), 'append').length" #append>
                      <div class="setting-field-actions setting-field-actions--append">
                        <v-btn
                          v-for="action in getFieldActions(fieldSchema, String(fieldKey), 'append')"
                          :key="actionKey(action, String(fieldKey))"
                          class="setting-field-action-icon"
                          :color="action.color || 'primary'"
                          :variant="action.variant || 'tonal'"
                          :icon="action.icon"
                          size="small"
                          density="comfortable"
                          :title="action.label"
                          :loading="settingActionLoading[actionKey(action, String(fieldKey))]"
                          :disabled="settingActionLoading[actionKey(action, String(fieldKey))]"
                          @mousedown.prevent
                          @click.stop="runSettingAction(action)"
                        />
                      </div>
                    </template>
                  </v-select>
                </template>
                <template v-else-if="getComponentType(fieldSchema) === 'v-combobox'">
	                  <v-combobox
	                    v-model="currentValues[fieldKey]"
	                    v-bind="getComponentProps(fieldSchema, String(fieldKey))"
	                    :return-object="false"
	                    :multiple="false"
	                    :error-messages="getFieldErrors(String(fieldKey))"
                    clearable
                    hide-details="auto"
                    class="custom-input rounded-lg"
                    @update:model-value="onFieldModelValueUpdate(String(fieldKey), fieldSchema, $event)"
                    @update:search="onSelectSearch(String(fieldKey), fieldSchema, $event)"
                    @focus="loadRemoteOptions(String(fieldKey), fieldSchema, remoteOptionSearch[settingFieldKey(String(fieldKey))] || '')"
                  >
                    <template v-if="getFieldActions(fieldSchema, String(fieldKey), 'append').length" #append>
                      <div class="setting-field-actions setting-field-actions--append">
                        <v-btn
                          v-for="action in getFieldActions(fieldSchema, String(fieldKey), 'append')"
                          :key="actionKey(action, String(fieldKey))"
                          class="setting-field-action-icon"
                          :color="action.color || 'primary'"
                          :variant="action.variant || 'tonal'"
                          :icon="action.icon"
                          size="small"
                          density="comfortable"
                          :title="action.label"
                          :loading="settingActionLoading[actionKey(action, String(fieldKey))]"
                          :disabled="settingActionLoading[actionKey(action, String(fieldKey))]"
                          @mousedown.prevent
                          @click.stop="runSettingAction(action)"
                        />
                      </div>
                    </template>
                  </v-combobox>
                </template>
                <template v-else-if="getComponentType(fieldSchema) === 'setting-sortable-list'">
                  <SettingSortableList
                    :model-value="(Array.isArray(currentValues[fieldKey]) ? currentValues[fieldKey] : []) as SortableListEntry[]"
                    :disabled="Boolean(fieldSchema.ui?.readonly)"
                    :allow-add="fieldSchema.ui?.component_props?.allow_add !== false"
                    :allow-remove="fieldSchema.ui?.component_props?.allow_remove !== false"
                    :allow-toggle="Boolean(fieldSchema.ui?.component_props?.allow_toggle)"
                    :add-placeholder="String(fieldSchema.ui?.component_props?.add_placeholder || '')"
                    :error-messages="getFieldErrors(String(fieldKey))"
                    @update:model-value="onFieldModelValueUpdate(String(fieldKey), fieldSchema, $event)"
                  />
                </template>
                <template v-else-if="getComponentType(fieldSchema) === 'setting-tags-input'">
                  <SettingTagsInput
                    :model-value="(currentValues[fieldKey] as string[] | string | undefined)"
                    :items="getComponentProps(fieldSchema, String(fieldKey)).items || []"
                    :disabled="Boolean(fieldSchema.ui?.readonly)"
                    :loading="Boolean(remoteOptionLoading[settingFieldKey(String(fieldKey))])"
                    :placeholder="String(fieldSchema.ui?.component_props?.placeholder || '')"
                    :max-items="Number(fieldSchema.ui?.component_props?.max_items || 0)"
                    :error-messages="getFieldErrors(String(fieldKey))"
                    @update:model-value="onFieldModelValueUpdate(String(fieldKey), fieldSchema, $event)"
                    @update:search="onSelectSearch(String(fieldKey), fieldSchema, $event)"
                  />
                </template>
                <template v-else-if="getComponentType(fieldSchema) === 'setting-key-value-editor'">
                  <SettingKeyValueEditor
                    :model-value="(currentValues[fieldKey] as Record<string, unknown> | string | undefined)"
                    :disabled="Boolean(fieldSchema.ui?.readonly)"
                    :key-placeholder="String(fieldSchema.ui?.component_props?.key_placeholder || '')"
                    :value-placeholder="String(fieldSchema.ui?.component_props?.value_placeholder || '')"
                    :mask-values="Boolean(fieldSchema.ui?.component_props?.mask_values)"
                    :error-messages="getFieldErrors(String(fieldKey))"
                    @update:model-value="onFieldModelValueUpdate(String(fieldKey), fieldSchema, $event)"
                  />
                </template>
                <template v-else-if="getComponentType(fieldSchema) === 'v-btn-toggle'">
                  <v-btn-toggle
                    :model-value="currentValues[fieldKey]"
                    :disabled="Boolean(fieldSchema.ui?.readonly)"
                    color="primary"
                    variant="outlined"
                    density="comfortable"
                    mandatory
                    divided
                    class="setting-segmented"
                    @update:model-value="onFieldModelValueUpdate(String(fieldKey), fieldSchema, $event)"
                  >
                    <v-btn
                      v-for="opt in getSegmentedOptions(fieldSchema)"
                      :key="String(opt.value)"
                      :value="opt.value"
                      size="small"
                    >
                      {{ opt.title }}
                    </v-btn>
                  </v-btn-toggle>
                  <div v-if="getFieldErrors(String(fieldKey)).length" class="text-error text-caption mt-1 px-1">
                    {{ getFieldErrors(String(fieldKey))[0] }}
                  </div>
                </template>
                <template v-else-if="getComponentType(fieldSchema) === 'setting-code-field' || (getComponentType(fieldSchema) === 'v-textarea' && codeEditorLanguage(fieldSchema))">
                  <SettingCodeField
                    :model-value="String(currentValues[fieldKey] ?? '')"
                    :field-key="String(fieldKey)"
                    :language="resolveCodeLanguage(fieldSchema)"
                    :label="getFieldLabel(String(fieldKey), fieldSchema)"
                    :height="resolveCodeHeight(fieldSchema)"
                    :read-only="Boolean(fieldSchema.ui?.readonly)"
                    :schema-id="(fieldSchema.ui?.component_props?.schema_id as EditorSchemaId | undefined)"
                    :template-params="(Array.isArray(fieldSchema.ui?.component_props?.template_params) ? fieldSchema.ui?.component_props?.template_params as string[] : undefined)"
                    :remote-validation="(typeof fieldSchema.ui?.component_props?.remote_validation === 'string' ? fieldSchema.ui.component_props.remote_validation : undefined)"
                    :llm-assist="fieldSchema.ui?.llm_assist !== false"
                    :llm-prompt="getFieldLlmConfig(fieldSchema)?.prompt || ''"
                    :context-summary="buildSectionContextSummary(String(fieldKey))"
                    :error-messages="getFieldErrors(String(fieldKey))"
                    @update:model-value="onFieldModelValueUpdate(String(fieldKey), fieldSchema, $event)"
                  />
                </template>
                <template v-else-if="getComponentType(fieldSchema) === 'v-textarea'">
                  <v-textarea
                    v-model="currentValues[fieldKey]"
                    v-bind="getComponentProps(fieldSchema, String(fieldKey))"
                    :error-messages="getFieldErrors(String(fieldKey))"
                    clearable
                    auto-grow
                    rows="3"
                    hide-details="auto"
                    class="custom-input rounded-lg"
                    @update:model-value="onFieldModelValueUpdate(String(fieldKey), fieldSchema, $event)"
                  >
                    <template v-if="getFieldActions(fieldSchema, String(fieldKey), 'append').length" #append>
                      <div class="setting-field-actions setting-field-actions--append">
                        <v-btn
                          v-for="action in getFieldActions(fieldSchema, String(fieldKey), 'append')"
                          :key="actionKey(action, String(fieldKey))"
                          class="setting-field-action-icon"
                          :color="action.color || 'primary'"
                          :variant="action.variant || 'tonal'"
                          :icon="action.icon"
                          size="small"
                          density="comfortable"
                          :title="action.label"
                          :loading="settingActionLoading[actionKey(action, String(fieldKey))]"
                          :disabled="settingActionLoading[actionKey(action, String(fieldKey))]"
                          @mousedown.prevent
                          @click.stop="runSettingAction(action)"
                        />
                      </div>
                    </template>
                  </v-textarea>
                </template>
                <template v-else-if="getComponentType(fieldSchema) === 'v-slider'">
                  <!-- 滑块：后端 component="slider" 声明走此分支；此前漏掉导致
                       全部数值滑块退化成手输文本框（min/max/step 被当 attrs 透传） -->
                  <v-slider
                    :model-value="coerceSliderValue(currentValues[fieldKey], fieldSchema)"
                    v-bind="getComponentProps(fieldSchema, String(fieldKey))"
                    color="primary"
                    :error-messages="getFieldErrors(String(fieldKey))"
                    hide-details="auto"
                    @update:model-value="onFieldModelValueUpdate(String(fieldKey), fieldSchema, $event)"
                  />
                </template>
                <template v-else>
                  <v-text-field
                    v-model="currentValues[fieldKey]"
                    v-bind="getComponentProps(fieldSchema, String(fieldKey))"
                    :error-messages="getFieldErrors(String(fieldKey))"
                    hide-details="auto"
                    class="custom-input rounded-lg"
                    @update:model-value="onFieldModelValueUpdate(String(fieldKey), fieldSchema, $event)"
                  >
                    <template v-if="fieldSchema.ui?.component === 'password'" #append-inner>
                      <v-icon
                        :icon="revealedPasswords[String(fieldKey)] ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
                        size="18"
                        class="setting-password-toggle"
                        @click.stop="togglePasswordVisibility(String(fieldKey))"
                      />
                    </template>
                    <template v-if="getFieldActions(fieldSchema, String(fieldKey), 'append').length" #append>
                      <div class="setting-field-actions setting-field-actions--append">
                        <v-btn
                          v-for="action in getFieldActions(fieldSchema, String(fieldKey), 'append')"
                          :key="actionKey(action, String(fieldKey))"
                          class="setting-field-action-icon"
                          :color="action.color || 'primary'"
                          :variant="action.variant || 'tonal'"
                          :icon="action.icon"
                          size="small"
                          density="comfortable"
                          :title="action.label"
                          :loading="settingActionLoading[actionKey(action, String(fieldKey))]"
                          :disabled="settingActionLoading[actionKey(action, String(fieldKey))]"
                          @mousedown.prevent
                          @click.stop="runSettingAction(action)"
                        />
                      </div>
                    </template>
                  </v-text-field>
                </template>
                <div
                  v-if="getFieldPresets(fieldSchema).length && !fieldSchema.ui?.readonly"
                  class="setting-field-presets"
                >
                  <span class="setting-field-presets__label">{{ t('settings.fieldWidgets.quickPresets') }}</span>
                  <v-chip
                    v-for="(preset, presetIndex) in getFieldPresets(fieldSchema)"
                    :key="`${String(fieldKey)}-preset-${presetIndex}`"
                    size="x-small"
                    variant="tonal"
                    color="primary"
                    class="setting-field-presets__chip"
                    @click="applyFieldPreset(String(fieldKey), fieldSchema, preset)"
                  >
                    {{ preset.label }}
                  </v-chip>
                </div>
                <div
                  v-if="getFieldActions(fieldSchema, String(fieldKey), 'inline').length"
                  class="setting-field-actions setting-field-actions--inline"
                >
                  <v-btn
                    v-for="action in getFieldActions(fieldSchema, String(fieldKey), 'inline')"
                    :key="actionKey(action, String(fieldKey))"
                    class="setting-field-action-btn"
                    :color="action.color || 'primary'"
                    :variant="action.variant || 'tonal'"
                    size="small"
                    rounded="lg"
                    :prepend-icon="action.icon"
                    :loading="settingActionLoading[actionKey(action, String(fieldKey))]"
                    :disabled="settingActionLoading[actionKey(action, String(fieldKey))]"
                    @click="runSettingAction(action)"
                  >
                    {{ action.label }}
                  </v-btn>
                </div>
              </div>
            </div>
            </div>
          </template>
          </template>

          <div v-if="activeSection !== 'screen'" class="setting-actions" :class="{ 'setting-actions--dirty': isDirty }">
            <div class="setting-actions__status">
              <template v-if="isDirty">
                <v-icon icon="mdi-circle-medium" color="warning" size="18" />
                <span>{{ t('settings.actions.unsavedHint') }}</span>
              </template>
            </div>
            <div class="setting-actions__buttons">
              <v-btn
                v-if="isDirty"
                variant="text"
                rounded="lg"
                :disabled="saving"
                prepend-icon="mdi-restore"
                @click="discardUnsavedChanges()"
              >
                {{ t('settings.actions.discardChanges') }}
              </v-btn>
              <v-btn
                @click="save()"
                color="primary"
                :loading="saving"
                :disabled="saving"
                rounded="lg"
                size="default"
                elevation="0"
                prepend-icon="mdi-check"
                class="px-8 font-weight-bold text-none"
              >
                {{ t('settings.actions.saveSettings') }}
              </v-btn>
            </div>
          </div>
        </section>
        <section v-if="mergedPluginConfig" class="setting-card mt-4">
          <PluginConfigPanel
            :key="mergedPluginConfig.pluginId"
            :plugin-id="mergedPluginConfig.pluginId"
            :plugin-name="navTitle(mergedPluginConfig)"
          />
        </section>
      </div>
    </div>
  </div>

  <!-- 首次加载：与真实布局同构的骨架屏，避免整页塌陷成孤零零的 spinner -->
  <div v-else class="setting-shell">
    <v-sheet class="setting-sidebar" width="260" color="transparent">
      <v-skeleton-loader type="list-item@9" class="setting-sidebar__skeleton" />
    </v-sheet>
    <div class="setting-content">
      <div class="settings-panel mx-auto w-100">
        <div class="settings-section-heading">
          <v-skeleton-loader type="subtitle" max-width="220" class="flex-grow-0" />
        </div>
        <section class="setting-card">
          <v-skeleton-loader type="article" class="mt-2" />
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.settings-group-nav { max-width: 1200px; min-width: 0; padding: 0 0 12px; }
.settings-group-nav :deep(.v-tabs) { max-width: 100%; }
.settings-group-nav :deep(.v-select) { max-width: 380px; }

.setting-shell {
  display: flex;
  height: 100%;
  min-height: 0;
  flex: 1 1 auto;
  overflow: hidden;
}

.setting-sidebar {
  display: flex;
  flex-direction: column;
  min-width: 260px;
  height: 100%;
  min-height: 0;
  padding: 14px 12px;
  border-right: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  background-color: rgba(var(--v-theme-surface-variant), 0.22);
  overflow: hidden;
}

.setting-sidebar__search {
  flex: 0 0 auto;
  margin-bottom: 10px;
}

.setting-sidebar__list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 0;
  scrollbar-width: thin;
  scrollbar-color: rgba(var(--v-theme-on-surface), 0.22) transparent;
}

.setting-sidebar__empty {
  padding: 16px 8px;
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 13px;
  text-align: center;
}

.setting-sidebar__result {
  min-height: 42px;
}

.setting-field--highlighted,
.setting-block--highlighted {
  border-radius: var(--sm-radius, 8px);
  outline: 2px solid rgba(var(--v-theme-primary), 0.65);
  outline-offset: 6px;
  background-color: rgba(var(--v-theme-primary), 0.06);
}

.setting-sidebar__skeleton {
  background: transparent;
}

/* 聚合面板的分块容器：多段分组时以小节标题 + hairline 分隔各段 */
.setting-block--grouped + .setting-block--grouped {
  margin-top: 20px;
  padding-top: 20px;
  border-top: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
}

.setting-block__title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
  font-size: 0.9rem;
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface));
}

.setting-block__title::before {
  content: '';
  width: 3px;
  height: 14px;
  border-radius: 2px;
  background: rgb(var(--v-theme-primary));
  flex: 0 0 auto;
}

.setting-sidebar__item {
  margin-bottom: 4px;
  min-height: 38px;
}

.setting-content {
  background-color: transparent;
  height: 100%;
  min-height: 0;
  flex: 1 1 auto;
  min-width: 0;
  overflow-y: auto;
  padding: 24px 28px;
  scrollbar-width: thin;
  scrollbar-color: rgba(var(--v-theme-on-surface), 0.24) transparent;
}

.settings-panel {
  max-width: 800px;
}

/* 内嵌分区承载数据表格等宽内容，需要比常规设置表单更宽的画布 */
.settings-panel--embed {
  max-width: 100%;
}

/* 内嵌卡片：表格在窄视口下横向滚动，避免列被裁切 */
.setting-card--embed {
  overflow-x: auto;
}

.settings-panel-screen {
  max-width: var(--sm-page-max-width, 1600px);
}

.settings-section-heading {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: 20px;
  padding-bottom: 14px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  color: rgb(var(--v-theme-on-surface));
  font-size: 20px;
  font-weight: 800;
  line-height: 1.25;
}

.settings-section-heading__title {
  flex: 0 1 auto;
}

.settings-section-heading__actions {
  display: flex;
  margin-left: auto;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.settings-section-action-btn {
  font-size: 13px;
  font-weight: 700;
}

.setting-card {
  display: block;
  margin-bottom: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.screen-setting-card {
  overflow: hidden;
  padding: 0;
  border: 0;
  background: transparent;
}

.setting-actions {
  position: sticky;
  bottom: -24px;
  z-index: 4;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 24px;
  padding: 14px 0 18px;
  border-top: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  background: rgb(var(--v-theme-surface));
}

.setting-actions__status {
  display: flex;
  align-items: center;
  gap: 4px;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 13px;
}

.setting-actions__buttons {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.setting-field__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.setting-field__header-main {
  flex: 1 1 auto;
  min-width: 0;
}

.setting-field__header-tools {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
}

.setting-slider-readout {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-weight: 700;
}

.setting-password-toggle {
  cursor: pointer;
  opacity: 0.72;
}

.setting-password-toggle:hover {
  opacity: 1;
}

.setting-field-presets {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.setting-field-presets__label {
  color: rgba(var(--v-theme-on-surface), 0.54);
  font-size: 12px;
}

.setting-field-presets__chip {
  cursor: pointer;
}

.setting-segmented {
  border-radius: var(--sm-radius, 8px);
}

.setting-field__switch {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  justify-content: space-between;
}

.setting-field__meta {
  flex: 1 1 auto;
  min-width: 0;
}

.setting-field-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 12px;
  justify-content: flex-end;
}

.setting-field-actions--append {
  align-items: center;
  flex-wrap: nowrap;
  gap: 6px;
  margin-top: 0;
  justify-content: flex-start;
}

.setting-field-action-btn {
  font-size: 13px;
  font-weight: 700;
}

.setting-field-action-icon {
  flex: 0 0 auto;
}

.custom-input :deep(.v-field) {
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: var(--sm-radius);
  background-color: rgba(var(--v-theme-on-surface), 0.04);
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}
.custom-input :deep(.v-field--focused) {
  border-color: rgb(var(--v-theme-primary));
  background-color: rgba(var(--v-theme-primary), 0.05);
}

@media screen and (max-width: 960px) {
  .setting-shell {
    flex-direction: column;
    height: auto;
    overflow: visible;
  }

  .setting-sidebar {
    width: 100% !important;
    min-width: 0;
    height: auto;
    border-right: 0;
    border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
    overflow: visible;
  }

  .setting-sidebar__list {
    display: flex;
    gap: 8px;
    overflow-x: auto;
    overflow-y: visible;
    padding-bottom: 2px;
  }

  .setting-sidebar__item {
    flex: 0 0 auto;
    margin-bottom: 0;
  }

  /* 横向导航条内不展示分组标题与分隔线，避免分类名混在条目中间 */
  .setting-sidebar__group-divider,
  .setting-sidebar__group-label {
    display: none;
  }

  .setting-content {
    height: auto;
    overflow-y: visible;
    padding: 18px;
  }

  .setting-actions {
    position: static;
  }
}

@media screen and (max-width: 600px) {
  .setting-sidebar {
    padding: 12px;
  }

  .setting-content {
    padding: 14px;
  }

  .setting-card {
    padding: 16px;
  }

  .setting-field__switch {
    flex-direction: column;
  }

  .setting-field-actions {
    width: 100%;
    justify-content: flex-start;
  }
}
</style>

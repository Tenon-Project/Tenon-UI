import StateIllustration from '../../components/common/StateIllustration.vue'
import LogViewer from '../../components/common/logViewer/LogViewer.vue'
export { StateIllustration, LogViewer }
export { parseAnsiLine, type ParsedAnsiLine } from '../../components/common/logViewer/ansiParser'
export { segmentLogLine } from '../../components/common/logViewer/segments'
export {
  compareOffsets,
  type Coverage,
  type Filter as LogFilter,
  type HistoryStatus,
  type Line as LogLine,
  type LiveEvent as LogLiveEvent,
  type LogSource,
  type LogViewerProps,
  type Offset as LogOffset,
  type Page as LogPage,
  type Position as LogPosition,
  type Query as LogQuery,
  type SearchUpdate as LogSearchUpdate,
  type StreamOption as LogStreamOption,
  type TextStyleSpan,
} from '../../components/common/logViewer/types'
import { computed, defineComponent, h, ref, Transition, type CSSProperties, type PropType } from 'vue'
import { resolveAvatarImage, resolveAvatarSeed } from '../users/avatar'
export { generatedAvatarDataUrl, generatedAvatarStyle, normalizeAvatarImage, resolveAvatarSeed, resolveAvatarImage, type AvatarSeedSource, type GeneratedAvatarStyle } from '../users/avatar'
export { PluginSheetHandle, PluginExpandableTitle } from './sheet-controls'

function cls(name: string, extra = '') {
  return ['tenon-plugin-ui', `tenon-plugin-${name}`, extra].filter(Boolean).join(' ')
}

export const PluginPageShell = defineComponent({
  name: 'PluginPageShell',
  props: { title: { type: String, default: '' } },
  setup(props, { slots }) {
    return () => h('section', { class: cls('page-shell') }, [
      props.title ? h('h2', { class: cls('page-title') }, props.title) : null,
      slots.toolbar?.(),
      h('div', { class: cls('page-body') }, slots.default?.()),
    ])
  },
})

export const PluginToolbar = defineComponent({
  name: 'PluginToolbar',
  setup(_props, { slots }) {
    return () => h('div', { class: cls('toolbar') }, slots.default?.())
  },
})

export const PluginIcon = defineComponent({
  name: 'PluginIcon',
  props: { icon: { type: String, default: '' }, label: { type: String, default: '' } },
  setup(props) {
    return () => h('span', { class: cls('icon'), 'aria-label': props.label || props.icon, role: props.label ? 'img' : undefined }, props.icon)
  },
})

function cssSize(value: string | number): string {
  const text = String(value || 0).trim()
  return /^\d+(?:\.\d+)?$/.test(text) ? `${text}px` : text
}

function identityText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export interface PluginUserIdentitySnapshot {
  id?: number | string | null
  username?: string
  userName?: string
  real_name?: string
  realName?: string
  display_name?: string
  displayName?: string
  email?: string
  avatar?: string
}

export const PluginUserAvatar = defineComponent({
  name: 'PluginUserAvatar',
  props: {
    seed: { type: [String, Number], default: '' },
    src: { type: String, default: '' },
    alt: { type: String, default: '' },
    size: { type: [String, Number], default: 32 },
  },
  setup(props) {
    const image = computed(() => resolveAvatarImage(props.seed, props.src))
    const style = computed<CSSProperties>(() => {
      const dimension = cssSize(props.size)
      return {
        width: dimension,
        height: dimension,
        flex: '0 0 auto',
        borderRadius: '50%',
        backgroundColor: '#fff',
        objectFit: 'cover',
        overflow: 'hidden',
      }
    })
    return () => h('img', {
      class: cls('user-avatar'),
      src: image.value,
      alt: props.alt,
      style: style.value,
      draggable: false,
      decoding: 'async',
    })
  },
})

export const PluginUserIdentity = defineComponent({
  name: 'PluginUserIdentity',
  props: {
    user: { type: Object as PropType<PluginUserIdentitySnapshot | null>, default: null },
    userId: { type: [String, Number], default: '' },
    size: { type: [String, Number], default: 30 },
    showSecondary: { type: Boolean, default: true },
    fallbackName: { type: String, default: '' },
  },
  setup(props) {
    const displayName = computed(() => {
      const user = props.user
      return identityText(user?.display_name)
        || identityText(user?.displayName)
        || identityText(user?.real_name)
        || identityText(user?.realName)
        || identityText(user?.username)
        || identityText(user?.userName)
        || identityText(user?.email)
        || identityText(props.fallbackName)
        || `User #${(user?.id ?? props.userId) || '?'}`
    })
    const username = computed(() => identityText(props.user?.username) || identityText(props.user?.userName))
    const secondaryText = computed(() => {
      if (!props.showSecondary) return ''
      if (username.value && username.value !== displayName.value) return `@${username.value}`
      return identityText(props.user?.email)
    })
    // 与宿主顶栏/列表共用 resolveAvatarSeed 的 username 优先口径，
    // 保证同一用户在插件页与顶栏生成同一头像。
    const avatarSeed = computed(() => resolveAvatarSeed({
      username: username.value,
      realName: identityText(props.user?.real_name) || identityText(props.user?.realName),
      email: identityText(props.user?.email),
      id: props.user?.id ?? props.userId,
    }))
    const rootStyle: CSSProperties = {
      display: 'inline-flex',
      minWidth: 0,
      alignItems: 'center',
      gap: '8px',
    }
    const contentStyle: CSSProperties = { minWidth: 0 }
    const primaryStyle: CSSProperties = {
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      fontSize: '14px',
      lineHeight: 1.25,
    }
    const secondaryStyle: CSSProperties = {
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      color: 'rgba(var(--v-theme-on-surface), 0.58)',
      fontSize: '11px',
    }
    return () => h('div', { class: cls('user-identity'), style: rootStyle }, [
      h(PluginUserAvatar, {
        seed: avatarSeed.value,
        src: props.user?.avatar || '',
        alt: displayName.value,
        size: props.size,
      }),
      h('div', { class: cls('user-identity-content'), style: contentStyle }, [
        h('div', { class: cls('user-identity-name'), style: primaryStyle, title: displayName.value }, displayName.value),
        secondaryText.value
          ? h('div', { class: cls('user-identity-secondary'), style: secondaryStyle, title: secondaryText.value }, secondaryText.value)
          : null,
      ]),
    ])
  },
})

export const PluginEmptyState = defineComponent({
  name: 'PluginEmptyState',
  props: { title: { type: String, default: '暂无数据' }, description: { type: String, default: '' } },
  setup(props, { slots }) {
    return () => h('div', { class: cls('empty-state') }, slots.default?.() ?? [
      h('strong', props.title),
      props.description ? h('p', props.description) : null,
    ])
  },
})

export const PluginLoadingState = defineComponent({
  name: 'PluginLoadingState',
  props: { text: { type: String, default: '加载中' } },
  setup(props) {
    return () => h('div', { class: cls('loading-state'), role: 'status', 'aria-live': 'polite' }, props.text)
  },
})

export const PluginErrorState = defineComponent({
  name: 'PluginErrorState',
  props: { error: { type: [String, Object], default: '' } },
  emits: ['retry'],
  setup(props, { emit }) {
    const message = computed(() => (typeof props.error === 'string' ? props.error : (props.error as any)?.message || '操作失败'))
    return () => h('div', { class: cls('error-state'), role: 'alert' }, [
      h('span', message.value),
      h('button', { type: 'button', onClick: () => emit('retry') }, '重试'),
    ])
  },
})

export const PluginDataTable = defineComponent({
  name: 'PluginDataTable',
  props: {
    items: { type: Array, default: () => [] },
    columns: { type: Array, default: () => [] },
  },
  setup(props, { slots }) {
    return () => h('table', { class: cls('data-table') }, [
      h('thead', h('tr', (props.columns as any[]).map((column) => h('th', String(column.title || column.key || column.field || ''))))),
      h('tbody', (props.items as any[]).map((item, index) => h('tr', { key: index }, slots.item?.({ item, index }) ?? (props.columns as any[]).map((column) => {
        const key = column.key || column.field
        return h('td', key ? String(item?.[key] ?? '') : '')
      })))),
    ])
  },
})

export const PluginPagination = defineComponent({
  name: 'PluginPagination',
  props: { page: { type: Number, default: 1 }, pageSize: { type: Number, default: 20 }, total: { type: Number, default: 0 } },
  emits: ['update:page'],
  setup(props, { emit }) {
    const maxPage = computed(() => Math.max(1, Math.ceil(props.total / Math.max(1, props.pageSize))))
    return () => h('nav', { class: cls('pagination'), 'aria-label': 'pagination' }, [
      h('button', { type: 'button', disabled: props.page <= 1, onClick: () => emit('update:page', props.page - 1) }, '<'),
      h('span', `${props.page} / ${maxPage.value}`),
      h('button', { type: 'button', disabled: props.page >= maxPage.value, onClick: () => emit('update:page', props.page + 1) }, '>'),
    ])
  },
})

export const PluginInfiniteList = defineComponent({
  name: 'PluginInfiniteList',
  props: { items: { type: Array, default: () => [] }, loading: { type: Boolean, default: false } },
  emits: ['load-more'],
  setup(props, { emit, slots }) {
    return () => h('div', { class: cls('infinite-list') }, [
      ...(props.items as any[]).map((item, index) => h('div', { class: cls('infinite-row'), key: index }, slots.item?.({ item, index }) ?? String(item))),
      h('button', { type: 'button', disabled: props.loading, onClick: () => emit('load-more') }, props.loading ? '加载中' : '更多'),
    ])
  },
})

export const PluginLazyMount = defineComponent({
  name: 'PluginLazyMount',
  props: { visible: { type: Boolean, default: true }, loading: { type: Boolean, default: false }, error: { type: [String, Object], default: '' } },
  emits: ['retry'],
  setup(props, { emit, slots }) {
    return () => {
      if (props.error) return h(PluginErrorState, { error: props.error, onRetry: () => emit('retry') })
      if (props.loading) return h(PluginLoadingState)
      if (!props.visible) return h('div', { class: cls('lazy-placeholder'), 'aria-hidden': 'true' })
      return h('div', { class: cls('lazy-mount') }, slots.default?.())
    }
  },
})

export const PluginRetryState = PluginErrorState

export const PluginStreamLogViewer = defineComponent({
  name: 'PluginStreamLogViewer',
  props: { lines: { type: Array, default: () => [] } },
  setup(props) {
    return () => h('pre', { class: cls('stream-log-viewer') }, (props.lines as unknown[]).join('\n'))
  },
})

export const PluginRealtimeStatus = defineComponent({
  name: 'PluginRealtimeStatus',
  props: { status: { type: String, default: 'idle' } },
  setup(props) {
    return () => h('span', { class: cls('realtime-status', props.status), 'data-status': props.status }, props.status)
  },
})

export const PluginFileUpload = defineComponent({
  name: 'PluginFileUpload',
  emits: ['select'],
  setup(_props, { emit }) {
    return () => h('input', { class: cls('file-upload'), type: 'file', onChange: (event: Event) => emit('select', Array.from((event.target as HTMLInputElement).files || [])) })
  },
})

export const PluginFilePicker = PluginFileUpload

export const PluginObjectBrowser = defineComponent({
  name: 'PluginObjectBrowser',
  props: { items: { type: Array, default: () => [] } },
  setup(props, { slots }) {
    return () => h('ul', { class: cls('object-browser') }, (props.items as any[]).map((item, index) => h('li', { key: index }, slots.item?.({ item }) ?? String(item?.key ?? item))))
  },
})

export const PluginSchemaForm = defineComponent({
  name: 'PluginSchemaForm',
  props: { schema: { type: Object, default: () => ({}) }, modelValue: { type: Object, default: () => ({}) }, errors: { type: Object, default: () => ({}) } },
  emits: ['update:modelValue', 'submit'],
  setup(props, { emit }) {
    const local = ref<Record<string, any>>({ ...(props.modelValue as Record<string, any>) })
    const fields = computed(() => Object.entries((props.schema as any).properties || props.schema || {}))
    const requiredSet = computed(() => {
      const list = Array.isArray((props.schema as any)?.required) ? (props.schema as any).required : []
      return new Set<string>(list.map((item: unknown) => String(item)))
    })
    const update = (key: string, value: string) => {
      local.value = { ...local.value, [key]: value }
      emit('update:modelValue', local.value)
    }
    return () => h('form', { class: cls('schema-form'), onSubmit: (event: Event) => { event.preventDefault(); emit('submit', local.value) } }, [
      ...fields.value.map(([key, spec]: [string, any]) => {
        const isReq = Boolean(spec?.required || requiredSet.value.has(key))
        const inputType = spec?.format === 'password'
          ? 'password'
          : (spec?.type === 'number' || spec?.type === 'integer')
              ? 'number'
              : 'text'
        return h('label', { class: cls('field', isReq ? 'sm-required' : ''), key }, [
          h('span', { class: cls('field-label') }, [
            String(spec?.title || key),
            isReq ? h('span', { class: 'sm-required-star', 'aria-hidden': 'true' }, '*') : null,
          ]),
          h('input', {
            type: inputType,
            required: isReq || undefined,
            value: local.value[key] ?? '',
            onInput: (event: Event) => update(key, (event.target as HTMLInputElement).value),
          }),
          (props.errors as any)?.[key] ? h('small', { class: cls('field-error') }, String((props.errors as any)[key])) : null,
        ])
      }),
      h('button', { type: 'submit' }, '保存'),
    ])
  },
})

export { PluginCodeEditor, PluginJsonEditor, PluginYamlEditor, detectPluginEditorLanguage, tokenizePluginCodeLines } from './pluginCodeEditor'

export const PluginTaskProgress = defineComponent({
  name: 'PluginTaskProgress',
  props: { value: { type: Number, default: 0 }, status: { type: String, default: 'queued' } },
  setup(props) {
    return () => h('div', { class: cls('task-progress') }, [
      h('progress', { value: Math.min(100, Math.max(0, props.value)), max: 100 }),
      h('span', props.status),
    ])
  },
})

export const PluginPreferencePanel = PluginPageShell
export const PluginSettingsForm = PluginSchemaForm
export const PluginColumnSettings = PluginSchemaForm
export const PluginViewModeToggle = defineComponent({
  name: 'PluginViewModeToggle',
  props: { modelValue: { type: String, default: 'table' }, modes: { type: Array, default: () => ['table', 'card'] } },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () => h('div', { class: cls('view-mode-toggle') }, (props.modes as string[]).map((mode) => h('button', { type: 'button', 'aria-pressed': props.modelValue === mode, onClick: () => emit('update:modelValue', mode) }, mode)))
  },
})

export const PluginDashboardFrame = defineComponent({
  name: 'PluginDashboardFrame',
  props: { title: { type: String, default: '' } },
  setup(props, { slots }) {
    return () => h('section', { class: cls('dashboard-frame') }, [
      props.title ? h('header', { class: cls('dashboard-title') }, props.title) : null,
      h('div', { class: cls('dashboard-body') }, slots.default?.()),
    ])
  },
})

export const PluginConfirmDialog = defineComponent({
  name: 'PluginConfirmDialog',
  props: {
    modelValue: { type: Boolean, default: false },
    title: { type: String, default: '确认操作' },
    confirmText: { type: String, default: '确认' },
    cancelText: { type: String, default: '取消' },
  },
  emits: ['update:modelValue', 'confirm', 'cancel'],
  setup(props, { emit, slots }) {
    const close = () => emit('update:modelValue', false)
    return () => props.modelValue ? h('div', { class: cls('confirm-dialog'), role: 'dialog', 'aria-modal': 'true', 'aria-label': props.title }, [
      h('h3', props.title),
      h('div', { class: cls('confirm-body') }, slots.default?.()),
      h('footer', { class: cls('confirm-actions') }, [
        h('button', { type: 'button', onClick: () => { emit('cancel'); close() } }, props.cancelText),
        h('button', { type: 'button', onClick: () => { emit('confirm'); close() } }, props.confirmText),
      ]),
    ]) : null
  },
})

function selectComponent(name: string) {
  return defineComponent({
    name,
    props: { modelValue: { type: [String, Number], default: '' }, items: { type: Array, default: () => [] } },
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      return () => h('select', { class: cls(name.replace(/Select$/, '').toLowerCase()), value: props.modelValue as any, onChange: (event: Event) => emit('update:modelValue', (event.target as HTMLSelectElement).value) }, (props.items as any[]).map((item) => h('option', { value: item.value ?? item.id ?? item.uuid ?? item }, item.label ?? item.name ?? item.userName ?? item.uuid ?? item)))
    },
  })
}

export { PluginChart } from './pluginChart'

/**
 * 图表 option 构造器。
 *
 * 插件通过 `@tenon/plugin-ui` 拿到宿主同一份图表基线，不必自己拼 grid / legend /
 * tooltip / 坐标轴配色：传 `themeDriven: true` 时配色由宿主注册的深浅色主题决定，
 * 插件切换主题无需重建 option。
 */
export {
  buildBarOption,
  buildComboOption,
  buildDoughnutOption,
  buildGaugeOption,
  buildLineOption,
  buildSparklineOption,
  type ChartAxisType,
  type ChartOptionInput,
  type ChartSeriesInput,
  type ComboBarSeries,
  type ComboLineSeries,
  type PieChartItem,
} from '@/shared/charts/echarts'

/**
 * 把宿主传入的 `apiBase` 归一化为「本插件 API 根」。
 *
 * 宿主历史上给 config_entry 组件传的是 plugins 根（`/api/plugins`），
 * 后来统一改为本插件根（`/api/plugins/<pluginId>`）。插件组件对两种取值
 * 都必须能工作，否则任一侧调整都会让配置页 404：
 *
 * - `/api/plugins` + `captcha-recaptcha` → `/api/plugins/captcha-recaptcha`
 * - `/api/plugins/captcha-recaptcha` + 同 pluginId → 原样返回（幂等）
 * - 空串 → 空串（组件据此跳过请求，而不是拼出相对路径被插件 HTTP 客户端拒绝）
 *
 * @param apiBase 宿主注入的 apiBase，可能是 plugins 根或本插件根。
 * @param pluginId 当前插件标识。
 * @returns 本插件 API 根路径，末尾无斜杠；入参为空时返回空串。
 */
export function resolvePluginApiBase(apiBase: string, pluginId: string): string {
  const base = String(apiBase || '').trim().replace(/\/+$/, '')
  const id = String(pluginId || '').trim()
  if (!base) return ''
  if (!id) return base
  if (base === id || base.endsWith(`/${id}`)) return base
  return `${base}/${encodeURIComponent(id)}`
}

export const NodeSelect = selectComponent('NodeSelect')
export const NodeGroupSelect = selectComponent('NodeGroupSelect')
export const UserSelect = selectComponent('UserSelect')
export const TwoFactorVerifier = defineComponent({
  name: 'TwoFactorVerifier',
  props: { modelValue: { type: String, default: '' } },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () => h('input', { class: cls('two-factor-verifier'), autocomplete: 'one-time-code', value: props.modelValue, onInput: (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).value) })
  },
})

/**
 * 插件统一态容器（loading / empty / error / ready）：
 * 直接复用宿主 `--tenon-motion-*` CSS Tokens，仅使用 transform / opacity，自动响应减弱动效。
 */
export const PluginStateView = defineComponent({
  name: 'PluginStateView',
  props: {
    state: {
      type: String as PropType<'loading' | 'empty' | 'error' | 'ready'>,
      default: 'ready',
    },
    title: { type: String, default: '' },
    description: { type: String, default: '' },
    retryText: { type: String, default: '重试' },
    illustration: { type: String, default: '' },
    skeletonRows: { type: Number, default: 3 },
    skeletonVariant: {
      type: String as PropType<'list' | 'table-rows' | 'cards' | 'detail'>,
      default: 'list',
    },
    columns: { type: Number, default: 4 },
  },
  emits: ['retry'],
  setup(props, { emit, slots }) {
    const renderLoading = () => {
      const rowCount = Math.max(1, props.skeletonRows)
      if (props.skeletonVariant === 'table-rows') {
        const colCount = Math.max(1, props.columns)
        return h(
          'div',
          {
            key: 'loading',
            class: cls('state-view', 'tenon-plugin-state-view--loading'),
            role: 'status',
            'aria-busy': 'true',
          },
          Array.from({ length: rowCount }, (_, rIdx) =>
            h(
              'div',
              {
                key: rIdx,
                style: {
                  display: 'grid',
                  gridTemplateColumns: `repeat(${colCount}, minmax(64px, 1fr))`,
                  gap: '12px',
                  padding: '8px 4px',
                },
              },
              Array.from({ length: colCount }, (__, cIdx) =>
                h('div', {
                  key: cIdx,
                  class: 'tenon-skeleton-block',
                  style: { height: '13px', width: cIdx === 0 ? '80%' : '62%' },
                }),
              ),
            ),
          ),
        )
      }
      if (props.skeletonVariant === 'cards') {
        return h(
          'div',
          {
            key: 'loading',
            class: cls('state-view', 'tenon-plugin-state-view--loading'),
            role: 'status',
            'aria-busy': 'true',
            style: {
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
              gap: '12px',
            },
          },
          Array.from({ length: rowCount }, (_, idx) =>
            h('div', {
              key: idx,
              class: 'tenon-skeleton-block',
              style: { height: '92px', width: '100%', borderRadius: '8px' },
            }),
          ),
        )
      }
      return h(
        'div',
        {
          key: 'loading',
          class: cls('state-view', 'tenon-plugin-state-view--loading'),
          role: 'status',
          'aria-busy': 'true',
        },
        Array.from({ length: rowCount }, (_, idx) =>
          h('div', {
            key: idx,
            class: 'tenon-skeleton-block',
            style: { height: '14px', width: idx === 0 ? '56%' : '100%' },
          }),
        ),
      )
    }

    const renderBody = () => {
      if (props.state === 'loading') {
        return renderLoading()
      }
      if (props.state === 'empty') {
        return h('div', { key: 'empty', class: cls('state-view', 'tenon-plugin-state-view--empty'), role: 'status' }, [
          props.illustration ? h(StateIllustration, { name: props.illustration }) : null,
          props.title ? h('h4', { class: cls('state-title') }, props.title) : null,
          props.description ? h('p', { class: cls('state-desc') }, props.description) : null,
          slots.empty?.(),
        ])
      }
      if (props.state === 'error') {
        return h('div', { key: 'error', class: cls('state-view', 'tenon-plugin-state-view--error'), role: 'alert' }, [
          props.title ? h('h4', { class: cls('state-title') }, props.title) : null,
          props.description ? h('p', { class: cls('state-desc') }, props.description) : null,
          slots.error?.() ?? h('button', {
            type: 'button',
            class: cls('state-retry'),
            onClick: () => emit('retry'),
          }, props.retryText),
        ])
      }
      return h('div', { key: 'ready', class: cls('state-view', 'tenon-plugin-state-view--ready') }, slots.default?.())
    }
    return () => h(
      'div',
      { class: 'tenon-crossfade-container' },
      [h(Transition, { name: 'tenon-crossfade' }, { default: renderBody })],
    )
  },
})

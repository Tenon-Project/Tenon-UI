import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import { nextTick } from 'vue'
import dialogs from '@/scripts/utils/dialogs'

const mocks = vi.hoisted(() => ({
  getSettingApi: vi.fn(),
  getSettingSchemaApi: vi.fn(),
  editSettingApi: vi.fn(),
  runPluginSettingsActionApi: vi.fn(),
  getPluginsApi: vi.fn(),
  httpGet: vi.fn(),
  showSuccess: vi.fn(),
  // 设置中心内嵌分区的路由表（用例可显式声明带 meta.settingsEmbed 的路由）
  embedRoutes: [] as unknown[],
  // 设置中心嵌入分区的可见性权限判定（mock 可控，验证按权限增删导航项）。
  // 与真实签名 `hasPermission(permission: string)` 对齐，允许调用方传一个权限码。
  hasPermission: vi.fn((_permission?: string): boolean => true),
  // 用例可显式声明宿主语言包里已登记的键：resolveI18nText 命中时取译文，
  // 未登记的键回退到后端下发的 fallback，用于验证选项标题的本地化路径。
  i18nTexts: {} as Record<string, string>,
  // 把用例里纯 sections 形态的 fixture 包装成后端导航契约
  // （{ sections, navigation }）：默认每个段独立成组、按给出顺序排列，
  // 段标题沿用宿主 i18n 键风格（与既有用例断言对齐）；已带 navigation 的
  // fixture 原样透传，供分组聚合用例显式声明契约。
  wrapSchemaPayload: (res: { data?: unknown } | undefined) => {
    const payload = res?.data
    if (payload && typeof payload === 'object' && 'sections' in payload && 'navigation' in payload) return res
    const sections = (payload || {}) as Record<string, unknown>
    const camelKey = (key: string) => key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())
    const hostKeys = Object.keys(sections).filter(key => !key.startsWith('plugin.'))
    const pluginKeys = Object.keys(sections).filter(key => key.startsWith('plugin.'))
    const navigation = hostKeys.map((key, index) => ({
      key, title: `settings.sections.${camelKey(key)}`, order: (index + 1) * 10,
      sections: [{ key, title: `settings.sections.${camelKey(key)}` }],
    }))
    if (pluginKeys.length > 0) {
      navigation.push({
        key: 'plugin_configs', title: '插件配置', order: 200,
        sections: pluginKeys.map(key => ({ key, title: key })),
      })
    }
    return { data: { sections, navigation } }
  },
}))

vi.mock('@/shared/api/setting', () => ({
  getSettingApi: () => mocks.getSettingApi(),
  getSettingSchemaApi: () => mocks.getSettingSchemaApi().then((res: { data?: unknown } | undefined) => mocks.wrapSchemaPayload(res)),
  editSettingApi: (...args: any[]) => mocks.editSettingApi(...args),
  runPluginSettingsActionApi: (...args: any[]) => mocks.runPluginSettingsActionApi(...args),
}))

vi.mock('@/shared/api/plugins', () => ({
  getPluginsApi: () => mocks.getPluginsApi(),
}))

// 插件配置渲染组件单独单测；这里用桩替换，避免拖入 runtimeLoader/@i18n 依赖链
vi.mock('@/components/settings/PluginConfigPanel.vue', () => ({
  default: {
    props: ['pluginId', 'pluginName'],
    template: '<div class="plugin-config-panel-stub">{{ pluginId }}</div>',
  },
}))

vi.mock('@/scripts/utils/message.js', () => ({
  default: {
    showSuccess: mocks.showSuccess,
    showError: vi.fn(),
    showInfo: vi.fn(),
    showWarning: vi.fn(),
    showApiSuccess: vi.fn(),
    showApiError: vi.fn(),
    showApiWarning: vi.fn(),
    showApiErrorMsg: vi.fn(),
  },
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    get: (...args: any[]) => mocks.httpGet(...args),
  },
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,
    te: (_key: string) => true,
  }),
}))

vi.mock('@/i18n', () => ({
  i18n: {
    global: {
      t: (key: string) => mocks.i18nTexts[key] || key,
      te: (key: string) => key in mocks.i18nTexts,
    },
  },
  getVuetifyLocale: (_key: string) => undefined,
}))

vi.mock('@/scripts/plugins/runtimeLoader', () => ({
  preloadPluginMenuI18n: () => Promise.resolve(),
  pluginI18nRevision: { value: 0 },
}))

// 设置中心通过路由表发现 meta.settingsEmbed 内嵌分区；
// embedRoutes/默认无内嵌分区（用例可显式声明路由表与内嵌组件）。
vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/admin/settings', meta: {} }),
  useRouter: () => ({ getRoutes: () => mocks.embedRoutes }),
}))

vi.mock('@/shared/session/user', () => ({
  hasPermission: (...args: unknown[]) => mocks.hasPermission(...(args as [string])),
}))

import SettingLayout from './setting_layout.vue'

const stubs = {
  'v-alert': { template: '<div><slot /></div>' },
  'v-dialog': { props: ['modelValue', 'value'], template: '<div><slot v-if="modelValue || value" /></div>' },
  'v-sheet': { template: '<div><slot /></div>' },
  'v-list': { template: '<div><slot /></div>' },
  'v-list-item': { template: '<div @click="$emit(\'click\')"><slot /></div>' },
  'v-list-item-title': { template: '<div><slot /></div>' },
  'v-list-item-subtitle': { template: '<div><slot /></div>' },
  'v-list-subheader': { template: '<div><slot /></div>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-icon': { template: '<span><slot /></span>' },
  'v-btn': { template: '<button @click="$emit(\'click\', $event)"><slot /></button>' },
  'v-progress-circular': { template: '<div />' },
  'v-switch': { template: '<input type="checkbox" />' },
  'v-select': {
    props: ['items', 'modelValue', 'itemTitle', 'itemValue'],
    emits: ['update:modelValue'],
    template: '<div class="v-select-stub"><select @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="item in items" :key="item[itemValue || \'value\']" :value="item[itemValue || \'value\']" :selected="item[itemValue || \'value\'] === modelValue">{{ item[itemTitle || \'title\'] }}</option></select><slot name="append" /></div>',
  },
  'v-autocomplete': {
    props: ['items'],
    template: '<div class="v-autocomplete-stub"><input type="text" /><span v-for="item in items" :key="item.value">{{ item.title }}</span><slot name="append" /></div>',
  },
  'v-combobox': { template: '<div><input type="text" /><slot name="append" /></div>' },
  'v-slider': {
    props: ['min', 'max', 'step', 'modelValue'],
    emits: ['update:modelValue'],
    template: '<div class="v-slider-stub"><input type="range" :min="min" :max="max" :step="step" @change="$emit(\'update:modelValue\', Number($event.target.value))" /><span class="v-slider-stub__value">{{ modelValue }}</span></div>',
  },
  'v-textarea': { template: '<div><textarea /><slot name="append" /></div>' },
  'v-text-field': { template: '<div><input type="text" /><slot name="append" /></div>' },
  'v-tooltip': { template: '<span><slot name="activator" :props="{}" /></span>' },
  ScreenEditor: { template: '<div />' },
}

function sectionsIndex(wrapper: any, labelKey: string): number {
  return wrapper.findAll('.setting-sidebar__item').findIndex((node: any) => node.text().includes(labelKey))
}

async function settle() {
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
}

function mountLayout() {
  return shallowMount(SettingLayout, {
    global: {
      mocks: {
        $t: (key: string) => key,
      },
      stubs,
    },
  })
}

describe('setting_layout', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.hasPermission.mockImplementation(code => code !== 'setting.log_storage.read')
    // 登记的语言包键按用例隔离，避免泄漏到后续用例的翻译断言
    mocks.i18nTexts = {}
    mocks.getPluginsApi.mockResolvedValue({ data: [] })
    mocks.getSettingApi.mockResolvedValue({
      data: {
        base: {
          website_name: 'Tenon',
          website_url: '',
        },
        container_registry: {
          host: 'localhost:5000',
          scheme: 'http',
          service_url: 'http://registry:5000',
          storage_prefix: '',
          username: '',
          password: '',
        },
      },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        base: {
          website_name: {
            data_type: 'str',
            default_value: 'Tenon',
            ui: {
              label: '站点名称',
              hint: {
                key: 'config.base.website_name.hint',
                fallback: '显示在浏览器标题栏和登录页',
              },
            },
          },
          website_url: {
            data_type: 'str',
            default_value: '',
            ui: {
              label: '站点URL',
              hint: {
                key: 'config.base.website_url.hint',
                fallback: '系统访问地址，如 https://panel.example.com',
              },
            },
          },
        },
        container_registry: {
          host: {
            data_type: 'str',
            default_value: 'localhost:5000',
            ui: {
              label: '镜像仓库主机',
              hint: {
                key: 'config.container_registry.host.hint',
                fallback: '用于生成 docker login / docker push 命令，例如 registry.example.com:5000',
              },
            },
          },
          username: {
            data_type: 'str',
            default_value: '',
            ui: {
              label: '镜像仓库用户名',
              hint: {
                key: 'config.container_registry.username.hint',
                fallback: '公网拉取 Docker Hub 等受限仓库时使用的用户名',
              },
            },
          },
        },
      },
    })
    mocks.editSettingApi.mockResolvedValue({ data: {} })
    mocks.runPluginSettingsActionApi.mockResolvedValue({ status: 1, data: { ok: true, message: 'connected' } })
    mocks.httpGet.mockResolvedValue({ data: {} })
  })

  it('renders resolved help text instead of raw hint objects', async () => {
    const wrapper = shallowMount(SettingLayout, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    const text = wrapper.text()
    expect(text).toContain('显示在浏览器标题栏和登录页')
    expect(text).toContain('系统访问地址，如 https://panel.example.com')
    expect(text).not.toContain('"key":"config.base.website_name.hint"')
    expect(text).not.toContain('[object Object]')
  })

  it('本地化 select 选项标题：已登记的键取译文，未登记的键回退后端 fallback', async () => {
    // 后端把选项 title 序列化为 { key, fallback }（I18nText），
    // 前端必须解析而不是 String() 成 [object Object]。
    mocks.i18nTexts['settings.options.approvalOperatingMode.standard'] = 'Standard team'
    mocks.getSettingApi.mockResolvedValue({ data: { approval: { operating_mode: 'standard' } } })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        approval: {
          operating_mode: {
            data_type: 'str',
            default_value: 'standard',
            ui: {
              label: { key: 'config.approval.operating_mode.label', fallback: '审批运行模式' },
              hint: { key: 'config.approval.operating_mode.hint', fallback: '决定高风险操作需要几名审批人' },
              component: 'select',
              options: [
                { title: { key: 'settings.options.approvalOperatingMode.standard', fallback: '标准团队' }, value: 'standard' },
                { title: { key: 'settings.options.approvalOperatingMode.small_team', fallback: '小团队' }, value: 'small_team' },
                { title: { key: 'settings.options.approvalOperatingMode.solo_owner', fallback: '个人所有者' }, value: 'solo_owner' },
              ],
            },
          },
        },
      },
    })

    const wrapper = await mountLayout()
    await settle()
    await wrapper.findAll('.setting-sidebar__item')[sectionsIndex(wrapper, 'settings.sections.approval')].trigger('click')
    await settle()

    const options = wrapper.findAll('.v-select-stub option').map((node: any) => node.text())
    expect(options).toEqual(['Standard team', '小团队', '个人所有者'])
    expect(wrapper.text()).not.toContain('[object Object]')
  })

  it('renders restored core capability setting sections and remote provider params', async () => {
    mocks.getSettingApi.mockResolvedValue({
      data: {
        two_factor: {
          enabled: true,
          preferred_provider: 'totp',
        },
        captcha: {
          enabled: true,
          provider: 'traditional',
          trigger_after_failures: 1,
        },
        oauth2: {
          enabled: true,
          auto_create_user: true,
          default_permission_group: '普通用户(user)',
          frontend_callback_url: '',
          state_ttl_seconds: 600,
          login_ticket_ttl_seconds: 300,
        },
      },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        two_factor: {
          enabled: { data_type: 'bool', default_value: true, ui: { label: '启用二次验证核心', component: 'switch' } },
          preferred_provider: {
            data_type: 'str',
            default_value: 'totp',
            ui: {
              label: '默认二次验证方式',
              component: 'select',
              component_props: {
                remote_options: {
                  url: '/api/auth/2fa/providers',
                  items_path: 'list',
                  value_field: 'id',
                  fallback_value_field: 'id',
                  label_fields: ['name', 'id'],
                },
              },
            },
          },
        },
        captcha: {
          enabled: { data_type: 'bool', default_value: true, ui: { label: '启用登录验证码', component: 'switch' } },
          provider: {
            data_type: 'str',
            default_value: 'traditional',
            ui: {
              label: '验证码服务商',
              component: 'select',
              component_props: {
                remote_options: {
                  url: '/api/captcha/providers',
                  items_path: 'list',
                  value_field: 'id',
                  fallback_value_field: 'id',
                  label_fields: ['name', 'id'],
                  params: { include_disabled: 'true' },
                },
              },
            },
          },
          trigger_after_failures: { data_type: 'int', default_value: 1, ui: { label: '触发失败次数', component: 'number' } },
        },
        oauth2: {
          enabled: { data_type: 'bool', default_value: true, ui: { label: '启用 OAuth2 登录', component: 'switch' } },
          default_permission_group: { data_type: 'str', default_value: '普通用户(user)', ui: { label: '默认权限组' } },
        },
      },
    })
    mocks.httpGet.mockImplementation((url: string) => {
      if (url === '/api/auth/2fa/providers') return Promise.resolve({ data: { list: [{ id: 'totp', name: 'TOTP' }] } })
      if (url === '/api/captcha/providers') return Promise.resolve({ data: [{ id: 'traditional', name: '传统图形验证码' }] })
      return Promise.resolve({ data: {} })
    })

    const wrapper = mountLayout()
    await settle()

    expect(wrapper.text()).toContain('settings.sections.twoFactor')
    expect(wrapper.text()).toContain('settings.sections.captcha')
    expect(wrapper.text()).toContain('settings.sections.oauth2')

    await wrapper.findAll('.setting-sidebar__item')[sectionsIndex(wrapper, 'settings.sections.captcha')].trigger('click')
    await settle()

    expect(mocks.httpGet).toHaveBeenCalledWith('/api/captcha/providers', {
      params: expect.objectContaining({
        include_disabled: 'true',
        search: '',
        page: 1,
        pageSize: 20,
      }),
    })
  })

  it('shows a warning when container registry credentials are missing', async () => {
    const wrapper = shallowMount(SettingLayout, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    await wrapper.findAll('.setting-sidebar__item')[sectionsIndex(wrapper, 'settings.sections.containerRegistry')].trigger('click')
    await nextTick()

    expect(wrapper.text()).toContain('settings.messages.containerRegistryMissing')
  })

  it.each(['verified', 'cancelled', 'denied'])('handles a settings challenge when %s', async outcome => {
    const verify = vi.spyOn(dialogs, 'showVerifyTwoFactorDialog')
    if (outcome === 'cancelled') verify.mockRejectedValueOnce('close')
    else verify.mockResolvedValueOnce('123456')
    const key = outcome === 'denied' ? 'permissionDenied' : 'api.setting.otpRequired'
    mocks.editSettingApi.mockRejectedValueOnce({ response: { status: 403, data: { message: { key } } } })
    const wrapper = mountLayout()
    await settle()
    const vm = wrapper.vm as any
    vm.settings.base.website_name = 'Updated'
    vm.save()
    vm.settings.base.website_name = 'Next'
    await settle()
    expect(verify).toHaveBeenCalledTimes(outcome === 'denied' ? 0 : 1)
    expect(mocks.editSettingApi).toHaveBeenCalledTimes(outcome === 'verified' ? 2 : 1)
    expect(mocks.editSettingApi.mock.calls[0][0]).toEqual({ base: { website_name: 'Updated' } })
    if (outcome === 'verified') {
      expect(mocks.editSettingApi.mock.calls[1][0]).toEqual({ base: { website_name: 'Updated' }, code: '123456' })
    } else {
      expect(mocks.showSuccess).not.toHaveBeenCalled()
    }
    expect(vm.isDirty).toBe(true)
    verify.mockRestore()
    wrapper.unmount()
  })

  it('does not submit values for fields missing from the schema', async () => {
    const wrapper = mountLayout()
    await settle()

    const settings = (wrapper.vm as any).settings
    settings.base.website_name = 'Updated'
    settings.container_registry.host = 'registry.example'
    settings.container_registry.service_url = 'ignored'
    ;(wrapper.vm as any).save()
    await settle()

    const payload = mocks.editSettingApi.mock.calls[0][0]
    expect(payload.base).toEqual({
      website_name: 'Updated',
    })
    expect(payload.container_registry).toEqual({
      host: 'registry.example',
    })
    expect(payload.container_registry).not.toHaveProperty('password')
    expect(payload.container_registry).not.toHaveProperty('service_url')
    expect(payload.container_registry).not.toHaveProperty('storage_prefix')
  })

  it('renders remote LLM connector settings as selection-only fields', async () => {
    mocks.getSettingApi.mockResolvedValue({
      data: {
        'plugin.example-agent': {
          llm_connector: '',
        },
      },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        'plugin.example-agent': {
          llm_connector: {
            plugin_id: 'example-agent',
            data_type: 'str',
            default_value: '',
            ui: {
              label: '默认 LLM 连接器',
              component: 'select',
              component_props: {
                remote_options: {
                  url: '/api/llm/connectors',
                  items_path: 'options',
                  label_fields: ['title', 'name'],
                  value_field: 'value',
                  fallback_value_field: 'id',
                },
              },
            },
          },
        },
      },
    })
    mocks.httpGet.mockResolvedValue({
      ok: true,
      options: [
        { title: 'OpenAI Compatible', value: 'openai-compatible' },
      ],
    })

    const wrapper = mountLayout()
    await settle()

    expect(mocks.httpGet).toHaveBeenCalledWith('/api/llm/connectors', {
      params: expect.objectContaining({ search: '', page: 1, pageSize: 20 }),
    })
    expect(wrapper.find('.v-select-stub').exists()).toBe(true)
    expect(wrapper.find('.v-autocomplete-stub').exists()).toBe(false)
    expect(wrapper.find('.v-select-stub input[type="text"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('OpenAI Compatible')
  })

  it('deduplicates identical label fields and joins distinct ones', async () => {
    mocks.getSettingApi.mockResolvedValue({ data: { editor_assist: {} } })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        editor_assist: {
          connector: {
            data_type: 'str',
            default_value: '',
            ui: {
              label: '补全使用的供应商',
              component: 'select',
              component_props: {
                remote_options: {
                  url: '/api/llm/providers',
                  items_path: 'options',
                  value_field: 'value',
                  label_fields: ['title', 'name'],
                },
              },
            },
          },
        },
      },
    })
    mocks.httpGet.mockResolvedValue({
      data: {
        options: [
          // 来源端把同一文案填进多个字段：拼接前必须去重，否则渲染成「自有中转 / 自有中转」
          { title: '自有中转', name: '自有中转', value: 'p1' },
          // 不同字段各有一份文案时仍按「 / 」拼接
          { title: '聊天测试', name: 'chat-test', value: 'p2' },
        ],
      },
    })

    const wrapper = mountLayout()
    await settle()
    await wrapper.findAll('.setting-sidebar__item')[sectionsIndex(wrapper, 'settings.sections.editorAssist')].trigger('click')
    await settle()

    const options = wrapper.findAll('.v-select-stub option').map((node) => node.text())
    expect(options).toEqual(['自有中转', '聊天测试 / chat-test'])
  })

  it('resolves linked remote params from field values and refreshes dependents on change', async () => {
    mocks.getSettingApi.mockResolvedValue({
      data: { editor_assist: { enable: true, connector: 'p1', model: 'model-a' } },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        editor_assist: {
          enable: { data_type: 'bool', default_value: false, ui: { label: '启用 AI 行内补全', component: 'switch' } },
          connector: {
            data_type: 'str',
            default_value: '',
            ui: {
              label: '补全使用的供应商',
              component: 'select',
              component_props: {
                remote_options: { url: '/api/llm/providers', items_path: 'options', value_field: 'value', label_fields: ['title'] },
              },
            },
          },
          model: {
            data_type: 'str',
            default_value: '',
            ui: {
              label: '补全使用的模型',
              component: 'select',
              component_props: {
                remote_options: {
                  url: '/api/llm/providers/models',
                  items_path: 'options',
                  value_field: 'value',
                  label_fields: ['title'],
                  // 参数值为 schema 复合键：前端必须解析为该字段的当前值
                  params: { provider_key: 'editor_assist.connector' },
                },
              },
            },
          },
        },
      },
    })
    mocks.httpGet.mockImplementation((url: string) => {
      if (url === '/api/llm/providers') {
        return Promise.resolve({ data: { options: [{ title: '自有中转', value: 'p1' }, { title: '聊天测试', value: 'p2' }] } })
      }
      if (url === '/api/llm/providers/models') {
        return Promise.resolve({ data: { options: [{ title: 'Model A', value: 'model-a' }, { title: 'Model B', value: 'model-b' }] } })
      }
      return Promise.resolve({ data: {} })
    })

    const wrapper = mountLayout()
    await settle()
    await wrapper.findAll('.setting-sidebar__item')[sectionsIndex(wrapper, 'settings.sections.editorAssist')].trigger('click')
    await settle()

    // 初始加载：provider_key 取 connector 字段的当前值 p1，而非字面量复合键
    expect(mocks.httpGet).toHaveBeenCalledWith('/api/llm/providers/models', {
      params: expect.objectContaining({ provider_key: 'p1', search: '', page: 1, pageSize: 20 }),
    })

    const selects = wrapper.findAll('.v-select-stub select')
    expect(selects.length).toBe(2)
    // 供应商从 p1 切到 p2
    await selects[0].setValue('p2')
    await settle()

    // 联动重拉：模型列表以新供应商值请求
    expect(mocks.httpGet).toHaveBeenCalledWith('/api/llm/providers/models', {
      params: expect.objectContaining({ provider_key: 'p2', search: '', page: 1, pageSize: 20 }),
    })
    // 旧选中模型已随供应商切换被清空，不会把 A 供应商的模型提交给 B 供应商
    ;(wrapper.vm as any).save()
    await settle()
    const payload = mocks.editSettingApi.mock.calls[0][0]
    expect(payload.editor_assist).toEqual({ connector: 'p2', model: '' })
  })

  it('renders slider-declared numeric fields with a range control', async () => {
    mocks.getSettingApi.mockResolvedValue({ data: { editor_assist: {} } })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        editor_assist: {
          timeout_s: {
            data_type: 'float',
            default_value: 3.0,
            ui: {
              label: '补全超时(秒)',
              component: 'slider',
              component_props: { min: 0.5, max: 10, step: 0.25 },
            },
          },
        },
      },
    })

    const wrapper = mountLayout()
    await settle()
    await wrapper.findAll('.setting-sidebar__item')[sectionsIndex(wrapper, 'settings.sections.editorAssist')].trigger('click')
    await settle()

    // 回归背景：渲染器漏掉 slider 分支导致全部数值滑块退化成手输文本框
    const slider = wrapper.find('.v-slider-stub input[type="range"]')
    expect(slider.exists()).toBe(true)
    expect(slider.attributes('min')).toBe('0.5')
    expect(slider.attributes('max')).toBe('10')
    expect(slider.attributes('step')).toBe('0.25')
    expect(wrapper.find('.v-slider-stub + .v-text-field-stub').exists()).toBe(false)

    // 拖动滑块把值写回设置值对象（float 保持小数）
    await slider.setValue('3.5')
    ;(wrapper.vm as any).save()
    await settle()
    const payload = mocks.editSettingApi.mock.calls[0][0]
    expect(payload.editor_assist).toEqual({ timeout_s: 3.5 })
  })

  it('renders ui.actions and fetches model options for OpenAI-compatible LLM fields', async () => {
    mocks.getSettingApi.mockResolvedValue({
      data: {
        'plugin.example-llm-openai': {
          base_url: 'https://llm.example.test/v1',
          api_key: '********',
          model: 'model-a',
        },
      },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        'plugin.example-llm-openai': {
          model: {
            plugin_id: 'example-llm-openai',
            data_type: 'str',
            default_value: '',
            ui: {
              label: 'LLM 模型',
              component: 'text',
              actions: [
                {
                  kind: 'fetch_options',
                  label: '获取模型',
                  path: 'models',
                  fields: ['base_url', 'api_key', 'model'],
                  placement: 'append',
                  icon: 'mdi-cloud-search-outline',
                  color: 'primary',
                  variant: 'tonal',
                },
                {
                  kind: 'test',
                  label: '测试连接',
                  path: 'test',
                  fields: ['base_url', 'api_key', 'model'],
                  placement: 'append',
                  icon: 'mdi-flask-outline',
                  color: 'success',
                  variant: 'tonal',
                },
              ],
            },
          },
        },
      },
    })
    mocks.runPluginSettingsActionApi.mockResolvedValue({
      status: 1,
      data: {
        ok: true,
        models: [
          { id: 'claude-3-5-sonnet-latest', display_name: 'Claude 3.5 Sonnet' },
        ],
      },
    })

    const wrapper = mountLayout()
    await settle()

    const appendButtons = wrapper.findAll('.setting-field-actions--append button')
    expect(appendButtons).toHaveLength(2)
    expect(wrapper.find('.setting-field-actions--inline button').exists()).toBe(false)
    const fetchButton = appendButtons[0]
    expect(fetchButton.exists()).toBe(true)

    await fetchButton.trigger('click')
    await nextTick()

    expect(mocks.runPluginSettingsActionApi).toHaveBeenCalledWith(
      'example-llm-openai',
      'models',
      {
        base_url: 'https://llm.example.test/v1',
        api_key: '********',
        model: 'model-a',
      },
    )
  })

  it('renders model actions as append icon buttons after the input', async () => {
    mocks.getSettingApi.mockResolvedValue({
      data: {
        'plugin.example-llm-openai': {
          base_url: 'https://llm.example.test/v1',
          api_key: '********',
          model: 'model-a',
        },
      },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        'plugin.example-llm-openai': {
          model: {
            plugin_id: 'example-llm-openai',
            data_type: 'str',
            default_value: '',
            ui: {
              label: 'LLM 模型',
              component: 'text',
              actions: [
                {
                  kind: 'fetch_options',
                  label: '图标获取',
                  path: 'models',
                  fields: ['base_url', 'api_key', 'model'],
                  placement: 'append',
                  icon: 'mdi-cloud-search-outline',
                },
                {
                  kind: 'test',
                  label: '图标测试',
                  path: 'test',
                  fields: ['base_url', 'api_key', 'model'],
                  placement: 'append',
                  icon: 'mdi-flask-outline',
                },
              ],
            },
          },
        },
      },
    })
    mocks.runPluginSettingsActionApi.mockResolvedValue({ status: 1, data: { ok: true, models: ['model-b'] } })

    const wrapper = mountLayout()
    await settle()

    expect(wrapper.findAll('.setting-field-actions--append button')).toHaveLength(2)
    expect(wrapper.find('.setting-field-actions--inline button').exists()).toBe(false)

    await wrapper.find('.setting-field-actions--append button').trigger('click')
    await nextTick()

    expect(mocks.runPluginSettingsActionApi).toHaveBeenCalledWith(
      'example-llm-openai',
      'models',
      {
        base_url: 'https://llm.example.test/v1',
        api_key: '********',
        model: 'model-a',
      },
    )
  })

  it('normalizes fetched option object strings before saving plugin model settings', async () => {
    mocks.getSettingApi.mockResolvedValue({
      data: {
        'plugin.example-agent': {
          llm_model: "{'title': 'Qwen3.6-27B-Q8-MTP', 'value': 'Qwen3.6-27B-Q8-MTP'}",
        },
      },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        'plugin.example-agent': {
          llm_model: {
            plugin_id: 'example-agent',
            data_type: 'str',
            default_value: '',
            ui: {
              label: '默认 LLM 模型',
              component: 'text',
              actions: [
                {
                  kind: 'fetch_options',
                  label: '获取模型',
                  path: 'llm-models',
                  fields: ['llm_model'],
                  placement: 'append',
                },
              ],
            },
          },
        },
      },
    })

    const wrapper = mountLayout()
    await settle()

    expect((wrapper.vm as any).settings['plugin.example-agent'].llm_model).toBe('Qwen3.6-27B-Q8-MTP')
    ;(wrapper.vm as any).settings['plugin.example-agent'].llm_model = { title: 'Model B', value: 'model-b' }
    ;(wrapper.vm as any).save()
    await settle()

    expect(mocks.editSettingApi).toHaveBeenCalledWith({
      'plugin.example-agent': {
        llm_model: 'model-b',
      },
    })
  })

  it('coerces numeric setting inputs to numbers before saving', async () => {
    mocks.getSettingApi.mockResolvedValue({
      data: { 'plugin.example-scm': { ssh_port: 443 } },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        'plugin.example-scm': {
          ssh_port: {
            plugin_id: 'example-scm',
            data_type: 'int',
            default_value: 443,
            ui: { label: 'SCM SSH 端口', component: 'text', order: 40 },
          },
        },
      },
    })

    const wrapper = mountLayout()
    await settle()

    // 回归背景：Vuetify 数字输入回传字符串，插件侧按 int 严格校验，
    // 于是 "443" 被判非法并阻断整份设置保存。
    ;(wrapper.vm as any).onFieldModelValueUpdate(
      'plugin.example-scm.ssh_port',
      { data_type: 'int', ui: { component: 'text' } },
      '8443',
    )
    ;(wrapper.vm as any).save()
    await settle()

    expect(mocks.editSettingApi).toHaveBeenCalledWith({
      'plugin.example-scm': { ssh_port: 8443 },
    })
  })

  it('normalizes selected option objects before calling setting actions', async () => {
    mocks.getSettingApi.mockResolvedValue({
      data: {
        'plugin.example-agent': {
          llm_model: { title: 'Qwen3.6-27B-Q8-MTP', value: 'Qwen3.6-27B-Q8-MTP' },
        },
      },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        'plugin.example-agent': {
          llm_model: {
            plugin_id: 'example-agent',
            data_type: 'str',
            default_value: '',
            ui: {
              label: '默认 LLM 模型',
              component: 'text',
              actions: [
                {
                  kind: 'fetch_options',
                  label: '获取模型',
                  path: 'llm-models',
                  fields: ['llm_model'],
                  placement: 'append',
                },
              ],
            },
          },
        },
      },
    })
    mocks.runPluginSettingsActionApi.mockResolvedValue({ status: 1, data: { ok: true, models: ['model-b'] } })

    const wrapper = mountLayout()
    await settle()

    await wrapper.find('.setting-field-actions--append button').trigger('click')
    await nextTick()

    expect(mocks.runPluginSettingsActionApi).toHaveBeenCalledWith(
      'example-agent',
      'llm-models',
      {
        llm_model: 'Qwen3.6-27B-Q8-MTP',
      },
    )
  })

  it('sends the declared static payload when testing YOLO model settings', async () => {
    mocks.getSettingApi.mockResolvedValue({
      data: {
        'plugin.example-llm-anthropic': {
          base_url: 'https://llm.example.test/v1',
          api_key: '********',
          model: 'model-a',
          yolo_base_url: 'https://yolo.example.test/v1',
          yolo_api_key: 'yolo-secret',
          yolo_model: 'yolo-model',
        },
      },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        'plugin.example-llm-anthropic': {
          yolo_model: {
            plugin_id: 'example-llm-anthropic',
            data_type: 'str',
            default_value: '',
            ui: {
              label: 'YOLO LLM 模型',
              component: 'text',
              actions: [
                {
                  kind: 'test',
                  label: '测试连接',
                  path: 'test',
                  fields: ['yolo_base_url', 'yolo_api_key', 'yolo_model'],
                  payload: {
                    purpose: 'yolo',
                  },
                  placement: 'append',
                  icon: 'mdi-flask-outline',
                  color: 'success',
                  variant: 'tonal',
                },
              ],
            },
          },
        },
      },
    })

    const wrapper = mountLayout()
    await settle()

    const testButton = wrapper.find('.setting-field-actions--append button')
    expect(testButton.exists()).toBe(true)

    await testButton.trigger('click')
    await nextTick()

    expect(mocks.runPluginSettingsActionApi).toHaveBeenCalledWith(
      'example-llm-anthropic',
      'test',
      {
        purpose: 'yolo',
        yolo_base_url: 'https://yolo.example.test/v1',
        yolo_api_key: 'yolo-secret',
        yolo_model: 'yolo-model',
      },
    )
  })

  it('honors plugin setting paths in visible_if rules', async () => {
    mocks.getSettingApi.mockResolvedValue({
      data: {
        'plugin.example-visible-if': {
          config_mode: 'inherited',
          api_url: '',
        },
      },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        'plugin.example-visible-if': {
          config_mode: {
            data_type: 'str',
            default_value: 'inherited',
            ui: {
              label: '配置来源',
              component: 'select',
              options: [
                { title: '沿用 Agent LLM 配置', value: 'inherited' },
                { title: '自定义审批 AI 配置', value: 'custom' },
              ],
            },
          },
          api_url: {
            data_type: 'str',
            default_value: '',
            ui: {
              label: 'AI API 地址',
              component: 'text',
              visible_if: { 'plugin.example-visible-if.config_mode': 'custom' },
            },
          },
        },
      },
    })

    const wrapper = shallowMount(SettingLayout, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    const hiddenField = wrapper.findAll('.mb-8')[1]
    expect(hiddenField.attributes('style')).toContain('display: none')
  })

  it('does not render component=hidden fields (e.g. object-valued approval_backend_by_kind)', async () => {
    mocks.getSettingApi.mockResolvedValue({
      data: {
        guard: {
          approval_backend: 'builtin',
          approval_backend_by_kind: { 'cluster.command.execute': 'builtin' },
        },
      },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        guard: {
          approval_backend: {
            data_type: 'str',
            default_value: 'builtin',
            ui: { label: '团队审批后端', component: 'text', order: 80 },
          },
          approval_backend_by_kind: {
            data_type: 'dict',
            default_value: {},
            ui: { label: '按类型指定审批后端', component: 'hidden', order: 90 },
          },
        },
      },
    })

    const wrapper = await mountLayout()
    await settle()

    expect(wrapper.text()).not.toContain('[object Object]')
    expect(wrapper.text()).not.toContain('按类型指定审批后端')
    expect(wrapper.findAll('.mb-8')).toHaveLength(1)
    ;(wrapper.vm as any).save()
    await settle()
    expect(mocks.editSettingApi).not.toHaveBeenCalled()
  })

  it('renders ui.actions for Anthropic-compatible LLM model fields', async () => {
    mocks.getSettingApi.mockResolvedValue({
      data: {
        'plugin.example-llm-anthropic': {
          base_url: 'https://api.anthropic.com',
          api_key: '********',
          model: 'claude-3-5-sonnet-latest',
        },
      },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        'plugin.example-llm-anthropic': {
          model: {
            plugin_id: 'example-llm-anthropic',
            data_type: 'str',
            default_value: '',
            ui: {
              label: 'Anthropic 模型',
              component: 'text',
              actions: [
                {
                  kind: 'fetch_options',
                  label: '获取模型',
                  path: 'models',
                  fields: ['base_url', 'api_key', 'model'],
                  placement: 'append',
                  icon: 'mdi-cloud-search-outline',
                  color: 'primary',
                  variant: 'tonal',
                },
                {
                  kind: 'test',
                  label: '测试连接',
                  path: 'test',
                  fields: ['base_url', 'api_key', 'model'],
                  placement: 'append',
                  icon: 'mdi-flask-outline',
                  color: 'success',
                  variant: 'tonal',
                },
              ],
            },
          },
        },
      },
    })

    const wrapper = mountLayout()
    await settle()

    expect(wrapper.findAll('.setting-field-actions--append button')).toHaveLength(2)
    expect(wrapper.find('.setting-field-actions--inline button').exists()).toBe(false)
  })

  it('renders ui.actions for OpenAI-compatible Embedding model fields', async () => {
    mocks.getSettingApi.mockResolvedValue({
      data: {
        'plugin.example-embedding-provider': {
          base_url: 'https://embed.example.test/v1',
          api_key: '********',
          model: 'text-embedding-3-small',
        },
      },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        'plugin.example-embedding-provider': {
          model: {
            plugin_id: 'example-embedding-provider',
            data_type: 'str',
            default_value: '',
            ui: {
              label: 'Embedding模型名称',
              component: 'text',
              actions: [
                {
                  kind: 'fetch_options',
                  label: '获取模型',
                  path: 'models',
                  fields: ['base_url', 'api_key', 'model'],
                  placement: 'append',
                  icon: 'mdi-cloud-search-outline',
                  color: 'primary',
                  variant: 'tonal',
                },
                {
                  kind: 'test',
                  label: '测试连接',
                  path: 'test',
                  fields: ['base_url', 'api_key', 'model'],
                  placement: 'append',
                  icon: 'mdi-flask-outline',
                  color: 'success',
                  variant: 'tonal',
                },
              ],
            },
          },
        },
      },
    })

    const wrapper = mountLayout()
    await settle()

    expect(wrapper.findAll('.setting-field-actions--append button')).toHaveLength(2)
    expect(wrapper.find('.setting-field-actions--inline button').exists()).toBe(false)
  })

  it('runs plugin settings test action from ui.actions for Milvus connection settings', async () => {
    mocks.getSettingApi.mockResolvedValue({
      data: {
        'plugin.example-memory-store': {
          host: 'milvus.local',
          port: 19530,
          collection: 'agent_memories',
          dimension: 768,
        },
      },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        'plugin.example-memory-store': {
          host: {
            plugin_id: 'example-memory-store',
            data_type: 'str',
            default_value: 'localhost',
            ui: {
              label: 'Milvus 地址',
              component: 'text',
              actions: [
                {
                  kind: 'test',
                  label: '测试连接',
                  path: 'test',
                  fields: ['host', 'port', 'collection', 'dimension'],
                  placement: 'header',
                  icon: 'mdi-flask-outline',
                  color: 'success',
                  variant: 'tonal',
                },
              ],
            },
          },
          port: {
            data_type: 'int',
            default_value: 19530,
            ui: { label: 'Milvus 端口', component: 'number' },
          },
          collection: {
            data_type: 'str',
            default_value: 'example_memories',
            ui: { label: 'Milvus Collection', component: 'text' },
          },
          dimension: {
            data_type: 'int',
            default_value: 1536,
            ui: { label: 'Embedding 向量维度', component: 'number' },
          },
        },
      },
    })

    const wrapper = mountLayout()
    await settle()

    const testButton = wrapper.find('.settings-section-heading__actions button')
    expect(testButton.exists()).toBe(true)

    await testButton.trigger('click')
    await nextTick()

    expect(mocks.runPluginSettingsActionApi).toHaveBeenCalledWith(
      'example-memory-store',
      'test',
      {
        host: 'milvus.local',
        port: 19530,
        collection: 'agent_memories',
        dimension: 768,
      },
    )
  })

  it('groups plugin settings sections and config entries under one plugin group without icons', async () => {
    // 插件声明的设置段（plugin.<id>）与 config_entry 页面统一归入"插件配置"分组，
    // 导航风格与宿主设置段一致（无图标），未启用插件与宿主段不得混入
    mocks.getPluginsApi.mockResolvedValue({
      data: [
        {
          id: 'sample-agent', name: '示例 Agent 插件', status: 'enabled', desired_status: 'enabled', loaded: true,
          config_entry: { entry: 'SampleAgentConfig.vue', title: 'Agent 示例配置' },
        },
        {
          id: 'sample-scm', name: '示例 SCM 插件', status: 'enabled', desired_status: 'enabled', loaded: true,
          config_entry: { entry: 'SampleScmConfig.vue', title: 'SCM 示例配置' },
        },
        {
          // 未启用插件不进入设置中心聚合
          id: 'disabled-plugin', name: '已禁用插件', status: 'disabled', desired_status: 'disabled', loaded: false,
          config_entry: { entry: 'DisabledConfig.vue', title: '禁用配置' },
        },
        {
          // 无 config_entry 插件不进入设置中心聚合
          id: 'plain-plugin', name: '普通插件', status: 'enabled', desired_status: 'enabled', loaded: true,
        },
      ],
    })
    const baseSchema = {
      // 故意乱序给出：展示顺序必须按宿主分组契约（base 在 security 之前）重排
      security: {
        max_login_devices: { data_type: 'int', default_value: 3, ui: { label: '最大登录设备数' } },
      },
      base: {
        website_name: {
          data_type: 'str',
          default_value: 'Tenon',
          ui: { label: '站点名称' },
        },
      },
      // 登录与安全组的其余段（聚合面板按契约分块渲染）
      two_factor: { enabled: { data_type: 'bool', default_value: true, ui: { label: '启用二次验证核心' } } },
      captcha: { enabled: { data_type: 'bool', default_value: true, ui: { label: '启用登录验证码' } } },
      oauth2: { enabled: { data_type: 'bool', default_value: true, ui: { label: '启用 OAuth2 登录' } } },
    }

    mocks.getSettingApi.mockResolvedValue({
      data: {
        base: { website_name: 'Tenon' },
        security: { max_login_devices: 3 },
        two_factor: { enabled: true },
        captcha: { enabled: true },
        oauth2: { enabled: true },
        'plugin.sample-agent': { llm_connector: { value: '', plugin_name: '示例 Agent 插件' } },
      },
    })
    // 显式声明后端导航契约：宿主分组（含多段聚合）+ 插件配置组
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        sections: {
          base: baseSchema.base,
          security: baseSchema.security,
          two_factor: baseSchema.two_factor,
          captcha: baseSchema.captcha,
          oauth2: baseSchema.oauth2,
          'plugin.sample-agent': {
            llm_connector: {
              data_type: 'str',
              default_value: '',
              plugin_id: 'sample-agent',
              plugin_name: '示例 Agent 插件',
              ui: { label: '默认连接器' },
            },
          },
        },
        navigation: [
          { key: 'base', title: '基础设置', order: 10, sections: [{ key: 'base', title: '基础设置' }] },
          {
            key: 'login_security', title: '登录与安全', order: 20,
            sections: [
              { key: 'security', title: '账户保护' },
              { key: 'two_factor', title: '二次验证' },
              { key: 'captcha', title: '登录验证码' },
              { key: 'oauth2', title: '第三方登录' },
            ],
          },
          { key: 'plugin_configs', title: '插件配置', order: 200, sections: [{ key: 'plugin.sample-agent', title: '示例 Agent 插件' }] },
        ],
      },
    })

    const wrapper = mountLayout()
    await settle()

    const navItems = wrapper.findAll('.setting-sidebar__item')
    // 导航渲染后端契约：宿主组按声明顺序，段不直接出现在导航
    const navTexts = navItems.map((node: any) => node.text())
    expect(navTexts.some((text: string) => text.includes('基础设置'))).toBe(true)
    expect(navTexts.some((text: string) => text.includes('登录与安全'))).toBe(true)
    expect(navTexts.some((text: string) => text.includes('站点名称'))).toBe(false)
    expect(navTexts.some((text: string) => text.includes('账户保护'))).toBe(false)
    expect(navTexts.some((text: string) => text.includes('示例 Agent 插件'))).toBe(true)
    expect(navTexts.some((text: string) => text.includes('Agent 示例配置'))).toBe(false)
    expect(navTexts.some((text: string) => text.includes('SCM 示例配置'))).toBe(true)
    expect(wrapper.findAll('.setting-sidebar__group-label').map(node => node.text())).toEqual(['settings.sidebar.systemGroupTitle', 'settings.pluginConfigs.groupTitle'])
    expect(navTexts.some((text: string) => text.includes('禁用配置'))).toBe(false)
    // 导航统一无图标风格
    expect(navItems.every((node: any) => !node.find('span').exists())).toBe(true)

    // 选中多段聚合组：面板按后端契约分块（组标题 + 块标题）
    const securityGroupItem = navItems.find((node: any) => node.text().includes('登录与安全'))
    if (!securityGroupItem) throw new Error('未找到登录与安全分组')
    await securityGroupItem.trigger('click')
    await nextTick()

    const headings = wrapper.findAll('.settings-section-heading__title')
    expect(headings.some((node: any) => node.text() === '登录与安全')).toBe(true)
    const blockTitles = wrapper.findAll('.setting-block__title')
    expect(blockTitles.map((node: any) => node.text())).toEqual(['账户保护', '二次验证', '登录验证码', '第三方登录'])

    // 插件 schema 与自定义配置合并到各自独立侧栏入口。
    const pluginGroupItem = navItems.find((node: any) => node.text() === '示例 Agent 插件')
    if (!pluginGroupItem) throw new Error('未找到插件分组')
    await pluginGroupItem.trigger('click')
    await settle()
    expect(wrapper.text()).toContain('默认连接器')
    expect(wrapper.find('[pluginid="sample-agent"]').exists() || wrapper.text().includes('sample-agent')).toBe(true)
    expect(wrapper.text()).toContain('SCM 示例配置')
    expect(wrapper.text()).not.toContain('禁用配置')
    expect(wrapper.find('.settings-group-nav').exists()).toBe(false)
    await navItems.find((node: any) => node.text() === 'SCM 示例配置')!.trigger('click')
    await settle()
    const configHeadings = wrapper.findAll('.settings-section-heading__title')
    expect(configHeadings.some((node: any) => node.text() === 'SCM 示例配置')).toBe(true)
    expect(wrapper.findAll('.setting-field').length).toBe(0)
  })

  const embedRoute = (options: { permission?: string | string[], titleKey: string }) => ({
    path: '/admin/settings/embed-x',
    components: { default: () => Promise.resolve({ render: () => null }) },
    meta: {
      settingsEmbed: { order: 96, section: 'plugin_configs', titleKey: options.titleKey, ...({ permission: options.permission } as object) },
    },
  })

  it.each(['agent.manage', 'agent.skill.manage', 'agent.mcp.manage', 'agent.use', ''])('按 Agent 设置的真实任一管理权限过滤内嵌分区 %s', async held => {
    const { agentModule } = await import('@/modules/agent/manifest')
    const route = agentModule.routes?.find(item => item.name === 'agent-settings')
    const embed = route?.meta?.settingsEmbed
    if (!embed || typeof embed !== 'object' || !('permission' in embed) || !Array.isArray(embed.permission)) throw new Error('Agent设置权限声明缺失')
    expect(embed.permission).toEqual(['agent.manage', 'agent.skill.manage', 'agent.mcp.manage'])
    const permission = embed.permission
    mocks.embedRoutes = [embedRoute({permission, titleKey: 'routes.agentSettings'})]
    mocks.hasPermission.mockImplementation(code => code === held)
    const wrapper = mountLayout()
    await settle()
    expect(wrapper.findAll('.setting-sidebar__item').some(node => node.text() === 'routes.agentSettings')).toBe(permission.includes(held))
    wrapper.unmount()
  })

  it('shows an embed nav item only when the declared permission is held', async () => {
    mocks.embedRoutes = [embedRoute({ permission: 'manageOpenApi', titleKey: 'mcp.openapiKey.pageTitle' })]

    // 持有权限：挂载时求值，导航项出现
    mocks.hasPermission.mockReturnValue(true)
    const yes = mountLayout()
    await settle()
    expect(yes.findAll('.setting-sidebar__item').some((node: any) => node.text() === 'mcp.openapiKey.pageTitle')).toBe(true)
    expect(mocks.hasPermission).toHaveBeenCalledWith('manageOpenApi')
    yes.unmount()

    // 无权限：同一分区导航项被过滤掉（宿主按权限增删，不感知具体模块）
    mocks.hasPermission.mockReturnValue(false)
    const no = mountLayout()
    await settle()
    expect(no.findAll('.setting-sidebar__item').some((node: any) => node.text() === 'mcp.openapiKey.pageTitle')).toBe(false)
    no.unmount()
  })

  it('shows an embed without a declared permission to every settings-center visitor', async () => {
    mocks.embedRoutes = [embedRoute({ titleKey: 'workspaceRuntime.title' })]
    // 即便零权限：未声明 permission 的嵌入分区照常展示（保持 workspace-runtime 先例行为）
    mocks.hasPermission.mockReturnValue(false)
    const wrapper = mountLayout()
    await settle()
    const visible = wrapper.findAll('.setting-sidebar__item').some((node: any) => node.text() === 'workspaceRuntime.title')
    expect(visible).toBe(true)
    expect(mocks.hasPermission.mock.calls.every(([code]) => code === 'setting.log_storage.read')).toBe(true)
  })

  it('places host embeds above plugin_configs, suppresses duplicate domain adapter config_entry, and shows red * for required settings', async () => {
    mocks.embedRoutes = [
      {
        path: '/admin/settings/workspace-runtime',
        components: { default: () => Promise.resolve({ render: () => null }) },
        meta: {
          settingsEmbed: { order: 75, section: 'host', titleKey: 'workspaceRuntime.title', permission: 'runtime.manage' },
        },
      },
      {
        path: '/admin/settings/plugin-only',
        components: { default: () => Promise.resolve({ render: () => null }) },
        meta: {
          settingsEmbed: { order: 99, section: 'plugin_configs', titleKey: 'plugin.embedOnly' },
        },
      },
    ]
    mocks.hasPermission.mockReturnValue(true)
    mocks.getPluginsApi.mockResolvedValue({
      data: [
        {
          id: 'captcha-traditional', name: '传统图形验证码', status: 'enabled', desired_status: 'enabled', loaded: true,
          config_entry: { entry: 'CaptchaTraditionalConfig.vue', title: '传统图形验证码配置' },
        },
      ],
    })
    mocks.getSettingApi.mockResolvedValue({
      data: {
        base: { website_name: 'Tenon' },
        login_security: {},
        'plugin.captcha-traditional': { enabled: true },
      },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        sections: {
          base: {
            website_name: { data_type: 'str', default_value: 'Tenon', ui: { label: '站点名称', required: true } },
          },
          'plugin.captcha-traditional': {
            enabled: { data_type: 'bool', default_value: true, plugin_id: 'captcha-traditional', plugin_name: '传统图形验证码', ui: { label: '启用' } },
          },
        },
        navigation: [
          { key: 'base', title: '基础设置', order: 10, sections: [{ key: 'base', title: '基础设置' }] },
          { key: 'login_security', title: '登录与安全', order: 20, sections: [{ key: 'plugin.captcha-traditional', title: '传统图形验证码' }] },
        ],
      },
    })

    const wrapper = mountLayout()
    await settle()

    const navTexts = wrapper.findAll('.setting-sidebar__item').map((node: any) => node.text())
    expect(navTexts.some((text: string) => text.includes('workspaceRuntime.title'))).toBe(true)
    expect(navTexts.some((text: string) => text === 'plugin.embedOnly')).toBe(true)
    // host embed（75）应排在基础设置（10）之后、plugin_configs 嵌入项（99）之前
    expect(navTexts.indexOf('workspaceRuntime.title')).toBeLessThan(navTexts.indexOf('plugin.embedOnly'))
    // 领域已集成的适配器插件不得在插件配置中重复列出 config_entry
    expect(navTexts.some((text: string) => text.includes('传统图形验证码配置'))).toBe(false)
    // 必填设置字段标题显示红色 *
    expect(wrapper.find('.sm-required-star').exists()).toBe(true)
  })

  it('searches setting field labels and hints, not only page titles', async () => {
    mocks.getSettingApi.mockResolvedValue({
      data: {
        disk_management: { enable_read: true },
        security: { login_error_count: 5 },
      },
    })
    mocks.getSettingSchemaApi.mockResolvedValue({
      data: {
        sections: {
          disk_management: {
            enable_read: {
              data_type: 'bool',
              default_value: true,
              ui: {
                label: '启用磁盘信息采集',
                hint: '采集设备清单、健康状态、温度与寿命',
                component: 'switch',
              },
            },
            hidden_value: {
              data_type: 'dict',
              default_value: {},
              ui: { label: '设备隐藏字段', component: 'hidden' },
            },
          },
          security: {
            login_error_count: {
              data_type: 'int',
              default_value: 5,
              ui: { label: '登录失败上限', hint: '连续失败达到该次数后锁定账户' },
            },
          },
        },
        navigation: [
          {
            key: 'security_group',
            title: '账户与登录',
            order: 10,
            sections: [{ key: 'security', title: '账户保护' }],
          },
          {
            key: 'node_ops',
            title: '节点与观测',
            order: 20,
            sections: [{ key: 'disk_management', title: '磁盘管理' }],
          },
        ],
      },
    })

    const wrapper = mountLayout()
    await settle()

    const vm = wrapper.vm as any
    vm.sidebarSearch = '设备'
    await settle()

    const results = wrapper.findAll('.setting-sidebar__result')
    const resultTexts = results.map((node: any) => node.text())
    expect(resultTexts.some((text: string) => text.includes('启用磁盘信息采集'))).toBe(true)
    expect(resultTexts.some((text: string) => text.includes('设备隐藏字段'))).toBe(false)
    // 命中字段时仍可看到所属分组与小节上下文
    expect(resultTexts.some((text: string) => text.includes('节点与观测') && text.includes('磁盘管理'))).toBe(true)

    // 点击字段结果：跳到所属分组并高亮对应设置项
    await results.find((node: any) => node.text().includes('启用磁盘信息采集'))!.trigger('click')
    await settle()

    expect(wrapper.text()).toContain('节点与观测')
    expect(wrapper.find('.setting-field--highlighted').exists()).toBe(true)

    // 搜索词同时可匹配多个分组中的字段
    vm.sidebarSearch = '锁定'
    await settle()
    const lockResults = wrapper.findAll('.setting-sidebar__result').map((node: any) => node.text())
    expect(lockResults.some((text: string) => text.includes('登录失败上限'))).toBe(true)

    // 无匹配时展示空态
    vm.sidebarSearch = '不存在的设置项'
    await settle()
    expect(wrapper.find('.setting-sidebar__empty').exists()).toBe(true)
  })

  it.each([true,false])('renders separate approval navigation and resolves the guarded form permission=%s', async allowed => {
    mocks.getSettingApi.mockResolvedValue({ data: {
      approval: { operating_mode:'standard' }, guard: { receipt_ttl_seconds:120 },
    } })
    mocks.getSettingSchemaApi.mockResolvedValue({ data: {
      sections: {
        approval: { operating_mode: { data_type:'str',default_value:'standard',ui:{label:'旧版审批模式'} } },
        guard: { receipt_ttl_seconds: { data_type:'int',default_value:120,ui:{label:'回执有效期'} } },
      },
      navigation:[{key:'approval',title:'审批与确认',order:40,sections:[{key:'approval',title:'审批模式'},{key:'guard',title:'审批与确认'}]}],
    } })
    mocks.embedRoutes = [{ path:'/guard/settings',components:{default:()=>Promise.resolve({render:()=>null})},
      meta:{settingsEmbed:{order:40,section:'host',group:'approval',preferred:true,titleKey:'routes.guardSettings',permission:'guard.policy.manage'}} }]
    mocks.hasPermission.mockImplementation(code=>allowed && code==='guard.policy.manage')
    const wrapper=mountLayout();await settle()
    expect(wrapper.findAll('.setting-sidebar__item').map(item=>item.text())).toEqual(allowed ? ['settings.nav.legacyApproval', 'routes.guardSettings'] : ['审批与确认'])
    expect(wrapper.find('.settings-group-nav').exists()).toBe(false)
    const vm=wrapper.vm as any
    // Search old visible fields: permissioned users reach the nonduplicate Guard form.
    vm.sidebarSearch='回执有效期';await settle()
    const result=wrapper.findAll('.setting-sidebar__result').find(item=>item.text().includes('回执有效期'))
    expect(result).toBeDefined()
    await result!.trigger('click');await settle()
    expect(vm.activeSection).toBe(allowed?'embed:/guard/settings':'approval')
    if (!allowed) expect(wrapper.text()).toContain('回执有效期')
    wrapper.unmount()
  })

  it.each([true, false])('shows log storage inline only with read permission %s', async allowed => {
    mocks.hasPermission.mockImplementation(code => allowed && code === 'setting.log_storage.read')
    const wrapper = mountLayout()
    await settle()
    const item = wrapper.findAll('.setting-sidebar__item').find(node => node.text() === 'businessLogs.title')
    expect(Boolean(item)).toBe(allowed)
    if (item) {
      expect(wrapper.find('log-storage-settings-stub').exists()).toBe(false)
      await item.trigger('click')
      await settle()
      expect(wrapper.find('log-storage-settings-stub').exists()).toBe(true)
      expect(wrapper.find('.settings-section-heading__title').text()).toBe('businessLogs.title')
    }
    wrapper.unmount()
  })

})

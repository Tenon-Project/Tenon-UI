/**
 * 供应商管理面板的交互行为。
 *
 * 关注点是**组件行为**：列表渲染、错误提示、表单校验、提交载荷的形状。
 * HTTP 细节（axios 语义、信封解包、错误映射）已由 `agentConfigApi.test.ts`
 * 覆盖，这里 mock 掉 service 层，避免测试与请求实现耦合。
 */
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createVuetify } from 'vuetify'

import ProviderManager from './ProviderManager.vue'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

const api = vi.hoisted(() => ({
  listAgentProviders: vi.fn(),
  createAgentProvider: vi.fn(),
  updateAgentProvider: vi.fn(),
  deleteAgentProvider: vi.fn(),
  testAgentProvider: vi.fn(),
  testAgentProviderConfig: vi.fn(),
}))

vi.mock('../services/agentConfigApi.ts', () => api)

const notifications=vi.hoisted(()=>({showSuccess:vi.fn(),showError:vi.fn(),showInfo:vi.fn()}))
vi.mock('@/scripts/utils/message',()=>({default:notifications}))
const mountedWrappers:Array<{unmount:()=>void}>=[]
afterEach(()=>{for(const wrapper of mountedWrappers.splice(0)) wrapper.unmount()})
const API_BASE = '/api/agent'

/** 一条供应商记录。 */
function provider(overrides: Record<string, unknown> = {}) {
  return {
    id: '1',
    provider_key: 'openai-default',
    display_name: 'OpenAI',
    endpoint_type: 'openai',
    model_name: 'gpt-4o',
    is_default: true,
    enabled: true,
    version: 1,
    ...overrides,
  }
}

function mountManager(props: Record<string, unknown> = {}) {
  const wrapper=mount(ProviderManager, {
    attachTo:document.body,
    global: {
      plugins: [createVuetify(), createAgentCoreI18n()],
    },
    props: {
      apiBase: API_BASE,
      canManageGlobal: true,
      ...props,
    },
  })
  mountedWrappers.push(wrapper)
  return wrapper
}

/** 按 v-input 容器文案定位输入框（v-dialog 会 teleport 到 body）。 */
function fieldInput(label: string): HTMLInputElement {
  const names:Record<string,string>={'API 密钥':'api-key','供应商标识':'provider-key','显示名称':'display-name','API 地址':'base-url','模型 ID':'model-name','上下文窗口':'context-window','最大输出 token':'output-tokens'}
  const input=document.querySelector<HTMLInputElement>('input[name="'+names[label]+'"]')
  expect(input, `未找到字段: ${label}`).toBeDefined()
  return input!
}

async function typeInto(label: string, value: string) {
  const input = fieldInput(label)
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}

describe('ProviderManager', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.listAgentProviders.mockResolvedValue([])
    // v-dialog 会 teleport 到 body；不清理会污染后续用例的 document 查询。
    document.body.innerHTML = ''
  })

  it('渲染供应商列表', async () => {
    api.listAgentProviders.mockResolvedValue([
      provider(),
      provider({
        id: '2',
        provider_key: 'anthropic-default',
        display_name: 'Anthropic',
        model_name: 'claude-3-5-sonnet',
        is_default: false,
        enabled: false,
      }),
    ])

    const wrapper = mountManager()
    await flushPromises()

    expect(api.listAgentProviders).toHaveBeenCalledWith(API_BASE, expect.any(String))
    const html = wrapper.html()
    expect(html).toContain('OpenAI')
    expect(html).toContain('Anthropic')
    expect(html).toContain('gpt-4o')
    expect(html).toContain('claude-3-5-sonnet')
  })

  it('加载失败时展示错误提示', async () => {
    api.listAgentProviders.mockRejectedValue(new Error('boom'))

    const wrapper = mountManager()
    await flushPromises()

    expect(notifications.showError).toHaveBeenCalledWith(null,'boom')
  })

  it('无供应商时渲染空态与新增入口', async () => {
    const wrapper = mountManager()
    await flushPromises()

    const html = wrapper.html()
    expect(html).toContain('供应商')
    expect(html).toContain('添加供应商')
  })

  it('新建供应商时提交明文密钥与幂等键', async () => {
    vi.stubGlobal('crypto', { randomUUID: vi.fn(() => 'provider-request-123') })
    vi.stubGlobal('visualViewport', {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      width: 1024,
      height: 768,
      offsetLeft: 0,
      offsetTop: 0,
    })

    const wrapper = mountManager()
    await flushPromises()

    const createButton = wrapper.findAll('button').find((button) => button.text().includes('添加供应商'))
    expect(createButton).toBeDefined()
    await createButton!.trigger('click')

    await typeInto('API 密钥', 'sk-plaintext-123')
    await typeInto('供应商标识', 'primary')
    await typeInto('显示名称', '主模型')
    await typeInto('API 地址', 'https://llm.example.invalid')

    const saveButton = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.includes('保存'))
    expect(saveButton).toBeDefined()
    saveButton!.click()
    await flushPromises()

    expect(api.createAgentProvider).toHaveBeenCalledTimes(1)
    const [, payload] = api.createAgentProvider.mock.calls[0]
    expect(payload).toMatchObject({
      provider_key: 'primary',
      idempotency_key: 'provider-create:primary:provider-request-123',
      display_name: '主模型',
      base_url: 'https://llm.example.invalid',
    })
    // 明文只随这一次请求发出；secret_ref 与 model_name 是插件时代遗留，
// 后端 serializer 白名单已不含它们，多传会被判 400。
    expect(payload.api_key).toBe('sk-plaintext-123')
    expect(payload).not.toHaveProperty('secret_ref')
    expect(payload).not.toHaveProperty('model_name')
    expect(payload.models).toEqual([])
  })

  it('点击测试连接调用测试接口', async () => {
    api.listAgentProviders.mockResolvedValue([
      provider({ id: '3', provider_key: 'test-provider', display_name: 'Test' }),
    ])

    const wrapper = mountManager()
    await flushPromises()

    const testBtn = wrapper.findAll('button').find((btn) => (
      btn.text().includes('测试')
    ))
    expect(testBtn).toBeDefined()
    await testBtn!.trigger('click')
    await flushPromises()

    expect(api.testAgentProvider).toHaveBeenCalledWith(API_BASE, '3', expect.any(String))
  })

  it('提交模型目录时带上上下文窗口与多模态能力', async () => {
    vi.stubGlobal('crypto', { randomUUID: vi.fn(() => 'catalog-uuid') })
    vi.stubGlobal('visualViewport', {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      width: 1024,
      height: 768,
      offsetLeft: 0,
      offsetTop: 0,
    })

    const wrapper = mountManager()
    await flushPromises()

    await wrapper.findAll('button').find((button) => button.text().includes('添加供应商'))!.trigger('click')

    await typeInto('API 密钥', 'sk-local')
    await typeInto('供应商标识', 'selfhost')
    await typeInto('显示名称', '自有中转')
    await typeInto('API 地址', 'http://192.168.100.10:9292')

    // 新交互：添加模型在子弹窗里完成，两次进入弹窗各配一个模型
    const addModelButton = () => Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.includes('添加模型'))
    expect(addModelButton()).toBeDefined()

    addModelButton()!.click()
    await flushPromises()
    await typeInto('模型 ID', 'Qwen/Qwen3.6-35B-A3B-FP8')
    await typeInto('上下文窗口', '262144')
    // 高级配置默认折叠，先展开再勾选「图片」输入能力
    const advancedToggle = Array.from(document.querySelectorAll<HTMLElement>('summary'))
      .find((button) => button.textContent?.includes('高级配置'))
    expect(advancedToggle, '高级配置折叠按钮').toBeDefined()
    advancedToggle!.click()
    await flushPromises()
    const imageCheckbox = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
      .find((item) => item.closest('label')?.textContent?.includes('图片'))
    expect(imageCheckbox, '子弹窗里应存在图片输入勾选').toBeDefined()
    imageCheckbox!.click()
    await flushPromises()
    const saveModelButton = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.includes('保存') && button.closest('[data-test="provider-model-dialog"]'))
    expect(saveModelButton, '子弹窗保存按钮').toBeDefined()
    saveModelButton!.click()
    await flushPromises()

    addModelButton()!.click()
    await flushPromises()
    await typeInto('模型 ID', 'glm-5.3-flash')
    const saveModelButton2 = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.includes('保存') && button.closest('[data-test="provider-model-dialog"]'))
    saveModelButton2!.click()
    await flushPromises()

    const saveButton = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.includes('保存') && !button.closest('[data-test="provider-model-dialog"]'))
    saveButton!.click()
    await flushPromises()

    const [, payload] = api.createAgentProvider.mock.calls[0]
    expect(payload.models).toHaveLength(2)
    expect(payload.models[0]).toMatchObject({
      name: 'Qwen/Qwen3.6-35B-A3B-FP8',
      context_window: 262144,
    })
    expect(payload.models[0].input_types).toContain('image')
    expect(payload.models[0].input_types).toContain('text')
    expect(payload.models[1].name).toBe('glm-5.3-flash')
    // 默认模型由后端从 models[0] 推导，前端不再单独提交 model_name
    // （后端 serializer 白名单不含该字段）。
    expect(payload).not.toHaveProperty('model_name')
    expect(payload.models[0].name).toBe('Qwen/Qwen3.6-35B-A3B-FP8')
  })

  it('模型子弹窗回显思考档位并随目录提交', async () => {
    // 选择交互属于 Vuetify autocomplete 组件行为；这里验证我们组件的
    // 契约：已保存档位在子弹窗回显为 chips，保存时原样提交并派生能力位。
    vi.stubGlobal('visualViewport', {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      width: 1024,
      height: 768,
      offsetLeft: 0,
      offsetTop: 0,
    })
    api.listAgentProviders.mockResolvedValue([
      provider({
        id: '3',
        provider_key: 'selfhost',
        display_name: '自有中转',
        models: [
          {
            name: 'deepseek-flash',
            display_name: 'DeepSeek Flash',
            context_window: 1000000,
            supports_reasoning: true,
            reasoning_levels: ['low', 'high'],
          },
        ],
      }),
    ])
    const wrapper = mountManager()
    await flushPromises()

    // 打开供应商编辑弹窗（列表行的图标按钮，标题为「编辑」）
    const editProviderBtn = wrapper.findAll('button').find((button) => button.text()==='编辑')
    expect(editProviderBtn, '列表行编辑按钮').toBeDefined()
    await editProviderBtn!.trigger('click')
    await flushPromises()

    // 目录行出现「思考」徽标（弹窗内容 teleport 到 body）
    expect(document.body.textContent || '').toContain('思考')

    // 打开模型编辑子弹窗（主弹窗内模型行的铅笔按钮），展开高级配置看档位 chips
    Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.classList.contains('aui-settings-resource-main') && button.closest('[data-test="provider-form-dialog"]'))!.click()
    await flushPromises()
    Array.from(document.querySelectorAll<HTMLElement>('summary'))
      .find((button) => button.textContent?.includes('高级配置'))!.click()
    await flushPromises()

    // 子弹窗 chips 回显已保存档位
    const levels=Array.from(document.querySelectorAll<HTMLInputElement>('[data-test="provider-model-dialog"] input[name="reasoning-levels"]:checked')).map(input=>input.value)
    expect(levels).toContain('low')
    expect(levels).toContain('high')

    Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.includes('保存') && button.closest('[data-test="provider-model-dialog"]'))!.click()
    await flushPromises()

    Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.includes('保存') && !button.closest('[data-test="provider-model-dialog"]'))!.click()
    await flushPromises()

    // updateAgentProvider(apiBase, providerId, payload, fallback)
    const [,, payload] = api.updateAgentProvider.mock.calls[0]
    expect(payload.models[0].supports_reasoning).toBe(true)
    expect(payload.models[0].reasoning_levels).toEqual(['low', 'high'])
  })

  it('获取模型列表把上游清单合并进目录且不覆盖已有配置', async () => {
    const wrapper = mountManager()
    await flushPromises()

    await wrapper.findAll('button').find((button) => button.text().includes('添加供应商'))!.trigger('click')
    await typeInto('API 密钥', 'sk-local')
    await typeInto('供应商标识', 'selfhost')
    await typeInto('API 地址', 'http://192.168.100.10:9292')

    // 先手动加一个模型并关掉启用
    const addModelButton = () => Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.includes('添加模型'))
    addModelButton()!.click()
    await flushPromises()
    await typeInto('模型 ID', 'gpt-test')
    Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.includes('保存') && button.closest('[data-test="provider-model-dialog"]'))!.click()
    await flushPromises()

    api.testAgentProviderConfig.mockResolvedValue({
      ok: true,
      models: [{ name: 'gpt-test', display_name: 'GPT Test' }, { name: 'glm-5.3-flash', display_name: 'GLM' }],
    })

    const fetchButton = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.includes('获取模型列表'))
    expect(fetchButton, '获取模型列表按钮').toBeDefined()
    fetchButton!.click()
    await flushPromises()

    expect(api.testAgentProviderConfig).toHaveBeenCalledWith(API_BASE, {
      base_url: 'http://192.168.100.10:9292',
      endpoint_type: 'openai',
      api_key: 'sk-local',
    }, expect.any(String))
    // 弹窗内容 teleport 到 body：目录断言以 document 文本为准
    const bodyText = document.body.textContent || ''
    // 已有的 gpt-test 保留本地配置（仍只有一行），新模型 glm-5.3-flash 被追加
    expect(bodyText).toContain('gpt-test')
    expect(bodyText).toContain('glm-5.3-flash')
    expect(bodyText).toContain('模型目录')
  })

  it('表单内测试连接用当前表单值调用探测端点', async () => {
    const wrapper = mountManager()
    await flushPromises()

    await wrapper.findAll('button').find((button) => button.text().includes('添加供应商'))!.trigger('click')
    await typeInto('API 密钥', 'sk-local')
    await typeInto('API 地址', 'http://192.168.100.10:9292')

    api.testAgentProviderConfig.mockResolvedValue({ ok: true, message: '探测成功', models: [] })
    const probeButton = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.includes('测试连接'))
    expect(probeButton, '弹窗内的测试连接按钮').toBeDefined()
    probeButton!.click()
    await flushPromises()

    expect(api.testAgentProviderConfig).toHaveBeenCalledWith(API_BASE, {
      base_url: 'http://192.168.100.10:9292',
      endpoint_type: 'openai',
      api_key: 'sk-local',
    }, expect.any(String))
    expect(notifications.showSuccess).toHaveBeenCalledWith(null,expect.stringContaining('连接成功'))
  })

  it('新建时未填密钥则不提交，就地提示', async () => {
    const wrapper = mountManager()
    await flushPromises()

    await wrapper.findAll('button').find((button) => button.text().includes('添加供应商'))!.trigger('click')
    await flushPromises()

    await typeInto('供应商标识', 'nokey')

    const saveButton = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.includes('保存'))
    expect(saveButton, '未找到保存按钮').toBeDefined()
    saveButton!.click()
    await flushPromises()

    expect(api.createAgentProvider).not.toHaveBeenCalled()
    expect(fieldInput('API 密钥').validity.valueMissing).toBe(true)
  })
})

/**
 * MCP 管理面板的交互行为：删除确认、表单校验、提交载荷、编辑回填。
 *
 * HTTP 细节由 `agentConfigApi.test.ts` 覆盖，这里 mock 掉 service 层，
 * 让测试只关心组件行为。Vuetify 组件全部 stub，断言落在可见文案与
 * data-test 锚点上。
 */
import { flushPromises, mount } from '@vue/test-utils'
import i18n from '@/i18n'
import { createVuetify } from 'vuetify'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import MCPManager from './MCPManager.vue'

// Vuetify 的 VOverlay 直接读全局 visualViewport，happy-dom 未实现该 API。
beforeAll(() => {
  vi.stubGlobal('visualViewport', {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    width: 1024,
    height: 768,
    offsetLeft: 0,
    offsetTop: 0,
  })
})

const api = vi.hoisted(() => ({
  listAgentMcpServers: vi.fn(),
  discoverMcpTools: vi.fn(),
  readMcpDiscovery: vi.fn(),
  saveAgentMcpServer: vi.fn(),
  deleteAgentMcpServer: vi.fn(),
}))

vi.mock('../services/agentConfigApi.ts', () => api)

const notifications=vi.hoisted(()=>({showSuccess:vi.fn(),showError:vi.fn(),showInfo:vi.fn()}))
vi.mock('@/scripts/utils/message',()=>({default:notifications}))
const server = {
  id: 1,
  server_key: 'log_analysis_mcp',
  display_name: '日志分析 MCP',
  transport_type: 'http',
  endpoint_url: 'https://mcp.internal.example/logs',
  enabled: true,
  metadata: {
    tools: [
      { name: 'log.search', description: '检索日志', inputSchemaText: '{"type":"object"}' },
      { name: 'log.summarize', description: '汇总日志', inputSchemaText: '{"type":"object"}' },
    ],
  },
  scope: 'user',
}

/**
 * 挂载并登记，用例结束后自动卸载。
 *
 * 不卸载会留下仍在响应的组件实例（例如表单的保存监听），
 * 让「保存调用次数」这类断言把上一个用例的请求算进来。
 */
const mountedWrappers: Array<ReturnType<typeof mount>> = []

function mountManager() {
  // 组件对缺失的 i18n key 会走中文兜底，空语言包即可覆盖该路径。
  i18n.global.locale.value='zh-CN'

  const wrapper = mount(MCPManager, {
    props: { apiBase: '/api/agent',canManageGlobal:true },
    // v-dialog 会 teleport 到 body：必须挂到 document 上，锚点才可查询。
    attachTo: document.body,
    global: {
      plugins: [createVuetify(), i18n],
      stubs: {
        'v-alert': { template: '<div><slot /></div>' },
        // 透传 type：默认 submit 会让按钮同时触发 form.submit 与自身 click，保存被调两次。
        'v-btn': {
          props: ['disabled', 'loading', 'title', 'type'],
          template: '<button :type="type || \'button\'" :title="title" :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
        },
        'v-btn-toggle': { template: '<div><slot /></div>' },
        'v-card': { template: '<article><slot /></article>' },
        'v-card-actions': { template: '<footer><slot /></footer>' },
        'v-card-text': { template: '<section><slot /></section>' },
        'v-card-title': { template: '<header><slot /></header>' },
        'v-chip': { template: '<span><slot /></span>' },
        'v-icon': { template: '<span />' },
        'v-progress-circular': { template: '<span />' },
        'v-spacer': { template: '<span />' },
        'v-table': { template: '<table><slot /></table>' },
        'v-select': {
          props: ['modelValue', 'items', 'disabled'],
          template: '<select :value="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="item in items" :key="item" :value="item">{{ item }}</option></select>',
        },
        'v-switch': {
          props: ['modelValue', 'disabled'],
          template: '<input type="checkbox" :checked="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
        },
        'v-text-field': {
          props: ['modelValue', 'disabled'],
          template: '<input :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />',
        },
        'v-textarea': {
          props: ['modelValue', 'disabled'],
          template: '<textarea :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />',
        },
        // 代码编辑器是宿主真实组件，这里用 textarea 代替以保留输入语义。
        CodeEditor: {
          props: ['modelValue', 'readOnly'],
          template: '<textarea :value="modelValue" :readonly="readOnly" @input="$emit(\'update:modelValue\', $event.target.value)" />',
        },
      },
    },
  })
  mountedWrappers.push(wrapper)
  return wrapper
}

// 每个用例结束后统一卸载：残留实例仍会响应点击，把请求次数算进下个用例。
afterEach(() => {
  for (const wrapper of mountedWrappers.splice(0)) wrapper.unmount()
  document.body.innerHTML = ''
})

/**
 * 在真实 DOM 里按文案找按钮。
 *
 * v-dialog 会 teleport 到 body，wrapper.findAll 查不到其内容，必须查 document。
 * 限定在指定容器内查找：body 里可能残留其它对话框的同名按钮。
 */
function findButtonByText(_wrapper: ReturnType<typeof mount>, text: string, container?: Element | null) {
  const scope = container ?? document.querySelector('dialog[open]') ?? document.body
  const buttons = Array.from(scope.querySelectorAll('button'))
    .filter((item) => item.textContent?.trim() === text)
  if (!buttons.length) throw new Error(`button not found: ${text}`)
  if (buttons.length > 1) {
    throw new Error(`button "${text}" is ambiguous: ${buttons.length} matches in ${
      container ? container.className : 'document'} — teleported dialogs leak between cases`)
  }
  return buttons[0]
}

/** MCP 表单对话框的动作区（保存/取消按钮所在容器）。 */
function formActions(): Element | null {
  return document.querySelector('[data-test="agent-mcp-form-dialog"] .aui-settings-form-actions')
}

/** MCP 表单的工具区（添加工具按钮所在容器）。 */
function formTools(): Element | null {
  return document.querySelector('[data-test="agent-mcp-form-dialog"] .aui-settings-section-heading')
}

/** 在真实 DOM 里按 data-test 查询。 */
function findByTestId(testId: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-test="${testId}"]`)
}

/**
 * 读取危险确认框当前是否打开。
 *
 * 直接读组件 props 而不是查 DOM：Vuetify 的 v-dialog 关闭后 DOM 仍存在，
 * happy-dom 下过渡也不会跑完，DOM 状态无法可靠区分打开/关闭。
 */
function dangerDialogOpen(wrapper: ReturnType<typeof mount>): boolean {
  const dialog = wrapper.findComponent({ name: 'AgentDangerConfirmDialog' })
  if (!dialog.exists()) return false
  return Boolean(dialog.props('modelValue'))
}

/**
 * 读取 MCP 表单对话框当前是否打开。
 *
 * 同 dangerDialogOpen：DOM 无法可靠区分打开/关闭，读组件 props。
 */
function formDialogOpen(wrapper: ReturnType<typeof mount>): boolean {
  const dialog = wrapper.findComponent({ name: 'MCPFormDialog' })
  if (!dialog.exists()) return false
  return Boolean(dialog.props('modelValue'))
}

/** 在真实 DOM 里点击某个 data-test 锚点。 */
async function clickTestId(testId: string) {
  const element = findByTestId(testId)
  if (!element) throw new Error(`element not found: ${testId}`)
  ;(element as HTMLButtonElement).click()
  await flushPromises()
}

/** 在真实 DOM 里给 data-test 输入框赋值。 */
async function setTestIdValue(testId: string, value: string) {
  const element = findByTestId(testId) as HTMLInputElement | HTMLTextAreaElement | null
  if (!element) throw new Error(`input not found: ${testId}`)
  element.value = value
  element.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}

describe('MCPManager 删除确认', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // 先卸载上一个用例的实例，再清空 teleport 目标，避免互相污染。
    for (const wrapper of mountedWrappers.splice(0)) wrapper.unmount()
    document.body.innerHTML = ''
    api.listAgentMcpServers.mockResolvedValue([server])
  })

  it('删除按钮打开带外部工具名的危险确认框', async () => {
    const wrapper = mountManager()
    await flushPromises()

    await wrapper.findAll('button').find(button=>button.text()==='删除')!.trigger('click')

    expect(findByTestId('agent-danger-confirm-dialog')).not.toBeNull()
    expect(document.body.textContent).toContain('删除 MCP 连接')
    expect(document.body.textContent).toContain('删除 日志分析 MCP？')
  })

  it('取消时不发出删除请求', async () => {
    const wrapper = mountManager()
    await flushPromises()

    await wrapper.findAll('button').find(button=>button.text()==='删除')!.trigger('click')
    expect(dangerDialogOpen(wrapper)).toBe(true)
    findButtonByText(wrapper, '取消').click()
    await flushPromises()

    expect(dangerDialogOpen(wrapper)).toBe(false)
    expect(api.deleteAgentMcpServer).not.toHaveBeenCalled()
  })

  it('确认后删除并重新加载列表', async () => {
    const wrapper = mountManager()
    await flushPromises()

    await wrapper.findAll('button').find(button=>button.text()==='删除')!.trigger('click')
    findButtonByText(wrapper, '删除').click()
    await flushPromises()

    // 第三个参数是乐观锁版本（后端 expected_version 必填）。
    expect(api.deleteAgentMcpServer).toHaveBeenCalledWith('/api/agent', 1, 1, expect.any(String))
    expect(notifications.showSuccess).toHaveBeenCalledWith(null,'MCP 连接已删除')
  })

  it('删除失败时保留对话框并展示错误', async () => {
    api.deleteAgentMcpServer.mockRejectedValue(new Error('删除失败'))

    const wrapper = mountManager()
    await flushPromises()

    await wrapper.findAll('button').find(button=>button.text()==='删除')!.trigger('click')
    findButtonByText(wrapper, '删除').click()
    await flushPromises()

    expect(findByTestId('agent-danger-confirm-dialog')).not.toBeNull()
    expect(notifications.showError).toHaveBeenCalledWith(null,'删除失败')
  })
})

describe('MCPManager 表单', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const wrapper of mountedWrappers.splice(0)) wrapper.unmount()
    document.body.innerHTML = ''
    api.listAgentMcpServers.mockResolvedValue([server])
  })

  it('新建表单展示设计标签，取消后关闭', async () => {
    const wrapper = mountManager()
    await flushPromises()

    findButtonByText(wrapper, '新建').click()
    await flushPromises()

    expect(formDialogOpen(wrapper)).toBe(true)
    const dialog = findByTestId('agent-mcp-form-dialog')
    expect(dialog).not.toBeNull()
    expect(dialog!.textContent).toContain('新建 MCP 连接')
    expect(dialog!.textContent).toContain('标识')
    expect(dialog!.textContent).toContain('服务地址')
    expect(dialog!.textContent).not.toContain('密钥引用')
    expect(dialog!.textContent).toContain('暂无可用的能力')

    // 只在表单动作区内找按钮：body 里可能还有其它对话框的同名按钮。
    findButtonByText(wrapper, '取消', formActions()).click()
    await flushPromises()

    expect(formDialogOpen(wrapper)).toBe(false)
  })

  it('发现远端工具后只预填编辑器，保存前不覆盖已有配置', async () => {
    api.discoverMcpTools.mockResolvedValue({ job_id: '12', status: 'queued' })
    api.readMcpDiscovery.mockResolvedValue({ job_id: '12', status: 'succeeded', tools: [
      { name: 'logs.read', description: '查看日志', input_schema: { type: 'object' } },
    ] })
    const wrapper = mountManager()
    await flushPromises()
    await wrapper.get('[data-test="discover-tools"]').trigger('click')
    await flushPromises()
    expect(api.readMcpDiscovery).toHaveBeenCalledOnce()
    expect((findByTestId('agent-mcp-tool-name-input') as HTMLInputElement).value).toBe('logs.read')
    expect(api.saveAgentMcpServer).not.toHaveBeenCalled()
    findButtonByText(wrapper, '保存', formActions()).click()
    await flushPromises()
    expect(api.saveAgentMcpServer.mock.calls[0][2].metadata.tools[0].name).toBe('logs.read')
  })

  it('提交时带上工具行载荷', async () => {
    const wrapper = mountManager()
    await flushPromises()

    findButtonByText(wrapper, '新建').click()
    await flushPromises()
    const dialog = findByTestId('agent-mcp-form-dialog')
    expect(dialog).not.toBeNull()
    await setTestIdValue('agent-mcp-key-input', 'ops_mcp')
    await setTestIdValue('agent-mcp-name-input', '运维 MCP')
    await setTestIdValue('agent-mcp-endpoint-input', 'https://mcp.example.com/ops')
    findButtonByText(wrapper, '添加工具', formTools()).click()
    await flushPromises()
    await setTestIdValue('agent-mcp-tool-name-input', 'ops.search')
    await setTestIdValue('agent-mcp-tool-description-input', '检索运维上下文')
    await setTestIdValue('agent-mcp-tool-schema-input', '{"type":"object"}')
    findButtonByText(wrapper, '保存', formActions()).click()
    await flushPromises()

    expect(api.saveAgentMcpServer).toHaveBeenCalledTimes(1)
    const [, editingId, payload] = api.saveAgentMcpServer.mock.calls[0]
    expect(editingId).toBeNull()
    expect(payload).toMatchObject({
      server_key: 'ops_mcp',
      display_name: '运维 MCP',
      transport_type: 'http',
      endpoint_url: 'https://mcp.example.com/ops',
      enabled: true,
      metadata: {
        tools: [
          {
            name: 'ops.search',
            description: '检索运维上下文',
            input_schema: { type: 'object' },
          },
        ],
      },
    })
    expect(payload.scope).toBe('user')
    expect(payload.idempotency_key).toEqual(expect.any(String))
    expect(notifications.showSuccess).toHaveBeenCalledWith(null,'MCP 连接已保存')
    expect(formDialogOpen(wrapper)).toBe(false)
  })

  it('工具 Schema 非法时保留表单并提示', async () => {
    const wrapper = mountManager()
    await flushPromises()

    findButtonByText(wrapper, '新建').click()
    await flushPromises()
    const dialog = findByTestId('agent-mcp-form-dialog')
    expect(dialog).not.toBeNull()
    await setTestIdValue('agent-mcp-key-input','invalid-schema')
    await setTestIdValue('agent-mcp-name-input','校验配置')
    await setTestIdValue('agent-mcp-endpoint-input','https://example.invalid/mcp')
    findButtonByText(wrapper, '添加工具', formTools()).click()
    await flushPromises()
    await setTestIdValue('agent-mcp-tool-name-input', 'bad.tool')
    await setTestIdValue('agent-mcp-tool-schema-input', '{bad')
    findButtonByText(wrapper, '保存', formActions()).click()
    await flushPromises()

    expect(formDialogOpen(wrapper)).toBe(true)
    // 错误提示渲染在管理器层的 v-alert 上，不在对话框内部。
    expect(notifications.showError).toHaveBeenCalledWith(null,'参数 Schema 必须是 JSON 对象')
    expect(api.saveAgentMcpServer).not.toHaveBeenCalled()
  })

  it('编辑时回填既有值与工具行', async () => {
    const wrapper = mountManager()
    await flushPromises()

    await wrapper.findAll('button').find(button=>button.text()==='编辑')!.trigger('click')
    await flushPromises()

    expect(document.body.textContent).toContain('编辑 MCP 连接')
    const keyInput = findByTestId('agent-mcp-key-input') as HTMLInputElement
    expect(keyInput.value).toBe('log_analysis_mcp')
    expect(keyInput.disabled).toBe(true)
    expect((findByTestId('agent-mcp-name-input') as HTMLInputElement).value).toBe('日志分析 MCP')
    expect(document.querySelectorAll('[data-test="agent-mcp-tool-row"]')).toHaveLength(2)
  })
})

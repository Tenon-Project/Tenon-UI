/**
 * Skill 管理面板的交互行为：删除确认、表单校验、提交载荷、编辑回填。
 *
 * HTTP 细节由 `agentConfigApi.test.ts` 覆盖，这里 mock 掉 service 层。
 * Vuetify 组件全部 stub，断言落在可见文案与 data-test 锚点上。
 */
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createVuetify } from 'vuetify'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import SkillManager from './SkillManager.vue'
import zhCN from '@/i18n/locales/zh-CN.ts'

const api = vi.hoisted(() => ({
  listAgentSkills: vi.fn(),
  saveAgentSkill: vi.fn(),
  deleteAgentSkill: vi.fn(),
}))

vi.mock('../services/agentConfigApi.ts', () => api)

// 设置页重构后成功/失败反馈统一走全局 notify，不再渲染进面板 DOM。
const notify = vi.hoisted(() => ({
  showSuccess: vi.fn(),
  showError: vi.fn(),
  showWarning: vi.fn(),
  showInfo: vi.fn(),
}))

vi.mock('@/scripts/utils/message', () => ({ default: notify }))

// 工具网格选项来自 apiClient 的工具目录；mock 成固定两项供勾选断言。
const apiClient = vi.hoisted(() => ({
  createAgentApiClient: vi.fn(() => ({
    listTools: vi.fn(async () => ({
      list: [
        { name: 'node.status', description: '节点状态' },
        { name: 'audit.search', description: '审计检索' },
      ],
    })),
  })),
}))

vi.mock('@/views/agent/services/apiClient', () => apiClient)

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

const skill = {
  id: 1,
  skill_key: 'node_patrol_assistant',
  display_name: '节点巡检助手',
  description: '巡检节点状态',
  prompt_template: '巡检节点',
  allowed_tools: ['node.status'],
  enabled: true,
  metadata: {},
  scope: 'user',
}

const mountedWrappers: Array<ReturnType<typeof mount>> = []

function mountManager() {
  // 组件文案全部来自真实语言包：设置页重构后按钮与对话框文案均为 t() key，
  // 空语言包只会渲染 key 本身，导致按文案定位的断言失效。
  const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } })

  const wrapper = mount(SkillManager, {
    props: { apiBase: '/api/agent', canManageGlobal: true },
    attachTo: document.body,
    global: {
      plugins: [createVuetify(), i18n],
      stubs: {
        'v-alert': { template: '<div><slot /></div>' },
        // 透传 type：默认 submit 会让按钮同时触发 form.submit 与自身 click。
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

function findByTestId(testId: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-test="${testId}"]`)
}

/**
 * 在真实 DOM 里按文案找按钮，并要求唯一。
 *
 * v-dialog 会 teleport 到 body，wrapper.findAll 查不到其内容。
 */
function findButtonByText(text: string, container?: Element | null) {
  const scope = container ?? document.body
  const buttons = Array.from(scope.querySelectorAll('button'))
    .filter((item) => item.textContent?.trim() === text)
  if (!buttons.length) throw new Error(`button not found: ${text}`)
  if (buttons.length > 1) {
    throw new Error(`button "${text}" is ambiguous: ${buttons.length} matches`)
  }
  return buttons[0]
}

/** 危险确认框当前是否打开（读组件 props，DOM 无法可靠区分）。 */
function dangerDialogOpen(wrapper: ReturnType<typeof mount>): boolean {
  const dialog = wrapper.findComponent({ name: 'AgentDangerConfirmDialog' })
  if (!dialog.exists()) return false
  return Boolean(dialog.props('modelValue'))
}

/** Skill 表单当前是否打开。 */
function formDialogOpen(wrapper: ReturnType<typeof mount>): boolean {
  const dialog = wrapper.findComponent({ name: 'SkillFormDialog' })
  if (!dialog.exists()) return false
  return Boolean(dialog.props('modelValue'))
}

/** 表单动作区（保存/取消按钮所在容器）。 */
function formActions(): Element | null {
  return document.querySelector('.aui-settings-form-actions')
}

/** 在资源行的行内操作区按文案点按钮（编辑/删除按钮没有 title 属性）。 */
async function clickRowButton(wrapper: ReturnType<typeof mount>, text: string) {
  const row = wrapper.find('.aui-settings-resource-row')
  const button = row.findAll('button').find((item) => item.text() === text)
  if (!button) throw new Error(`row button not found: ${text}`)
  await button.trigger('click')
}

/** 在危险确认框内点确认按钮（body 中存在同文案的行内按钮，必须按容器收敛）。 */
async function confirmDanger() {
  const dialog = findByTestId('agent-danger-confirm-dialog')
  if (!dialog) throw new Error('danger dialog not open')
  const button = Array.from(dialog.querySelectorAll('button')).find(
    (item) => item.classList.contains('aui-settings-danger'),
  )
  if (!button) throw new Error('danger confirm button not found')
  button.click()
  await flushPromises()
}

/** 勾选表单工具网格里的一个工具（新版为复选框网格，不再是自由文本）。 */
async function toggleToolChoice(name: string) {
  const box = document.querySelector<HTMLInputElement>(`input[name="skill-tools"][value="${name}"]`)
  if (!box) throw new Error(`tool choice not found: ${name}`)
  box.checked = true
  box.dispatchEvent(new Event('change', { bubbles: true }))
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

describe('SkillManager 删除确认', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
    api.listAgentSkills.mockResolvedValue([skill])
  })

  it('删除按钮打开带 Skill 名的危险确认框', async () => {
    const wrapper = mountManager()
    await flushPromises()

    await clickRowButton(wrapper, '删除')

    expect(dangerDialogOpen(wrapper)).toBe(true)
    expect(document.body.textContent).toContain('删除 Skill')
    expect(document.body.textContent).toContain('删除 节点巡检助手？')
  })

  it('确认后删除并重新加载列表', async () => {
    const wrapper = mountManager()
    await flushPromises()

    await clickRowButton(wrapper, '删除')
    await confirmDanger()

    // 第三个参数是乐观锁版本（后端 expected_version 必填）。
    expect(api.deleteAgentSkill).toHaveBeenCalledWith('/api/agent', 1, 1, expect.any(String))
    expect(notify.showSuccess).toHaveBeenCalledWith(null, 'Skill 已删除')
  })

  it('删除失败时保留对话框并展示错误', async () => {
    api.deleteAgentSkill.mockRejectedValue(new Error('Skill 删除失败'))

    const wrapper = mountManager()
    await flushPromises()

    await clickRowButton(wrapper, '删除')
    await confirmDanger()

    expect(dangerDialogOpen(wrapper)).toBe(true)
    expect(notify.showError).toHaveBeenCalledWith(null, 'Skill 删除失败')
  })
})

describe('SkillManager 表单', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
    api.listAgentSkills.mockResolvedValue([skill])
  })

  it('新建表单展示设计标签，取消后关闭', async () => {
    const wrapper = mountManager()
    await flushPromises()

    findButtonByText('新建').click()
    await flushPromises()

    expect(formDialogOpen(wrapper)).toBe(true)
    const dialog = findByTestId('agent-skill-form-dialog')
    expect(dialog).not.toBeNull()
    expect(dialog!.textContent).toContain('新建 Skill')
    expect(dialog!.textContent).toContain('标识')
    expect(dialog!.textContent).toContain('提示词')
    expect(dialog!.textContent).toContain('允许工具')

    findButtonByText('取消', formActions()).click()
    await flushPromises()

    expect(formDialogOpen(wrapper)).toBe(false)
  })

  it('提交时带上 Skill 载荷', async () => {
    const wrapper = mountManager()
    await flushPromises()

    findButtonByText('新建').click()
    await flushPromises()
    await setTestIdValue('agent-skill-key-input', 'ops_writer')
    await setTestIdValue('agent-skill-name-input', '运维报告助手')
    await setTestIdValue('agent-skill-description-input', '生成运维报告')
    await setTestIdValue('agent-skill-prompt-input', '请汇总节点状态')
    await toggleToolChoice('node.status')
    await toggleToolChoice('audit.search')
    findButtonByText('保存', formActions()).click()
    await flushPromises()

    expect(api.saveAgentSkill).toHaveBeenCalledTimes(1)
    const [, editingId, payload] = api.saveAgentSkill.mock.calls[0]
    expect(editingId).toBeNull()
    expect(payload).toMatchObject({
      skill_key: 'ops_writer',
      display_name: '运维报告助手',
      description: '生成运维报告',
      prompt_template: '请汇总节点状态',
      allowed_tools: ['node.status', 'audit.search'],
      enabled: true,
    })
    expect(payload.scope).toBe('user')
    expect(payload.idempotency_key).toEqual(expect.any(String))
    // `metadata` 同样不在白名单内。
    expect(payload).not.toHaveProperty('metadata')
    expect(notify.showSuccess).toHaveBeenCalledWith(null, 'Skill 已保存')
    expect(formDialogOpen(wrapper)).toBe(false)
  })

  it('保存失败时保留表单并展示错误', async () => {
    api.saveAgentSkill.mockRejectedValue(new Error('保存失败'))

    const wrapper = mountManager()
    await flushPromises()

    findButtonByText('新建').click()
    await flushPromises()
    // 必填字段先填齐，避免原生校验拦截 submit 导致保存链路根本不执行。
    await setTestIdValue('agent-skill-key-input', 'ops_writer')
    await setTestIdValue('agent-skill-name-input', '运维报告助手')
    await setTestIdValue('agent-skill-prompt-input', '请汇总节点状态')
    findButtonByText('保存', formActions()).click()
    await flushPromises()

    expect(formDialogOpen(wrapper)).toBe(true)
    expect(notify.showError).toHaveBeenCalledWith(null, '保存失败')
  })

  it('编辑时标识字段禁用并回填', async () => {
    const wrapper = mountManager()
    await flushPromises()

    await clickRowButton(wrapper, '编辑')

    expect(document.body.textContent).toContain('编辑 Skill')
    const keyInput = findByTestId('agent-skill-key-input') as HTMLInputElement
    expect(keyInput.disabled).toBe(true)
    expect(keyInput.value).toBe('node_patrol_assistant')
  })
})

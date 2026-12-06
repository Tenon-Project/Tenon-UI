import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn(), showInfo: vi.fn() } }))
import AgentExtensionInstallDialog from '@/views/agent/components/AgentExtensionInstallDialog.vue'
const api = vi.hoisted(() => ({
  createAgentExtensionInstall: vi.fn(),
  listAgentExtensionInstalls: vi.fn(),
  cancelAgentExtensionInstall: vi.fn(),
}))
vi.mock('@/views/agent/services/agentConfigApi.ts', () => api)

beforeEach(() => {
  vi.resetAllMocks()
  i18n.global.locale.value = 'zh-CN'
  api.listAgentExtensionInstalls.mockResolvedValue([])
  api.createAgentExtensionInstall.mockResolvedValue({ id: '1', status: 'queued', payload: {} })
})

/** jsdom 未实现 showModal，补一个可记录调用次数的替身。 */
function stubDialog(wrapper: ReturnType<typeof mount>) {
  const element = wrapper.find('dialog').element as HTMLDialogElement & { __shown?: number }
  element.__shown = 0
  element.showModal = () => {
    element.__shown = (element.__shown || 0) + 1
  }
  element.close = () => {
    element.removeAttribute('open')
  }
}

it('提交安装任务的载荷只包含契约字段', async () => {
  const wrapper = mount(AgentExtensionInstallDialog, {
    props: { modelValue: true, apiBase: '/api/agent', kind: 'skill' },
    global: { plugins: [i18n] },
  })
  stubDialog(wrapper)
  await flushPromises()
  await wrapper.find('[name=install-source]').setValue('https://public.example.invalid/skill.json')
  await wrapper.find('[name=install-key]').setValue('deploy-runbook')
  await wrapper.find('[name=install-display-name]').setValue('部署手册')
  await wrapper.findAll('button').find((button) => button.text() === '安装')!.trigger('click')
  await flushPromises()
  expect(api.createAgentExtensionInstall).toHaveBeenCalledOnce()
  const payload = api.createAgentExtensionInstall.mock.calls[0]![1]
  expect(payload).toMatchObject({
    kind: 'skill',
    source_url: 'https://public.example.invalid/skill.json',
    key: 'deploy-runbook',
    display_name: '部署手册',
  })
  expect(typeof payload.idempotency_key).toBe('string')
  expect(payload.idempotency_key.length).toBeGreaterThan(0)
  wrapper.unmount()
})

it('空来源时浏览器级校验阻止提交', async () => {
  const wrapper = mount(AgentExtensionInstallDialog, {
    props: { modelValue: true, apiBase: '/api/agent', kind: 'skill' },
    global: { plugins: [i18n] },
  })
  stubDialog(wrapper)
  await flushPromises()
  await wrapper.findAll('button').find((button) => button.text() === '安装')!.trigger('click')
  await flushPromises()
  expect(api.createAgentExtensionInstall).not.toHaveBeenCalled()
  wrapper.unmount()
})

it('MCP 类型时标题取自 MCP 键且默认类型随属性切换', async () => {
  const skill = mount(AgentExtensionInstallDialog, {
    props: { modelValue: true, apiBase: '/api/agent', kind: 'skill' },
    global: { plugins: [i18n] },
  })
  stubDialog(skill)
  await flushPromises()
  const skillTitle = skill.find('dialog').attributes('aria-label')
  skill.unmount()

  const wrapper = mount(AgentExtensionInstallDialog, {
    props: { modelValue: true, apiBase: '/api/agent', kind: 'mcp' },
    global: { plugins: [i18n] },
  })
  stubDialog(wrapper)
  await flushPromises()
  expect(wrapper.find('dialog').attributes('aria-label')).toBe(i18n.global.t('agent.config.mcp.installTitle'))
  expect(wrapper.find('dialog').attributes('aria-label')).not.toBe(skillTitle)
  expect((wrapper.find('[name=install-kind]').element as HTMLSelectElement).value).toBe('mcp')
  wrapper.unmount()
})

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

it('empty or terminal load does not poll indefinitely', async () => {
  vi.useFakeTimers()
  try {
    const wrapper = mount(AgentExtensionInstallDialog, {
      props: { modelValue: true, apiBase: '/api/agent', kind: 'skill' }, global: { plugins: [i18n] },
    })
    stubDialog(wrapper)
    await flushPromises()
    await vi.advanceTimersByTimeAsync(16000)
    expect(api.listAgentExtensionInstalls).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  } finally { vi.useRealTimers() }
})

it('slow polling waits for response and stops when tasks reach terminal state', async () => {
  vi.useFakeTimers()
  try {
    const queued = { id: 'q', status: 'queued', payload: { key: 'queue', source_url: 'https://example.invalid' } }
    let finish!: (rows: unknown[]) => void
    api.listAgentExtensionInstalls.mockResolvedValueOnce([queued]).mockImplementationOnce(() => new Promise(resolve => { finish=resolve }))
    const wrapper = mount(AgentExtensionInstallDialog, {
      props: { modelValue: true, apiBase: '/api/agent', kind: 'skill' }, global: { plugins: [i18n] },
    })
    stubDialog(wrapper)
    await flushPromises()
    await vi.advanceTimersByTimeAsync(4000)
    expect(api.listAgentExtensionInstalls).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(20000)
    expect(api.listAgentExtensionInstalls).toHaveBeenCalledTimes(2)
    finish([{...queued,status:'succeeded'}])
    await flushPromises()
    await vi.advanceTimersByTimeAsync(20000)
    expect(api.listAgentExtensionInstalls).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  } finally { vi.useRealTimers() }
})

it('reopening invalidates an older request and never shows its result', async () => {
  let finishOld!: (rows: unknown[]) => void
  api.listAgentExtensionInstalls.mockImplementationOnce(() => new Promise(resolve => { finishOld=resolve }))
    .mockResolvedValue([])
  const wrapper = mount(AgentExtensionInstallDialog, {
    props: { modelValue: true, apiBase: '/api/agent', kind: 'skill' }, global: { plugins: [i18n] },
  })
  stubDialog(wrapper)
  await flushPromises()
  await wrapper.setProps({modelValue:false})
  const oldSignal = api.listAgentExtensionInstalls.mock.calls[0]?.[2] as AbortSignal | undefined
  expect(oldSignal?.aborted).toBe(true)
  await wrapper.setProps({modelValue:true})
  await flushPromises()
  finishOld([{id:'stale',status:'running',payload:{key:'STALE OLD ROW'}}])
  await flushPromises()
  expect(wrapper.text()).not.toContain('STALE OLD ROW')
  wrapper.unmount()
})

it('initially hidden and terminal dialogs do not make unnecessary requests on visibility changes', async () => {
  vi.useFakeTimers()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  try {
    const wrapper = mount(AgentExtensionInstallDialog, {
      props: { modelValue: true, apiBase: '/api/agent', kind: 'skill' }, global: { plugins: [i18n] },
    })
    stubDialog(wrapper)
    await flushPromises()
    expect(api.listAgentExtensionInstalls).not.toHaveBeenCalled()
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(api.listAgentExtensionInstalls).toHaveBeenCalledTimes(1)
    hidden.mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(16000)
    expect(api.listAgentExtensionInstalls).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  } finally {
    hidden.mockRestore()
    vi.useRealTimers()
  }
})

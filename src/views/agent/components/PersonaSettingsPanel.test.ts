import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import PersonaSettingsPanel from '@/views/agent/components/PersonaSettingsPanel.vue'
import { DEFAULT_AGENT_PREFERENCES, useAgentPreferences } from '@/views/agent/composables/useAgentPreferences'
import { getAgentUserPreferences, saveAgentUserPreferences } from '@/views/agent/services/agentConfigApi'

vi.mock('@/views/agent/services/agentConfigApi', () => ({
  getAgentUserPreferences: vi.fn(),
  saveAgentUserPreferences: vi.fn(),
}))
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn() } }))

const store = useAgentPreferences()

beforeEach(() => {
  vi.clearAllMocks()
  i18n.global.locale.value = 'zh-CN'
  store.state.value = 'idle'
  store.preferences.value = { ...DEFAULT_AGENT_PREFERENCES }
})

function mountPanel() {
  return mount(PersonaSettingsPanel, {
    props: { apiBase: '/api/agent' },
    global: { plugins: [i18n] },
  })
}

describe('Agent 个性化设置面板', () => {
  it('渲染全部下拉、自定义指令与悬浮开关，默认值正确回显', async () => {
    vi.mocked(getAgentUserPreferences).mockResolvedValue({ ...DEFAULT_AGENT_PREFERENCES })
    const wrapper = mountPanel()
    await flushPromises()

    for (const name of ['base_style', 'warmth', 'enthusiasm', 'emoji_usage', 'visual_answers', 'headers_lists']) {
      expect(wrapper.find(`[name=${name}]`).exists(), name).toBe(true)
    }
    expect(wrapper.find('[name=custom_instructions]').exists()).toBe(true)
    const dock = wrapper.get('[name=show_dock]')
    expect((dock.element as HTMLInputElement).checked).toBe(true)
    // 基础风格共 7 档，默认档；亲切程度共 3 档。
    expect(wrapper.get('[name=base_style]').findAll('option')).toHaveLength(7)
    expect(wrapper.get('[name=warmth]').findAll('option')).toHaveLength(3)
    expect((wrapper.get('[name=base_style]').element as HTMLSelectElement).value).toBe('default')
    // 默认值时保存按钮不可用（无变更）。
    expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeDefined()
    // 选中「专业可靠」后显示描述副行。
    await wrapper.get('[name=base_style]').setValue('professional')
    expect(wrapper.find('.persona-row-hint').text()).toContain('精雕细琢')
    wrapper.unmount()
  })

  it('修改后发出 dirty，保存发送全量载荷并重置基线', async () => {
    vi.mocked(getAgentUserPreferences).mockResolvedValue({ ...DEFAULT_AGENT_PREFERENCES })
    // API 签名是 (apiBase, payload)：透传必须取第二个参数，不能回传 apiBase。
    vi.mocked(saveAgentUserPreferences).mockImplementation(async (_apiBase, payload) => payload)
    const wrapper = mountPanel()
    await flushPromises()

    await wrapper.get('[name=base_style]').setValue('sarcastic')
    await wrapper.get('[name=warmth]').setValue('enhanced')
    await wrapper.get('[name=show_dock]').setValue(false)
    expect(wrapper.emitted('dirty')?.at(-1)).toEqual([true])

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(saveAgentUserPreferences).toHaveBeenCalledExactlyOnceWith('/api/agent', {
      base_style: 'sarcastic',
      warmth: 'enhanced',
      enthusiasm: 'default',
      emoji_usage: 'default',
      visual_answers: 'default',
      headers_lists: 'default',
      custom_instructions: '',
      show_dock: false,
    })
    // 保存成功后基线重置：dirty 复位，悬浮按钮共享状态同步。
    expect(wrapper.emitted('dirty')?.at(-1)).toEqual([false])
    expect(store.preferences.value.show_dock).toBe(false)
    expect(store.state.value).toBe('ready')
    wrapper.unmount()
  })

  it('保存失败保留输入并可重试，成功后提示已保存', async () => {
    vi.mocked(getAgentUserPreferences).mockResolvedValue({ ...DEFAULT_AGENT_PREFERENCES })
    vi.mocked(saveAgentUserPreferences)
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementation(async (_apiBase, payload) => payload)
    const wrapper = mountPanel()
    await flushPromises()

    await wrapper.get('[name=custom_instructions]').setValue('运维场景举例。')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('[role=alert]').exists()).toBe(true)
    expect((wrapper.get('[name=custom_instructions]').element as HTMLTextAreaElement).value).toBe('运维场景举例。')
    expect(wrapper.emitted('dirty')?.at(-1)).toEqual([true])

    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    expect(wrapper.emitted('dirty')?.at(-1)).toEqual([false])
    wrapper.unmount()
  })

  it('加载失败显示重试入口，重试成功后正常渲染', async () => {
    vi.mocked(getAgentUserPreferences)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ...DEFAULT_AGENT_PREFERENCES })
    const wrapper = mountPanel()
    await flushPromises()

    expect(wrapper.find('[role=alert]').exists()).toBe(true)
    expect(wrapper.find('[name=base_style]').exists()).toBe(false)

    await wrapper.findAll('button').find(button => button.text().includes('重试'))!.trigger('click')
    await flushPromises()

    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    expect(wrapper.find('[name=base_style]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('自定义指令字数计数随输入更新，超长被 maxlength 截断', async () => {
    vi.mocked(getAgentUserPreferences).mockResolvedValue({ ...DEFAULT_AGENT_PREFERENCES })
    const wrapper = mountPanel()
    await flushPromises()

    await wrapper.get('[name=custom_instructions]').setValue('运维'.repeat(1000))
    expect(wrapper.text()).toContain('2000 / 2000 字')
    expect((wrapper.get('[name=custom_instructions]').element as HTMLTextAreaElement).value).toHaveLength(2000)
    wrapper.unmount()
  })

  it('自定义指令按码点截断，不产生 lone surrogate', async () => {
    vi.mocked(getAgentUserPreferences).mockResolvedValue({ ...DEFAULT_AGENT_PREFERENCES })
    const wrapper = mountPanel()
    await flushPromises()

    // 2000 个 BMP 字符后接一个 4 字节 emoji：UTF-16 视角已超 2000，
    // 码点视角 2001——按码点截断后 emoji 被整体保留为最后一个字。
    const text = '运'.repeat(2000) + '🚀'
    await wrapper.get('[name=custom_instructions]').setValue(text)
    const value = (wrapper.get('[name=custom_instructions]').element as HTMLTextAreaElement).value
    expect(Array.from(value)).toHaveLength(2000)
    expect(value.endsWith('🚀')).toBe(false)
    // 不残留代理对后半截（lone surrogate）。
    expect(/[\uD800-\uDBFF]$/.test(value)).toBe(false)
    expect(wrapper.text()).toContain('2000 / 2000 字')
    wrapper.unmount()
  })

  it('剔除粘贴硬截产生的孤项代理对，即使码点数未超限', async () => {
    vi.mocked(getAgentUserPreferences).mockResolvedValue({ ...DEFAULT_AGENT_PREFERENCES })
    const wrapper = mountPanel()
    await flushPromises()

    // 1999 个完整字 + 1 个孤项高位代理对：码点数恰为 2000，不触发截断，
    // 但孤项必须被剔除——否则提交后 PostgreSQL 编码 500。
    const text = '运'.repeat(1999) + '\uD83D'
    await wrapper.get('[name=custom_instructions]').setValue(text)
    const value = (wrapper.get('[name=custom_instructions]').element as HTMLTextAreaElement).value
    expect(value).toBe('运'.repeat(1999))
    expect(wrapper.text()).toContain('1999 / 2000 字')
    wrapper.unmount()
  })

  it('后端已保存的偏好正确回显，不回到默认值', async () => {
    vi.mocked(getAgentUserPreferences).mockResolvedValue({
      ...DEFAULT_AGENT_PREFERENCES,
      base_style: 'efficient',
      visual_answers: 'reduced',
      headers_lists: 'concise',
      custom_instructions: '简短作答。',
      show_dock: false,
    })
    const wrapper = mountPanel()
    await flushPromises()

    expect((wrapper.get('[name=base_style]').element as HTMLSelectElement).value).toBe('efficient')
    expect((wrapper.get('[name=visual_answers]').element as HTMLSelectElement).value).toBe('reduced')
    expect((wrapper.get('[name=headers_lists]').element as HTMLSelectElement).value).toBe('concise')
    expect((wrapper.get('[name=custom_instructions]').element as HTMLTextAreaElement).value).toBe('简短作答。')
    expect((wrapper.get('[name=show_dock]').element as HTMLInputElement).checked).toBe(false)
    wrapper.unmount()
  })
})

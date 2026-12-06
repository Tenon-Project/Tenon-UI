import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  fetchPendingApprovals: vi.fn(),
  approveApproval: vi.fn(),
  rejectApproval: vi.fn(),
  fetchTwoFactorState: vi.fn(),
  fetchTwoFactorProviders: vi.fn(),
  showSuccess: vi.fn(),
  showApiError: vi.fn(),
}))

const i18nMock = vi.hoisted(() => {
  const translations: Record<string, string> = {
    'routes.approvalCenter': '审批中心',
    'approval.stats.pending': '待处理审批 {count} 项',
    'approval.actions.approve': '批准',
    'approval.actions.confirmApprove': '确认批准',
    'approval.actions.reject': '拒绝',
    'approval.actions.confirmReject': '确认拒绝',
    'approval.actions.cancel': '取消',
    'approval.feedback.approved': '审批已通过',
    'approval.feedback.rejected': '审批已拒绝',
    'approval.feedback.approveFailed': '二次验证失败，请重新输入验证码',
    'approval.permissionDenied': '缺少审批权限，仅审批人可访问本页。',
    'approval.empty.title': '暂无待处理审批',
    'approval.empty.text': '当前没有需要处理的审批请求。',
    'approval.expiresAt': '将于 {time} 过期',
    'approval.subjects.node_system_operation': '节点系统操作：{name}',
    'approval.subjects.node_maintenance_window': '节点维护窗口（{name}）',
    'approval.stepUp.title': '需要二次验证',
    'approval.stepUp.required': '需二次验证',
    'approval.stepUp.description': '该审批需要二次验证后方可通过。',
    'approval.stepUp.methodLabel': '验证方式',
    'approval.stepUp.codeLabel': '验证码',
    'approval.stepUp.trustLabel': '信任时长',
    'approval.stepUp.trustOptions.once': '仅本次',
    'approval.stepUp.trustOptions.fiveMinutes': '5 分钟',
    'approval.stepUp.trustOptions.oneHour': '1 小时',
    'approval.stepUp.unbound': '尚未绑定二次验证方式，绑定后可执行紧急批准。',
    'approval.stepUp.optionalUnboundWarning': '当前为个人所有者模式且未绑定二次验证，可直接确认通过；建议前往安全设置绑定 TOTP。',
    'approval.stepUp.trustActiveNotice': '当前处于二次验证信任窗有效期内，可直接确认批准。',
    'approval.stepUp.stateLoadFailed': '二次验证状态加载失败，请关闭后重试。',
    'common.actions.refresh': '刷新',
    'common.actions.cancel': '取消',
    'common.actions.retry': '重试',
    'common.feedback.operationFailed': '操作失败',
    'permission.deniedTitle': '无访问权限',
  }
  const t = (key: string, params?: Record<string, unknown>) => {
    const template = translations[key]
    if (!template) return key
    return Object.entries(params || {}).reduce(
      (text, [name, value]) => text.replace(`{${name}}`, String(value)),
      template,
    )
  }
  return {
    t,
    te: (key: string) => Object.prototype.hasOwnProperty.call(translations, key),
    locale: { value: 'zh-CN' },
  }
})

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => i18nMock,
  }
})

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: mocks.showSuccess,
    showApiError: mocks.showApiError,
  },
}))

vi.mock('@/shared/api/approvals', () => ({
  fetchPendingApprovals: mocks.fetchPendingApprovals,
  approveApproval: mocks.approveApproval,
  rejectApproval: mocks.rejectApproval,
  fetchTwoFactorState: mocks.fetchTwoFactorState,
  fetchTwoFactorProviders: mocks.fetchTwoFactorProviders,
}))

import ApprovalPage from './Approval.vue'

const pendingApproval = {
  uuid: '0b8d5f21-aaaa-4bbb-8ccc-000000000001',
  subject_type: 'node_system_operation',
  subject_id: 'reboot node-1',
  requester_id: 7,
  status: 'pending',
  reason: '节点将被重启',
  danger_level: 3,
  danger_level_name: '高',
  required_reviewers: 1,
  self_approval_allowed: false,
  requires_step_up: false,
  ai_risk_score: null,
  ai_explanation: '',
  ai_risk_categories: [],
  detection_source: 'rule',
  expires_at: '2026-11-15T00:00:00Z',
  created_at: '2026-11-14T00:00:00Z',
  resolved_at: null,
  resolved_by_id: null,
  resolution_note: '',
  execution_task_uuid: '',
  resumed_at: null,
  reviewers: [],
}

const stubs = {
  'v-container': { template: '<main><slot /></main>' },
  'v-btn': { props: ['loading', 'disabled'], emits: ['click'], template: '<button :disabled="disabled" @click="() => $emit(\'click\')"><slot /></button>' },
  'v-icon': { template: '<i />' },
  'v-alert': { template: '<div role="alert"><slot /></div>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-avatar': { template: '<span><slot /></span>' },
  'v-empty-state': { props: ['title'], template: '<div data-testid="empty-state">{{ title }}</div>' },
  'v-skeleton-loader': { template: '<div data-testid="skeleton" />' },
  'v-list': { template: '<ul><slot /></ul>' },
  'v-list-item': { props: ['to'], template: '<li role="listitem"><slot name="prepend" /><slot /><slot name="append" /></li>' },
  'v-list-item-title': { template: '<span class="title"><slot /></span>' },
  'v-list-item-subtitle': { template: '<span class="subtitle"><slot /></span>' },
  'v-divider': { template: '<hr />' },
  'v-card': { template: '<section><slot /></section>' },
  'v-card-title': { template: '<header><slot /></header>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<footer><slot /></footer>' },
  'v-navigation-drawer': { props: ['modelValue'], template: '<aside v-if="modelValue"><slot /></aside>' },
  'v-dialog': { props: ['modelValue'], template: '<div v-if="modelValue"><slot /></div>' },
  'v-text-field': { props: ['modelValue', 'rows', 'autoGrow', 'maxLength', 'persistentCounter'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
  // 根节点必须是单一元素：fragment 根会让 v-model / items / label 等非 prop
  // 属性无处继承，Vue 直接打 Extraneous non-props attributes 警告。
  'v-select': { props: ['modelValue', 'items', 'label', 'density', 'hideDetails'], template: '<select><slot /></select>' },
  'v-tooltip': { template: '<span><slot /></span>' },
}

async function mountPage() {
  const wrapper = mountApprovalPage()
  await flushPromises()
  return wrapper
}

function mountApprovalPage() {
  return mount(ApprovalPage, {
    global: {
      mocks: { $t: i18nMock.t },
      stubs,
    },
  })
}

function rowButtons(wrapper: ReturnType<typeof mountApprovalPage>) {
  const items = wrapper.findAll('li[role="listitem"]')
  return items.map((item) => ({
    title: item.find('.title').text(),
    approve: item.findAll('button').find((b) => b.text().includes('批准')),
    reject: item.findAll('button').find((b) => b.text().includes('拒绝')),
  }))
}

describe('ApprovalCenter (views/admin/Approval.vue)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.fetchPendingApprovals.mockResolvedValue([{ ...pendingApproval }])
    mocks.approveApproval.mockResolvedValue({ data: { status: 'approved', msg: '审批已通过' } })
    mocks.rejectApproval.mockResolvedValue({ data: { status: 'rejected', msg: '审批已拒绝' } })
    mocks.fetchTwoFactorState.mockResolvedValue({ enabled: true, bound: true, trust_remaining: 0 })
    mocks.fetchTwoFactorProviders.mockResolvedValue([{ id: 'totp', name: 'TOTP' }])
  })

  it('渲染待审批列表并保留列表/刷新/行操作结构', async () => {
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('待处理审批 1 项')
    const rows = rowButtons(wrapper)
    expect(rows).toHaveLength(1)
    expect(rows[0].title).toContain('高')
    expect(rows[0].approve?.exists()).toBe(true)
    expect(rows[0].reject?.exists()).toBe(true)
  })

  it('空数据展示空状态且不出现列表', async () => {
    mocks.fetchPendingApprovals.mockResolvedValue([])
    const wrapper = await mountPage()
    expect(wrapper.find('[data-testid="empty-state"]').exists()).toBe(true)
    expect(wrapper.findAll('li[role="listitem"]')).toHaveLength(0)
  })

  it('403 展示无权限状态而非错误重试', async () => {
    mocks.fetchPendingApprovals.mockRejectedValue({ response: { status: 403 } })
    const wrapper = await mountPage()
    expect(wrapper.find('[data-testid="empty-state"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('审批中心')
    expect(wrapper.text()).not.toContain('操作失败')
  })

  it('列表请求失败展示统一错误文案并提供重试按钮', async () => {
    mocks.fetchPendingApprovals.mockRejectedValue(new Error('boom'))
    const wrapper = await mountPage()
    expect(wrapper.find('[role="alert"]').text()).toContain('操作失败')
    const retry = wrapper.findAll('button').find((b) => b.text().includes('重试'))
    expect(retry?.exists()).toBe(true)
    await retry!.trigger('click')
    await flushPromises()
    expect(mocks.fetchPendingApprovals).toHaveBeenCalledTimes(2)
  })

  it('批准：直发 approve API，成功后提示并刷新列表', async () => {
    const wrapper = await mountPage()
    const rows = rowButtons(wrapper)
    await rows[0].approve!.trigger('click')
    await flushPromises()
    // 无 step-up 时直接提交
    expect(mocks.approveApproval).toHaveBeenCalledTimes(1)
    expect(mocks.approveApproval.mock.calls[0][0]).toBe(pendingApproval.uuid)
    expect(mocks.showSuccess).toHaveBeenCalledWith(null, '审批已通过')
    expect(mocks.fetchPendingApprovals).toHaveBeenCalledTimes(2)
  })

  it('拒绝：打开二次确认弹窗，确认后调 reject API 成功后刷新', async () => {
    const wrapper = await mountPage()
    const rows = rowButtons(wrapper)
    await rows[0].reject!.trigger('click')
    await flushPromises()
    const confirm = wrapper.findAll('button').find((b) => b.text().includes('确认拒绝'))
    expect(confirm?.exists()).toBe(true)
    await confirm!.trigger('click')
    await flushPromises()
    expect(mocks.rejectApproval).toHaveBeenCalledTimes(1)
    expect(mocks.rejectApproval.mock.calls[0][0]).toBe(pendingApproval.uuid)
    expect(mocks.showSuccess).toHaveBeenCalledWith(null, '审批已拒绝')
  })

  it('step-up 请求：批准时先弹二次验证，未绑定 2FA 时禁用确认', async () => {
    const stepUpItem = { ...pendingApproval, uuid: '0b8d5f21-aaaa-4bbb-8ccc-000000000002', requires_step_up: true }
    mocks.fetchPendingApprovals.mockResolvedValue([stepUpItem])
    mocks.fetchTwoFactorState.mockResolvedValue({ enabled: false, bound: false, trust_remaining: 0 })
    const wrapper = await mountPage()
    const rows = rowButtons(wrapper)
    await rows[0].approve!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('尚未绑定二次验证方式')
    const confirm = wrapper.findAll('button').find((b) => b.text().includes('确认批准'))
    expect(confirm?.attributes('disabled')).toBeDefined()
    expect(mocks.approveApproval).not.toHaveBeenCalled()
  })

  it('step-up 请求：绑定 2FA 时填码确认后携带验证码提交', async () => {
    const stepUpItem = { ...pendingApproval, uuid: '0b8d5f21-aaaa-4bbb-8ccc-000000000003', requires_step_up: true }
    mocks.fetchPendingApprovals.mockResolvedValue([stepUpItem])
    const wrapper = await mountPage()
    const rows = rowButtons(wrapper)
    await rows[0].approve!.trigger('click')
    await flushPromises()
    const input = wrapper.find('input')
    await input.setValue('123456')
    const confirm = wrapper.findAll('button').find((b) => b.text().includes('确认批准'))
    await confirm!.trigger('click')
    await flushPromises()
    expect(mocks.approveApproval).toHaveBeenCalledTimes(1)
    const payload = mocks.approveApproval.mock.calls[0][1] as Record<string, unknown>
    expect(payload.two_factor_code).toBe('123456')
    expect(payload.two_factor_method).toBe('totp')
    expect(mocks.showSuccess).toHaveBeenCalledWith(null, '审批已通过')
  })

  it('重复点击（acting 期间）不重复提交', async () => {
    let release = (value: { data: unknown; msg: string }) => { void value }
    mocks.approveApproval.mockImplementation(
      () => new Promise((resolve) => { release = (value) => { resolve(value) } }),
    )
    const wrapper = await mountPage()
    const rows = rowButtons(wrapper)
    void rows[0].approve!.trigger('click')
    await rows[0].approve!.trigger('click')
    expect(mocks.approveApproval).toHaveBeenCalledTimes(1)
    release({ data: { status: 'approved' }, msg: 'ok' })
    await flushPromises()
  })

  it('旧响应不覆盖新响应（请求序列保护）', async () => {
    let firstRelease = (value: { uuid: string; status: string; subject_id: string }) => void value
    // 第二次加载（点击刷新触发）固定返回 new-op；首次加载挂起由 firstRelease 控制
    mocks.fetchPendingApprovals.mockResolvedValue([{ ...pendingApproval, uuid: 'new-request', subject_id: 'new-op' }])
    mocks.fetchPendingApprovals.mockImplementationOnce(
      () => new Promise((resolve) => { firstRelease = (value) => { resolve([value]) } }),
    )
    const wrapper = await mountPage()
    // 首请求发出但未返回：触发刷新使其成为旧序列（seq=1），期间页面尚无数据
    const refresh = wrapper.findAll('button').find((b) => b.text().includes('刷新'))
    void refresh!.trigger('click')
    await flushPromises()
    expect(mocks.fetchPendingApprovals).toHaveBeenCalledTimes(2)
    // 新响应（seq=2）先落地
    const freshTitle = wrapper.findAll('li[role="listitem"] .title').map((n) => n.text())
    expect(freshTitle.join(' ')).toContain('节点系统操作：new-op')
    // 旧响应（seq=1）迟到，不得覆盖
    firstRelease({ ...pendingApproval, uuid: 'old-request', subject_id: 'old-op' })
    await flushPromises()
    const staleTitles = wrapper.findAll('li[role="listitem"] .title').map((n) => n.text())
    expect(staleTitles.join(' ')).not.toContain('节点系统操作：old-op')
    expect(staleTitles).toEqual(freshTitle)
  })

  it('带点号的操作类型正确映射中文标题', async () => {
    mocks.fetchPendingApprovals.mockResolvedValue([
      {
        ...pendingApproval,
        uuid: '0b8d5f21-aaaa-4bbb-8ccc-000000000003',
        subject_type: 'node.maintenance_window',
        subject_id: 'node-42',
      },
    ])
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('节点维护窗口（node-42）')
  })

  it('solo_owner 模式未绑定 2FA 时提示警告并允许直接确认通过', async () => {
    const soloStepUpItem = {
      ...pendingApproval,
      uuid: '0b8d5f21-aaaa-4bbb-8ccc-000000000004',
      requires_step_up: true,
      operating_mode: 'solo_owner' as const,
      step_up_allows_unbound: true,
    }
    mocks.fetchPendingApprovals.mockResolvedValue([soloStepUpItem])
    mocks.fetchTwoFactorState.mockResolvedValue({ enabled: false, bound: false, trust_remaining: 0 })
    const wrapper = await mountPage()
    await rowButtons(wrapper)[0].approve!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('个人所有者模式且未绑定二次验证')
    const confirm = wrapper.findAll('button').find((b) => b.text().includes('确认批准'))
    expect(confirm?.attributes('disabled')).toBeUndefined()
    await confirm!.trigger('click')
    await flushPromises()
    expect(mocks.approveApproval).toHaveBeenCalledWith(soloStepUpItem.uuid, {
      note: '',
      two_factor_code: '',
      two_factor_method: 'totp',
      trust_seconds: 0,
    })
    expect(mocks.showSuccess).toHaveBeenCalledWith(null, '审批已通过')
  })

  it('2FA 信任窗有效时无需重复输入验证码即可确认批准', async () => {
    const trustedItem = {
      ...pendingApproval,
      uuid: '0b8d5f21-aaaa-4bbb-8ccc-000000000005',
      requires_step_up: true,
    }
    mocks.fetchPendingApprovals.mockResolvedValue([trustedItem])
    mocks.fetchTwoFactorState.mockResolvedValue({ enabled: true, bound: true, trust_remaining: 1800 })
    const wrapper = await mountPage()
    await rowButtons(wrapper)[0].approve!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('信任窗有效期内')
    const confirm = wrapper.findAll('button').find((b) => b.text().includes('确认批准'))
    expect(confirm?.attributes('disabled')).toBeUndefined()
    await confirm!.trigger('click')
    await flushPromises()
    expect(mocks.approveApproval).toHaveBeenCalledWith(trustedItem.uuid, {
      note: '',
      two_factor_code: '',
      two_factor_method: 'totp',
      trust_seconds: 0,
    })
  })
})

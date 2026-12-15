import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { GuardRequestItem } from '@/shared/api/guard'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'
import GuardApprovalDetail from '../surfaces/GuardApprovalDetail.vue'
import GuardCompactRow from '../surfaces/GuardCompactRow.vue'

const mocks = vi.hoisted(() => ({
  guardActInfo: vi.fn(),
  guardActConfirm: vi.fn(),
  routerBack: vi.fn(),
  routeParams: { ticket: 'ticket-1' },
}))

vi.mock('@/shared/api/guard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api/guard')>()
  return {
    ...actual,
    guardActInfo: (...args: Parameters<typeof actual.guardActInfo>) => mocks.guardActInfo(...args),
    guardActConfirm: (...args: Parameters<typeof actual.guardActConfirm>) => mocks.guardActConfirm(...args),
  }
})

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRoute: () => ({ params: mocks.routeParams }),
    useRouter: () => ({ back: mocks.routerBack }),
  }
})

import GuardOfflineConfirm from '@/views/guard/GuardOfflineConfirm.vue'

function makeRequest(overrides: Partial<GuardRequestItem> = {}): GuardRequestItem {
  return {
    id: 'req-1',
    kind_id: 'cluster.playbook.run',
    requester_user_id: 1,
    scope_kind: 'group',
    scope_id: '42',
    risk: 3,
    revision: 2,
    payload_hash: 'hash-1',
    status: 'pending',
    current_stage: 0,
    summary: '执行滚动发布 Playbook',
    created_at: '2026-12-13T08:00:00Z',
    updated_at: '2026-12-13T08:00:00Z',
    decided_at: null,
    stages: [
      {
        index: 0,
        status: 'active',
        quorum: 'any',
        required: 1,
        sources: [{ kind: 'role', value: 'admin' }],
        votes: [
          {
            user_id: 9,
            user_name: '审批管理员',
            decision: 'approve',
            note: '核对无误',
            created_at: '2026-12-13T08:05:00Z',
          },
        ],
        assignments: [],
        candidates: [9, 10],
      },
    ],
    payload: {
      target_group_id: 42,
      shell: 'ansible-playbook deploy.yml',
    },
    ...overrides,
  }
}

describe('GuardApprovalDetail', () => {
  it('renders v2 preview blocks on one screen alongside status, revision and stage timeline', () => {
    const request = makeRequest({
      preview: {
        version: 2,
        headline: { action: 'run', object_kind: 'node', count: 3, object_label: 'prod-web' },
        blocks: [
          {
            type: 'targets',
            kind: 'node',
            total: 3,
            items: [
              { id: 'n1', label: 'web-1', status: 'online' },
              { id: 'n2', label: 'web-2', status: 'online' },
            ],
          },
          { type: 'code', language: 'bash', code: 'systemctl reload nginx' },
          {
            type: 'impact',
            reversible: false,
            factors: [{ label_key: 'guard.impact.playbook_run', risk: 3 }],
          },
        ],
      },
    })

    const wrapper = mount(GuardApprovalDetail, {
      props: { request },
      global: {
        plugins: [createVuetify(), createAgentCoreI18n('zh-CN')],
      },
    })

    expect(wrapper.find('[data-test="guard-card-shell"]').classes()).toContain('gc-shell--detail')
    expect(wrapper.find('[data-test="guard-card-shell"]').classes()).toContain('gc-shell--borderless')
    expect(wrapper.find('[data-test="guard-title"]').text()).toContain('prod-web')
    expect(wrapper.find('[data-test="block-targets"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="block-code"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="block-impact"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="approval-detail-fallback"]').exists()).toBe(false)

    expect(wrapper.find('[data-test="approval-status-chip"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="approval-revision-chip"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="approval-scope-chip"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="guard-progress-status"]').text()).toContain('待审批')
    expect(wrapper.find('[data-test="guard-progress-stages"]').text()).toBe('1 / 1')
    expect(wrapper.find('.guard-progress__bar .v-progress-linear__content').exists()).toBe(false)
    expect(wrapper.findAll('[data-test="approval-stage"]')).toHaveLength(1)
    expect(wrapper.find('[data-test="approval-stages-timeline"]').text()).toContain('2 位候选人')
    expect(wrapper.find('[data-test="approval-stage-vote"]').text()).toContain('审批管理员')
    expect(wrapper.find('[data-test="approval-stage-vote"]').text()).not.toContain('核对无误')
  })

  it('hides quota, candidates, and duplicate approve decision text on passed stages', () => {
    const request = makeRequest({
      stages: [
        {
          index: 0,
          status: 'passed',
          quorum: 'n',
          required: 1,
          sources: [{ kind: 'role', value: 'admin' }],
          votes: [
            {
              user_id: 9,
              user_name: '李敏',
              decision: 'approve',
              note: '已核查',
              created_at: '2026-12-13T08:05:00Z',
            },
          ],
          assignments: [],
          candidates: [9, 10],
        },
      ],
    })
    const wrapper = mount(GuardApprovalDetail, {
      props: { request },
      global: {
        plugins: [createVuetify(), createAgentCoreI18n('zh-CN')],
      },
    })
    const stageText = wrapper.find('[data-test="approval-stage"]').text()
    expect(stageText).toContain('已通过')
    expect(stageText).toContain('李敏')
    expect(stageText).not.toContain('1 / 1 通过')
    expect(stageText).not.toContain('2 位候选人')
    expect(stageText).not.toContain('已核查')
    expect(wrapper.find('.gc-approval-timeline__vote-decision').exists()).toBe(false)
  })

  it('falls back gracefully to GuardResourcePanel when preview blocks are absent', () => {
    const request = makeRequest({
      preview: null,
      payload: {
        target_group_id: 7,
        shell: 'echo fallback-check',
      },
    })

    const wrapper = mount(GuardApprovalDetail, {
      props: { request },
      global: {
        plugins: [createVuetify(), createAgentCoreI18n('zh-CN')],
      },
    })

    expect(wrapper.find('[data-test="guard-card-shell"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="approval-detail-fallback"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="approval-detail-fallback"]').text()).toContain('echo fallback-check')
  })
})

describe('GuardCompactRow', () => {
  it('renders risk dot, scenario icon, title, kind + risk text, and navigates with request query', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div />' } },
        { path: '/guard', name: 'guardCenter', component: { template: '<div />' } },
      ],
    })
    await router.push('/')
    await router.isReady()

    const item = makeRequest({
      id: 'req-42',
      kind_id: 'node.storage.operate',
      risk: 4,
      preview: {
        version: 2,
        headline: { action: 'format', object_kind: 'node', object_label: 'db-node-01' },
        blocks: [],
      },
    })

    const wrapper = mount(GuardCompactRow, {
      props: { item },
      global: {
        plugins: [createVuetify(), createAgentCoreI18n('zh-CN'), router],
      },
    })

    expect(wrapper.find('[data-test="compact-risk-dot"]').classes()).toContain('gc-compact-row__dot--risk-4')
    expect(wrapper.find('[data-test="compact-icon"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="compact-title"]').text()).toContain('db-node-01')
    expect(wrapper.find('[data-test="compact-meta"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="compact-risk-text"]').exists()).toBe(false)

    await wrapper.find('[data-test="guard-compact-row"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('guardCenter')
    expect(router.currentRoute.value.query).toEqual({ request: 'req-42' })
    expect(wrapper.emitted('select')).toBeTruthy()
  })
})

describe('GuardOfflineConfirm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.routeParams.ticket = 'ticket-1'
  })

  it('renders GuardCardShell and ConfirmZone with copyable phrase instead of raw JSON', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    mocks.guardActInfo.mockResolvedValue({
      id: 'act-1',
      kind_id: 'cluster.drift.remediate',
      summary: '修复生产集群漂移',
      risk: 2,
      strength: 'type_phrase',
      step_up_required: false,
      confirmation_phrase: 'REMEDIATE-PROD',
      payload_hash: 'hash-act-1',
      preview: {
        version: 2,
        headline: { action: 'remediate', object_kind: 'node', count: 2, object_label: 'prod-cluster' },
        blocks: [
          {
            type: 'targets',
            kind: 'node',
            total: 2,
            items: [{ id: 'n1', label: 'prod-1', status: 'online' }],
          },
          { type: 'diff', before: 'replicas: 1', after: 'replicas: 3' },
        ],
      },
    })
    mocks.guardActConfirm.mockResolvedValue({
      guard_id: 'act-1',
      kind_id: 'cluster.drift.remediate',
      payload_hash: 'hash-act-1',
      revision: 1,
      actor_user_id: 1,
      issued_at: '2026-12-13T09:00:00Z',
      expires_at: null,
      token: 'receipt-1',
    })

    const wrapper = mount(GuardOfflineConfirm, {
      global: {
        plugins: [createVuetify(), createAgentCoreI18n('zh-CN')],
      },
    })

    await flushPromises()

    expect(wrapper.find('[data-test="guard-card-shell"]').exists()).toBe(true)
    expect(wrapper.find('.preview-block').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('"type": "diff"')
    expect(wrapper.find('[data-test="block-diff"]').exists()).toBe(true)

    // Advance from content step to confirm step (risk 2 -> no reading gate lock)
    await wrapper.find('[data-test="wizard-next-btn"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="confirm-zone"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="confirm-phrase-value"]').text()).toBe('REMEDIATE-PROD')
    await wrapper.find('[data-test="copy-confirm-phrase"]').trigger('click')
    expect(writeText).toHaveBeenCalledWith('REMEDIATE-PROD')

    await wrapper.find('[data-test="confirm-phrase-input"] input').setValue('REMEDIATE-PROD')
    await wrapper.find('[data-test="guard-confirm-btn"]').trigger('click')
    await flushPromises()

    expect(mocks.guardActConfirm).toHaveBeenCalledWith('ticket-1', {
      phrase: 'REMEDIATE-PROD',
      step_up_code: undefined,
      step_up_method: undefined,
    })
    expect(wrapper.find('[data-test="offline-done"]').exists()).toBe(true)
  })

  it('supports Enter submission and clear prompt when step-up and phrase are not required', async () => {
    mocks.guardActInfo.mockResolvedValue({
      id: 'act-2',
      kind_id: 'node.maintenance.enter',
      summary: '节点进入维护模式',
      risk: 1,
      strength: 'click',
      step_up_required: false,
      payload_hash: 'hash-act-2',
      preview: {
        version: 2,
        headline: { action: 'enter', object_kind: 'node', object_label: 'worker-01' },
        blocks: [
          { type: 'key_values', items: [['task_strategy', 'drain']] },
        ],
      },
    })
    mocks.guardActConfirm.mockResolvedValue({
      guard_id: 'act-2',
      kind_id: 'node.maintenance.enter',
      payload_hash: 'hash-act-2',
      revision: 1,
      actor_user_id: 1,
      issued_at: '2026-12-13T09:00:00Z',
      expires_at: null,
      token: 'receipt-2',
    })

    const wrapper = mount(GuardOfflineConfirm, {
      global: {
        plugins: [createVuetify(), createAgentCoreI18n('zh-CN')],
      },
    })
    await flushPromises()

    expect(wrapper.find('[data-test="confirm-click-hint"]').exists()).toBe(false)
    await wrapper.find('[data-test="guard-card-shell"]').trigger('keydown.enter')
    await flushPromises()

    expect(mocks.guardActConfirm).toHaveBeenCalledWith('ticket-1', {
      phrase: undefined,
      step_up_code: undefined,
      step_up_method: undefined,
    })
    expect(wrapper.find('[data-test="offline-done"]').exists()).toBe(true)
  })

  it('hides phrase input on step_up without confirm_phrase and runs cooldown countdown before done', async () => {
    vi.useFakeTimers()
    try {
      mocks.guardActInfo.mockResolvedValue({
        id: 'act-3',
        kind_id: 'cluster.command.execute',
        summary: '高风险集群命令',
        risk: 3,
        strength: 'step_up',
        step_up_required: true,
        cooldown_seconds: 2,
        payload_hash: 'hash-act-3',
        preview: {
          version: 2,
          headline: { action: 'execute', object_kind: 'node', count: 2, object_label: 'prod-web' },
          blocks: [
            { type: 'code', language: 'bash', code: 'systemctl reload nginx' },
          ],
        },
      })
      mocks.guardActConfirm.mockResolvedValue({
        guard_id: 'act-3',
        kind_id: 'cluster.command.execute',
        payload_hash: 'hash-act-3',
        revision: 1,
        actor_user_id: 1,
        issued_at: '2026-12-13T09:00:00Z',
        expires_at: null,
        token: 'receipt-3',
      })

      const wrapper = mount(GuardOfflineConfirm, {
        global: {
          plugins: [createVuetify(), createAgentCoreI18n('zh-CN')],
        },
      })
      await flushPromises()

      // Risk 3 -> advance from content step to confirm step
      await wrapper.find('[data-test="wizard-next-btn"]').trigger('click')
      await flushPromises()

      // step_up without confirm_phrase must NOT render confirm phrase box/input
      expect(wrapper.find('[data-test="confirm-phrase-box"]').exists()).toBe(false)
      expect(wrapper.find('[data-test="confirm-phrase-input"]').exists()).toBe(false)
      expect(wrapper.find('[data-test="confirm-step-up-box"]').exists()).toBe(true)

      await wrapper.find('[data-test="step-up-code-input"] input').setValue('123456')
      await wrapper.find('[data-test="guard-confirm-btn"]').trigger('click')
      await flushPromises()

      expect(mocks.guardActConfirm).toHaveBeenCalledWith('ticket-1', {
        phrase: undefined,
        step_up_code: '123456',
        step_up_method: 'totp',
      })
      expect(wrapper.find('[data-test="offline-done"]').exists()).toBe(false)
      expect(wrapper.find('[data-test="cooldown-alert"]').text()).toContain('2')
      expect(wrapper.find('[data-test="guard-confirm-btn"]').attributes('disabled')).toBeDefined()

      await vi.advanceTimersByTimeAsync(1000)
      expect(wrapper.find('[data-test="cooldown-alert"]').text()).toContain('1')
      expect(wrapper.find('[data-test="offline-done"]').exists()).toBe(false)

      await vi.advanceTimersByTimeAsync(1000)
      expect(wrapper.find('[data-test="offline-done"]').exists()).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('clears cooldown timer on unmount', async () => {
    vi.useFakeTimers()
    try {
      const clearSpy = vi.spyOn(window, 'clearInterval')
      mocks.guardActInfo.mockResolvedValue({
        id: 'act-4',
        kind_id: 'node.maintenance.enter',
        summary: '进入维护模式',
        risk: 1,
        strength: 'click',
        step_up_required: false,
        cooldown_seconds: 5,
        payload_hash: 'hash-act-4',
        preview: { version: 2, blocks: [] },
      })
      mocks.guardActConfirm.mockResolvedValue({
        guard_id: 'act-4',
        kind_id: 'node.maintenance.enter',
        payload_hash: 'hash-act-4',
        revision: 1,
        actor_user_id: 1,
        issued_at: '2026-12-13T09:00:00Z',
        expires_at: null,
        token: 'receipt-4',
      })

      const wrapper = mount(GuardOfflineConfirm, {
        global: {
          plugins: [createVuetify(), createAgentCoreI18n('zh-CN')],
        },
      })
      await flushPromises()

      await wrapper.find('[data-test="guard-confirm-btn"]').trigger('click')
      await flushPromises()
      expect(wrapper.find('[data-test="cooldown-alert"]').text()).toContain('5')

      wrapper.unmount()
      expect(clearSpy).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

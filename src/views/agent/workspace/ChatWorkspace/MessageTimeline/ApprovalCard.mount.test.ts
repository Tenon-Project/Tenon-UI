import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ApprovalCard from './ApprovalCard.vue'
import type { ApprovalRequestEvent } from '../../../types/events'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

function createEvent(patch: Partial<ApprovalRequestEvent> = {}): ApprovalRequestEvent {
  return {
    kind: 'approval_request',
    eventId: 'approval-event',
    sessionId: 'session-1',
    timestamp: new Date().toISOString(),
    approvalId: 'approval-1',
    toolCallId: 'call-1',
    toolName: 'exec_shell',
    args: { command: 'systemctl restart nginx' },
    riskLevel: 'system',
    display: {
      title: '需要确认的工具调用',
      target: '节点 sdsds',
      detail: 'systemctl restart nginx',
    },
    warning: '此操作会在节点上执行命令，请确认范围',
    needsOtp: true,
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    ...patch,
  }
}

function mountCard(props: Record<string, unknown> = {}) {
  return mount(ApprovalCard, {
    props: {
      event: createEvent(),
      twoFactorState: {
        preferred_method: 'totp',
        methods: [
          {
            id: 'totp',
            name: '身份验证器',
            default_verifier_style: 'totp.code.inline',
            verifier_styles: [
              {
                id: 'totp.code.inline',
                style: 'code_input',
                component: 'builtin:two-factor-code',
                scopes: ['operation'],
                input: {
                  length: 6,
                },
              },
            ],
          },
        ],
      },
      verifyTwoFactorCode: vi.fn(async () => undefined),
      ...props,
    },
    global: {
      plugins: [createAgentCoreI18n()],
      stubs: {
        'v-alert': { template: '<div class="v-alert"><slot /></div>' },
        'v-btn': {
          props: ['disabled', 'loading'],
          emits: ['click'],
          template: '<button type="button" :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
        },
        'v-icon': { template: '<i />' },
        'v-select': {
          props: ['modelValue', 'items'],
          emits: ['update:modelValue'],
          template: '<select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="item in items" :key="item.id" :value="item.id">{{ item.name }}</option></select>',
        },
        'v-tooltip': { template: '<div><slot name="activator" :props="{}" /><slot /></div>' },
        TwoFactorVerifier: {
          props: ['modelValue', 'method', 'loading', 'error', 'errorMessage'],
          emits: ['update:modelValue', 'complete', 'submit'],
          template: `
            <div data-test="embedded-two-factor">
              <input
                data-test="two-factor-code"
                :value="modelValue"
                :disabled="loading"
                @input="$emit('update:modelValue', $event.target.value)"
                @keydown.enter.prevent="$emit('submit')"
              >
              <span v-if="errorMessage">{{ errorMessage }}</span>
            </div>`,
        },
      },
    },
  })
}

describe('Agent Core ApprovalCard', () => {
  it('renders the system approval card without inline OTP input', () => {
    const wrapper = mountCard()

    expect(wrapper.text()).toContain('需要确认的工具调用')
    expect(wrapper.text()).toContain('系统级')
    expect(wrapper.text()).toContain('exec_shell')
    expect(wrapper.text()).toContain('节点 sdsds')
    expect(wrapper.text()).toContain('systemctl restart nginx')
    expect(wrapper.text()).toContain('需要二次验证')
    expect(wrapper.text()).not.toContain('2FA Core')
    expect(wrapper.find('[data-test="embedded-two-factor"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="risk-meter"]').exists()).toBe(true)
  })

  it('passes the code to the server instead of pre-verifying it', async () => {
    // 验证码交给服务端校验（`handle_confirm` 按"信任窗 → OTP 实核"判定）。
    // 前端预验后传布尔值会让伪造的 WS 帧放行系统级操作，因此这里断言
    // **没有**调用前端校验接口，且验证码原样随事件带出。
    const verifyTwoFactorCode = vi.fn(async () => undefined)
    const wrapper = mountCard({ verifyTwoFactorCode })

    await wrapper.find('[data-test="two-factor-code"]').setValue('654321')
    await wrapper.findAll('button').find((button) => button.text().includes('允许一次'))?.trigger('click')
    await flushPromises()

    expect(verifyTwoFactorCode).not.toHaveBeenCalled()
    expect(wrapper.emitted('approve')?.[0][0]).toMatchObject({
      event: expect.objectContaining({ approvalId: 'approval-1' }),
      otpCode: '654321',
    })
  })

  it('keeps system risk always-allow dropdown disabled', async () => {
    const verifyTwoFactorCode = vi.fn(async () => undefined)
    const wrapper = mountCard({ verifyTwoFactorCode })
    const allowAlways = wrapper.find('[data-test="allow-always-btn"]')

    expect(allowAlways.attributes('disabled')).toBeDefined()
    await allowAlways.trigger('click')

    expect(wrapper.find('[data-test="allow-always-menu"]').exists()).toBe(false)
    expect(wrapper.emitted('allow-session')).toBeUndefined()
    expect(verifyTwoFactorCode).not.toHaveBeenCalled()
  })

  it('opens always-allow menu for non-high-risk operations and hides forever from non-admins', async () => {
    const wrapper = mountCard({
      event: createEvent({ riskLevel: 'write', needsOtp: false }),
      allowForever: false,
    })

    await wrapper.find('[data-test="allow-always-btn"]').trigger('click')
    expect(wrapper.find('[data-test="allow-always-menu"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="grant-option-session"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="grant-option-until"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="grant-option-forever"]').exists()).toBe(false)

    await wrapper.find('[data-test="grant-option-until"]').trigger('click')
    expect(wrapper.emitted('allow-session')?.[0][0]).toMatchObject({
      grantLifetime: 'until',
      remember: true,
    })
  })

  it('shows forever option for superuser/admin and forwards grantLifetime', async () => {
    const wrapper = mountCard({
      event: createEvent({ riskLevel: 'write', needsOtp: false }),
      allowForever: true,
    })

    await wrapper.find('[data-test="allow-always-btn"]').trigger('click')
    const foreverBtn = wrapper.find('[data-test="grant-option-forever"]')
    expect(foreverBtn.exists()).toBe(true)

    await foreverBtn.trigger('click')
    expect(wrapper.emitted('allow-session')?.[0][0]).toMatchObject({
      grantLifetime: 'forever',
      remember: true,
    })
  })

  it('does not approve when the code is missing', async () => {
    // 本地只做"有没有填"的检查：缺码时给出就地提示，不发出事件。
    const verifyTwoFactorCode = vi.fn(async () => undefined)
    const wrapper = mountCard({ verifyTwoFactorCode })

    await wrapper.findAll('button').find((button) => button.text().includes('允许一次'))?.trigger('click')
    await flushPromises()

    expect(wrapper.emitted('approve')).toBeUndefined()
    expect(wrapper.text()).toContain('请先完成二次验证')
  })

  it('emits rejection without requiring 2FA', async () => {
    const verifyTwoFactorCode = vi.fn(async () => undefined)
    const wrapper = mountCard({ verifyTwoFactorCode })

    await wrapper.findAll('button').find((button) => button.text().includes('拒绝'))?.trigger('click')

    expect(wrapper.emitted('reject')?.[0][0]).toMatchObject({ approvalId: 'approval-1' })
    expect(verifyTwoFactorCode).not.toHaveBeenCalled()
  })

  it('hides redacted tool args and localizes visible arg labels', async () => {
    const wrapper = mountCard({
      event: createEvent({
        needsOtp: false,
        args: {
          command: 'curl https://example.com',
          api_key: '***REDACTED***',
          password: '••••',
        },
      }),
    })

    await wrapper.find('[data-test="tool-args-toggle"]').trigger('click')
    const rows = wrapper.findAll('[data-test="tool-arg-row"]')
    expect(rows).toHaveLength(1)
    expect(rows[0].text()).toContain('执行命令')
    expect(rows[0].text()).toContain('curl https://example.com')
    expect(wrapper.find('[data-test="tool-arg-redacted"]').exists()).toBe(false)
  })
})

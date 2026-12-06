import { mount, flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import PowerActionApprovalToolCard from './PowerActionApprovalToolCard.vue'
import SystemOperationToolCard from './SystemOperationToolCard.vue'

const baseTool = {
  title: '重启节点',
  name: 'reboot_node',
  key: 'reboot_node',
  icon: 'mdi-power',
  status: 'waiting_approval',
  statusLabel: '等待确认',
  tone: 'system',
  riskLevel: 'system',
  args: {
    node_uuid: 'sdsds',
  },
  resultRecord: {
    ip: '192.168.1.20',
  },
  metadata: {
    expires_in_seconds: 299,
  },
}

const twoFactorState = {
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
}

function mountCard(props: Record<string, unknown> = {}) {
  return mount(PowerActionApprovalToolCard, {
    props: {
      tool: baseTool,
      twoFactorState,
      ...props,
    },
    global: {
      stubs: {
        VIcon: {
          props: ['icon'],
          template: '<i :data-icon="icon" />',
        },
        VSelect: {
          props: ['modelValue', 'items'],
          emits: ['update:modelValue'],
          template: '<select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="item in items" :key="item.id" :value="item.id">{{ item.name }}</option></select>',
        },
        TwoFactorVerifier: {
          props: ['modelValue', 'method', 'loading', 'error', 'errorMessage'],
          emits: ['update:modelValue', 'complete', 'submit'],
          methods: {
            handleInput(event: Event) {
              const value = (event.target as HTMLInputElement).value
              this.$emit('update:modelValue', value)
              if (value.length >= 6) this.$emit('complete', value)
            },
          },
          template: `
            <div data-test="embedded-two-factor">
              <input
                data-test="two-factor-code"
                :value="modelValue"
                :disabled="loading"
                @input="handleInput"
                @keydown.enter.prevent="$emit('submit')"
              >
              <span v-if="errorMessage">{{ errorMessage }}</span>
            </div>`,
        },
        ToolCardShell: {
          props: ['title', 'name', 'icon', 'status', 'statusLabel', 'tone', 'riskLevel'],
          template: `
            <article data-test="tool-card-shell">
              <header>
                <strong>{{ title }}</strong>
                <code>{{ name }}</code>
                <span>{{ riskLevel }}</span>
                <span>{{ statusLabel }}</span>
              </header>
              <slot />
              <footer><slot name="footer" /></footer>
            </article>`,
        },
      },
    },
  })
}

describe('Agent Ops PowerActionApprovalToolCard', () => {
  it('forwards approval events from the power panel to the dynamic tool renderer', async () => {
    const wrapper = mount(SystemOperationToolCard, {
      props: {
        tool: {
          ...baseTool,
          name: 'system_operation_module',
          key: 'system_operation_module',
          args: { operation_id: 'reboot_node', arguments: baseTool.args },
        },
      },
      global: {
        stubs: {
          PowerActionApprovalToolCard: {
            emits: ['action'],
            template: '<button data-test="approve" @click="$emit(\'action\', { type: \'approve\', data: { otpCode: \'654321\' } })" />',
          },
        },
      },
    })

    await wrapper.get('[data-test="approve"]').trigger('click')
    expect(wrapper.emitted('action')?.[0]?.[0]).toEqual({
      type: 'approve',
      data: { otpCode: '654321' },
    })
  })

  it('uses embedded two-factor verification instead of rendering local OTP inputs', () => {
    const wrapper = mountCard()

    expect(wrapper.find('[data-test="agent-ops-power-approval-card"]').exists()).toBe(true)
    expect(wrapper.find('.agent-reboot-card__otp').exists()).toBe(false)
    expect(wrapper.find('[data-test="embedded-two-factor"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('安全确认')
    expect(wrapper.text()).toContain('完成账号身份确认后继续执行此操作')
    expect(wrapper.text()).not.toContain('2FA Core')
  })

  it('verifies the embedded code before approving', async () => {
    const verifyTwoFactorCode = vi.fn(async () => undefined)
    const wrapper = mountCard({ verifyTwoFactorCode })

    await wrapper.find('[data-test="two-factor-code"]').setValue('654321')
    expect(verifyTwoFactorCode).not.toHaveBeenCalled()
    await wrapper.find('button.agent-reboot-card__approve').trigger('click')
    await flushPromises()

    expect(verifyTwoFactorCode).toHaveBeenCalledWith('654321', 'totp')
    expect(wrapper.emitted('action')?.[0]?.[0]).toMatchObject({
      type: 'approve',
      label: '验证并执行',
      data: {
        otpCode: '654321',
        twoFactorMethod: 'totp',
      },
    })
  })

  it('does not approve when embedded verification fails and shows an error', async () => {
    const verifyTwoFactorCode = vi.fn(async () => {
      throw new Error('invalid')
    })
    const wrapper = mountCard({ verifyTwoFactorCode })

    await wrapper.find('[data-test="two-factor-code"]').setValue('000000')
    await wrapper.find('button.agent-reboot-card__approve').trigger('click')
    await flushPromises()

    expect(verifyTwoFactorCode).toHaveBeenCalledWith('000000', 'totp')
    expect(wrapper.emitted('action')).toBeUndefined()
    expect(wrapper.text()).toContain('验证未通过，请重新输入')
  })

  it('rejects without verifying two-factor code', async () => {
    const verifyTwoFactorCode = vi.fn(async () => undefined)
    const wrapper = mountCard({ verifyTwoFactorCode })

    await wrapper.find('button.agent-reboot-card__cancel').trigger('click')

    expect(verifyTwoFactorCode).not.toHaveBeenCalled()
    expect(wrapper.emitted('action')?.[0]?.[0]).toMatchObject({
      type: 'reject',
      label: '取消',
    })
  })

  it('renders sent state without approval controls', () => {
    const wrapper = mountCard({
      tool: {
        ...baseTool,
        title: '重启命令已发送',
        status: 'completed',
        statusLabel: '已发送',
      },
    })

    expect(wrapper.text()).toContain('重启命令已发送')
    expect(wrapper.text()).not.toContain('验证并执行')
    expect(wrapper.findAll('button')).toHaveLength(0)
  })
})

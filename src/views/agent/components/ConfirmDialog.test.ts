import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ConfirmDialog from './ConfirmDialog.vue'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

function mountDialog(verifyTwoFactor = vi.fn(async () => '123456')) {
  const i18n = createAgentCoreI18n()

  return mount(ConfirmDialog, {
    props: {
      confirmation: {
        id: 'approval-1',
        call_id: 'call-1',
        tool_name: 'reboot_node',
        arguments: {
          node_uuid: 'node-001',
          force: false,
        },
        risk_level: 'system',
        require_otp: true,
      },
      verifyTwoFactor,
    },
    global: {
      plugins: [i18n],
      stubs: {
        'v-alert': { template: '<div><slot /></div>' },
        'v-avatar': { template: '<span><slot /></span>' },
        'v-btn': { template: '<button type="button" @click="$emit(\'click\')"><slot /></button>' },
        'v-card': { template: '<section><slot /></section>' },
        'v-card-actions': { template: '<footer><slot /></footer>' },
        'v-card-item': { template: '<header><slot name="prepend" /><slot /></header>' },
        'v-card-subtitle': { template: '<p><slot /></p>' },
        'v-card-text': { template: '<div><slot /></div>' },
        'v-card-title': { template: '<h1><slot /></h1>' },
        'v-chip': { template: '<span><slot /></span>' },
        'v-dialog': { template: '<div><slot /></div>' },
        'v-divider': { template: '<hr />' },
        'v-icon': { template: '<i />' },
        'v-spacer': { template: '<span />' },
      },
    },
  })
}

describe('Agent Core ConfirmDialog', () => {
  it('renders the system approval content from the design state', () => {
    const wrapper = mountDialog()

    expect(wrapper.text()).toContain('操作确认')
    expect(wrapper.text()).toContain('reboot_node')
    expect(wrapper.text()).toContain('高危操作')
    expect(wrapper.text()).toContain('"node_uuid": "node-001"')
    expect(wrapper.text()).toContain('风险等级: system')
    expect(wrapper.text()).toContain('批准前需要完成二次验证')
  })

  it('uses the external 2FA verifier before approving', async () => {
    const verifyTwoFactor = vi.fn(async () => '654321')
    const wrapper = mountDialog(verifyTwoFactor)

    await wrapper.findAll('button')[1].trigger('click')
    await flushPromises()

    expect(verifyTwoFactor).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('approve')?.[0]).toEqual([{ otp: '654321' }])
  })

  it('does not approve when external 2FA verification is not completed', async () => {
    const verifyTwoFactor = vi.fn(async () => {
      throw new Error('cancelled')
    })
    const wrapper = mountDialog(verifyTwoFactor)

    await wrapper.findAll('button')[1].trigger('click')
    await flushPromises()

    expect(wrapper.emitted('approve')).toBeUndefined()
    expect(wrapper.text()).toContain('二次验证未完成，请重试')
  })

  it('emits rejection without changing the legacy event contract', async () => {
    const wrapper = mountDialog()

    await wrapper.findAll('button')[0].trigger('click')

    expect(wrapper.emitted('reject')?.[0]).toEqual([])
  })
})

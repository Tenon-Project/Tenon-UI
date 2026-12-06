import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import SingleMode from './single_mode.vue'

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key,
    }),
  }
})

vi.mock('@/scripts/utils/validate', () => ({
  default: {
    validateSubnetMask: vi.fn(() => true),
    validateIpAddress: vi.fn(() => true),
    validate_MAC: vi.fn(() => true),
  },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showError: vi.fn(),
  },
}))

vi.mock('@/shared/api/node_manager', () => ({
  default: {
    add_node: vi.fn(),
  },
}))

vi.mock('@/shared/api/node_install', () => ({
  startNodeInstallApi: vi.fn(),
}))

const stubs = {
  InputTag: { template: '<div data-testid="input-tag-stub" />' },
  SelectNodeGroup: { template: '<div data-testid="select-node-group-stub" />' },
  SelectAuthRestrictionsMethod: { template: '<div data-testid="select-auth-method-stub" />' },
  'v-alert': { template: '<div><slot /></div>' },
  'v-col': { template: '<div><slot /></div>' },
  'v-divider': { template: '<hr />' },
  'v-icon': { template: '<i />' },
  'v-progress-linear': { template: '<div />' },
  'v-row': { template: '<div><slot /></div>' },
  'v-select': { template: '<div />' },
  'v-switch': { template: '<div />' },
  'v-text-field': { template: '<input />' },
  'v-textarea': { template: '<textarea />' },
}

describe('single node create mode', () => {
  it('reads auto-install task id from the current response payload only', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/dialogs/node/create/single_mode.vue'), 'utf8')

    expect(source).toContain('installRes.data?.task_id')
    expect(source).not.toContain('installRes.data?.data?.task_id')
  })

  it('shows remote auto-install as a continuous form without nested cards', async () => {
    const wrapper = mount(SingleMode, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    ;(wrapper.vm as any).autoInstall = true
    await nextTick()

    expect(wrapper.find('[data-testid="single-node-install-shell"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="single-node-install-ssh-group"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="single-node-install-security-group"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="single-node-install-advanced-group"]').exists()).toBe(true)
    expect(wrapper.find('.single-node-install__group').exists()).toBe(false)
  })
})

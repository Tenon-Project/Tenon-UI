import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import StepWelcome from './StepWelcome.vue'

const stubs = {
  VCard: { template: '<section><slot /></section>' },
  VCardText: { template: '<main><slot /></main>' },
  VAlert: { template: '<div><slot /></div>' },
  VTable: { template: '<table><slot /></table>' },
  VChip: { template: '<span><slot name="prepend" /><slot /></span>' },
  VIcon: { props: ['icon'], template: '<i :data-icon="icon"><slot /></i>' },
  VProgressCircular: { template: '<span data-test="pending" />' },
  VSwitch: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input type="checkbox" :checked="modelValue" @change="$emit(`update:modelValue`, $event.target.checked)" />',
  },
  VBtn: {
    props: ['loading'],
    emits: ['click'],
    template: '<button :disabled="loading" @click="$emit(`click`)"><slot /></button>',
  },
}

const installData = {
  database: { type: 'sqlite' },
  redis: { host: 'localhost' },
  s3: { endpoint: 'localhost:9000' },
  tdengine: { url: 'http://localhost:6041' },
}

function mountStep(props: Record<string, unknown> = {}) {
  return mount(StepWelcome, {
    props: {
      installData,
      active: false,
      checkEnv: vi.fn(async () => ({ data: [] })),
      ...props,
    },
    global: {
      mocks: {
        $t: (key: string) => {
          const messages: Record<string, string> = {
            'common.actions.refresh': '刷新',
            'common.fields.status': '状态',
            'install.connection.autoRefresh': '每 3 秒自动刷新',
            'install.connection.component': '组件',
            'install.connection.components.database': '数据库',
            'install.connection.components.redis': 'Redis',
            'install.connection.components.s3': 'S3 存储',
            'install.connection.components.tdengine': 'TDengine',
            'install.connection.details': '详情',
            'install.connection.pending': '连接测试尚未完成，请稍后重试',
            'install.connection.requestFailed': '连接测试请求失败',
            'install.connection.title': '连接测试',
            'install.connection.waiting': '等待检测...',
          }
          return messages[key] || key
        },
      },
      stubs,
    },
  })
}

describe('StepWelcome', () => {
  it('renders the pending connection rows by default', () => {
    const wrapper = mountStep()

    expect(wrapper.text()).toContain('数据库')
    expect(wrapper.text()).toContain('Redis')
    expect(wrapper.findAll('.conn-item [data-test="pending"]')).toHaveLength(4)
  })

  it('uses injected check API and updates statuses', async () => {
    const checkEnv = vi.fn(async () => ({
      data: [
        { name: '数据库', status: 'ok', detail: '连接正常' },
        { name: 'Redis', status: 'ok', detail: '连接正常' },
        { name: 'S3存储', status: 'ok', detail: '连接正常' },
        { name: 'TDengine', status: 'ok', detail: '连接正常' },
      ],
    }))
    const wrapper = mountStep({ checkEnv })

    await wrapper.vm.check()
    await flushPromises()

    expect(checkEnv).toHaveBeenCalledWith({
      database: installData.database,
      redis: installData.redis,
      s3: installData.s3,
      tdengine: installData.tdengine,
    })
    expect(wrapper.text()).toContain('连接正常')
  })

  it('validates only after every connection has completed successfully', async () => {
    const wrapper = mountStep({
      checkEnv: vi.fn(async () => ({
        data: [
          { name: '数据库', status: 'ok', detail: '连接正常' },
          { name: 'Redis', status: 'fail', detail: '连接失败' },
          { name: 'S3存储', status: 'ok', detail: '连接正常' },
          { name: 'TDengine', status: 'ok', detail: '连接正常' },
        ],
      })),
    })

    const result = await wrapper.vm.validate()

    expect(result.valid).toBe(false)
    expect(result.error).toContain('Redis：连接失败')
  })

  it('marks all rows failed when the connection request fails', async () => {
    const wrapper = mountStep({
      checkEnv: vi.fn(async () => {
        throw new Error('network')
      }),
    })

    const result = await wrapper.vm.validate()

    expect(result.valid).toBe(false)
    expect(wrapper.vm.items.every((item: any) => item.status === 'fail')).toBe(true)
  })

  it('emits edit-config with failed section key when clicking fix button', async () => {
    const wrapper = mountStep({
      checkEnv: vi.fn(async () => ({
        data: [
          { name: '数据库', status: 'ok', detail: '连接正常' },
          { name: 'Redis', status: 'ok', detail: '连接正常' },
          { name: 'S3存储', status: 'ok', detail: '连接正常' },
          { name: 'TDengine', status: 'fail', detail: 'Authentication failure' },
        ],
      })),
    })

    await wrapper.vm.check()
    await flushPromises()

    await wrapper.find('[data-test="install-connection-fix-tdengine"]').trigger('click')
    expect(wrapper.emitted('edit-config')).toEqual([['tdengine']])
  })
})

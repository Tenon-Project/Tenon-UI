import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import StepComplete from './StepComplete.vue'

const stubs = {
  VCard: { template: '<section><slot /></section>' },
  VCardText: { template: '<main><slot /></main>' },
  VProgressCircular: { template: '<span data-test="loading-spinner" />' },
  VIcon: { props: ['icon'], template: '<i :data-icon="icon" />' },
  VAlert: { template: '<aside><slot /></aside>' },
  VChipGroup: { template: '<div><slot /></div>' },
  VChip: { template: '<span><slot /></span>' },
  VBtn: {
    emits: ['click'],
    template: '<button @click="$emit(`click`)"><slot /></button>',
  },
}

const installData = {
  database: { name: 'tenon' },
  redis: { host: 'localhost' },
  s3: { endpoint: 'localhost:9000' },
  tdengine: { url: 'http://localhost:6041' },
  admin: { username: 'admin' },
  basic: { website_name: 'Tenon' },
  security: { password_level: 2 },
}

function mountStep(props: Record<string, unknown> = {}) {
  return mount(StepComplete, {
    props: {
      installData,
      completeInstaller: vi.fn(async () => ({ status: 1 })),
      loginNavigator: vi.fn(),
      ...props,
    },
    global: {
      mocks: {
        $t: (key: string, params?: Record<string, string>) => {
          const messages: Record<string, string> = {
            'common.actions.cancel': '取消',
            'install.complete.adminAccount': '管理员账户：',
            'install.complete.confirmUseDb': '我确认使用此数据库',
            'install.complete.dbConflictText': `数据库 ${params?.name || ''} 已包含以下表：`,
            'install.complete.dbConflictTip': '使用此数据库可能导致数据冲突。',
            'install.complete.dbConflictTitle': '数据库已有内容',
            'install.complete.enterSystem': '进入系统',
            'install.complete.failedTitle': '安装失败',
            'install.complete.initializing': '正在初始化系统...',
            'install.complete.loginTip': '请使用您设置的密码登录系统。',
            'install.complete.missingConfig': '安装配置不完整',
            'install.complete.requestFailed': '安装请求失败',
            'install.complete.retry': '重试',
            'install.complete.successText': '系统已成功初始化。',
            'install.complete.successTitle': '安装完成',
          }
          return messages[key] || key
        },
      },
      stubs,
    },
  })
}

describe('StepComplete', () => {
  it('completes installation on mount and keeps validate semantics', async () => {
    const completeInstaller = vi.fn(async () => ({ status: 1 }))
    const wrapper = mountStep({ completeInstaller })
    await flushPromises()

    expect(completeInstaller).toHaveBeenCalledWith({
      ...installData,
      confirm_use_existing_db: false,
    })
    expect(wrapper.vm.completed).toBe(true)
    expect(wrapper.vm.adminUsername).toBe('admin')
    expect(wrapper.vm.validate()).toEqual({ valid: true })
  })

  it('does not call installer when required install data is missing', async () => {
    const completeInstaller = vi.fn()
    const wrapper = mountStep({
      installData: { database: { name: 'tenon' } },
      completeInstaller,
    })
    await flushPromises()

    expect(completeInstaller).not.toHaveBeenCalled()
    expect(wrapper.vm.error).toBe('安装配置不完整')
    expect(wrapper.vm.validate()).toEqual({ valid: false })
  })

  it('handles database conflict and resubmits after confirmation', async () => {
    const completeInstaller = vi
      .fn()
      .mockRejectedValueOnce({
        response: {
          status: 409,
          data: {
            code: 'DB_HAS_CONTENT',
            data: { tables: ['auth_user', 'settings'] },
          },
        },
      })
      .mockResolvedValueOnce({ status: 1 })

    const wrapper = mountStep({ completeInstaller })
    await flushPromises()

    expect(wrapper.vm.dbConflict).toBe(true)
    expect(wrapper.vm.dbConflictTables).toEqual(['auth_user', 'settings'])

    await wrapper.vm.confirmUseDb()
    await flushPromises()

    expect(completeInstaller).toHaveBeenLastCalledWith({
      ...installData,
      confirm_use_existing_db: true,
    })
    expect(wrapper.vm.completed).toBe(true)
  })

  it('uses the injected login navigator from the success action', async () => {
    const loginNavigator = vi.fn()
    const wrapper = mountStep({ loginNavigator })
    await flushPromises()

    wrapper.vm.enterSystem()

    expect(loginNavigator).toHaveBeenCalledWith('/login')
  })
})

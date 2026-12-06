import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import StepInfrastructure from './StepInfrastructure.vue'

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiSuccess: vi.fn(),
    showRequestError: vi.fn(),
  },
}))

vi.mock('@/scripts/utils/apiError', () => ({
  showRequestError: vi.fn(),
}))

const stubs = {
  VCard: { template: '<section><slot /></section>' },
  VCardText: { template: '<main><slot /></main>' },
  VForm: { template: '<form><slot /></form>' },
  VDivider: { template: '<hr />' },
  VIcon: { template: '<i />' },
  VChip: { template: '<span><slot /></span>' },
  VSelect: {
    props: ['modelValue', 'items'],
    emits: ['update:modelValue'],
    template: `
      <select :value="modelValue" @change="$emit('update:modelValue', $event.target.value)">
        <option v-for="item in items" :key="item.value" :value="item.value">{{ item.label }}</option>
      </select>`,
  },
  VTextField: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input :value="modelValue || ``" @input="$emit(`update:modelValue`, $event.target.value)" />',
  },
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

function mountStep(props: Record<string, unknown> = {}) {
  return mount(StepInfrastructure, {
    props: {
      initialDataLoader: vi.fn(async () => ({ data: {} })),
      ...props,
    },
    global: {
      mocks: {
        $t: (key: string) => {
          const messages: Record<string, string> = {
            'common.validation.required': '必填',
            'common.validation.checkInput': '请检查输入',
            'install.infrastructure.databaseType': '数据库类型',
            'install.infrastructure.sqliteRecommended': 'SQLite（开发环境推荐）',
            'install.infrastructure.postgresqlRecommended': 'PostgreSQL（生产环境推荐）',
            'install.infrastructure.validation.dbName': '数据库名错误',
            'install.infrastructure.validation.email': '邮箱错误',
            'install.infrastructure.validation.emailTestRequired': '请填写测试收件邮箱',
            'install.infrastructure.validation.port': '端口错误',
            'install.infrastructure.validation.tablePrefix': '表前缀错误',
          }
          return messages[key] || key
        },
      },
      stubs,
    },
  })
}

describe('StepInfrastructure', () => {
  it('loads initial infrastructure data without changing the existing data shape', async () => {
    const initialDataLoader = vi.fn(async () => ({
      data: {
        database: { type: 'sqlite', prefix: 'sm_' },
        redis: { host: 'redis.internal', port: 6380, password: '' },
        s3: {
          endpoint: 's3.internal:9001',
          public_endpoint: 'files.example.com',
          access_key: 'access',
          secret_key: 'secret',
          bucket: 'artifacts',
          secure: true,
          public_secure: true,
        },
        tdengine: {
          url: 'http://tdengine.internal:6041',
          user: 'root',
          password: 'taosdata',
          database: 'tenon',
        },
      },
    }))

    const wrapper = mountStep({ initialDataLoader })
    await flushPromises()

    expect(initialDataLoader).toHaveBeenCalled()
    expect(wrapper.vm.database.prefix).toBe('sm_')
    expect(wrapper.vm.redis.host).toBe('redis.internal')
    expect(wrapper.vm.s3.host).toBe('s3.internal')
    expect(wrapper.vm.s3.port).toBe(9001)
    expect(wrapper.vm.tdengine.url).toBe('http://tdengine.internal:6041')
  })

  it('renders dedicated cards for all infrastructure sections', async () => {
    const wrapper = mountStep()
    await flushPromises()

    expect(wrapper.findAll('.infra-card')).toHaveLength(5)
  })

  it('allows local fallback mode when S3 and TDengine are not enabled', async () => {
    const wrapper = mountStep()
    await flushPromises()

    wrapper.vm.validateForm = vi.fn(async () => true)
    const result = await wrapper.vm.validate() as any

    expect(result.valid).toBe(true)
    expect(result.data.s3).toBeNull()
    expect(result.data.tdengine).toBeNull()
  })

  it('returns the same validate payload used by the install flow', async () => {
    const wrapper = mountStep()
    await flushPromises()

    wrapper.vm.validateForm = vi.fn(async () => true)
    Object.assign(wrapper.vm.s3, {
      host: 'localhost',
      port: 9000,
      access_key: 'access',
      secret_key: 'secret',
      bucket: 'file-distribution',
      public_endpoint: '',
    })
    Object.assign(wrapper.vm.tdengine, {
      url: 'http://localhost:6041',
      user: 'root',
      password: 'taosdata',
      database: 'tenon',
    })

    const result = await wrapper.vm.validate() as any

    expect(result.valid).toBe(true)
    expect(result.data.database).toEqual({ type: 'sqlite', prefix: '' })
    expect(result.data.s3.endpoint).toBe('localhost:9000')
    expect(result.data.s3.public_endpoint).toBe('localhost:9000')
    expect(result.data.email).toBeNull()
  })

  it('includes SMTP settings only when the email section is enabled', async () => {
    const wrapper = mountStep()
    await flushPromises()

    wrapper.vm.validateForm = vi.fn(async () => true)
    Object.assign(wrapper.vm.s3, {
      host: 'localhost',
      port: 9000,
      access_key: 'access',
      secret_key: 'secret',
      bucket: 'file-distribution',
    })
    Object.assign(wrapper.vm.tdengine, {
      url: 'http://localhost:6041',
      user: 'root',
      password: 'taosdata',
      database: 'tenon',
    })
    Object.assign(wrapper.vm.email, {
      enabled: true,
      email_host: 'smtp.example.com',
      email_port: 465,
      email_username: 'notice@example.com',
      email_password: 'secret',
      email_ssl: true,
      email_from_address: 'notice@example.com',
      email_from_name: 'Tenon',
    })

    const result = await wrapper.vm.validate() as any

    expect(result.valid).toBe(true)
    expect(result.data.email).toEqual({
      email_host: 'smtp.example.com',
      email_port: 465,
      email_username: 'notice@example.com',
      email_password: 'secret',
      email_ssl: true,
      email_from_address: 'notice@example.com',
      email_from_name: 'Tenon',
    })
  })
})

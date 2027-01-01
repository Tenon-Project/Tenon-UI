import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import ContainerImagePushDialog, {
  type ContainerImagePushForm,
} from './ContainerImagePushDialog.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => {
      const messages: Record<string, string> = {
        'common.actions.close': '关闭',
        'common.fields.description': '描述',
        'common.validation.required': '必填',
        'containerImages.actions.copyCommand': '复制命令',
        'containerImages.actions.issuePushCredentials': '获取推送凭证',
        'containerImages.actions.revokeSession': '撤销会话',
        'containerImages.actions.syncMetadata': '同步元数据到数据库',
        'containerImages.dialogs.push': '推送容器镜像',
        'containerImages.fields.expires': '过期秒数',
        'containerImages.fields.expiresAt': '过期时间',
        'containerImages.fields.manifestDigest': 'Manifest 摘要',
        'containerImages.fields.manifestMediaType': 'Manifest Media Type',
        'containerImages.fields.pushCommand': '推送命令',
        'containerImages.fields.registryAddress': '目标 Registry 地址',
        'containerImages.fields.repository': '仓库',
        'containerImages.fields.tag': '标签',
        'containerImages.fields.temporaryUser': '临时用户',
        'containerImages.filters.architecture': '架构',
        'containerImages.help.pushArchitecture': '选择目标架构。',
        'containerImages.help.pushDescription': '描述。',
        'containerImages.help.pushDigest': '摘要。',
        'containerImages.help.pushExpires': '0 表示永不过期。',
        'containerImages.help.pushMediaType': '媒体类型。',
        'containerImages.help.pushRepository': '选择目标仓库。',
        'containerImages.help.pushTag': '设置目标标签。',
        'containerImages.messages.registryConfigMissing': '尚未配置镜像仓库鉴权信息',
        'containerImages.sections.pushCommand': '推送命令',
        'containerImages.sections.recentPushSessions': '最近Push会话',
        'containerImages.empty.pushSessions': '暂无Push临时会话',
        'containerImages.validation.expiresNonNegative': '不能小于 0',
      }
      return messages[key] || key
    },
  }),
}))

const form: ContainerImagePushForm = {
  repository: 'library/nginx',
  tag: 'latest',
  architecture: 'multi',
  expires: 3600,
  digest: 'sha256:abc',
  media_type: 'application/vnd.docker.distribution.manifest.v2+json',
  description: '官方 Nginx 镜像。',
}

const architectureItems = [
  { title: '多架构', value: 'multi' },
  { title: 'X86_64', value: 'x86_64' },
]

const stubs = {
  VDialog: {
    props: ['modelValue'],
    template: '<div v-if="modelValue" data-test="dialog"><slot /></div>',
  },
  VCard: { template: '<section><slot /></section>' },
  VCardText: { template: '<main><slot /></main>' },
  VCardActions: { template: '<footer><slot /></footer>' },
  VIcon: { template: '<span><slot /></span>' },
  VAlert: { template: '<div role="alert"><slot /></div>' },
  VDivider: { template: '<hr />' },
  VSpacer: { template: '<span />' },
  VTable: { template: '<table><slot /></table>' },
  VForm: {
    setup(_: unknown, { slots, expose }: any) {
      expose({
        validate: vi.fn(async () => ({ valid: true })),
        resetValidation: vi.fn(),
      })
      return () => h('form', slots.default?.())
    },
  },
  VTextField: {
    props: ['modelValue', 'disabled', 'readonly'],
    emits: ['update:modelValue'],
    template: `
      <input
        :value="modelValue"
        :disabled="disabled"
        :readonly="readonly"
        @input="$emit('update:modelValue', $event.target.value)"
      >`,
  },
  VSelect: {
    props: ['modelValue', 'items', 'disabled', 'readonly'],
    emits: ['update:modelValue'],
    template: `
      <select
        :value="modelValue"
        :disabled="disabled || readonly"
        @change="$emit('update:modelValue', $event.target.value)"
      >
        <option v-for="item in items" :key="item.value" :value="item.value">{{ item.title }}</option>
      </select>`,
  },
  VTextarea: {
    props: ['modelValue', 'disabled', 'readonly'],
    emits: ['update:modelValue'],
    template: `
      <textarea
        :value="modelValue"
        :disabled="disabled"
        :readonly="readonly"
        @input="$emit('update:modelValue', $event.target.value)"
      />`,
  },
  VBtn: {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
  },
}

function mountDialog(props: Partial<InstanceType<typeof ContainerImagePushDialog>['$props']> = {}) {
  return mount(ContainerImagePushDialog, {
    props: {
      modelValue: true,
      form: { ...form },
      architectureItems,
      registryInfo: {
        registry_url: 'https://registry.example.com',
        registry_host: 'registry.example.com',
        auth_configured: true,
        commands: ['docker push registry.example.com/library/nginx:latest'],
      },
      ...props,
    },
    global: {
      stubs,
    },
  })
}

describe('ContainerImagePushDialog', () => {
  it('renders push fields and command preview', () => {
    const wrapper = mountDialog()

    expect(wrapper.text()).toContain('推送容器镜像')
    expect(wrapper.text()).toContain('仓库')
    expect(wrapper.text()).toContain('标签')
    expect(wrapper.text()).toContain('架构')
    expect(wrapper.text()).toContain('过期秒数')
    expect(wrapper.text()).toContain('Manifest 摘要')
    expect(wrapper.text()).toContain('Manifest Media Type')
    expect(wrapper.text()).toContain('目标 Registry 地址')
    expect(wrapper.text()).toContain('docker push registry.example.com/library/nginx:latest')
  })

  it('emits form updates without changing the payload shape', async () => {
    const wrapper = mountDialog()

    await wrapper.find('[data-test="container-image-push-repository"]').setValue('platform/api')

    expect(wrapper.emitted('update:form')?.[0]?.[0]).toEqual({
      ...form,
      repository: 'platform/api',
    })
  })

  it('issues credentials and syncs metadata for a complete form', async () => {
    const wrapper = mountDialog()

    await wrapper.find('[data-test="container-image-push-issue-session"]').trigger('click')
    await wrapper.find('[data-test="container-image-push-sync"]').trigger('click')

    expect(wrapper.emitted('issue-session')).toHaveLength(1)
    expect(wrapper.emitted('sync')).toHaveLength(1)
  })

  it('blocks actions when required fields are missing', async () => {
    const wrapper = mountDialog({ form: { ...form, repository: '' } })

    await wrapper.find('[data-test="container-image-push-issue-session"]').trigger('click')
    await wrapper.find('[data-test="container-image-push-sync"]').trigger('click')

    expect(wrapper.emitted('issue-session')).toBeUndefined()
    expect(wrapper.emitted('sync')).toBeUndefined()
  })

  it('copies command only after a push session is issued', async () => {
    const emptySession = mountDialog()
    await emptySession.find('[data-test="container-image-push-copy-command"]').trigger('click')
    expect(emptySession.emitted('copy-command')).toBeUndefined()

    const wrapper = mountDialog({
      pushSession: {
        username: 'push-user',
        password: 'push-password',
        registry_host: 'registry.example.com',
        expires_at: '2026-06-26 18:00:00',
        commands: ['docker login registry.example.com', 'docker push registry.example.com/library/nginx:latest'],
      },
    })
    await wrapper.find('[data-test="container-image-push-copy-command"]').trigger('click')

    expect(wrapper.emitted('copy-command')?.[0]?.[0]).toBe(
      "printf '%s\\n' 'push-password' | docker login 'registry.example.com' -u 'push-user' --password-stdin\ndocker push registry.example.com/library/nginx:latest",
    )
    expect(wrapper.text()).toContain('push-user')
    expect(wrapper.text()).not.toContain('push-password')
  })

  it('shows warning, error, loading, and readonly states', () => {
    const wrapper = mountDialog({
      credentialsConfigured: false,
      errorMessage: '同步失败',
      sessionLoading: true,
      syncLoading: true,
      readonly: true,
    })

    expect(wrapper.text()).toContain('尚未配置镜像仓库鉴权信息')
    expect(wrapper.text()).toContain('同步失败')
    expect(wrapper.find('[data-test="container-image-push-repository"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-test="container-image-push-sync"]').attributes('disabled')).toBeDefined()
  })

  it('renders push sessions and emits refresh and revoke events', async () => {
    const wrapper = mountDialog({
      pushSessions: [{
        id: 'session-1',
        repository: 'library/nginx',
        tag: 'latest',
        architecture: 'x86_64',
        status: 'active',
        username: 'push-user',
        expires_at: '2026-07-03 10:00:00',
      }],
    })

    expect(wrapper.text()).toContain('最近Push会话')
    expect(wrapper.text()).toContain('library/nginx')
    expect(wrapper.text()).toContain('push-user')

    await wrapper.find('[data-test="container-image-push-refresh-sessions"]').trigger('click')
    await wrapper.find('[data-test="container-image-push-revoke-session"]').trigger('click')

    expect(wrapper.emitted('refresh-sessions')).toHaveLength(1)
    expect(wrapper.emitted('revoke-session')?.[0]?.[0]).toEqual(expect.objectContaining({ id: 'session-1' }))
  })

  it('formats expiry timestamps instead of rendering raw ISO strings', () => {
    const rawExpiry = '2026-07-03T10:00:00Z'
    const wrapper = mountDialog({
      pushSession: {
        username: 'push-user',
        expires_at: rawExpiry,
        commands: ['docker push registry.example.com/library/nginx:latest'],
      },
      pushSessions: [{
        id: 'session-1',
        repository: 'library/nginx',
        tag: 'latest',
        status: 'active',
        username: 'push-user',
        expires_at: rawExpiry,
      }],
    })

    const text = wrapper.text()
    expect(text).not.toContain(rawExpiry)
    expect(text).toMatch(/2026/)
  })
})

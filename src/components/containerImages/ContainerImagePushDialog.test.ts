import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ContainerImagePushDialog from './ContainerImagePushDialog.vue'
import type { PushSession } from '@/shared/container-images/types'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const session: PushSession = {
  id: 'session-1', username: 'push-user', password: 'secret-password',
  registry_host: 'registry.example.test:443', status: 'active', expires_at: '2027-01-01T07:00:00Z',
  auto_scope: true, published_pushes: {},
}
const stubs = {
  VDialog: { props: ['modelValue'], template: '<div v-if="modelValue"><slot /></div>' },
  VCard: { template: '<section><slot /></section>' },
  VCardText: { template: '<main><slot /></main>' },
  VCardActions: { template: '<footer><slot /></footer>' },
  VIcon: true,
  VAlert: { template: '<div role="alert"><slot /></div>' },
  VProgressCircular: true,
  VSpacer: true,
  VBtn: {
    props: ['disabled', 'loading'], emits: ['click'],
    template: '<button :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
  },
}
function mountDialog(props: Partial<InstanceType<typeof ContainerImagePushDialog>['$props']> = {}) {
  return mount(ContainerImagePushDialog, { props: { modelValue: true, pushSession: session, ...props }, global: { stubs } })
}

describe('ContainerImagePushDialog', () => {
  it('shows only commands and push status (no metadata fields, Hub warning, sample tag or sessions history)', () => {
    const wrapper = mountDialog()
    expect(wrapper.findAll('input, select, textarea')).toHaveLength(0)
    expect(wrapper.text()).toContain('docker login registry.example.test:443')
    expect(wrapper.text()).toContain('docker push registry.example.test:443/<repository>:<tag>')
    expect(wrapper.text()).not.toContain('docker tag')
    expect(wrapper.text()).not.toContain('registryConfigMissing')
    expect(wrapper.text()).not.toContain('recentPushSessions')
    expect(wrapper.text()).not.toContain(session.password)
  })
  it('only places temporary password in an explicitly copied stdin login command', async () => {
    const wrapper = mountDialog()
    await wrapper.get('[data-test="container-image-push-copy"]').trigger('click')
    const copy = String(wrapper.emitted('copy-command')?.[0]?.[0])
    expect(copy).toContain('secret-password')
    expect(copy).toContain('--password-stdin')
    expect(copy).not.toContain('docker tag')
    expect(wrapper.text()).not.toContain('secret-password')
  })
  it('displays actual synchronized repository and tag from backend receipt', () => {
    const wrapper = mountDialog({ pushSession: { ...session, repository: 'team/app', tag: 'v7', published_pushes: { v7: { image_id:'image-1', digest: 'sha256:abc' } } } })
    expect(wrapper.get('[data-test="container-image-push-published"]').text()).toContain('team/app:v7')
    expect(wrapper.text()).toContain('sha256:abc')
    expect(wrapper.text()).toContain('containerImages.autoPush.synced')
  })
  it('strips commands when expired and supports reissue', async () => {
    const wrapper = mountDialog({ pushSession: { ...session, status: 'expired' } })
    expect(wrapper.text()).not.toContain('docker login')
    await wrapper.get('[data-test="container-image-push-issue-session"]').trigger('click')
    expect(wrapper.emitted('issue-session')).toHaveLength(1)
  })
})

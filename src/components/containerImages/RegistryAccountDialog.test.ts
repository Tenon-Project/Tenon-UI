import { mount, flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import RegistryAccountDialog from './RegistryAccountDialog.vue'

const mocks = vi.hoisted(() => ({ update: vi.fn(), create: vi.fn(), verify: vi.fn(), list: vi.fn(), success: vi.fn(), error: vi.fn() }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/shared/api/container_images', () => ({ default: { updateRegistryAccount: mocks.update, createRegistryAccount: mocks.create, verifyRegistryAccount: mocks.verify } }))
vi.mock('@/shared/api/node_manager', () => ({ default: { get_base_node_list: mocks.list } }))
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: mocks.success, showError: mocks.error } }))
vi.mock('@/scripts/utils/apiError', () => ({ showRequestError: vi.fn(), getApiErrorMessage: vi.fn() }))

const field = { props: ['modelValue', 'label', 'disabled', 'type'], emits: ['update:modelValue'], template: '<input :aria-label="label" :value="modelValue" :disabled="disabled" :type="type || \'text\'" @input="$emit(\'update:modelValue\', $event.target.value)" />' }
const box = { template: '<div><slot /></div>' }
const stubs = {
  VDialog: box, VCard: box, VCardTitle: box, VCardText: box, VCardActions: box, VAlert: box,
  VAvatar: box, VIcon: box, VChip: box, VForm: { template: '<form><slot /></form>' }, VRow: box, VCol: box,
  VTextField: field, VSelect: field, VAutocomplete: field, VDivider: box, VSpacer: box,
  VSwitch: { props: ['modelValue', 'label', 'disabled'], emits: ['update:modelValue'], template: '<input type="checkbox" :aria-label="label" :checked="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.checked)"/>' },
  VCheckbox: field, VBtn: { props: ['disabled', 'loading'], emits: ['click'], template: '<button :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>' },
}

describe('RegistryAccountDialog Docker Hub settings', () => {
  it('edits only default credentials and proxy, not immutable registry fields', async () => {
    mocks.update.mockResolvedValue({ data: {} })
    const wrapper = mount(RegistryAccountDialog, { props: { modelValue: false, editAccount: {
      id: 1, name: 'Docker Hub', registry_url: 'docker.io', protocol: 'https', is_default: true,
      scope: 'global', is_insecure: false, auth_enabled: false, username: '', status: 'active', status_message: '',
    } }, global: { stubs } })
    await wrapper.setProps({ modelValue: true })
    expect(wrapper.text()).toContain('Docker Hub')
    expect(wrapper.find('input[aria-label="containerImages.registryAccount.registryUrl"]').exists()).toBe(false)
    await wrapper.get('[data-test="hub-proxy-url"]').setValue('socks5://192.168.1.1:1080')
    await wrapper.get('[data-test="hub-proxy-username"]').setValue('operator')
    expect(wrapper.get('[data-test="registry-account-save"]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-test="hub-proxy-secret"]').setValue('fixture-password')
    await wrapper.get('[data-test="registry-account-save"]').trigger('click')
    await flushPromises()
    expect(mocks.update).toHaveBeenCalledWith(1, { auth_enabled: false, proxy_url: 'socks5://192.168.1.1:1080', proxy_username: 'operator', proxy_secret: 'fixture-password' })
  })

  it('keeps custom account form simple and has no Docker Hub-only proxy fields', async () => {
    const wrapper = mount(RegistryAccountDialog, { props: { modelValue: false, editAccount: null }, global: { stubs } })
    await wrapper.setProps({ modelValue: true })
    expect(wrapper.find('input[aria-label="containerImages.registryAccount.registryUrl"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="hub-proxy-url"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('containerImages.registryAccount.presetDockerHub')
  })
})

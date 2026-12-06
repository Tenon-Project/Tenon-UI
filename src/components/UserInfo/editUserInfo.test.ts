import { describe, it, expect, vi, beforeEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

const mocks = vi.hoisted(() => ({
  showSuccess: vi.fn(),
  showApiErrorMsg: vi.fn(),
  busEmit: vi.fn(),
  formValid: true,
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => ({
      'common.actions.saveChanges': '保存修改',
      'common.actions.cancel': '取消',
      'common.actions.confirm': '确认',
      'userInfo.basic.title': '基础信息修改',
      'userInfo.basic.avatar': '更换头像',
      'userInfo.basic.cropAvatar': '裁剪图片',
      'userInfo.basic.fields.id': '用户ID',
      'userInfo.basic.fields.group': '用户组',
      'userInfo.basic.fields.username': '用户名',
      'userInfo.basic.fields.realName': '真实姓名',
      'userInfo.basic.fields.email': '电子邮箱',
      'userInfo.basic.messages.saved': '用户信息保存成功',
      'userInfo.basic.messages.saveFailed': '用户信息保存失败',
      'userInfo.basic.validation.usernameRequired': '用户名不能为空',
      'userInfo.basic.validation.emailInvalid': '电子邮箱格式不正确',
    }[key] || key),
  }),
}))

vi.mock('cropperjs', () => ({
  default: vi.fn(),
}))

vi.mock('vue3-eventbus', () => ({
  default: {
    emit: mocks.busEmit,
  },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: mocks.showSuccess,
    showApiErrorMsg: mocks.showApiErrorMsg,
    showApiError: vi.fn(),
  },
}))

vi.mock('@/scripts/utils/fileUtils', () => ({
  default: {
    calculateBlobSha256: vi.fn(),
  },
}))

vi.mock('@/shared/api/users', () => ({
  editInfoApi: vi.fn(async () => ({ status: 1 })),
  presignAvatarUploadApi: vi.fn(),
  confirmAvatarUploadApi: vi.fn(),
}))

vi.mock('@/scripts/utils/webSocketUtil', () => ({
  withDownloadTicket: vi.fn(async (url: string) => url),
}))

vi.mock('@/shared/api/paths', () => ({
  apiUsersPath: (path: string) => `/api/users${path}`,
}))

vi.mock('@/shared/session/user', () => ({
  currentUserSnapshot: () => ({
    id: 1001,
    userName: 'admin',
    realName: '张三',
    email: 'admin@example.com',
    roleName: '管理员',
  }),
  refreshCurrentUser: vi.fn(),
}))

vi.mock('@/shared/composables/useMessageCenter', async () => {
  const { ref } = await import('vue')
  return {
    useMessageCenter: () => ({
      phoneBindingEnabled: ref(false),
      refreshMeta: vi.fn(async () => ({})),
    }),
  }
})

import { mount } from '@vue/test-utils'
import EditUserInfo from '@/components/UserInfo/editUserInfo.vue'
import bus_constant from '@/scripts/constant/bus_constant'

const VFormStub = defineComponent({
  setup(_, { slots, expose }) {
    expose({
      validate: vi.fn(async () => ({ valid: mocks.formValid })),
    })
    return () => h('form', {}, slots.default?.())
  },
})

const stubs = {
  'v-card': { template: '<section><slot /></section>', props: ['elevation', 'rounded'] },
  'v-card-title': { template: '<h2><slot /></h2>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-divider': { template: '<hr />' },
  'v-form': VFormStub,
  'v-text-field': {
    template: '<input :value="modelValue" :disabled="disabled" :aria-label="ariaLabel" @input="$emit(\'update:modelValue\', $event.target.value)" />',
    props: ['modelValue', 'disabled', 'ariaLabel', 'rules'],
  },
  'v-avatar': { template: '<span class="profile-avatar-stub" :data-image="image"><slot /></span>', props: ['image', 'size', 'color'] },
  'v-icon': { template: '<span />', props: ['icon', 'size'] },
  'v-alert': { template: '<div role="alert"><slot /></div>', props: ['type', 'variant', 'density'] },
  'v-spacer': { template: '<span />' },
  'v-btn': {
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
    props: ['disabled', 'loading', 'color', 'variant', 'size', 'rounded'],
  },
  'v-dialog': { template: '<div><slot /></div>', props: ['modelValue'] },
}

function mountBasicInfo(previewSave = vi.fn(async () => undefined)) {
  return mount(EditUserInfo, {
    props: {
      previewUser: {
        id: 1001,
        userName: 'admin',
        realName: '张三',
        email: 'admin@example.com',
        roleName: '管理员',
      },
      previewSave,
    },
    global: {
      stubs,
      mocks: {
        $t: (key: string) => ({
          'common.actions.saveChanges': '保存修改',
          'common.actions.cancel': '取消',
          'common.actions.confirm': '确认',
          'userInfo.basic.title': '基础信息修改',
          'userInfo.basic.avatar': '更换头像',
          'userInfo.basic.cropAvatar': '裁剪图片',
          'userInfo.basic.fields.id': '用户ID',
          'userInfo.basic.fields.group': '用户组',
          'userInfo.basic.fields.username': '用户名',
          'userInfo.basic.fields.realName': '真实姓名',
          'userInfo.basic.fields.email': '电子邮箱',
        }[key] || key),
      },
    },
  })
}

describe('editUserInfo', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.formValid = true
  })

  it('renders preview user fields', async () => {
    const wrapper = mountBasicInfo()
    await nextTick()

    expect(wrapper.text()).toContain('基础信息修改')
    expect(wrapper.find('input[aria-label="用户ID"]').element.getAttribute('value')).toBe('1001')
    expect(wrapper.find('input[aria-label="用户组"]').element.getAttribute('value')).toBe('管理员')
  })

  it('renders a generated GitHub-style avatar when no uploaded avatar exists', async () => {
    const wrapper = mountBasicInfo()
    await nextTick()

    const image = wrapper.find('.profile-avatar-stub').attributes('data-image') || ''
    expect(image).toContain('data:image/svg+xml')
    expect(decodeURIComponent(image.split(',')[1] ?? '')).toContain('viewBox="0 0 420 420"')
  })

  it('submits the editable user fields when validation passes', async () => {
    const previewSave = vi.fn(async () => undefined)
    const wrapper = mountBasicInfo(previewSave)
    await nextTick()

    await wrapper.find('[data-test="profile-save-button"]').trigger('click')

    expect(previewSave).toHaveBeenCalledWith({ data: { userName: 'admin', email: 'admin@example.com' } })
    expect(mocks.showSuccess).toHaveBeenCalledWith(null, '用户信息保存成功')
    expect(mocks.busEmit).toHaveBeenCalledWith(bus_constant.UPDATE_USER_INFO)
  })

  it('does not submit when validation fails', async () => {
    mocks.formValid = false
    const previewSave = vi.fn(async () => undefined)
    const wrapper = mountBasicInfo(previewSave)
    await nextTick()

    await wrapper.find('[data-test="profile-save-button"]').trigger('click')

    expect(previewSave).not.toHaveBeenCalled()
  })

  it('shows inline save error when submission fails', async () => {
    const wrapper = mountBasicInfo(vi.fn(async () => {
      throw new Error('failed')
    }))
    await nextTick()

    await wrapper.find('[data-test="profile-save-button"]').trigger('click')
    await nextTick()

    expect(wrapper.text()).toContain('用户信息保存失败')
    expect(mocks.showApiErrorMsg).toHaveBeenCalled()
  })
})

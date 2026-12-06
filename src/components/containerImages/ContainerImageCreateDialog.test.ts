import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import ContainerImageCreateDialog, {
  type ContainerImageCreateForm,
} from './ContainerImageCreateDialog.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => {
      const messages: Record<string, string> = {
        'common.actions.cancel': '取消',
        'common.actions.close': '关闭',
        'common.fields.description': '描述',
        'common.validation.required': '必填',
        'containerImages.actions.create': '创建',
        'containerImages.dialogs.create': '创建容器镜像',
        'containerImages.fields.digest': '镜像摘要（可选）',
        'containerImages.fields.imageName': '镜像名称',
        'containerImages.fields.repository': '仓库',
        'containerImages.fields.tag': '标签',
        'containerImages.filters.architecture': '架构',
      }
      return messages[key] || key
    },
  }),
}))

const baseForm: ContainerImageCreateForm = {
  name: '',
  repository: '',
  tag: 'latest',
  architecture: 'x86_64',
  digest: '',
  description: '',
}

const filledForm: ContainerImageCreateForm = {
  name: 'nginx-runtime',
  repository: 'tenon/nginx',
  tag: 'latest',
  architecture: 'x86_64',
  digest: '',
  description: '手动登记的容器镜像。',
}

const architectureItems = [
  { title: 'X86_64', value: 'x86_64' },
  { title: 'LoongArch64', value: 'loongarch64' },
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

function mountDialog(props: Partial<InstanceType<typeof ContainerImageCreateDialog>['$props']> = {}) {
  return mount(ContainerImageCreateDialog, {
    props: {
      modelValue: true,
      form: { ...baseForm },
      architectureItems,
      ...props,
    },
    global: {
      stubs,
    },
  })
}

describe('ContainerImageCreateDialog', () => {
  it('renders the create form with required fields and actions', () => {
    const wrapper = mountDialog()

    expect(wrapper.text()).toContain('创建容器镜像')
    expect(wrapper.text()).toContain('镜像名称')
    expect(wrapper.text()).toContain('架构')
    expect(wrapper.text()).toContain('仓库')
    expect(wrapper.text()).toContain('标签')
    expect(wrapper.text()).toContain('镜像摘要（可选）')
    expect(wrapper.text()).toContain('描述')
    expect(wrapper.text()).toContain('取消')
    expect(wrapper.text()).toContain('创建')
  })

  it('emits form updates without mutating the original payload shape', async () => {
    const wrapper = mountDialog()

    await wrapper.find('[data-test="container-image-create-name"]').setValue('runtime')

    expect(wrapper.emitted('update:form')?.[0]?.[0]).toEqual({
      ...baseForm,
      name: 'runtime',
    })
  })

  it('submits a complete form', async () => {
    const wrapper = mountDialog({ form: { ...filledForm } })

    await wrapper.find('[data-test="container-image-create-submit"]').trigger('click')

    expect(wrapper.emitted('submit')).toHaveLength(1)
  })

  it('blocks submit when required fields are missing', async () => {
    const wrapper = mountDialog()

    await wrapper.find('[data-test="container-image-create-submit"]').trigger('click')

    expect(wrapper.emitted('submit')).toBeUndefined()
  })

  it('shows API failure text and keeps close/cancel controlled by parent model', async () => {
    const wrapper = mountDialog({ errorMessage: '创建失败：仓库不可用' })

    expect(wrapper.text()).toContain('创建失败：仓库不可用')

    await wrapper.find('[data-test="container-image-create-cancel"]').trigger('click')

    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([false])
  })
})

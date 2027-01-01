import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ContainerImagePullDialog, {
  type ContainerImagePullForm,
  type ContainerImagePullTask,
} from './ContainerImagePullDialog.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => {
      const messages: Record<string, string> = {
        'common.actions.actions': '操作',
        'common.actions.close': '关闭',
        'common.actions.detail': '详情',
        'common.actions.refresh': '刷新',
        'common.actions.retry': '重试',
        'common.fields.actions': '操作',
        'common.fields.status': '状态',
        'common.fields.time': '时间',
        'containerImages.actions.startPull': '开始拉取',
        'containerImages.dialogs.pull': '拉取容器镜像',
        'containerImages.empty.importTasks': '暂无拉取任务',
        'containerImages.fields.progress': '进度',
        'containerImages.fields.publicImage': '公共镜像',
        'containerImages.fields.repository': '仓库',
        'containerImages.fields.tag': '标签',
        'containerImages.fields.target': '目标',
        'containerImages.fields.targetArchitecture': '目标架构',
        'containerImages.fields.targetRepository': '目标仓库（可选）',
        'containerImages.fields.targetTag': '目标标签（可选）',
        'containerImages.filters.source': '来源',
        'containerImages.help.publicImage': '选择要拉取的公共镜像。',
        'containerImages.help.targetArchitecture': '选择要拉取的目标架构。',
        'containerImages.help.targetRepository': '留空时自动使用来源镜像仓库。',
        'containerImages.help.targetTag': '留空时自动使用来源镜像标签。',
        'containerImages.importStatus.failed': '失败',
        'containerImages.importStatus.running': '运行中',
        'containerImages.registryAccount.selectAccount': '仓库账户',
        'containerImages.registryAccount.selectAccountPlaceholder': '选择仓库账户（可选）',
        'containerImages.sections.recentPullTasks': '最近拉取任务',
      }
      return messages[key] || key
    },
  }),
  createI18n: () => ({ global: { t: (k: string) => k } }),
}))

vi.mock('@/shared/api/container_images', () => ({
  default: {
    listRegistryAccounts: () => Promise.resolve({ data: [
      { id: 1, name: 'Docker Hub', registry_url: 'docker.io', scope: 'global' },
      { id: 2, name: 'Node only', registry_url: 'node.local', scope: 'node' },
    ] }),
  },
}))

const form: ContainerImagePullForm = {
  source_reference: '',
  target_repository: '',
  target_tag: '',
  architecture: 'multi',
  registry_account_id: null,
}

const filledForm: ContainerImagePullForm = {
  source_reference: 'nginx:latest',
  target_repository: 'library/nginx',
  target_tag: 'latest',
  architecture: 'multi',
  registry_account_id: null,
}

const tasks: ContainerImagePullTask[] = [
  {
    id: 1,
    source_reference: 'nginx:latest',
    target_repository: 'library/nginx',
    target_tag: 'latest',
    status: 'running',
    progress: { stage: '拉取 Blob', current: 2, total: 4 },
    created_at: '2026-06-26 13:20:00',
  },
  {
    id: 2,
    source_reference: 'redis:7',
    target_repository: 'library/redis',
    target_tag: '7',
    status: 'failed',
    progress: { stage: '失败' },
    error_message: 'Registry 超时',
    created_at: '2026-06-26 13:10:00',
  },
]

const architectureItems = [
  { title: '自动', value: 'multi' },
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
  VSpacer: { template: '<span />' },
  VProgressCircular: { template: '<span data-test="loading-spinner" />' },
  VChip: { template: '<span><slot /></span>' },
  VTable: { template: '<table><slot /></table>' },
  VCombobox: {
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
  VBtn: {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
  },
}

function mountDialog(props: Partial<InstanceType<typeof ContainerImagePullDialog>['$props']> = {}) {
  return mount(ContainerImagePullDialog, {
    props: {
      modelValue: true,
      form: { ...form },
      architectureItems,
      tasks: [],
      ...props,
    },
    global: {
      stubs,
    },
  })
}

describe('ContainerImagePullDialog', () => {
  it('loads actual bare-array accounts and excludes node-scoped accounts', async () => {
    const wrapper = mountDialog({ modelValue: false })
    await wrapper.setProps({ modelValue: true })
    await flushPromises()
    expect(wrapper.text()).toContain('Docker Hub (docker.io)')
    expect(wrapper.text()).not.toContain('Node only')
    wrapper.unmount()
  })
  it('renders pull fields and the recent task section', () => {
    const wrapper = mountDialog()

    expect(wrapper.text()).toContain('拉取容器镜像')
    expect(wrapper.text()).not.toContain('公共镜像')
    expect(wrapper.text()).not.toContain('目标仓库（可选）')
    expect(wrapper.text()).not.toContain('目标标签（可选）')
    expect(wrapper.text()).toContain('仓库')
    expect(wrapper.text()).toContain('标签')
    expect(wrapper.text()).toContain('目标架构')
    expect(wrapper.text()).toContain('最近拉取任务')
    expect(wrapper.text()).toContain('暂无拉取任务')
  })

  it('emits form updates and clears source errors when the source changes', async () => {
    const wrapper = mountDialog({ sourceErrors: ['请输入镜像仓库'] })

    await wrapper.find('[data-test="container-image-pull-source"]').setValue('redis:7')

    expect(wrapper.emitted('update:form')?.[0]?.[0]).toEqual({
      ...form,
      source_reference: 'redis:7',
    })
    expect(wrapper.emitted('clear-source-errors')).toHaveLength(1)
  })

  it('supports separate repository and tag, registry ports and digests without a duplicate target', async () => {
    const wrapper = mountDialog()
    await wrapper.get('[data-test="container-image-pull-source"]').setValue('registry.example:5000/team/image')
    expect(wrapper.emitted('update:form')?.at(-1)?.[0]).toEqual({
      ...form, source_reference: 'registry.example:5000/team/image:latest',
    })
    await wrapper.get('[data-test="container-image-pull-target-tag"]').setValue('v2')
    expect(wrapper.emitted('update:form')?.at(-1)?.[0]).toEqual({
      ...form, source_reference: 'registry.example:5000/team/image:v2',
    })
    await wrapper.get('[data-test="container-image-pull-target-tag"]').setValue('sha256:abcd')
    expect(wrapper.emitted('update:form')?.at(-1)?.[0]).toEqual({
      ...form, source_reference: 'registry.example:5000/team/image@sha256:abcd',
    })
  })

  it('keeps submit available so the parent can show source validation errors', async () => {
    const emptyWrapper = mountDialog()
    await emptyWrapper.find('[data-test="container-image-pull-submit"]').trigger('click')
    expect(emptyWrapper.emitted('submit')).toHaveLength(1)

    const wrapper = mountDialog({ form: { ...filledForm } })
    await wrapper.find('[data-test="container-image-pull-submit"]').trigger('click')

    expect(wrapper.emitted('submit')).toHaveLength(1)
  })

  it('renders task progress, failure text, and retry action', async () => {
    const wrapper = mountDialog({
      form: { ...filledForm },
      tasks,
      taskProgressText: (task) => String(task.progress?.stage || '-'),
      taskErrorText: (task) => task.error_message || '',
    })

    expect(wrapper.text()).toContain('nginx:latest')
    expect(wrapper.text()).toContain('Registry 超时')

    await wrapper.find('[data-test="container-image-pull-retry"]').trigger('click')

    expect(wrapper.emitted('retry')?.[0]?.[0]).toEqual(tasks[1])

    await wrapper.find('[data-test="container-image-pull-detail"]').trigger('click')

    expect(wrapper.emitted('detail')?.[0]?.[0]).toEqual(tasks[0])
  })

  it('shows loading and API failure states', () => {
    const wrapper = mountDialog({
      form: { ...filledForm },
      tasksLoading: true,
      submitting: true,
      errorMessage: '拉取任务创建失败',
    })

    expect(wrapper.text()).toContain('拉取任务创建失败')
    expect(wrapper.find('[data-test="container-image-pull-tasks-loading"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="container-image-pull-submit"]').attributes('disabled')).toBeDefined()
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  createTask: vi.fn(),
  showSuccess: vi.fn(),
}))

vi.mock('@/shared/api/cluster_file_send', () => ({
  default: {
    create_file_send_task: (...args: any[]) => mocks.createTask(...args),
  },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: (...args: any[]) => mocks.showSuccess(...args),
  },
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

vi.mock('@/components/input/uploadFiles.vue', () => ({
  default: { name: 'UploadFilesStub', template: '<div />' },
}))

import CreateFileSendTask from './create_task.vue'

const stubs = {
  'v-btn': { template: '<button><slot /></button>' },
  'v-card': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-col': { template: '<div><slot /></div>' },
  'v-row': { template: '<div><slot /></div>' },
  'v-spacer': { template: '<div />' },
  'v-text-field': { template: '<input />' },
}

describe('CreateFileSendTask', () => {
  beforeEach(() => {
    mocks.createTask.mockReset()
    mocks.showSuccess.mockReset()
  })

  it('uses the workspace target as the only cluster for the task', () => {
    const wrapper = shallowMount(CreateFileSendTask, {
      props: {
        groupId: 7,
        groupName: 'Production',
      },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    expect((wrapper.vm as any).targetGroupId).toBe(7)
    // 所选集群由工作区头部展示，弹窗内不再重复
    expect(wrapper.text()).not.toContain('Production')
    expect(wrapper.text()).not.toContain('clusterWorkspace.selectTarget')
  })

  it('prompts for a target when the workspace target is not selected', () => {
    const wrapper = shallowMount(CreateFileSendTask, {
      props: { groupId: 7 },
      global: { mocks: { $t: (key: string) => key }, stubs },
    })
    expect((wrapper.vm as any).targetGroupId).toBe(7)
    expect(wrapper.text()).toContain('cluster.fileSend.fields.currentCluster')
    expect(wrapper.text()).toContain('clusterWorkspace.selectTarget')
  })

  it('submits uploaded files through the shared V2 file-send API and emits the task uuid', async () => {
    mocks.createTask.mockResolvedValue({ data: { uuid: 'task-v2-1' } })
    const wrapper = shallowMount(CreateFileSendTask, {
      props: { groupId: 7 },
      global: {
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })

    ;(wrapper.vm as any).path = '/tmp/deploy/v2'
    ;(wrapper.vm as any).files = [{ file_name: 'a.txt', hash: 'a'.repeat(64), size: 12 }]

    await (wrapper.vm as any).submit()
    await Promise.resolve()

    expect(mocks.createTask).toHaveBeenCalledWith(7, '/tmp/deploy/v2', [
      { file_name: 'a.txt', hash: 'a'.repeat(64), size: 12 },
    ])
    expect(wrapper.emitted('success')?.[0]).toEqual(['task-v2-1'])
  })

  it('submits the Node-supported deploy directory by default', async () => {
    mocks.createTask.mockResolvedValue({ data: { uuid: 'task-v2-default' } })
    const wrapper = shallowMount(CreateFileSendTask, {
      props: { groupId: 7 },
      global: {
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })
    ;(wrapper.vm as any).files = [{ file_name: 'a.txt', hash: 'a'.repeat(64) }]

    await (wrapper.vm as any).submit()

    expect(mocks.createTask).toHaveBeenCalledWith(7, '/tmp/deploy', [
      { file_name: 'a.txt', hash: 'a'.repeat(64) },
    ])
  })
})

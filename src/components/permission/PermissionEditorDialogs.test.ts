import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { PermissionGroupDetail, UserPermissionDetail } from '@/types/permission'

const mocks = vi.hoisted(() => ({
  getGroupDetail: vi.fn(),
  listGroups: vi.fn(),
  getUserPermissions: vi.fn(),
  updateGroupBundle: vi.fn(),
  updateUserBundle: vi.fn(),
  showSuccess: vi.fn(),
  showWarning: vi.fn(),
  showRequestError: vi.fn(),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ locale: { value: 'zh-CN' }, t: (key: string) => key, te: () => false }),
}))
vi.mock('@/shared/api/permission', () => ({ default: mocks }))
vi.mock('@/scripts/utils/message', () => ({ default: mocks }))
vi.mock('@/scripts/utils/apiError', () => ({ showRequestError: mocks.showRequestError }))

import PermissionGroupEditorDialog from '@/components/permission/PermissionGroupEditorDialog.vue'
import EditUserPermission from '@/components/dialogs/users/editUserPermission.vue'
import { usePermissionEditorMode } from '@/composables/usePermissionEditorMode'

const slotStub = { template: '<div><slot /></div>' }
const stubs = {
  ...Object.fromEntries([
    'v-card', 'v-card-title', 'v-card-text', 'v-card-actions', 'v-row', 'v-col',
    'v-btn-toggle', 'v-chip', 'v-icon', 'v-tabs', 'v-tab', 'v-window', 'v-window-item',
    'v-expansion-panels', 'v-expansion-panel', 'v-expansion-panel-title', 'v-expansion-panel-text',
    'v-tooltip', 'v-list-item', 'v-combobox',
    'UserAvatar', 'PermissionContextPicker', 'ExpiryPresetInput',
  ].map((name) => [name, slotStub])),
  'v-dialog': { props: ['modelValue'], template: '<section v-if="modelValue"><slot /></section>' },
  'v-alert': { template: '<div role="alert"><slot /></div>' },
  'v-divider': { template: '<hr />' },
  'v-spacer': { template: '<span />' },
  'v-table': { template: '<table><slot /></table>' },
  'v-btn': {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button :disabled="disabled || loading" @click="$emit(\'click\', $event)"><slot /></button>',
  },
  'v-text-field': {
    props: ['modelValue', 'label', 'disabled'],
    emits: ['update:modelValue'],
    template: '<input :aria-label="label" :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  'v-checkbox-btn': {
    props: ['modelValue', 'disabled'],
    emits: ['update:modelValue'],
    template: '<input type="checkbox" :checked="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
  },
  'v-switch': { template: '<span />' },
  'v-select': { template: '<span />' },
  'v-autocomplete': {
    props: ['items', 'modelValue', 'label'],
    emits: ['update:modelValue'],
    template: '<select multiple :aria-label="label" @change="$emit(\'update:modelValue\', Array.from($event.target.selectedOptions).map(option => Number(option.value)))"><option v-for="item in items" :key="item.id" :value="item.id" :selected="modelValue.includes(item.id)">{{ item.name }}</option></select>',
  },
}

function groupDetail(id: number, overrides: Partial<PermissionGroupDetail> = {}): PermissionGroupDetail {
  return {
    id, key: `group_${id}`, name: `Group ${id}`, weight: 100, builtin: false, disable: false,
    memberCount: 0, nodeCount: 0, parents: [], parentLinks: [], nodes: [], effectivePermissions: {},
    revision: 2, updatedAt: '2026-12-02T00:00:00Z', ...overrides,
  }
}

function userDetail(userId: number): UserPermissionDetail {
  return { userId, userName: `user_${userId}`, isSuperuser: false, maxWeight: 0, revision: 2, groups: [], nodes: [], effectivePermissions: {} }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: object) => void
  const promise = new Promise<T>((fulfill, fail) => { resolve = fulfill; reject = fail })
  return { promise, resolve, reject }
}

const catalog = [{
  code: 'node.file.read', moduleId: 'node', categoryId: 'files', labelKey: 'Read files',
  descriptionKey: '', labelI18n: {}, descriptionI18n: {}, riskLevel: 'read', source: 'core' as const,
}]

function mountGroup() {
  return mount(PermissionGroupEditorDialog, {
    props: { modelValue: true, groupId: 7, allGroups: [groupDetail(7), groupDetail(8)], catalog, presets: [] },
    global: { stubs },
  })
}

function mountUser() {
  return mount(EditUserPermission, { props: { flag: true, uid: 17 }, global: { stubs } })
}

const wrappers: Array<{ unmount: () => void }> = []

describe('permission editor request sessions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    usePermissionEditorMode().setMode('simple')
    mocks.getGroupDetail.mockImplementation(async (id: number) => groupDetail(id))
    mocks.getUserPermissions.mockImplementation(async (id: number) => userDetail(id))
    mocks.listGroups.mockResolvedValue({ list: [groupDetail(8)], total: 1, currentPage: 1, maxPage: 1 })
  })

  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
    vi.useRealTimers()
  })

  it('retries a failed parent lookup through an actual click event', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-02T00:00:00Z'))
    let parentAttempts = 0
    mocks.getGroupDetail.mockImplementation(async (id: number) => {
      if (id === 8 && ++parentAttempts === 1) {
        vi.setSystemTime(new Date('2026-12-02T00:00:00.100Z'))
        throw new Error('unavailable')
      }
      return groupDetail(id, id === 7 ? { parentLinks: [{ parentId: 8, contexts: {} }] } : {})
    })
    const wrapper = mountGroup()
    wrappers.push(wrapper)
    await flushPromises()
    expect(wrapper.text()).toContain('permissionManagement.messages.parentLoadFailed')
    expect(parentAttempts).toBe(1)
    const retry = wrapper.findAll('button').find((button) => button.text() === 'permissionManagement.actions.retry')!
    await retry.trigger('click')
    await flushPromises()
    expect(parentAttempts).toBe(2)
    expect(wrapper.text()).not.toContain('permissionManagement.messages.parentLoadFailed')
  })

  it('keeps group fields unavailable until the target detail has loaded', async () => {
    const pending = deferred<PermissionGroupDetail>()
    mocks.getGroupDetail.mockReturnValueOnce(pending.promise)
    const wrapper = mountGroup()
    wrappers.push(wrapper)
    expect(wrapper.find('input[aria-label="permissionManagement.fields.groupName"]').exists()).toBe(false)
    pending.resolve(groupDetail(7))
    await flushPromises()
    expect((wrapper.get('input[aria-label="permissionManagement.fields.groupName"]').element as HTMLInputElement).value).toBe('Group 7')
    const next = deferred<PermissionGroupDetail>()
    mocks.getGroupDetail.mockReturnValueOnce(next.promise)
    await wrapper.setProps({ groupId: 8 })
    expect(wrapper.find('input[aria-label="permissionManagement.fields.groupName"]').exists()).toBe(false)
    next.resolve(groupDetail(8))
    await flushPromises()
    expect((wrapper.get('input[aria-label="permissionManagement.fields.groupName"]').element as HTMLInputElement).value).toBe('Group 8')
  })

  it('keeps user fields unavailable during loading and preserves retry after failure', async () => {
    const pending = deferred<UserPermissionDetail>()
    mocks.getUserPermissions.mockReturnValueOnce(pending.promise)
    const wrapper = mountUser()
    wrappers.push(wrapper)
    expect(wrapper.find('select').exists()).toBe(false)
    pending.reject({ response: { status: 503 } })
    await flushPromises()
    const retry = wrapper.findAll('button').find((button) => button.text() === 'permissionManagement.actions.retry')!
    expect(retry.exists()).toBe(true)
    await retry.trigger('click')
    await flushPromises()
    expect(wrapper.find('select').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('common.feedback.operationFailed')
  })

  it('refreshes the parent at expiry and retries a failed refresh even when it was cached', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-02T00:00:00Z'))
    let parentAttempts = 0
    mocks.getGroupDetail.mockImplementation(async (id: number) => {
      if (id === 7) return groupDetail(id, { parentLinks: [{ parentId: 8, contexts: {} }] })
      parentAttempts += 1
      if (parentAttempts === 2) throw new Error('refresh unavailable')
      return groupDetail(id, {
        weight: 300,
        effectivePermissions: {
          'node.file.read': {
            allowed: parentAttempts === 1, value: parentAttempts === 1, reason: 'matched_rule',
            sourceGroupKey: 'parent', sourceGroupName: 'Parent', matchedNode: 'node.file.read',
            weight: 300, inheritanceChain: ['parent'],
            expiresAt: parentAttempts === 1 ? '2026-12-02T00:00:01Z' : null,
          },
        },
      })
    })
    const wrapper = mountGroup()
    wrappers.push(wrapper)
    await flushPromises()
    expect((wrapper.get('[title="node.file.read"] input').element as HTMLInputElement).checked).toBe(true)
    await vi.advanceTimersByTimeAsync(1100)
    await flushPromises()
    expect(parentAttempts).toBe(2)
    expect(wrapper.text()).toContain('permissionManagement.messages.parentLoadFailed')
    const retry = wrapper.findAll('button').find((button) => button.text() === 'permissionManagement.actions.retry')!
    await retry.trigger('click')
    await flushPromises()
    expect(parentAttempts).toBe(3)
    expect((wrapper.get('[title="node.file.read"] input').element as HTMLInputElement).checked).toBe(false)
    expect(wrapper.text()).not.toContain('permissionManagement.messages.parentLoadFailed')
  })

  for (const outcome of ['success', 'conflict'] as const) {
    it(`ignores a previous group session's ${outcome} after switching targets`, async () => {
      const pending = deferred<PermissionGroupDetail>()
      mocks.updateGroupBundle.mockReturnValueOnce(pending.promise)
      const wrapper = mountGroup()
      wrappers.push(wrapper)
      await flushPromises()
      await wrapper.get('input[aria-label="permissionManagement.fields.groupName"]').setValue('Old draft')
      const save = wrapper.findAll('button').find((button) => button.text() === 'common.actions.save')!
      await save.trigger('click')
      await wrapper.setProps({ groupId: 8 })
      await flushPromises()
      await wrapper.get('input[aria-label="permissionManagement.fields.groupName"]').setValue('New draft')
      if (outcome === 'success') pending.resolve(groupDetail(7))
      else pending.reject({ response: { status: 409 } })
      await flushPromises()
      expect((wrapper.get('input[aria-label="permissionManagement.fields.groupName"]').element as HTMLInputElement).value).toBe('New draft')
      expect(wrapper.emitted('saved')).toBeUndefined()
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      expect(mocks.showRequestError).not.toHaveBeenCalled()
      expect(mocks.showSuccess).not.toHaveBeenCalled()
    })

    it(`ignores a previous user session's ${outcome} after switching targets`, async () => {
      const pending = deferred<UserPermissionDetail>()
      mocks.updateUserBundle.mockReturnValueOnce(pending.promise)
      const wrapper = mountUser()
      wrappers.push(wrapper)
      await flushPromises()
      await wrapper.get('select').setValue(['8'])
      const save = wrapper.findAll('button').find((button) => button.text() === 'common.actions.confirm')!
      await save.trigger('click')
      await wrapper.setProps({ uid: 18 })
      await flushPromises()
      await wrapper.get('select').setValue(['8'])
      if (outcome === 'success') pending.resolve(userDetail(17))
      else pending.reject({ response: { status: 409 } })
      await flushPromises()
      expect((wrapper.get('select option').element as HTMLOptionElement).selected).toBe(true)
      expect(wrapper.emitted('close')).toBeUndefined()
      expect(mocks.showRequestError).not.toHaveBeenCalled()
      expect(mocks.showSuccess).not.toHaveBeenCalled()
    })
  }

  it('ignores a group save response after the editor is unmounted', async () => {
    const pending = deferred<PermissionGroupDetail>()
    mocks.updateGroupBundle.mockReturnValueOnce(pending.promise)
    const wrapper = mountGroup()
    await flushPromises()
    await wrapper.get('input[aria-label="permissionManagement.fields.groupName"]').setValue('Draft')
    await wrapper.findAll('button').find((button) => button.text() === 'common.actions.save')!.trigger('click')
    wrapper.unmount()
    pending.resolve(groupDetail(7))
    await flushPromises()
    expect(wrapper.emitted('saved')).toBeUndefined()
    expect(mocks.showSuccess).not.toHaveBeenCalled()
  })

  it('ignores a user save response after the editor is unmounted', async () => {
    const pending = deferred<UserPermissionDetail>()
    mocks.updateUserBundle.mockReturnValueOnce(pending.promise)
    const wrapper = mountUser()
    await flushPromises()
    await wrapper.get('select').setValue(['8'])
    await wrapper.findAll('button').find((button) => button.text() === 'common.actions.confirm')!.trigger('click')
    wrapper.unmount()
    pending.resolve(userDetail(17))
    await flushPromises()
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(mocks.showSuccess).not.toHaveBeenCalled()
  })
})

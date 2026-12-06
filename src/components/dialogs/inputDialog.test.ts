import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import InputDialog from './inputDialog.vue'

const stubs = {
  'v-dialog': { template: '<div><slot /></div>' },
  'v-card': { template: '<div><slot /></div>' },
  'v-card-title': { template: '<div data-testid="title"><slot /></div>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-divider': { template: '<hr />' },
  'v-text-field': {
    props: ['hint', 'errorMessages'],
    template: '<div><input /><small>{{ hint }}</small><em v-for="message in errorMessages" :key="message">{{ message }}</em></div>',
  },
  'v-spacer': { template: '<span />' },
  'v-btn': {
    props: ['color', 'variant', 'disabled', 'loading'],
    emits: ['click'],
    template: '<button :data-color="color" :data-variant="variant" :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
  },
}

describe('global input dialog validation', () => {
  it('uses a neutral title area and places cancel before confirm', () => {
    const wrapper = mount(InputDialog, {
      props: {
        title: '修改用户名',
        label: '用户名',
        hint: '请输入新的用户名',
        default_value: 'admin',
        confirm: vi.fn(),
        close: vi.fn(),
      },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    const title = wrapper.get('[data-testid="title"]')
    expect(title.classes()).toContain('server-input-dialog__header')
    expect(title.classes()).not.toContain('bg-primary')
    expect(title.classes()).not.toContain('text-white')
    expect(wrapper.text()).toContain('用户名')
    expect(wrapper.text()).toContain('请输入新的用户名')

    const buttons = wrapper.findAll('button')
    expect(buttons).toHaveLength(2)
    expect(buttons[0].attributes('data-color')).toBe('error')
    expect(buttons[1].attributes('data-color')).toBe('success')
  })

  it('blocks invalid email and marks the field before confirming', () => {
    const confirm = vi.fn()
    const wrapper = mount(InputDialog, {
      props: {
        title: 'Edit email',
        label: 'Email',
        type: 'email',
        confirm,
        close: vi.fn(),
      },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    const vm = wrapper.vm as any
    vm.value = 'invalid-email'
    vm.handleConfirm()

    expect(confirm).not.toHaveBeenCalled()
    expect(vm.errorMessages).toEqual(['common.validation.email'])
  })

  it('blocks out-of-range numbers and marks the field before confirming', () => {
    const confirm = vi.fn()
    const wrapper = mount(InputDialog, {
      props: {
        title: 'Max devices',
        label: 'Max devices',
        hint: 'userManagement.validation.maxLoginDevices',
        type: 'number',
        min: 1,
        max: 50,
        confirm,
        close: vi.fn(),
      },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    const vm = wrapper.vm as any
    vm.value = 0
    vm.handleConfirm()

    expect(confirm).not.toHaveBeenCalled()
    expect(vm.errorMessages).toEqual(['userManagement.validation.maxLoginDevices'])
  })

  it('keeps the dialog open and shows backend submit errors under the input', async () => {
    const confirm = vi.fn()
    const submit = vi.fn().mockRejectedValue({
      response: {
        data: {
          message: '密码不符合安全要求',
        },
      },
    })
    const wrapper = mount(InputDialog, {
      props: {
        title: 'Reset password',
        label: 'Password',
        type: 'password',
        submit,
        confirm,
        close: vi.fn(),
      },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    const vm = wrapper.vm as any
    vm.value = '123'
    await vm.handleConfirm()

    expect(submit).toHaveBeenCalledWith('123')
    expect(confirm).not.toHaveBeenCalled()
    expect(vm.errorMessages).toEqual(['Operation failed'])
    expect(vm.errorMessages.join(' ')).not.toContain('密码不符合安全要求')
    expect(vm.submitting).toBe(false)
  })
})

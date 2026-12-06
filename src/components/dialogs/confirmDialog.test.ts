import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ConfirmDialog from './confirmDialog.vue'

vi.mock('@/i18n', () => ({
  i18n: {
    global: {
      t: (key: string) => key,
    },
  },
}))

const stubs = {
  'v-dialog': { template: '<div><slot /></div>' },
  'v-card': { template: '<div><slot /></div>' },
  'v-card-title': { template: '<div data-testid="title"><slot /></div>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-divider': { template: '<hr />' },
  'v-spacer': { template: '<span />' },
  'v-btn': {
    props: ['color', 'variant'],
    emits: ['click'],
    template: '<button :data-color="color" :data-variant="variant" @click="$emit(\'click\')"><slot /></button>',
  },
  'v-icon': {
    props: ['icon', 'color'],
    template: '<i :data-icon="icon" :data-color="color" />',
  },
}

describe('confirmDialog', () => {
  it('uses a neutral title area and keeps the level on icon and confirm action only', async () => {
    const confirm = vi.fn()
    const close = vi.fn()
    const wrapper = mount(ConfirmDialog, {
      props: {
        title: '删除节点',
        description: '确认删除',
        confirm,
        close,
        level: 'warning',
      },
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    const title = wrapper.get('[data-testid="title"]')
    expect(title.classes()).toContain('server-confirm-dialog__header')
    expect(title.classes()).not.toContain('bg-primary')
    expect(title.classes()).not.toContain('text-white')
    expect(wrapper.get('i[data-icon="mdi-alert-outline"]').attributes('data-color')).toBe('warning')

    const buttons = wrapper.findAll('button')
    expect(buttons.map((button) => button.text())).toEqual(['common.actions.cancel', 'common.actions.confirm'])
    expect(buttons[1].attributes('data-color')).toBe('error')

    await buttons[0].trigger('click')
    expect(close).toHaveBeenCalledTimes(1)

    await buttons[1].trigger('click')
    expect(confirm).toHaveBeenCalledWith(true)
  })
})

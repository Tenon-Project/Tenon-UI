import { shallowMount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import MessageSnackbar from './message.vue'

function mountMessageSnackbar(props: {
  text: string
  type?: string
  timeout?: number
  confirm?: (result: { reason: 'dismissed' }) => void
}) {
  return shallowMount(MessageSnackbar, {
    props,
    global: {
      stubs: {
        'v-snackbar': {
          props: {
            color: String,
            contentClass: String,
            maxWidth: String,
            minWidth: Number,
            modelValue: Boolean,
            rounded: [String, Boolean, Number],
            timeout: Number,
            variant: String,
            vertical: Boolean,
          },
          template: `
            <div
              class="v-snackbar snackbar"
              :class="contentClass"
              :data-color="color"
              :data-variant="variant"
              :data-max-width="maxWidth"
              :data-min-width="String(minWidth)"
              :data-vertical="String(vertical)"
            >
              <slot />
              <slot name="actions" />
            </div>
          `,
        },
        'v-icon': {
          props: {
            icon: String,
            size: [String, Number],
          },
          template: '<i class="snackbar-icon" :data-icon="icon" />',
        },
        'v-btn': {
          props: {
            ariaLabel: String,
            color: String,
            icon: String,
          },
          emits: ['click'],
          template:
            '<button class="snackbar-close" type="button" :data-color="color" :data-icon="icon" @click="$emit(\'click\')" />',
        },
      },
    },
  })
}

describe('MessageSnackbar', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('renders clean compact surface card with neutral close button', () => {
    const wrapper = mountMessageSnackbar({
      text: 'API错误：用户名或密码错误',
      type: 'error',
      timeout: 0,
    })

    const snackbar = wrapper.get('.snackbar')

    expect(snackbar.text()).toContain('API错误：用户名或密码错误')
    expect(snackbar.classes()).toContain('app-message-snackbar')
    expect(snackbar.classes()).toContain('app-message-snackbar--error')
    expect(snackbar.attributes('data-color')).toBe('surface')
    expect(snackbar.attributes('data-variant')).toBe('elevated')
    expect(snackbar.attributes('data-min-width')).toBe('0')
    expect(snackbar.attributes('data-max-width')).toBe('calc(100vw - 32px)')
    expect(snackbar.attributes('data-vertical')).toBe('false')
    expect(wrapper.get('.snackbar-icon').attributes('data-icon')).toBe('mdi-close-circle')
    expect(wrapper.get('.snackbar-close').attributes('data-color')).toBe('on-surface')
    expect(wrapper.get('.snackbar-close').attributes('data-icon')).toBe('mdi-close')
  })

  it.each([
    { type: 'info', variantClass: 'app-message-snackbar--info', icon: 'mdi-information' },
    { type: 'success', variantClass: 'app-message-snackbar--success', icon: 'mdi-check-circle' },
    { type: 'warning', variantClass: 'app-message-snackbar--warning', icon: 'mdi-alert-circle' },
    { type: 'unknown', variantClass: 'app-message-snackbar--default', icon: 'mdi-information-outline' },
  ])('maps $type notifications to crisp semantic icon without boxy background', ({ type, variantClass, icon }) => {
    const wrapper = mountMessageSnackbar({
      text: '您有一条新消息',
      type,
      timeout: 3000,
    })

    const snackbar = wrapper.get('.snackbar')
    expect(snackbar.classes()).toContain('app-message-snackbar')
    expect(snackbar.classes()).toContain(variantClass)
    expect(snackbar.attributes('data-color')).toBe('surface')
    expect(wrapper.get('.snackbar-icon').attributes('data-icon')).toBe(icon)
  })

  it('positions toast below visible app header and falls back to 16px without header', () => {
    const noHeaderWrapper = mountMessageSnackbar({ text: '登录提示', type: 'info' })
    expect(noHeaderWrapper.get('.snackbar').attributes('style')).toContain('--sm-toast-top: 16px;')

    const header = document.createElement('header')
    header.className = 'app-header'
    vi.spyOn(header, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      left: 0,
      right: 1280,
      bottom: 64,
      width: 1280,
      height: 64,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
    document.body.appendChild(header)

    const withHeaderWrapper = mountMessageSnackbar({ text: '您有一条新消息', type: 'info' })
    expect(withHeaderWrapper.get('.snackbar').attributes('style')).toContain('--sm-toast-top: 76px;')
  })

  it('resolves confirm callback once when snackbar updates to closed', () => {
    const confirm = vi.fn()
    const wrapper = mountMessageSnackbar({
      text: '操作成功',
      type: 'success',
      timeout: 3000,
      confirm,
    })

    wrapper.vm.onSnackbarUpdate(false)
    wrapper.vm.onSnackbarUpdate(false)

    expect(confirm).toHaveBeenCalledTimes(1)
    expect(confirm).toHaveBeenCalledWith({ reason: 'dismissed' })
  })
})

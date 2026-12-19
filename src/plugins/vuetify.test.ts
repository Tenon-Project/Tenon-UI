import { mount } from '@vue/test-utils'
import { defineComponent, nextTick } from 'vue'
import { describe, expect, it } from 'vitest'

import vuetify from './vuetify'

/**
 * Vuetify 全局默认值回归。
 *
 * `v-switch` 未显式传 `color` 时，选中与未选中的轨道都保持 surface-variant 灰色，
 * 用户无法从颜色区分开关状态；主题主色必须由全局默认值兜底。
 */
describe('vuetify 全局默认值', () => {
  it('开关默认使用主题主色', () => {
    expect(vuetify.defaults.value?.VSwitch).toMatchObject({ color: 'primary' })
  })

  it('开关选中后轨道渲染主题主色背景类', async () => {
    const wrapper = mount(defineComponent({
      template: '<v-switch v-model="checked" />',
      data: () => ({ checked: false }),
    }), { global: { plugins: [vuetify] } })

    expect(wrapper.get('.v-switch__track').classes()).not.toContain('bg-primary')

    ;(wrapper.vm as unknown as { checked: boolean }).checked = true
    await nextTick()

    expect(wrapper.get('.v-switch__track').classes()).toContain('bg-primary')
    wrapper.unmount()
  })
})

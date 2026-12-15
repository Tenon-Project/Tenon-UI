import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import AppAnimatedNumber from './AppAnimatedNumber.vue'

const cancel = vi.hoisted(() => vi.fn())
vi.mock('@/shared/motion/animePresets', () => ({
  animateNumberValue: () => ({ cancel }),
}))

it('cancels stale number updates on replacement, missing data and unmount', async () => {
  const wrapper = mount(AppAnimatedNumber, { props: { value: 1, suffix: '%' } })
  await wrapper.setProps({ value: 8 })
  await wrapper.setProps({ value: 9 })
  expect(cancel).toHaveBeenCalledTimes(1)
  await wrapper.setProps({ value: null })
  expect(cancel).toHaveBeenCalledTimes(2)
  expect(wrapper.text()).toBe('-')
  await wrapper.setProps({ value: 42 })
  expect(wrapper.text()).toBe('42%')
  await wrapper.setProps({ value: 50 })
  wrapper.unmount()
  expect(cancel).toHaveBeenCalledTimes(3)
})

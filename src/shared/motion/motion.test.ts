import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import {
  MOTION_STORAGE_KEY,
  cycleMotionPreference,
  initMotionPreference,
  isReducedMotion,
  setMotionPreference,
  useMotionPreference,
} from './preference'
import AppSkeleton from '@/components/common/AppSkeleton.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppErrorState from '@/components/common/AppErrorState.vue'
import AppAnimatedNumber from '@/components/common/AppAnimatedNumber.vue'

describe('motion preference', () => {
  beforeEach(() => {
    window.localStorage.clear()
    delete document.documentElement.dataset.motion
    setMotionPreference('system')
  })

  it('persists tri-state preference and updates document dataset', () => {
    setMotionPreference('reduced')
    expect(window.localStorage.getItem(MOTION_STORAGE_KEY)).toBe('reduced')
    expect(document.documentElement.dataset.motion).toBe('reduced')
    expect(isReducedMotion()).toBe(true)

    setMotionPreference('full')
    expect(document.documentElement.dataset.motion).toBe('full')
    expect(isReducedMotion()).toBe(false)

    expect(initMotionPreference()).toBe('full')
  })

  it('cycles cleanly through system -> full -> reduced -> system', () => {
    expect(cycleMotionPreference()).toBe('full')
    expect(cycleMotionPreference()).toBe('reduced')
    expect(cycleMotionPreference()).toBe('system')
  })

  it('respects matchMedia prefers-reduced-motion when set to system', () => {
    const original = window.matchMedia
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }) as unknown as typeof window.matchMedia
    try {
      setMotionPreference('system')
      expect(isReducedMotion()).toBe(true)
      const { effectiveReduced } = useMotionPreference()
      expect(effectiveReduced.value).toBeTypeOf('boolean')
    } finally {
      window.matchMedia = original
    }
  })
})

describe('shared motion state components', () => {
  const globalConfig = {
    mocks: {
      $t: (key: string) => key,
    },
    stubs: {
      'v-icon': { template: '<i />' },
      'v-btn': { template: '<button type="button"><slot /></button>' },
    },
  }

  it('renders AppSkeleton variants immediately with busy status', () => {
    const wrapper = mount(AppSkeleton, {
      props: { variant: 'cards', rows: 3 },
      global: globalConfig,
    })
    expect(wrapper.find('[data-test="app-skeleton"]').attributes('aria-busy')).toBe('true')
    expect(wrapper.findAll('.app-skeleton__card')).toHaveLength(3)
  })

  it('renders AppEmptyState and emits action', async () => {
    const wrapper = mount(AppEmptyState, {
      props: { title: 'Empty', description: 'Nothing here', actionText: 'Create' },
      global: globalConfig,
    })
    expect(wrapper.text()).toContain('Empty')
    await wrapper.find('button').trigger('click')
    expect(wrapper.emitted('action')).toHaveLength(1)
  })

  it('renders AppErrorState and emits retry without blocking', async () => {
    const wrapper = mount(AppErrorState, {
      props: { title: 'Load failed', description: 'Network timeout' },
      global: globalConfig,
    })
    expect(wrapper.find('[data-test="app-error-state"]').attributes('role')).toBe('alert')
    await wrapper.find('button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })

  it('renders AppAnimatedNumber with formatting, cancels cleanly on null, and updates immediately under reduced motion', async () => {
    setMotionPreference('reduced')
    const wrapper = mount(AppAnimatedNumber, {
      props: { value: 98.4, decimals: 1, suffix: '%' },
    })
    expect(wrapper.text()).toBe('98.4%')
    await wrapper.setProps({ value: null })
    expect(wrapper.text()).toBe('-')
    await wrapper.setProps({ value: 99.6 })
    expect(wrapper.text()).toBe('99.6%')
  })

  it('renders specialized table-rows and node-cards AppSkeleton variants without duplicate headers', () => {
    const rowsWrapper = mount(AppSkeleton, {
      props: { variant: 'table-rows', rows: 4, columns: 9 },
      global: globalConfig,
    })
    expect(rowsWrapper.find('.app-skeleton__table-header').exists()).toBe(false)
    expect(rowsWrapper.findAll('.app-skeleton__table-row')).toHaveLength(4)
    expect(rowsWrapper.findAll('.app-skeleton__table-row')[0].findAll('.tenon-skeleton-block')).toHaveLength(9)

    const nodeCardsWrapper = mount(AppSkeleton, {
      props: { variant: 'node-cards', rows: 3 },
      global: globalConfig,
    })
    expect(nodeCardsWrapper.findAll('.app-skeleton__node-card')).toHaveLength(3)
  })
})

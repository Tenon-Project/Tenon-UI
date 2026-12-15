import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSchedulerOverviewApi: vi.fn(),
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => `${key}${params ? JSON.stringify(params) : ''}` }),
  }
})

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: vi.fn(),
    showError: vi.fn(),
  },
}))

vi.mock('@/shared/api/scheduler', () => ({
  getSchedulerOverviewApi: (...args: any[]) => mocks.getSchedulerOverviewApi(...args),
}))

import SchedulerJobs from './SchedulerJobs.vue'

const stubs = {
  'v-container': { template: '<main><slot /></main>' },
  'v-btn': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
  'v-icon': { template: '<i />' },
  'v-alert': { template: '<div role="alert"><slot /></div>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-data-table': {
    props: ['items', 'headers'],
    template: '<section data-testid="jobs-table"><div v-for="item in items" :key="item.job_id">{{ item.job_id }}|{{ item.running }}</div></section>',
  },
}

async function mountPage() {
  const wrapper = mount(SchedulerJobs, {
    global: {
      mocks: { $t: (key: string, params?: Record<string, unknown>) => `${key}${params ? JSON.stringify(params) : ''}` },
      stubs,
    },
  })
  await flushPromises()
  return wrapper
}

const sampleOverview = {
  runner_active: true,
  total: 2,
  running: 1,
  builtin_count: 1,
  plugin_count: 1,
  jobs: [
    {
      job_id: 'node_manager.alarm_trends',
      owner: 'node_manager',
      source: 'builtin',
      kind: 'interval',
      schedule: 'every 60s',
      description: '节点告警趋势聚合',
      running: false,
    },
    {
      job_id: 'plugin:sample-plugin:state-reconciler',
      owner: 'sample-plugin',
      source: 'plugin',
      kind: 'interval',
      schedule: 'every 60s',
      description: 'sample_plugin.reconcile_states',
      task_type: 'sample_plugin.reconcile_states',
      payload: {},
      single_instance: true,
      running: true,
    },
  ],
}

describe('SchedulerJobs', () => {
  beforeEach(() => {
    mocks.getSchedulerOverviewApi.mockReset()
  })

  it('renders overview stats and job rows', async () => {
    mocks.getSchedulerOverviewApi.mockResolvedValue({ data: sampleOverview })
    const wrapper = await mountPage()
    expect(mocks.getSchedulerOverviewApi).toHaveBeenCalledTimes(1)
    const table = wrapper.find('[data-testid="jobs-table"]')
    expect(table.text()).toContain('node_manager.alarm_trends')
    expect(table.text()).toContain('plugin:sample-plugin:state-reconciler')
    expect(table.text()).toContain('false')
    expect(table.text()).toContain('true')
  })

  it('shows error alert when API fails', async () => {
    mocks.getSchedulerOverviewApi.mockRejectedValue({ response: { data: { message: 'boom' } } })
    const wrapper = await mountPage()
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toContain('boom')
    expect(wrapper.find('.scheduler-summary-grid').exists()).toBe(false)
    expect(wrapper.find('[data-testid="jobs-table"]').exists()).toBe(false)
    mocks.getSchedulerOverviewApi.mockResolvedValue({ data: sampleOverview })
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.find('.scheduler-summary-grid').text()).toContain('scheduler.jobs.fields.running')
  })

  it('reserves summary tiles on first load and keeps rows during refresh', async () => {
    let complete!: () => void
    mocks.getSchedulerOverviewApi.mockImplementation(() => new Promise(resolve => {
      complete = () => resolve({ data: sampleOverview })
    }))
    const wrapper = await mountPage()
    expect(wrapper.findAll('[aria-busy="true"] .scheduler-summary-tile')).toHaveLength(4)
    expect(wrapper.text()).not.toContain('scheduler.jobs.fields.stopped')
    complete()
    await flushPromises()
    await wrapper.find('button').trigger('click')
    expect(wrapper.find('.scheduler-summary-grid').attributes('aria-busy')).toBeUndefined()
    expect(wrapper.text()).toContain('node_manager.alarm_trends')
    complete()
    await flushPromises()
  })

  it('refreshes on button click', async () => {
    mocks.getSchedulerOverviewApi.mockImplementation(async () => ({ data: sampleOverview }))
    const wrapper = await mountPage()
    const initialCalls = mocks.getSchedulerOverviewApi.mock.calls.length
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(mocks.getSchedulerOverviewApi.mock.calls.length).toBeGreaterThan(initialCalls)
  })

  it('handles empty jobs list', async () => {
    mocks.getSchedulerOverviewApi.mockResolvedValue({
      data: { runner_active: false, total: 0, running: 0, builtin_count: 0, plugin_count: 0, jobs: [] },
    })
    const wrapper = await mountPage()
    const table = wrapper.find('[data-testid="jobs-table"]')
    expect(table.text()).toBe('')
  })
})

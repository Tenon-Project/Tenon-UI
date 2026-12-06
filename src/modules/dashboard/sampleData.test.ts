import { describe, expect, it } from 'vitest'
import { buildDashboardSampleData, isDashboardModuleDataEmpty } from './sampleData'

describe('dashboard sampleData', () => {
  it('detects empty vs populated dashboard module data', () => {
    expect(isDashboardModuleDataEmpty(undefined)).toBe(true)
    expect(isDashboardModuleDataEmpty({})).toBe(true)
    expect(isDashboardModuleDataEmpty({ summary: {}, items: [] })).toBe(true)
    expect(isDashboardModuleDataEmpty({ summary: { total: 4 } })).toBe(false)
    expect(isDashboardModuleDataEmpty({ items: [{ id: 1 }] })).toBe(false)
    expect(isDashboardModuleDataEmpty({ unavailable: true })).toBe(false)
  })

  it('builds structured preview data for builtin modules', () => {
    const stats = buildDashboardSampleData('builtin.statistics')
    expect(stats.__isSamplePreview).toBe(true)
    expect(Object.keys((stats.summary?.api_calls as Record<string, number>) || {}).length).toBe(7)

    const nodes = buildDashboardSampleData('builtin.node_list')
    expect(nodes.__isSamplePreview).toBe(true)
    expect(nodes.items?.length).toBeGreaterThan(0)
  })

  it('generates generic preview data for plugin/custom modules from dataSource fields', () => {
    const custom = buildDashboardSampleData('plugin.custom_metric', {
      sourceKey: 'plugin.custom',
      fields: [
        { key: 'total_jobs', label: '任务总数', type: 'number' },
        { key: 'success_rate', label: '成功率', unit: '%' },
        { key: 'job_trend', label: '趋势' },
      ],
    })
    expect(custom.__isSamplePreview).toBe(true)
    expect(typeof custom.summary?.total_jobs).toBe('number')
    expect(typeof custom.summary?.success_rate).toBe('number')
    expect(typeof custom.summary?.job_trend).toBe('object')
  })
})

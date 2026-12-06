import { flushPromises, shallowMount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { visibleDashboardModules } from '../../src/modules/dashboard/visibleLayout'
import type { DashboardLayoutItem } from '../../src/modules/dashboard/layout'
import DashboardCanvas from '../../src/components/dashboard/customizer/DashboardCanvas.vue'

const definitions = [{ moduleType: 'fixture.allowed' }]
const layout = [
  { id: 'restricted', moduleType: 'fixture.restricted', x: 0, y: 0, w: 12, h: 3 },
  { id: 'left', moduleType: 'fixture.allowed', x: 0, y: 3, w: 6, h: 5 },
  { id: 'right', moduleType: 'fixture.allowed', x: 6, y: 3, w: 6, h: 4 },
  { id: 'bottom', moduleType: 'fixture.allowed', x: 0, y: 10, w: 12, h: 2 },
] satisfies DashboardLayoutItem[]

describe('仪表盘权限与网格投影', () => {
  it('不渲染无权定义，移除全空行且保留列、尺寸与原始布局', () => {
    const before = JSON.stringify(layout)
    const result = visibleDashboardModules(layout, definitions)
    expect(result.map(item => [item.id, item.y])).toEqual([['left', 0], ['right', 0], ['bottom', 5]])
    expect(result[1]).toMatchObject({ x: 6, w: 6, h: 4 })
    expect(JSON.stringify(layout)).toBe(before)
  })
  it('隐藏和服务器不可用项不占网格，服务错误仍由模块呈现', () => {
    const items = layout.map(item => item.id === 'left' ? { ...item, hidden: true } : item)
    const result = visibleDashboardModules(items, definitions, { right: { unavailable: true }, bottom: { unavailable: false } })
    expect(result).toHaveLength(1); expect(result[0]).toMatchObject({ id: 'bottom', y: 0 })
    expect(visibleDashboardModules(layout, definitions, { bottom: { error: 'upstream unavailable' } })).toHaveLength(3)
    expect(visibleDashboardModules(layout, []).length).toBe(0)
  })
  it('实际画布在权限目录变化后重算，查看不回写，编辑保留原位置以恢复配置', async () => {
    const wrapper = shallowMount(DashboardCanvas, { props: { layout: { modules: layout }, modules: definitions }, global: { mocks: { $t: (key: string) => key } } })
    await flushPromises()
    expect(wrapper.findAll('.dashboard-canvas__cell')).toHaveLength(3)
    expect(wrapper.findAll('.dashboard-canvas__cell')[0]!.attributes('style')).toContain('grid-row: 1 / span 5')
    expect(wrapper.emitted('update-layout')).toBeUndefined()
    await wrapper.setProps({ modules: [] }); expect(wrapper.findAll('.dashboard-canvas__cell')).toHaveLength(0)
    await wrapper.setProps({ modules: definitions, editMode: true })
    expect(wrapper.findAll('.dashboard-canvas__cell')).toHaveLength(4)
    expect(wrapper.findAll('.dashboard-canvas__cell')[1]!.attributes('style')).toContain('grid-row: 4 / span 5')
    wrapper.unmount()
  })
})

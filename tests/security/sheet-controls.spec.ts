import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { PluginExpandableTitle, PluginSheetHandle } from '@/shared/plugin-sdk/sheet-controls'

describe('公共面板展示边界', () => {
  it('资源标题和可访问标签按文本展示', () => {
    const value = '<img src=x onerror="alert(1)">'
    const title = mount(PluginExpandableTitle, { props: { title: value, expandLabel: value, collapseLabel: value } })
    expect(title.find('img').exists()).toBe(false)
    expect(title.text()).toBe(value)
    expect(title.get('button').attributes('aria-label')).toBe(value)
    const handle = mount(PluginSheetHandle, { props: { label: value } })
    expect(handle.find('img').exists()).toBe(false)
    expect(handle.get('button').attributes('aria-label')).toBe(value)
    title.unmount()
    handle.unmount()
  })

  it('关闭只发布界面事件', async () => {
    const wrapper = mount(PluginSheetHandle, { props: { label: 'Close' } })
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('close')).toEqual([[]])
    wrapper.unmount()
  })
})

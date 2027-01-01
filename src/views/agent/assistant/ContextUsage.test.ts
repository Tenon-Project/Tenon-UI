import { mount,flushPromises } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import { describe,expect,it } from 'vitest'
import ContextUsage from '@/views/agent/assistant/ContextUsage.vue'
import type { AgentContextStatus } from '@/views/agent/types/session'
import { createTestI18n } from '@/tests/createTestI18n'

/** 挂载实际弹层组件及主题上下文。 */
function panel(status:AgentContextStatus | null, canCompact=false) {
  return mount(ContextUsage,{props:{status,canCompact},attachTo:document.body,global:{plugins:[createVuetify(),createTestI18n()]}})
}
describe('context capacity popover',()=>{
  it('无用量数据不显示入口，零用量仍可读取，未知分类不捏造',async()=>{
    const wrapper=panel(null)
    expect(wrapper.find('button').exists()).toBe(false)
    await wrapper.setProps({status:{current_tokens:0,window_tokens:128000,usage_ratio:0}})
    await wrapper.get('button').trigger('click',{detail:1})
    await flushPromises()
    const content=document.querySelector('[data-test="context-capacity-popover"]')
    expect(content?.textContent).toContain('0.0%')
    expect(content?.querySelectorAll('dl > div')).toHaveLength(0)
    expect(content?.querySelector('footer')).toBeNull()
    wrapper.unmount()
  })
  it('没有配置窗口时保留真实计数，超过配置时仅限制进度条宽度',async()=>{
    const wrapper=panel({current_tokens:82000},true)
    await wrapper.get('button').trigger('click',{detail:1})
    await flushPromises()
    const content=document.querySelector('[data-test="context-capacity-popover"]')!
    expect(content.querySelector('header')?.textContent).toContain(' / —')
    expect(content.querySelector('header')?.textContent).not.toContain('%')
    expect(content.querySelector('button')).not.toBeNull()
    await wrapper.setProps({status:{current_tokens:82000,window_tokens:32000,usage_ratio:1}})
    expect(content.querySelector('header')?.textContent).toContain('256.3%')
    expect(content.querySelector<HTMLElement>('.aui-context-usage__bar > span')?.style.width).toBe('100%')
    wrapper.unmount()
  })
  it('键盘打开后可操作压缩，等待压缩时禁止重复提交',async()=>{
    const wrapper=panel({current_tokens:100,window_tokens:200,cache_hit_ratio:1.2},true)
    await wrapper.get('button').trigger('click',{detail:0})
    await flushPromises()
    const button=document.querySelector<HTMLButtonElement>('[data-test="context-capacity-popover"] > button')
    expect(document.activeElement).toBe(button)
    button?.click()
    expect(wrapper.emitted('compact')).toEqual([[]])
    await wrapper.setProps({compacting:true})
    expect(button?.disabled).toBe(true)
    expect(document.querySelector('footer')?.textContent).toContain('100.0%')
    wrapper.unmount()
  })
})

import {flushPromises,mount} from '@vue/test-utils'
import {beforeEach,describe,expect,it,vi} from 'vitest'
import i18n from '@/i18n'
vi.mock('@/scripts/utils/message',()=>({default:{showSuccess:vi.fn(),showError:vi.fn(),showInfo:vi.fn()}}))
import ProviderManager from '@/views/agent/components/ProviderManager.vue'

const api=vi.hoisted(()=>({createAgentProvider:vi.fn(),deleteAgentProvider:vi.fn(),listAgentProviders:vi.fn(),testAgentProvider:vi.fn(),testAgentProviderConfig:vi.fn(),updateAgentProvider:vi.fn()}))
vi.mock('@/views/agent/services/agentConfigApi.ts',()=>api)
beforeEach(()=>{vi.resetAllMocks();i18n.global.locale.value='zh-CN';api.listAgentProviders.mockResolvedValue([])})
async function editor(){
  const wrapper=mount(ProviderManager,{props:{apiBase:'/api/agent',canManageGlobal:true},global:{plugins:[i18n],stubs:{AgentDangerConfirmDialog:true}}})
  await flushPromises()
  await wrapper.findAll('button').find(button=>button.text()==='添加供应商')!.trigger('click')
  await wrapper.get('[name=base-url]').setValue('https://first.invalid/v1')
  return wrapper
}
describe('供应商配置的异步边界',()=>{
  it('取消后迟到的模型列表不能写入新草稿',async()=>{
    let finish!:(value:unknown)=>void
    api.testAgentProviderConfig.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
    const wrapper=await editor()
    await wrapper.get('[data-test=provider-fetch-models-2]').trigger('click')
    expect(wrapper.emitted('busy')?.at(-1)).toEqual([true])
    await wrapper.findAll('button').find(button=>button.text()==='取消')!.trigger('click')
    await wrapper.findAll('button').find(button=>button.text()==='添加供应商')!.trigger('click')
    finish({models:[{name:'stale-model'}]});await flushPromises()
    expect(wrapper.text()).not.toContain('stale-model')
    expect(wrapper.emitted('busy')?.at(-1)).toEqual([false])
    wrapper.unmount()
  })
  it('修改端点后不合并旧端点返回的模型',async()=>{
    let finish!:(value:unknown)=>void
    api.testAgentProviderConfig.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
    const wrapper=await editor()
    await wrapper.get('[data-test=provider-fetch-models-2]').trigger('click')
    await wrapper.get('[name=base-url]').setValue('https://second.invalid/v1')
    finish({models:[{name:'old-endpoint-model'}]});await flushPromises()
    expect(wrapper.text()).not.toContain('old-endpoint-model')
    expect(wrapper.get('[data-test=provider-fetch-models-2]').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })
  it('保存失败保留输入，重试复用创建幂等键',async()=>{
    api.createAgentProvider.mockRejectedValueOnce(new Error('response lost')).mockResolvedValueOnce({})
    const wrapper=await editor()
    await wrapper.get('[name=provider-key]').setValue('example')
    await wrapper.get('[name=display-name]').setValue('测试供应商')
    await wrapper.get('[name=api-key]').setValue('test-only-key')
    await wrapper.get('[data-test=provider-add-model]').trigger('click')
    await wrapper.get('[name=model-name]').setValue('test-model')
    await wrapper.get('form').trigger('submit')
    await wrapper.get('form').trigger('submit');await flushPromises()
    expect(wrapper.get('[name=api-key]').element).toHaveProperty('value','test-only-key')
    await wrapper.get('form').trigger('submit');await flushPromises()
    expect(api.createAgentProvider).toHaveBeenCalledTimes(2)
    expect(api.createAgentProvider.mock.calls[0]![1].idempotency_key).toBe(api.createAgentProvider.mock.calls[1]![1].idempotency_key)
    expect(wrapper.find('[name=api-key]').exists()).toBe(false)
    wrapper.unmount()
  })
})

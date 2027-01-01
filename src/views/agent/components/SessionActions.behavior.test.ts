import {mount,flushPromises} from '@vue/test-utils'
import {createPinia} from 'pinia'
import {createVuetify} from 'vuetify'
import {createRouter,createMemoryHistory} from 'vue-router'
import {beforeEach,describe,expect,it,vi} from 'vitest'
import SessionActions from '@/views/agent/components/SessionActions.vue'
import i18n from '@/i18n'
const api=vi.hoisted(()=>({getSession:vi.fn(),sessionAction:vi.fn(),deleteSession:vi.fn(),listSessionShares:vi.fn(),createSessionShare:vi.fn(),revokeSessionShare:vi.fn()}))
const notify=vi.hoisted(()=>({showSuccess:vi.fn(),showError:vi.fn()}))
vi.mock('@/views/agent/services/apiClient',()=>({createAgentApiClient:()=>api}))
vi.mock('@/scripts/utils/message',()=>({default:notify}))
beforeEach(()=>{vi.resetAllMocks();i18n.global.locale.value='zh-CN';api.getSession.mockResolvedValue({id:'101',title:'原会话',version:3});api.listSessionShares.mockResolvedValue({list:[]})})
async function setup(action:'rename'|'share'|'delete'|'fork'){
  const router=createRouter({history:createMemoryHistory(),routes:[{path:'/',component:{template:'<div />'}},{path:'/agent/share/:shareId',name:'agent-share',component:{template:'<div />'}}]})
  await router.push('/')
  const wrapper=mount(SessionActions,{props:{apiBase:'/api/agent',request:{id:'101',action}},attachTo:document.body,global:{plugins:[createPinia(),createVuetify(),router,i18n]}})
  await flushPromises();return wrapper
}
describe('会话动作确认与重试',()=>{
  it('分叉结果未确认时可用原请求重试，不创建第二个逻辑请求',async()=>{
    api.sessionAction.mockRejectedValueOnce(new Error('response lost')).mockResolvedValueOnce({id:'102',title:'原会话 · 分叉会话',version:1})
    const wrapper=await setup('fork')
    expect(wrapper.get('dialog').attributes('open')).toBeDefined()
    const first=api.sessionAction.mock.calls[0]![1]
    expect(first.title).toContain('分叉')
    await wrapper.get('form').trigger('submit');await flushPromises()
    expect(api.sessionAction.mock.calls[1]![1]).toEqual(first)
    expect(wrapper.emitted('select')?.at(-1)).toEqual(['102'])
    wrapper.unmount()
  })
  it('重命名失败保留输入，成功使用服务端版本回执',async()=>{
    api.sessionAction.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({id:'101',title:'修改后',version:4})
    const wrapper=await setup('rename')
    await wrapper.get('input').setValue('修改后')
    await wrapper.get('form').trigger('submit');await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toContain('会话操作失败')
    expect(wrapper.get('input').element).toHaveProperty('value','修改后')
    await wrapper.get('form').trigger('submit');await flushPromises()
    expect(api.sessionAction).toHaveBeenLastCalledWith('101',{action:'rename',title:'修改后',expected_version:3})
    expect(wrapper.emitted('updated')?.at(-1)?.[0]).toMatchObject({version:4})
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
    wrapper.unmount()
  })
  it('分享重试沿用请求标识，复制链接将凭证放在片段',async()=>{
    const share={id:'public-share-id',token:'private-signature-token',expires_at:new Date(Date.now()+7*86400000).toISOString(),created_at:new Date().toISOString(),revoked:false,title:'原会话'}
    api.createSessionShare.mockRejectedValueOnce(new Error('response lost')).mockResolvedValueOnce(share)
    const copy=vi.fn().mockResolvedValue(undefined)
    vi.spyOn(navigator,'clipboard','get').mockReturnValue({writeText:copy} as unknown as Clipboard)
    const wrapper=await setup('share')
    await wrapper.get('form').trigger('submit');await flushPromises()
    await wrapper.get('form').trigger('submit');await flushPromises()
    expect(api.createSessionShare.mock.calls[0]![1].client_request_id).toBe(api.createSessionShare.mock.calls[1]![1].client_request_id)
    await wrapper.findAll('button').find(button=>button.text()==='复制链接')!.trigger('click');await flushPromises()
    const link=new URL(copy.mock.calls[0]![0])
    expect(link.pathname).toBe('/agent/share/public-share-id')
    expect(link.search).not.toContain(share.token)
    expect(link.hash).toBe('#'+share.token)
    wrapper.unmount();vi.restoreAllMocks()
  })
  it('删除失败保持确认框，不发送本地删除回执',async()=>{
    api.deleteSession.mockRejectedValue({response:{data:{status:0,message:{key:'agent.sessions.conflict'},code:'CONFLICT'}}})
    const wrapper=await setup('delete')
    await wrapper.get('form').trigger('submit');await flushPromises()
    expect(wrapper.get('dialog').attributes('open')).toBeDefined()
    expect(wrapper.emitted('deleted')).toBeUndefined()
    expect(wrapper.get('[role=alert]').text()).toContain('会话已更新')
    wrapper.unmount()
  })
})

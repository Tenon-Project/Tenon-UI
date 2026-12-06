import {flushPromises,mount} from '@vue/test-utils'
import {beforeEach,expect,it,vi} from 'vitest'
import i18n from '@/i18n'
vi.mock('@/scripts/utils/message',()=>({default:{showSuccess:vi.fn(),showError:vi.fn(),showInfo:vi.fn()}}))
import MCPManager from '@/views/agent/components/MCPManager.vue'
const api=vi.hoisted(()=>({deleteAgentMcpServer:vi.fn(),listAgentMcpServers:vi.fn(),saveAgentMcpServer:vi.fn()}))
vi.mock('@/views/agent/services/agentConfigApi.ts',()=>api)
beforeEach(()=>{
  vi.resetAllMocks();i18n.global.locale.value='zh-CN'
  api.listAgentMcpServers.mockResolvedValue([{id:1,server_key:'sample',display_name:'测试连接',endpoint_url:'https://example.invalid/mcp',transport_type:'http',has_credential:true,version:2,enabled:true,scope:'global',metadata:{tools:[]}}])
  api.saveAgentMcpServer.mockResolvedValue(undefined)
})
it('MCP 配置不展示或提交凭据引用',async()=>{
  const wrapper=mount(MCPManager,{props:{apiBase:'/api/agent',canManageGlobal:true},global:{plugins:[i18n],stubs:{AgentDangerConfirmDialog:true}}})
  await flushPromises()
  await wrapper.findAll('button').find(button=>button.text()==='编辑')!.trigger('click')
  expect(wrapper.find('[name=mcp-secret-ref]').exists()).toBe(false)
  await wrapper.get('form').trigger('submit');await flushPromises()
  expect(api.saveAgentMcpServer).toHaveBeenCalledOnce()
  const payload=api.saveAgentMcpServer.mock.calls[0]![2]
  expect(payload).not.toHaveProperty('secret_ref')
  expect(payload).not.toHaveProperty('clear_secret')
  expect(payload).not.toHaveProperty('has_secret')
  wrapper.unmount()
})


it('MCP 凭据按保留、替换、清除三态提交且不回显明文', async () => {
  const wrapper = mount(MCPManager, { props: { apiBase: '/api/agent', canManageGlobal: true }, global: { plugins: [i18n], stubs: { AgentDangerConfirmDialog: true, AgentExtensionInstallDialog: true } } })
  await flushPromises()
  // 列表首行 has_credential=true（mock 数据）
  await wrapper.findAll('button').find((button) => button.text() === '编辑')!.trigger('click')
  await flushPromises()
  expect(wrapper.find('[data-test=agent-mcp-credential-configured]').exists()).toBe(true)

  // 1) 不碰凭据字段 → 保留（payload 无 credential / clear_credential）
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  let payload = api.saveAgentMcpServer.mock.calls.at(-1)![2]
  expect(payload).not.toHaveProperty('credential')
  expect(payload).not.toHaveProperty('clear_credential')

  // 保存成功后表单关闭；后续每次重新打开编辑再改凭据。
  const reopen = async () => {
    await wrapper.findAll('button').find((button) => button.text() === '编辑')!.trigger('click')
    await flushPromises()
  }

  // 2) 填写新凭据 → 替换
  await reopen()
  await wrapper.get('[data-test=agent-mcp-credential-input]').setValue('new-secret')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  payload = api.saveAgentMcpServer.mock.calls.at(-1)![2]
  expect(payload.credential).toMatchObject({ value: 'new-secret', header_name: 'Authorization', header_prefix: 'Bearer' })

  // 3) 显式清除 → 删除
  await reopen()
  await wrapper.get('[data-test=agent-mcp-clear-credential-switch]').setValue(true)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  payload = api.saveAgentMcpServer.mock.calls.at(-1)![2]
  expect(payload.clear_credential).toBe(true)
  expect(payload).not.toHaveProperty('credential')
  wrapper.unmount()
})


it('stdio 连接显示沙箱命令输入且提交带 command，不要求端点', async () => {
  const wrapper = mount(MCPManager, { props: { apiBase: '/api/agent', canManageGlobal: true }, global: { plugins: [i18n], stubs: { AgentDangerConfirmDialog: true, AgentExtensionInstallDialog: true } } })
  await flushPromises()
  await wrapper.findAll('button').find((button) => button.text() === '新建')!.trigger('click')
  await flushPromises()
  await wrapper.get('[data-test=agent-mcp-transport-input]').setValue('stdio')
  await flushPromises()
  // stdio：命令输入可见、端点与凭据区隐藏
  expect(wrapper.find('[data-test=agent-mcp-command-input]').exists()).toBe(true)
  expect(wrapper.find('[data-test=agent-mcp-endpoint-input]').exists()).toBe(false)
  expect(wrapper.find('[data-test=agent-mcp-credential]').exists()).toBe(false)

  await wrapper.get('[data-test=agent-mcp-key-input]').setValue('stdio-sample')
  await wrapper.get('[data-test=agent-mcp-name-input]').setValue('沙箱示例')
  await wrapper.get('[data-test=agent-mcp-command-input]').setValue('npx -y @modelcontextprotocol/server-everything')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  const payload = api.saveAgentMcpServer.mock.calls.at(-1)![2]
  expect(payload.transport_type).toBe('stdio')
  expect(payload.metadata.command).toEqual(['npx', '-y', '@modelcontextprotocol/server-everything'])
  expect(payload.endpoint_url ?? '').toBe('')
  wrapper.unmount()
})

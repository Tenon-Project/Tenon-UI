import {beforeEach,expect,it,vi} from 'vitest'
import {createAgentApiClient} from '@/views/agent/services/apiClient'
const request=vi.hoisted(()=>vi.fn())
vi.mock('@/shared/api/http',()=>({default:{request}}))
beforeEach(()=>{request.mockReset();request.mockResolvedValue({data:{status:1,data:{messages:[]}}})})
it('分享凭证仅进入本次请求头，URL 和后续请求都不携带它',async()=>{
  const api=createAgentApiClient('/unit-agent')
  await api.readSessionShare('public-id','private-capability')
  const config=request.mock.calls[0]![0]
  expect(config.url).toBe('/unit-agent/shared/public-id')
  expect(config.headers['X-Agent-Share-Token']).toBe('private-capability')
  expect(JSON.stringify(config.params)).not.toContain('private-capability')
  await api.getSession('101')
  expect(request.mock.calls[1]![0].headers).not.toHaveProperty('X-Agent-Share-Token')
})

import { describe,expect,it,vi } from 'vitest'
import { useWorkspaceFiles } from '@/views/agent/composables/useWorkspaceFiles'
import type { AgentApiClient,WorkspaceFile } from '@/views/agent/types/api'

describe('workspace sources',()=>{
  it('拒绝切换会话前发出的迟到响应，区分请求失败与空列表',async()=>{
    let session='a'
    let resolveOld:(value:{list:WorkspaceFile[]})=>void=()=>{}
    const listWorkspace=vi.fn().mockImplementationOnce(()=>new Promise((resolve)=>{resolveOld=resolve})).mockResolvedValueOnce({list:[{artifact_id:'b-file',name:'b.txt',size_bytes:1}]}).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({list:[]})
    const sources=useWorkspaceFiles({sessionId:()=>session,api:{listWorkspace} as unknown as AgentApiClient,translate:(key)=>key,notify:vi.fn()})
    const old=sources.load()
    session='b'
    await sources.load()
    resolveOld({list:[{artifact_id:'a-file',name:'a.txt',size_bytes:1}]})
    await old
    expect(sources.files.value.map((item)=>item.name)).toEqual(['b.txt'])
    await sources.load()
    expect(sources.error.value).toBe(true)
    expect(sources.files.value.map((item)=>item.name)).toEqual(['b.txt'])
    await sources.load()
    expect(sources.error.value).toBe(false)
    expect(sources.files.value).toEqual([])
  })
  it('进入草稿立即清空来源，拒绝旧文件删除和迟到响应',async()=>{
    let session='a'
    let resolveOld:(value:{list:WorkspaceFile[]})=>void=()=>{}
    const listWorkspace=vi.fn().mockResolvedValueOnce({list:[{artifact_id:'a-file',name:'a.txt',size_bytes:1}]}).mockImplementationOnce(()=>new Promise((resolve)=>{resolveOld=resolve}))
    const deleteWorkspaceFile=vi.fn()
    const sources=useWorkspaceFiles({sessionId:()=>session,api:{listWorkspace,deleteWorkspaceFile} as unknown as AgentApiClient,translate:(key)=>key,notify:vi.fn()})
    await sources.load()
    const old=sources.load()
    session=''
    await sources.removeFile('a-file')
    await sources.load()
    expect(sources.files.value).toEqual([])
    resolveOld({list:[{artifact_id:'a-file',name:'a.txt',size_bytes:1}]})
    await old
    await sources.removeFile('a-file')
    expect(sources.files.value).toEqual([])
    expect(deleteWorkspaceFile).not.toHaveBeenCalled()
    expect(sources.loading.value).toBe(false)
  })
  it('旧会话清空的迟到响应不能抹掉新会话来源',async()=>{
    let session='a'
    let finish:()=>void=()=>{}
    const listWorkspace=vi.fn().mockImplementation(async()=>({list:[{artifact_id:session+'-file',name:session+'.txt',size_bytes:1}]}))
    const clearWorkspace=vi.fn(()=>new Promise<void>((resolve)=>{finish=resolve}))
    const sources=useWorkspaceFiles({sessionId:()=>session,api:{listWorkspace,clearWorkspace} as unknown as AgentApiClient,translate:(key)=>key,notify:vi.fn()})
    await sources.load()
    const clearing=sources.clear()
    session='b'
    await sources.load()
    finish()
    await clearing
    expect(sources.files.value.map((item)=>item.name)).toEqual(['b.txt'])
  })
})

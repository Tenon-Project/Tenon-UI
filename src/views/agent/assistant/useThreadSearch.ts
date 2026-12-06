import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import type { AgentSearchHit } from '@/views/agent/types/api'

/** 搜索服务端会话内容，丢弃过期响应并保留失败重试。 */
export function useThreadSearch(query: Ref<string>, search: (query: string) => Promise<AgentSearchHit[]>, owner?:Ref<unknown>) {
  const results = ref<AgentSearchHit[]>([])
  const loading = ref(false)
  const failed = ref(false)
  let generation = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  async function run(): Promise<void> {
    clearTimeout(timer)
    const value = query.value.trim()
    const current = ++generation
    results.value = []
    failed.value = false
    loading.value = Boolean(value)
    if (!value) return
    try {
      const hits = await search(value)
      if (current === generation) results.value = hits
    } catch { if (current === generation) failed.value = true }
    finally { if (current === generation) loading.value = false }
  }
  watch(query, () => {
    clearTimeout(timer)
    generation++
    results.value = []
    failed.value = false
    loading.value = Boolean(query.value.trim())
    if (query.value.trim()) timer = setTimeout(() => void run(), 250)
  })
  onBeforeUnmount(() => { generation++; clearTimeout(timer) })
  if(owner) watch(owner,()=>{generation++;clearTimeout(timer);query.value='';results.value=[];loading.value=false;failed.value=false},{flush:'sync'})
  return { results, loading, failed, retry: run }
}

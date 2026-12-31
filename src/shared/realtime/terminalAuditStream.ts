import axios from '@/shared/api/http'
import { apiAuditPath } from '@/shared/api/paths'
import { tokenStorage } from '@/shared/auth/tokenStorage'

export type TerminalAuditTarget = { mode: 'tree' } | {
  mode: 'session'; node_uuid: string; session_uuid: string; offset: number
}
export type TerminalAuditEvent = 'ready' | 'changed' | 'sync' | 'scope_changed' | 'cast' | 'closed' | 'revoked' | 'reset' | 'unavailable' | 'keep-alive' | 'disconnected' | 'reauthorizing'
const events: TerminalAuditEvent[] = ['ready','changed','sync','scope_changed','cast','closed','revoked','reset','unavailable','keep-alive']
export class TerminalAuditStream {
  private source: EventSource | null = null
  private controller: AbortController | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private generation = 0
  private retry = 0
  private running = false
  constructor(private target: () => TerminalAuditTarget,
    private onEvent: (event: TerminalAuditEvent,data: Record<string,unknown>) => void,
    private onError: () => void) {}
  start() {
    if (this.running) return
    this.running=true
    this.retry=0
    void this.connect(++this.generation)
  }
  stop() {
    this.running=false
    this.generation++
    this.controller?.abort()
    this.controller=null
    this.source?.close()
    this.source=null
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer=null
  }
  private reconnect(generation:number) {
    this.source?.close()
    this.source=null
    if (!this.running || generation!==this.generation || this.timer!==null) return
    if (++this.retry>5) { this.stop(); this.onError(); return }
    this.timer=setTimeout(() => { this.timer=null;void this.connect(generation) },Math.min(15000,500*2**(this.retry-1)))
  }
  private async connect(generation:number) {
    if (!this.running || generation!==this.generation) return
    this.controller = new AbortController()
    const loginSession=tokenStorage.getSessionId()
    let response
    try {
      response=await axios.post(apiAuditPath('/terminal-records/live/ticket'),this.target(),{signal:this.controller.signal})
    } catch(error:any) {
      if (!this.running || generation!==this.generation) return
      const status=error?.response?.status
      if (status===401 || status===403 || status===404) {
        this.stop();this.onEvent('revoked',{});return
      }
      this.reconnect(generation);return
    }
    if (!this.running || generation!==this.generation) return
    let url: URL
    try {
      if(typeof response?.data?.url!=='string') throw new Error('missing ticket')
      url=new URL(response.data.url,window.location.origin)
      if(url.origin!==window.location.origin || url.pathname!==apiAuditPath('/terminal-records/live/sse') || !url.searchParams.get('ws_ticket')) throw new Error('invalid ticket')
    } catch { this.reconnect(generation);return }
    const authorizedAccess=tokenStorage.getAccess()
    const source=new EventSource(url.toString())
    this.source=source
    source.onopen=()=> { if (this.source===source) this.retry=0 }
    for(const event of events) source.addEventListener(event,(raw:MessageEvent)=>{
      if(!this.running || generation!==this.generation || this.source!==source)return
      let payload
      try { payload=JSON.parse(raw.data) } catch { return }
      if(!payload || typeof payload!=='object' || Array.isArray(payload))return
      if(event==='revoked' && loginSession && loginSession===tokenStorage.getSessionId() && authorizedAccess && tokenStorage.getAccess() && tokenStorage.getAccess()!==authorizedAccess) {
        this.onEvent('reauthorizing',{});this.reconnect(generation);return
      }
      if(event==='revoked' || event==='closed' || event==='unavailable')this.stop()
      else if(event==='scope_changed' || event==='reset') this.reconnect(generation)
      this.onEvent(event,payload)
    })
    source.onerror=()=>{if(this.source===source){this.onEvent('disconnected',{});this.reconnect(generation)}}
  }
}

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const SOURCE = resolve(__dirname, './useAgentWS.ts')

describe('agent websocket client', () => {
  it('keeps a client-side watchdog for silent agent responses', () => {
    const source = readFileSync(SOURCE, 'utf-8')

    expect(source).toContain('AGENT_RESPONSE_WATCHDOG_MS = 55_000')
    expect(source).toContain("action: 'chat:abort'")
    expect(source).toContain("reason: 'client_timeout'")
    expect(source).toContain("store.applyWsMessage(sessionId, 'chat:error'")
    expect(source).toContain('响应超时，请稍后重试')
    // 协议已统一为事件信封：看门狗必须同时识别旧 action 与新事件类型。
    expect(source).toContain("action === 'chat:response_start'")
    expect(source).toContain("action === 'run.started'")
    expect(source).toContain("action === 'assistant.delta'")
    expect(source).toContain("action === 'run.completed'")
    expect(source).toContain("rawAction === 'agent:event'")
    // 重连要带上已收到的最大序号，服务端据此补齐缺失事件。
    expect(source).toContain('last_seq=')
    expect(source).toContain('store.lastSequence(sessionId)')
    expect(source).toContain('thinkingMode: AgentThinkingMode =')
    expect(source).toContain('thinking_mode: thinkingMode')
  })

  it('reconnects automatically after an unexpected close', () => {
    const source = readFileSync(SOURCE, 'utf-8')

    // 服务端重启 / 网络抖动会静默断开；没有自动重连时流式界面永远停在
    // "处理中"，侧栏停在"运行中"。
    expect(source).toContain('scheduleReconnect(sessionId, api)')
    expect(source).toContain('RECONNECT_MAX_ATTEMPTS')
    expect(source).toContain('RECONNECT_BASE_MS')
    // 主动关闭（切会话 / 卸载）不重连。
    expect(source).toContain('intentionalClose')
    // 连接成功要重置退避。
    expect(source).toContain('reconnectAttempts = 0')
  })

  it('marks watchdog timeouts as terminal so run state converges', () => {
    const source = readFileSync(SOURCE, 'utf-8')

    // 看门狗是本地终态：不标 fatal 的话命令级错误分支不会收尾运行，
    // 界面会一直停在"处理中"。
    expect(source).toContain('fatal: true')
  })

  it('draft materialization waits for the connection before sending', () => {
    const source = readFileSync(SOURCE, 'utf-8')

    // 草稿态物化会话后立刻发送时 socket 仍在握手；发送链路必须等待
    // ensureConnected 就绪，否则消息会被 readyState 判定丢弃。
    expect(source).toContain('WAIT_OPEN_TIMEOUT_MS')
    expect(source).toContain('async function ensureConnected(sessionId: string)')
    // 只等待既有建连收敛，不主动重连：避免与 watch 的连接相互覆盖。
    expect(source).not.toContain('void connect(sessionId, api)\n    const deadline')
    expect(source).toContain("store.activeConnection === 'failed'")
  })
})

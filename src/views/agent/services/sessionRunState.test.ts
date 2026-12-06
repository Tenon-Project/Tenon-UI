import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const agentFrontendDir = resolve(__dirname, '..')

function readAgentCoreFile(path: string) {
  return readFileSync(resolve(agentFrontendDir, path), 'utf8')
}

describe('agent-core session run state contract', () => {
  it('tracks websocket response lifecycle per session for sidebar status', () => {
    const sessionTypes = readAgentCoreFile('types/session.ts')
    const store = readAgentCoreFile('composables/useAgentStore.ts')
    const workspace = readAgentCoreFile('workspace/AgentWorkspace.vue')
    const sidebar = readAgentCoreFile('workspace/ConversationSidebar/index.vue')
    const group = readAgentCoreFile('workspace/ConversationSidebar/ConversationGroup.vue')

    expect(sessionTypes).toContain('AgentSessionRunState')
    expect(sessionTypes).toContain("status: 'running' | 'completed' | 'failed' | 'aborted'")
    expect(sessionTypes).toContain('durationMs?: number')

    expect(store).toContain('runStateBySession')
    expect(store).toContain("action === 'chat:response_start'")
    expect(store).toContain("status: 'running'")
    expect(store).toContain("action === 'chat:response_end'")
    expect(store).toContain("markRunFinished(sessionId, payload, 'completed')")
    expect(store).toContain("action === 'chat:error'")
    expect(store).toContain("markRunFinished(sessionId, payload, 'failed')")
    expect(store).toContain("action === 'chat:aborted'")
    expect(store).toContain("markRunFinished(sessionId, payload, 'aborted')")
    expect(store).toContain('completeRunState(payload')
    expect(store).toContain('normalizeRunStateSnapshot(session.run_state || session.latest_run)')

    expect(workspace).toContain(':run-state-by-session="store.runStateBySession"')
    expect(workspace).toContain('store.markSessionRunning(store.activeSessionId)')
    expect(sidebar).toContain('runStateBySession')
    expect(sidebar).toContain(':run-state-by-session="runStateBySession"')
    expect(group).toContain(':run-state="runStateBySession[session.id]"')
  })

  it('renders compact running and elapsed-time status in conversation rows', () => {
    const item = readAgentCoreFile('workspace/ConversationSidebar/ConversationItem.vue')

    expect(item).toContain('AgentSessionRunState')
    expect(item).toContain('runState?: AgentSessionRunState | null')
    expect(item).toContain('v-progress-circular')
    expect(item).toContain("t('agent.workspace.sidebar.running')")
    expect(item).toContain('conversation-item__run-status')
    expect(item).toContain('formatDurationLabel')
    expect(item).toContain('formatAgentRunDuration(durationMs)')
  })
})

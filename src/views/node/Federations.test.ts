import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

describe('Federations response contract', () => {
  it('uses the shared workspace group catalog instead of loading a second target list', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/views/node/Federations.vue'), 'utf8')

    expect(source).toContain('useClusterWorkspaceContext()')
    expect(source).toContain('workspace.groups.value')
    expect(source).not.toContain('getNodeGroupListApi')
  })

  it('anchors a new federation at the selected workspace target', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/views/node/Federations.vue'), 'utf8')

    expect(source).toContain('workspace.selectedGroupId.value')
    expect(source).toContain('group_id: workspaceTargetGroupId.value')
  })

  it('polls the scoped execution resource with visibility-aware backoff and cleanup', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/views/node/Federations.vue'), 'utf8')

    expect(source).toContain('new PollingClient')
    expect(source).toContain('federationApi.executionStatus(federationUuid, taskId, signal)')
    expect(source).toContain("document.visibilityState !== 'hidden'")
    expect(source).toContain('idempotency_key: executeRequestId.value')
    expect(source).toContain('onBeforeUnmount(() => executionPoller?.stop())')
  })
})

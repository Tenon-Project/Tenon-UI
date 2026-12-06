import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, '..')

describe('agent dock layout contract', () => {
  it('uses true fullscreen sizing and keeps overlays above the dock', () => {
    const dock = readFileSync(resolve(ROOT, 'AgentChatDock.vue'), 'utf-8')
    const dragResize = readFileSync(resolve(ROOT, 'composables/useWindowDragResize.ts'), 'utf-8')
    const sidebar = readFileSync(resolve(ROOT, 'workspace/ConversationSidebar/index.vue'), 'utf-8')
    const confirmDialog = readFileSync(resolve(ROOT, 'components/ConfirmDialog.vue'), 'utf-8')

    expect(dragResize).toContain("left: '0px'")
    expect(dragResize).toContain("top: '0px'")
    expect(dragResize).toContain("width: '100vw'")
    expect(dragResize).toContain("height: '100dvh'")
    expect(dock).toContain("'is-maximized': frame.maximized")
    expect(dock).toContain('.agent-chat-dock__frame.is-maximized')
    expect(sidebar).toContain('z-index="3600"')
    expect(confirmDialog).toContain('z-index="3600"')
  })
})

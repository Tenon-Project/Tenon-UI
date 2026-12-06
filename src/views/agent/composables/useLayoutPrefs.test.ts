import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, '..')

function readSource(relativePath: string) {
  return readFileSync(resolve(ROOT, relativePath), 'utf-8')
}

describe('agent workspace responsive layout contract', () => {
  it('routes title-bar controls through the panel toggles that back both breakpoints', () => {
    const workspace = readSource('workspace/AgentWorkspace.vue')

    // 标题栏与环境面板共用同一组切换入口：移动端走浮层，桌面端走持久化折叠。
    expect(workspace).toContain('@toggle-sidebar="toggleSidebarPanel"')
    expect(workspace).toContain('@toggle-context="toggleContextPanel"')
    expect(workspace).toContain('function toggleSidebarPanel()')
    expect(workspace).toContain('function toggleContextPanel()')
    // 窄屏下，环境面板的切换按钮必须能展开浮层。
    expect(workspace).toContain('function toggleContextPanel()')
    expect(workspace).toMatch(/function toggleContextPanel\(\)[\s\S]{0,120}(isMobile|isCompact)/)
  })

  it('keeps the context panel reachable instead of hiding it below 1024px', () => {
    const workspace = readSource('workspace/AgentWorkspace.vue')

    // 关键回归防护：紧凑区（768–1023px）必须复用浮层开关，
    // 若只在 isMobile 分支写入 mobileContextOpen，该区间面板永远打不开。
    expect(workspace).toContain('if (isMobile.value || isCompact.value) return mobileContextOpen.value')
    expect(workspace).toContain('if (isMobile.value || isCompact.value) {')
    // 窄屏不得再次用 display: none 隐藏环境面板。
    const compactBlockStart = workspace.indexOf('@media (max-width: 1023.98px)')
    expect(compactBlockStart).toBeGreaterThan(-1)
    const nextBreakpoint = workspace.indexOf('@media (max-width: 767px)', compactBlockStart)
    const compactBlock = workspace.slice(
      compactBlockStart,
      nextBreakpoint > compactBlockStart ? nextBreakpoint : undefined,
    )
    expect(compactBlock).toContain('.agent-workspace__context')
    expect(compactBlock).not.toContain('display: none')
  })

  it('keeps the compact context panel inside the grid instead of overlaying content', () => {
    const workspace = readSource('workspace/AgentWorkspace.vue')
    const compactBlockStart = workspace.indexOf('@media (max-width: 1023.98px)')
    expect(compactBlockStart).toBeGreaterThan(-1)
    const nextBreakpoint = workspace.indexOf('@media (max-width: 767px)', compactBlockStart)
    const compactBlock = workspace.slice(compactBlockStart, nextBreakpoint)

    // 紧凑区（768–1023px）让面板参与网格列，避免覆盖 header 按钮与发送按钮。
    expect(compactBlock).toContain('.agent-workspace__body.has-context:not(.has-sidebar)')
    expect(compactBlock).toContain('grid-template-columns: minmax(0, 1fr) minmax(180px, 240px)')
    expect(compactBlock).not.toContain('position: absolute')
  })

  it('degrades the context panel to a bottom sheet only on mobile widths', () => {
    const workspace = readSource('workspace/AgentWorkspace.vue')
    const mobileBlockStart = workspace.indexOf('@media (max-width: 767px)')
    const mobileBlock = workspace.slice(mobileBlockStart)

    // 只有移动端才做覆盖式抽屉，且必须扣掉标题栏与安全区，避免顶出视口。
    expect(mobileBlock).toContain('inset: auto 0 0 0')
    expect(mobileBlock).toContain('env(safe-area-inset-bottom')
  })

  it('gives the compact overlay an explicit close action', () => {
    const workspace = readSource('workspace/AgentWorkspace.vue')
    const panel = readSource('workspace/ContextPanel.vue')

    expect(workspace).toContain(':closable="isCompact"')
    expect(workspace).toContain('@close="closeContextPanel"')
    expect(workspace).toContain('function closeContextPanel()')
    expect(panel).toContain("t('agent.workspace.contextPanel.close')")
    expect(panel).toContain("$emit('close')")
  })

  it('lets narrow viewports collapse to a single column regardless of panel combination', () => {
    const workspace = readSource('workspace/AgentWorkspace.vue')
    const compactStart = workspace.indexOf('@media (max-width: 1023.98px)')
    const mobileStart = workspace.indexOf('@media (max-width: 767px)')
    expect(compactStart).toBeGreaterThan(-1)
    expect(mobileStart).toBeGreaterThan(compactStart)

    const mobileBlock = workspace.slice(mobileStart, workspace.indexOf('@media (prefers-reduced-motion', mobileStart))

    // 移动端侧栏与抽屉都是绝对定位浮层，body 必须单列。
    // 关键：必须列全紧凑区那些高特异性组合选择器（含 :not() 变体），
    // 否则 767px 下 body 仍是多列，主区会被压到不可用宽度。
    for (const combination of [
      '.agent-workspace__body.has-context',
      '.agent-workspace__body.has-context:not(.has-sidebar)',
      '.agent-workspace__body.has-sidebar:not(.has-context)',
      '.agent-workspace__body.has-sidebar.has-context',
    ]) {
      expect(mobileBlock).toContain(combination)
    }
    expect(mobileBlock).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/)

    // 移动端块必须排在紧凑区之后，保证同特异性时后者胜出。
    expect(mobileStart).toBeGreaterThan(compactStart)
  })

  it('exposes a real mobile sheet layout for the context panel', () => {
    const workspace = readSource('workspace/AgentWorkspace.vue')

    expect(workspace).toContain('const showSidebar = computed')
    expect(workspace).toContain('const showContext = computed')
    // 底部抽屉必须按视口扣减自身可用高度，不能溢出到屏幕外。
    expect(workspace).toContain('calc(100% - var(--agent-titlebar-height, 52px)')
    expect(workspace).toContain('env(safe-area-inset-bottom')
  })

  it('keeps title-bar labels and layout preferences wired to accessibility and viewport events', () => {
    const titleBar = readSource('workspace/AgentTitleBar.vue')
    const layoutPrefs = readSource('composables/useLayoutPrefs.ts')

    expect(titleBar).toContain("t('agent.workspace.titleBar.openSidebar')")
    expect(titleBar).toContain("t('agent.workspace.titleBar.openContext')")
    expect(layoutPrefs).toContain("window.visualViewport?.addEventListener('resize'")
    expect(layoutPrefs).toContain('window.requestAnimationFrame')
  })

  it('persists sidebar and context collapse per layout scope', () => {
    const layoutPrefs = readSource('composables/useLayoutPrefs.ts')

    // 浮窗与工作台共享业务状态，但布局偏好必须各自持久化，避免互相覆盖。
    expect(layoutPrefs).toContain('agent.workspace.${scope}.sidebar_collapsed')
    expect(layoutPrefs).toContain('agent.workspace.${scope}.context_collapsed')
  })

  it('does not duplicate websocket connect when initial session selection is created during load', () => {
    const workspace = readSource('workspace/AgentWorkspace.vue')

    expect(workspace).toContain('const shouldConnectAfterInitialLoad = Boolean(store.activeSessionId)')
    expect(workspace).toContain('if (shouldConnectAfterInitialLoad && store.activeSessionId)')
  })

  it('queues messages while busy and only auto-consumes after natural completion', () => {
    const workspace = readSource('workspace/AgentWorkspace.vue')

    expect(workspace).toContain('store.enqueueMessage')
    expect(workspace).toContain('function sendQueuedMessage')
    expect(workspace).toContain('watch(() => store.isBusy')
    expect(workspace).toContain('store.shiftNextQueuedMessage')
    expect(workspace).toContain('store.prependMessageToQueue')
    expect(workspace).toContain('store.pauseQueueAutoConsume')
    expect(workspace).toContain('agentWs.abort()')
  })
})

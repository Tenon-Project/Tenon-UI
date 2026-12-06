import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, '../../..')

function readSource(relativePath: string) {
  return readFileSync(resolve(ROOT, relativePath), 'utf-8')
}

describe('agent timeline presentation contract', () => {
  it('renders subagents, commands, composite operations, and file edits as collapsible rows', () => {
    const status = readSource('workspace/ChatWorkspace/MessageTimeline/AgentStatusEvent.vue')
    const thinking = readSource('workspace/ChatWorkspace/MessageTimeline/ThinkingProcessEvent.vue')
    const tool = readSource('workspace/ChatWorkspace/MessageTimeline/ToolCallCard.vue')
    const changes = readSource('workspace/ChatWorkspace/MessageTimeline/ChangeSummaryCard.vue')

    // 状态行与思考过程文案已本地化：断言引用 i18n key，而非硬编码中文。
    expect(status).toContain("t('agent.workspace.timeline.thinking')")
    expect(status).toContain("t('agent.workspace.timeline.processed')")
    expect(thinking).toContain('timeline-thinking-process__body')
    expect(thinking).toContain("t('agent.workspace.timeline.thinkingProcess')")
    expect(thinking).toContain("t('agent.workspace.timeline.durationSeconds'")
    expect(tool).toContain('promptText')
    expect(tool).toContain('subagentLabel')
    expect(tool).toContain('commandText')
    expect(tool).toContain('normalizeDetailItems')
    expect(tool).toContain('timeline-tool-card__prompt')
    expect(changes).toContain("t('agent.workspace.timeline.filesEdited'")
    expect(changes).toContain('item.diff')
    expect(changes).toContain('is-added')
    expect(changes).toContain('is-removed')
  })

  it('keeps long timelines virtualized instead of animating every entry', () => {
    const timeline = readSource('workspace/ChatWorkspace/MessageTimeline/index.vue')
    const tool = readSource('workspace/ChatWorkspace/MessageTimeline/ToolCallCard.vue')

    // 长会话卡顿的根因是 DOM 节点数：这里必须是虚拟滚动。
    expect(timeline).toContain('useVirtualizer')
    // 刻意不用 TransitionGroup：几千条时每个节点都持有过渡实例，滚动明显掉帧。
    expect(timeline).not.toContain('<TransitionGroup')
    // 数据全量保留（可向后翻阅），只限制渲染范围。
    // 条目先经 grouping 投影成「过程段 + 段外事件」，再交给虚拟滚动消费。
    expect(timeline).toContain('virtualRows')
    expect(timeline).toContain('groupTimelineEvents')
    // 工具卡片展开用 0fr→1fr 折叠容器，避免 max-height 猜值造成跳变。
    expect(tool).toContain('agent-collapse')
    expect(tool).toContain("'is-open': expanded && hasDetails")
  })
})

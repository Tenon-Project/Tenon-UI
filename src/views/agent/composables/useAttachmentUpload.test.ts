import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, '..')

function readSource(relativePath: string) {
  return readFileSync(resolve(ROOT, relativePath), 'utf-8')
}

describe('agent chat composer contract', () => {
  it('supports paste image upload, retry, and cancel/remove controls', () => {
    const composer = readSource('workspace/ChatWorkspace/ChatComposer/index.vue')
    const textarea = readSource('workspace/ChatWorkspace/ChatComposer/ComposerTextarea.vue')
    const preview = readSource('workspace/ChatWorkspace/ChatComposer/AttachmentPreview.vue')
    const upload = readSource('composables/useAttachmentUpload.ts')

    expect(textarea).toContain('@paste="handlePaste"')
    expect(textarea).toContain("file.type.startsWith('image/')")
    expect(textarea).toContain("emit('paste-files', files)")
    expect(composer).toContain('@paste-files="handlePastedFiles"')
    expect(composer).toContain('@retry="retryAttachment"')
    // 重试入口的可访问名已本地化，断言 i18n key 引用。
    expect(preview).toContain("t('agent.workspace.composer.retryUpload')")
    expect(preview).toContain("@click.stop=\"$emit('retry', item.artifact_id)\"")
    expect(upload).toContain('const uploadAborters = new Map')
    expect(upload).toContain('function retry(artifactId: string)')
    expect(upload).toContain('xhr.abort()')
    expect(upload).toContain('uploadAborters.get(artifactId)?.()')
  })

  it('keeps the composer menus above dialogs and free of duplicated policy rows', () => {
    const selectors = readSource('workspace/ChatWorkspace/ChatComposer/ContextSelectors.vue')
    const modelThinking = readSource('workspace/ChatWorkspace/ChatComposer/ModelThinkingSelector.vue')

    expect(selectors).toContain('z-index="3600"')
    expect(selectors).toContain("@click=\"setMode(isPlan ? 'build' : 'plan')\"")
    expect(selectors).toContain('composer-access-menu')
    expect(selectors).not.toContain('min-width="300"')
    // 审批策略不在输入框重复展示，避免与审批卡信息冲突。
    expect(selectors).not.toContain('title="添加文件和图片"')
    expect(selectors).not.toContain('title="计划模式"')
    expect(modelThinking).toContain('z-index="3600"')
  })

  it('drives thinking options, todo progress and capacity rows from i18n keys', () => {
    const modelThinking = readSource('workspace/ChatWorkspace/ChatComposer/ModelThinkingSelector.vue')
    const todoDiff = readSource('workspace/ChatWorkspace/ChatComposer/TodoDiffOverlay.vue')
    const contextCapacity = readSource('workspace/ChatWorkspace/ChatComposer/ContextCapacityIndicator.vue')
    const composerInsights = readSource('services/composerInsights.ts')

    expect(modelThinking).toContain('agent.workspace.thinking.${level}.label')
    expect(modelThinking).toContain("t('agent.workspace.thinking.selectLevel')")
    // 档位必须按模型声明的能力渲染，而不是写死一套。
    expect(modelThinking).toContain('reasoning_levels')
    expect(todoDiff).toContain("t('agent.workspace.timeline.todoProgress'")
    expect(todoDiff).toContain("t('agent.workspace.timeline.combinedDiff')")
    expect(composerInsights).toContain('buildComposerInsight')
    expect(composerInsights).toContain('combinedDiff')
    expect(contextCapacity).toContain('context-capacity-popover__breakdown')
    expect(contextCapacity).toContain('system_tools_tokens')
  })

  it('composes the composer primitives without nesting unrelated chrome', () => {
    const composer = readSource('workspace/ChatWorkspace/ChatComposer/index.vue')
    const textarea = readSource('workspace/ChatWorkspace/ChatComposer/ComposerTextarea.vue')
    const sendButton = readSource('workspace/ChatWorkspace/ChatComposer/SendOrStopButton.vue')

    expect(composer).toContain('<ModelThinkingSelector')
    expect(composer).toContain('<TodoDiffOverlay')
    expect(composer).toContain(':events="events"')
    expect(composer).toContain('thinkingMode: thinkingMode.value')
    // 输入区使用圆角容器承载；禁止再加顶部描边，避免双层边框。
    expect(composer).toContain('border-radius: var(--agent-radius-lg)')
    expect(composer).not.toContain('border-top: 1px solid var(--agent-border)')
    expect(textarea).toContain('border: 0')
    expect(sendButton).toContain('border-radius: 50%')
    expect(sendButton).toContain('icon="mdi-arrow-up"')
  })
})

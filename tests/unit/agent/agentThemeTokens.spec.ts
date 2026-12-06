/**
 * Agent 设计令牌的键集一致性护栏。
 *
 * 为什么需要它：令牌有两份声明，一份在 `workspace/AgentWorkspace.vue` 的
 * `:global` 块（真实页面，权威源），一份在 `styles/agent-theme.scss`
 * （`agent-*-preview.ts` 预览页用的镜像）。两份手写、彼此不引用，漂移后
 * 预览页与真实页面的间距/配色会静默分叉，只有肉眼对比截图才发现。
 *
 * 另有两类更隐蔽的漂移，一并在这里守住：
 * 1. 组件里 `var(--agent-x)` 引用了从未定义的令牌 —— CSS 变量缺失不会报错，
 *    只会静默回退到浏览器默认值（例如背景变透明）。
 * 2. 深色主题遗漏了某个覆盖 —— 令牌在浅色有值、深色沿用浅色，深色下对比度
 *    直接跌到不可读。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, '../../..')

/** 读取源码文本。 */
function readSource(relativePath: string): string {
  return readFileSync(resolve(ROOT, relativePath), 'utf-8')
}

/** 抽取一段 CSS 文本里所有 `--agent-*:` 声明名（不含尾部冒号）。 */
function declaredTokens(css: string): Set<string> {
  return new Set(
    Array.from(css.matchAll(/(--agent-[a-z0-9-]+)\s*:/g), (match) => match[1]),
  )
}

/** 抽取一段源码里所有 `var(--agent-*)` 引用名。 */
function referencedTokens(source: string): Set<string> {
  return new Set(
    Array.from(source.matchAll(/var\(\s*(--agent-[a-z0-9-]+)/g), (match) => match[1]),
  )
}

const workspaceSource = readSource('src/views/agent/workspace/AgentWorkspace.vue')
const mirrorSource = readSource('src/views/agent/styles/agent-theme.scss')

/**
 * 把工作区样式拆成「浅色块」和「深色块」。
 *
 * 深浅两块都以 `:global(.agent-workspace)` / `.v-theme--dark` 开头，用
 * 深色选择器的首次出现位置切分，避免在一个大字符串上反复正则回溯。
 */
function splitWorkspaceTheme(source: string): { light: string, dark: string } {
  const darkMarker = ':global(.v-theme--dark .agent-workspace)'
  const darkIndex = source.indexOf(darkMarker)
  if (darkIndex < 0) return { light: source, dark: '' }
  return { light: source.slice(0, darkIndex), dark: source.slice(darkIndex) }
}

const workspaceTheme = splitWorkspaceTheme(workspaceSource)
const lightTokens = declaredTokens(workspaceTheme.light)
const darkTokens = declaredTokens(workspaceTheme.dark)
const mirrorLightTokens = declaredTokens(mirrorSource.slice(0, mirrorSource.indexOf('.v-theme--dark')))
const mirrorDarkTokens = declaredTokens(mirrorSource.slice(mirrorSource.indexOf('.v-theme--dark')))

describe('agent design tokens', () => {
  it('工作区权威令牌与预览镜像键集完全一致（浅色）', () => {
    expect(
      Array.from(mirrorLightTokens).sort(),
      'agent-theme.scss 缺少或多余了浅色令牌；它只是 AgentWorkspace.vue 的镜像，必须逐键同步',
    ).toEqual(Array.from(lightTokens).sort())
  })

  it('工作区权威令牌与预览镜像键集完全一致（深色覆盖）', () => {
    // 深色块只覆盖有差异的令牌，所以这里比的是「深色覆盖集合」本身。
    expect(
      Array.from(mirrorDarkTokens).sort(),
      'agent-theme.scss 深色覆盖与 AgentWorkspace.vue 不一致',
    ).toEqual(Array.from(darkTokens).sort())
  })

  it('深色覆盖的每个令牌都在浅色块里声明过', () => {
    const missing = Array.from(darkTokens).filter((token) => !lightTokens.has(token))
    expect(
      missing,
      `深色主题覆盖了浅色未声明的令牌：${missing.join(', ')}。` +
      '这类令牌在浅色下没有值，只有深色能生效，属于声明遗漏。',
    ).toEqual([])
  })

  it('组件引用的每个 --agent-* 令牌都有定义（或显式提供回退值）', () => {
    const used = new Set<string>()
    const files = [
      'src/views/agent/workspace/ChatWorkspace/MessageTimeline/UserMessage.vue',
      'src/views/agent/workspace/ChatWorkspace/MessageTimeline/AssistantMessage.vue',
      'src/views/agent/workspace/ChatWorkspace/MessageTimeline/ThinkingProcessEvent.vue',
      'src/views/agent/workspace/ChatWorkspace/MessageTimeline/ToolCallCard.vue',
      'src/views/agent/workspace/ChatWorkspace/MessageTimeline/ApprovalCard.vue',
      'src/views/agent/workspace/ChatWorkspace/MessageTimeline/ChangeSummaryCard.vue',
      'src/views/agent/workspace/ChatWorkspace/MessageTimeline/ArtifactCard.vue',
      'src/views/agent/workspace/ChatWorkspace/MessageTimeline/ErrorEvent.vue',
      'src/views/agent/workspace/ChatWorkspace/MessageTimeline/AgentStatusEvent.vue',
      'src/views/agent/workspace/ChatWorkspace/MessageTimeline/index.vue',
      'src/views/agent/workspace/ChatWorkspace/ChatComposer/index.vue',
      'src/views/agent/workspace/ChatWorkspace/ChatComposer/ComposerTextarea.vue',
      'src/views/agent/workspace/ChatWorkspace/ChatComposer/MessageQueueBar.vue',
      'src/views/agent/workspace/ChatWorkspace/ChatComposer/AttachmentPreview.vue',
      'src/views/agent/workspace/ChatWorkspace/ChatHeader.vue',
      'src/views/agent/workspace/ContextPanel.vue',
    ]
    for (const file of files) {
      for (const token of referencedTokens(readSource(file))) used.add(token)
    }

    // 只在 JS 里写入、由页面元素承载的令牌（不是样式声明）不参与比对。
    const runtimeOnly = new Set(['--agent-page-height'])
    const undefinedTokens = Array.from(used).filter(
      (token) => !lightTokens.has(token) && !runtimeOnly.has(token),
    )
    expect(
      undefinedTokens,
      `以下令牌被引用但从未定义，会静默回退到浏览器默认值：${undefinedTokens.join(', ')}`,
    ).toEqual([])
  })

  it('消息版式令牌成套存在', () => {
    // 气泡与正文的尺寸由这组令牌统一驱动；缺一个就会让个别组件退回硬编码。
    const required = [
      '--agent-timeline-max-width',
      '--agent-message-font-size',
      '--agent-message-line-height',
      '--agent-bubble-radius',
      '--agent-user-bubble-bg',
      '--agent-row-gap',
      '--agent-surface-variant',
    ]
    const missing = required.filter((token) => !lightTokens.has(token))
    expect(missing, `缺少消息版式令牌：${missing.join(', ')}`).toEqual([])
  })
})
/**
 * Agent 前端源码卫生守卫。
 *
 * 静态化之前这些约束由 `scripts/plugins/runtimeLoader.test.ts` 扫描插件目录
 * 承担；插件删除后那批断言随之失效，而它们保护的是真实缺陷：
 *
 * - 裸 `axios` / `fetch` / `new WebSocket` 会绕过宿主的令牌刷新、错误信封
 *   与 WS 票据机制；
 * - `window.confirm` / `prompt` 在移动端与全屏下不可用，且无法本地化；
 * - `v-html` 直接渲染未清洗内容等于存储型 XSS；
 * - 配置页持有密钥字段会让明文出现在前端状态里。
 *
 * 因此这里读源码做静态扫描，而不是靠"注释声明已转交"。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

/** web_develop 根目录。 */
const ROOT = process.cwd()

/** 被扫描的 Agent 前端源码根目录。 */
const AGENT_SOURCE_ROOTS = [
  resolve(ROOT, 'src/views/agent'),
  resolve(ROOT, 'src/components/agent'),
]

/**
 * 递归收集 .vue / .ts 文件。
 *
 * @param dir 起始目录。
 * @param acc 累积结果。
 * @returns 文件绝对路径列表。
 */
function collectSources(dir: string, acc: string[] = []): string[] {
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return acc
  }
  for (const entry of entries) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue
    const full = join(dir, entry)
    let isDir = false
    try {
      isDir = statSync(full).isDirectory()
    } catch {
      continue
    }
    if (isDir) {
      collectSources(full, acc)
    } else if (entry.endsWith('.vue') || entry.endsWith('.ts')) {
      acc.push(full)
    }
  }
  return acc
}

/** 全部被扫描文件（含测试文件，但断言时跳过测试自身）。 */
const SOURCES = AGENT_SOURCE_ROOTS.flatMap((root) => collectSources(root))

/** 生产源码：排除测试与预览入口。 */
const PRODUCTION_SOURCES = SOURCES.filter(
  (file) => !file.endsWith('.test.ts') && !file.includes('/__tests__/'),
)

/**
 * 读取源码。
 *
 * @param file 文件路径。
 * @returns 文件内容。
 */
function readSource(file: string): string {
  return readFileSync(file, 'utf8')
}

/**
 * 生成用于报错的相对路径。
 *
 * @param file 文件路径。
 * @returns 相对 web_develop 的路径。
 */
function relative(file: string): string {
  return file.replace(`${ROOT}/`, '')
}

describe('Agent 前端源码卫生', () => {
  it('扫描到了 Agent 源码（防止路径失效让守卫静默通过）', () => {
    expect(PRODUCTION_SOURCES.length).toBeGreaterThan(50)
  })

  it('不允许裸 axios 值导入', () => {
    // axios 本身是宿主依赖，但组件必须经 @/shared/api/http（带拦截器）。
    // `import type` 只引入类型、不产生运行时依赖，因此不算违规。
    const offenders = PRODUCTION_SOURCES.filter((file) => {
      const source = readSource(file)
      // 值导入：import x from 'axios' / import { x } from 'axios' / import axios
      return /import\s+(?!type\s)[^;\n]*from\s+['"]axios['"]/.test(source)
        || /import\s+axios\b(?!\s*\))/.test(source)
    })
    expect(
      offenders.map(relative),
      '这些文件直接 import 了 axios，会绕过令牌刷新与统一错误信封：\n',
    ).toEqual([])
  })

  it('不允许裸 fetch', () => {
    const offenders = PRODUCTION_SOURCES.filter((file) => /(^|[^.\w])fetch\s*\(/.test(readSource(file)))
    expect(offenders.map(relative), '这些文件用了裸 fetch：\n').toEqual([])
  })

  it('不允许创建裸 WebSocket', () => {
    const offenders = PRODUCTION_SOURCES.filter((file) => /new\s+WebSocket\s*\(/.test(readSource(file)))
    expect(
      offenders.map(relative),
      '这些文件自己创建 WebSocket，会绕过 WS 票据与重连策略；请用 @/shared/realtime/client：\n',
    ).toEqual([])
  })

  it('不允许使用阻塞式 confirm / prompt', () => {
    const offenders = PRODUCTION_SOURCES.filter((file) => {
      const source = readSource(file)
      // 排除属性访问与自定义同名函数定义。
      return /(^|[^.\w])(window\.)?(confirm|prompt)\s*\(/.test(source)
        && !/function\s+(confirm|prompt)\s*\(/.test(source)
    })
    expect(
      offenders.map(relative),
      '这些文件用了阻塞式 confirm/prompt（移动端不可用且无法本地化）：\n',
    ).toEqual([])
  })

  it('v-html 必须经过 markdown 渲染器', () => {
    const offenders: string[] = []
    for (const file of PRODUCTION_SOURCES) {
      const source = readSource(file)
      if (!source.includes('v-html')) continue
      // 允许两种写法：自建 renderMarkdown（含 renderAssistantMarkdown 之类的
      // 具名变体），或 assistant-ui 的 MarkdownIt（后者同样禁用了原始 HTML
      // 并禁用图片）。判据是"经过渲染器"，而不是指定某一个实现。
      const rendered = /render\w*Markdown/.test(source) || source.includes('MarkdownIt')
      if (!rendered) {
        offenders.push(relative(file))
      }
      // 直接渲染后端原文（未经渲染器）是明确的 XSS 面。
      if (/v-html=["'][^"']*\.content["']/.test(source)) {
        offenders.push(`${relative(file)} (直接绑定 content)`)
      }
    }
    expect(
      offenders,
      '这些文件的 v-html 没有经过 markdown 渲染器：\n',
    ).toEqual([])
  })

  it('不再引用插件时代的 i18n 命名空间', () => {
    const offenders = PRODUCTION_SOURCES.filter((file) => {
      const source = readSource(file)
      return source.includes("'agent_core.") || source.includes('"agent_core.')
    })
    expect(
      offenders.map(relative),
      '这些文件仍用插件时代的 agent_core.* key（宿主命名空间是 agent.*）：\n',
    ).toEqual([])
  })

  it('配置页不得持有 LLM 密钥字段', () => {
    // 供应商密钥只能经 ProviderManager 的写入口提交，且永不回填。
    const config = readSource(resolve(ROOT, 'src/views/agent/AIConfig.vue'))
    expect(config).not.toContain('llm_adapter')
    expect(config).not.toContain('llm_api_key')
    expect(config).not.toContain('MASKED_SECRET_VALUE')
  })
})
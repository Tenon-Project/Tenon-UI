import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * 插件前端样式隔离守卫。
 *
 * vue3-sfc-loader 会丢弃 `:global(...)` 括号外的后缀选择器。
 * 将整条选择器放入括号，例如 `:global(X Y)`。
 */
const repoRoot = resolve(process.cwd(), '..')
const PLUGINS_ROOT = resolve(repoRoot, 'src', 'plugins')
/** 宿主前端源码的仓库根目录。 */
const webDevelopRoot = process.cwd()

/** 递归收集插件前端目录下的 .vue 文件。 */
function collectVueFiles(dir: string, acc: string[] = []): string[] {
  let entries: string[] = []
  try {
    entries = readdirSync(dir)
  } catch {
    return acc
  }
  for (const entry of entries) {
    if (entry === 'node_modules' || entry === 'venv' || entry.startsWith('.')) continue
    const full = join(dir, entry)
    let isDir = false
    try {
      isDir = statSync(full).isDirectory()
    } catch {
      continue
    }
    if (isDir) {
      collectVueFiles(full, acc)
    } else if (entry.endsWith('.vue')) {
      acc.push(full)
    }
  }
  return acc
}

/** 从 `<style>` 块里剥离注释，避免注释中的示例被误判。 */
function styleBlocks(source: string): string {
  const blocks: string[] = []
  const pattern = /<style[^>]*>([\s\S]*?)<\/style>/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(source)) !== null) {
    blocks.push(match[1].replace(/\/\*[\s\S]*?\*\//g, ''))
  }
  return blocks.join('\n')
}

/**
 * 找出所有「:global(...) 之后还跟裸选择器」的片段。
 *
 * 检测思路：逐个扫描 `:global(`，配对到它的右括号，然后看紧跟的字符是否
 * 属于选择器延续（同一行内出现非空白、非 `{`、非 `,` 的内容）。
 */
function findGlobalPrefixViolations(css: string): string[] {
  const violations: string[] = []
  const marker = ':global('
  let index = css.indexOf(marker)
  while (index !== -1) {
    let depth = 0
    let cursor = index + marker.length - 1
    for (; cursor < css.length; cursor += 1) {
      if (css[cursor] === '(') depth += 1
      else if (css[cursor] === ')') {
        depth -= 1
        if (depth === 0) break
      }
    }
    const rest = css.slice(cursor + 1)
    // 取到当前规则块的边界（{ 或 ,）为止，判断中间是否还有选择器内容。
    const boundary = rest.search(/[{,]/)
    const tail = boundary === -1 ? rest : rest.slice(0, boundary)
    if (tail.trim().length > 0) {
      const lineBreak = css.lastIndexOf('\n', index) + 1
      const lineEnd = css.indexOf('\n', index)
      violations.push(css.slice(lineBreak, lineEnd === -1 ? undefined : lineEnd).trim())
    }
    index = css.indexOf(marker, cursor + 1)
  }
  return violations
}

describe('plugin frontend style isolation', () => {
  const files = collectVueFiles(PLUGINS_ROOT)

  it('收集到插件前端 SFC（防止路径失效让守卫静默通过）', () => {
    expect(files.length).toBeGreaterThan(10)
  })

  it('不允许 :global(X) Y 形式的后代选择器写法', () => {
    const offenders: string[] = []
    for (const file of files) {
      const css = styleBlocks(readFileSync(file, 'utf8'))
      if (!css.includes(':global(')) continue
      const violations = findGlobalPrefixViolations(css)
      for (const violation of violations) {
        offenders.push(`${file.replace(`${repoRoot}/`, '')}: ${violation}`)
      }
    }
    expect(
      offenders,
      `以下 :global(X) Y 写法会被 vue3-sfc-loader 丢掉后缀选择器，` +
      `在深色主题下把样式作用到全页。请改写为 :global(X Y)：\n${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('深色主题的浮层阴影规则带完整后代选择器', () => {
    // 这两条规则曾因错误写法污染全页，单独固化行为。
    // Agent 已迁入宿主（不再运行时编译），但写法约定继续有效：混用
    // `:global(X) Y` 在 scoped 场景下同样会把规则作用到 X 的所有后代。
    for (const relative of [
      'src/views/agent/workspace/ChatWorkspace/ChatComposer/ContextSelectors.vue',
      'src/views/agent/workspace/ChatWorkspace/ChatComposer/ThinkingModeSelector.vue',
      'src/features/guard-cards/core/RiskMeter.vue',
      'src/features/guard-cards/core/ConfirmZone.vue',
    ]) {
      const css = styleBlocks(readFileSync(resolve(webDevelopRoot, relative), 'utf8'))
      expect(css).toMatch(/:global\(\.v-theme--dark \.[\w-]+\)/)
      expect(css).not.toMatch(/:global\(\.v-theme--dark\)\s+\./)
    }
  })

  it('宿主组件中所有 .v-theme--dark 深色覆写均将后代选择器收入 :global() 括号内', () => {
    const hostFiles = collectVueFiles(resolve(webDevelopRoot, 'src'))
    const offenders: string[] = []
    for (const file of hostFiles) {
      const css = styleBlocks(readFileSync(file, 'utf8'))
      if (!css.includes(':global(')) continue
      for (const violation of findGlobalPrefixViolations(css)) {
        if (violation.includes('v-theme--dark')) {
          offenders.push(`${file.replace(`${webDevelopRoot}/`, '')}: ${violation}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})

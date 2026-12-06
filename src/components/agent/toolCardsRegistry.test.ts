/**
 * 工具卡注册表覆盖度。
 *
 * 这是插件时代缺失、也**无法写出**的一类护栏：卡片原来由插件在浏览器里
 * `vue3-sfc-loader` 运行时编译，宿主拿不到「后端注册了哪些卡」与「前端编译了
 * 哪些卡」的全集，25 张 ops 卡因缺少 `toolNames` 而从未匹配成功也没人发现。
 *
 * 静态化之后两端都是可枚举的：
 * - 后端：`apps/agent/tool_cards_builtin.py` 的 `_CARD_SPECS`
 * - 前端：`import.meta.glob('./toolCards/*ToolCard.vue')`
 *
 * 本测试直接比对源码里的注册清单与前端 glob 结果，任何一边漏了立刻变红。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import en from '@/i18n/locales/en'
import ja from '@/i18n/locales/ja'
import zhCN from '@/i18n/locales/zh-CN'
import zhTW from '@/i18n/locales/zh-TW'
import { listBundledToolCardKeys } from '@/components/agent/toolCardsRegistry'

const REPO_ROOT = resolve(process.cwd(), '..')
const BUILTIN_SPEC_PATH = resolve(REPO_ROOT, 'src/apps/agent/tool_cards_builtin.py')

/**
 * 解析后端内置卡注册清单里的 `card_key` 字面量。
 *
 * 只读 `_CARD_SPECS` 元组的首项，不执行 Python。
 *
 * @returns 卡片标识列表。
 */
function backendCardKeys(): string[] {
  const source = readFileSync(BUILTIN_SPEC_PATH, 'utf8')
  const start = source.indexOf('_CARD_SPECS')
  expect(start, '找不到 _CARD_SPECS 声明').toBeGreaterThan(-1)
  const body = source.slice(start)
  // 每张卡的声明形如 ("NodeStatusToolCard", (...), (...), 100, (...)),
  const keys = [...body.matchAll(/^\s*\("([A-Za-z0-9]+ToolCard)",/gm)].map((match) => match[1])
  return [...new Set(keys)].sort()
}

describe('工具卡注册表', () => {
  it('后端声明的每张卡都已编译进宿主的 glob 注册表', () => {
    const declared = backendCardKeys()
    expect(declared.length, '后端未解析到任何卡片声明').toBeGreaterThan(20)

    const bundled = new Set(listBundledToolCardKeys())
    const missing = declared.filter((key) => !bundled.has(key))
    expect(
      missing,
      `这些卡片后端已注册但前端没有对应组件（会静默退化成通用卡）：\n${missing.join('\n')}`,
    ).toEqual([])
  })

  it('前端编译的卡片都能在后端注册表里找到来源', () => {
    const declared = new Set(backendCardKeys())
    const orphaned = listBundledToolCardKeys().filter((key) => !declared.has(key))
    expect(
      orphaned,
      `这些卡片组件已编译但后端从不匹配（死代码）：\n${orphaned.join('\n')}`,
    ).toEqual([])
  })

  it('注册表按卡片标识解析到加载器', async () => {
    const { resolveToolCardLoader } = await import('@/components/agent/toolCardsRegistry')
    for (const key of backendCardKeys()) {
      expect(resolveToolCardLoader(key), key).toBeTypeOf('function')
    }
    expect(resolveToolCardLoader('NotARealToolCard')).toBeUndefined()
    expect(resolveToolCardLoader('')).toBeUndefined()
  })

  /**
   * 卡片标题的文案必须四个语言都能解析。
   *
   * 后端下发的 `label_key` 是 `agent.toolCard.<card_key>`，前端直接 `t(key)`
   * 渲染。缺条目不会报错，只会把未解析的 key 字面量当标题显示——
   * 这正是 `label_key` 用变量传入 `t()`、静态 key 扫描扫不到而漏掉的缺陷。
   */
  it('每张卡的标题在四个语言包里都能解析', () => {
    const locales: ReadonlyArray<readonly [string, unknown]> = [
      ['zh-CN', zhCN],
      ['zh-TW', zhTW],
      ['en', en],
      ['ja', ja],
    ]

    for (const [name, messages] of locales) {
      const toolCard = (messages as { agent?: { toolCard?: Record<string, unknown> } }).agent?.toolCard
      expect(toolCard, `${name} 缺少 agent.toolCard 段落`).toBeTypeOf('object')

      const missing = backendCardKeys().filter((key) => {
        const label = toolCard?.[key]
        return typeof label !== 'string' || label.trim() === ''
      })
      expect(
        missing,
        `${name} 缺少这些工具卡标题（标题会显示成未解析的 key）：\n${missing.join('\n')}`,
      ).toEqual([])
    }
  })

  it('语言包不包含后端已不再声明的工具卡标题', () => {
    // 反向护栏：删卡后遗留的文案会让「到底还有哪些卡」变得不可判断。
    // toolCard 段落允许嵌套命名空间（如 workspace.* 放卡片内部文案），
    // 因此只把字符串条目当卡标题核对。
    const declared = new Set(backendCardKeys())
    const locales: ReadonlyArray<readonly [string, unknown]> = [
      ['zh-CN', zhCN],
      ['zh-TW', zhTW],
      ['en', en],
      ['ja', ja],
    ]

    for (const [name, messages] of locales) {
      const toolCard = (messages as { agent?: { toolCard?: Record<string, unknown> } }).agent?.toolCard ?? {}
      const orphaned = Object.keys(toolCard)
        .filter((key) => typeof toolCard[key] === 'string' && !declared.has(key))
        .sort()
      expect(
        orphaned,
        `${name} 的 agent.toolCard 有后端不存在的条目：\n${orphaned.join('\n')}`,
      ).toEqual([])
    }
  })
})
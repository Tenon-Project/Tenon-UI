/**
 * 弹层外壳样式的全局性护栏。
 *
 * 为什么需要它：reka-ui 的 `*Content` / `*Overlay` 经 Portal 挂到 body，
 * 根节点不携带 SFC 作用域属性（实测无 `data-v-*`）。把外壳规则写在
 * `<style scoped>` 里不会报错——整条规则被静默丢弃，弹层退回 `.aui-portal`
 * 的 `--aui-background`：浅色下与页面同白，表现为「面板没有底色」；深色下
 * 与页面底色相同，表现为「弹层和背景糊成一片」。只有肉眼对比截图才发现。
 *
 * 这里守住两件事：
 * 1. 模板里作为 Portal 根元素的每个自定义类，都必须在同一文件的 `:global()`
 *    选择器里出现；
 * 2. 这些类不得同时出现在裸的 scoped 选择器里（否则读者会误以为已生效）。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, '../../..')

/** 检查范围内的 SFC（只含经 Portal 渲染弹层的组件）。 */
const FILES = [
  'src/views/agent/assistant/ModelPicker.vue',
  'src/views/agent/assistant/AccessModeSelector.vue',
  'src/views/agent/assistant/ContextUsage.vue',
  'src/components/agent/assistant-ui/composer-tools-menu.vue',
  'src/views/agent/components/ProfileModelPicker.vue',
]

/** 以 Portal 渲染、根节点丢失作用域属性的组件前缀。 */
const PORTAL_TAGS = [
  'DropdownMenuContent',
  'DropdownMenuSubContent',
  'PopoverContent',
  'SelectContent',
  'AlertDialogContent',
  'DialogContent',
  'ContextMenuContent',
  'HoverCardContent',
]

/** 由全局样式表统一提供的类，不要求组件自己声明。 */
const SHARED_CLASSES = new Set(['aui-portal'])

/**
 * 读取源码文本。
 *
 * @param relativePath 相对仓库根目录的路径。
 * @returns 文件全文。
 */
function readSource(relativePath: string): string {
  return readFileSync(resolve(ROOT, relativePath), 'utf-8')
}

/**
 * 抽取模板中所有 Portal 根元素的 `class` 属性值。
 *
 * @param source SFC 源码。
 * @returns 类名数组（已剔除工具类与共享类）。
 */
function portalRootClasses(source: string): string[] {
  const classes: string[] = []
  for (const tag of PORTAL_TAGS) {
    const pattern = new RegExp(`<${tag}\\b[^>]*?\\bclass="([^"]*)"`, 'g')
    for (const match of source.matchAll(pattern)) {
      for (const name of match[1].split(/\s+/)) {
        if (!name || name.startsWith('aui:') || SHARED_CLASSES.has(name)) continue
        classes.push(name)
      }
    }
  }
  return classes
}

/**
 * 抽取 `<style>` 块中出现在 `:global(...)` 里的类名。
 *
 * @param style SFC 的样式段。
 * @returns 全局声明过的类名集合。
 */
function globalClasses(style: string): Set<string> {
  const names = new Set<string>()
  for (const match of style.matchAll(/:global\(([^)]*)\)/g)) {
    for (const name of match[1].matchAll(/\.([a-zA-Z0-9_-]+)/g)) names.add(name[1])
  }
  return names
}

/**
 * 抽取裸（非 `:global`）选择器里声明的类名。
 *
 * @param style SFC 的样式段，已移除全部 `:global(...)` 片段。
 * @returns 只受作用域限制的类名集合。
 */
function scopedOnlyClasses(style: string): Set<string> {
  const stripped = style.replace(/:global\([^)]*\)/g, '')
  const names = new Set<string>()
  for (const match of stripped.matchAll(/\.([a-zA-Z0-9_-]+)/g)) names.add(match[1])
  return names
}

describe('Portal 弹层外壳样式', () => {
  for (const file of FILES) {
    it(`${file} 的弹层外壳类都写在 :global 里`, () => {
      const source = readSource(file)
      const styleIndex = source.lastIndexOf('<style')
      const template = source.slice(0, styleIndex)
      const style = source.slice(styleIndex)

      const required = portalRootClasses(template)
      expect(required, '模板里没有识别到 Portal 根元素，检查解析规则是否需要更新').not.toEqual([])

      const declared = globalClasses(style)
      const missing = required.filter((name) => !declared.has(name))
      expect(
        missing,
        `以下类只出现在 Portal 根节点上，却未用 :global() 声明，规则会被静默丢弃：${missing.join(', ')}`,
      ).toEqual([])

      const scoped = scopedOnlyClasses(style)
      const duplicated = required.filter((name) => scoped.has(name))
      expect(
        duplicated,
        `以下类同时存在裸 scoped 选择器，读者会误以为它已生效：${duplicated.join(', ')}`,
      ).toEqual([])
    })
  }
})
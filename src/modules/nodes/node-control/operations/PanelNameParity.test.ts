import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { NODE_OPERATION_SPECS, NODE_WORKSPACE_KEPT_PANEL_NAMES } from './registry'

/**
 * KeepAlive 的 include 按组件名匹配。若面板 SFC 没有显式声明同名
 * `defineOptions({ name })`，缓存会静默失效——表现是切换 Tab 时面板被销毁重建，
 * 只靠运行时观察很难发现，因此在源码层面做一致性校验。
 */
describe('node operation panel naming', () => {
  const panelsDirectory = resolve(__dirname, '../panels')

  const readPanelSource = (fileName: string): string => (
    readFileSync(resolve(panelsDirectory, fileName), 'utf8')
  )

  it('declares a defineOptions name matching every registered component name', () => {
    const missing: string[] = []
    for (const spec of NODE_OPERATION_SPECS) {
      const source = readPanelSource(`${spec.componentName}.vue`)
      // 只校验 name 字段：面板允许同时声明 inheritAttrs 等其他选项。
      const declared = /defineOptions\(\{[\s\S]*?name:\s*'([A-Za-z]+)'/.exec(source)
      if (declared?.[1] !== spec.componentName) missing.push(spec.componentName)
    }
    expect(missing).toEqual([])
  })

  it('keeps component names unique so one cache entry cannot shadow another', () => {
    const names = NODE_OPERATION_SPECS.map((spec) => spec.componentName)
    expect(new Set(names).size).toBe(names.length)
    expect([...NODE_WORKSPACE_KEPT_PANEL_NAMES]).toEqual(names)
  })
})

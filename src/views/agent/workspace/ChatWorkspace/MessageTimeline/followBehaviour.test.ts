/**
 * 聊天时间线的滚动契约。
 *
 * 这些行为全部由 TanStack Virtual 的 end-anchored 模式提供（官方 chat
 * 指南）：向前 prepend 时按稳定 key 自动保持视口，追加内容只在用户
 * 本来就在底部时才跟随。这里守的是「不要退回手写补偿」——手写过三次
 * 都失败了（先跳最新、再跳最旧）。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const COMPONENT_PATH = resolve(__dirname, 'index.vue')

/** 读取时间线组件源码。 */
function readTimeline(): string {
  return readFileSync(COMPONENT_PATH, 'utf-8')
}

describe('timeline follow behaviour', () => {
  it('使用 end-anchored 模式与稳定 key', () => {
    const source = readTimeline()
    // prepend 锚定与流式贴底都依赖这两个配置。
    expect(source).toContain("anchorTo: 'end'")
    expect(source).toContain('getItemKey')
    // 稳定 key 必须是条目自身的 id，不能用下标。
    expect(source).toMatch(/getItemKey:[\s\S]{0,80}eventId/)
  })

  it('追加内容只在贴底时跟随', () => {
    const source = readTimeline()
    expect(source).toContain('followOnAppend')
    expect(source).toContain('scrollEndThreshold')
  })

  it('不保留手写的滚动补偿', () => {
    const source = readTimeline()
    // 手写锚点/补偿已全部移除：它们与虚拟器自身的 offset 表冲突。
    expect(source).not.toContain('captureAnchor')
    expect(source).not.toContain('restoreAnchor')
    expect(source).not.toContain('scrollToOffset')
    expect(source).not.toContain("el.scrollTop +=")
  })

  it('贴底判定与跳转走虚拟器 API', () => {
    const source = readTimeline()
    expect(source).toContain('isAtEnd()')
    expect(source).toContain('scrollToEnd')
  })

  it('空渲染条目被跳过，尾部不留占位空白', () => {
    const source = readTimeline()
    expect(source).toContain('if (!entry) continue')
  })

  it('连接状态事件不进入时间线', () => {
    const source = readTimeline()
    expect(source).toContain("entry.kind !== 'connection'")
  })
})
/**
 * 思考强度滑块的视觉契约。
 *
 * 两条实测确认的产品规则：
 * 1. 档位不是写死的一套，而是按模型声明的 `reasoning_levels` 渲染——
 *    只有开/关能力的模型不该出现「极高/最高」；
 * 2. 只有最高档使用星光渐变，其余档位统一蓝色，否则"到顶"的语义会被
 *    稀释成"全程都是花的"。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const COMPONENT_PATH = resolve(__dirname, 'ModelThinkingSelector.vue')

/** 读取选择器源码。 */
function readSelector(): string {
  return readFileSync(COMPONENT_PATH, 'utf-8')
}

describe('model thinking selector', () => {
  it('档位按模型能力渲染', () => {
    const source = readSelector()
    expect(source).toContain('reasoning_levels')
    expect(source).toContain('supportedLevels')
    // 不支持推理的模型整块隐藏，而不是显示一套无效档位。
    expect(source).toContain('v-if="supportsReasoning"')
  })

  it('默认档位为蓝色，最高档才是蓝紫星光', () => {
    const source = readSelector()
    // 默认填充：蓝色渐变。
    expect(source).toMatch(/\.model-thinking__fill\s*\{[^}]*#3b82f6/)
    // 最高档覆盖为蓝紫渐变。
    expect(source).toMatch(/\.is-max\s+\.model-thinking__fill\s*\{[^}]*linear-gradient/)
    expect(source).toContain('#a65cff')
    expect(source).toContain('@keyframes thinking-stars')
  })

  it('滑块可拖拽：原生 range 覆盖轨道且父级有定位基准', () => {
    const source = readSelector()
    // 缺 position: relative 时 range 会以更外层祖先为基准、命中区错位。
    expect(source).toMatch(/\.model-thinking__slider\s*\{[^}]*position:\s*relative/)
    expect(source).toMatch(/\.model-thinking__range\s*\{[^}]*position:\s*absolute/)
    // 原生控件本身透明，交互与视觉分离。
    expect(source).toMatch(/\.model-thinking__range\s*\{[^}]*opacity:\s*0/)
  })

  it('仅最高档显示多层匀速向左流动的星光', () => {
    const source = readSelector()
    expect(source).not.toContain('model-thinking__comet')
    expect(source).toContain('to { background-position-x: -280px; }')
    expect(source).toMatch(/\.is-max\s+\.model-thinking__track::before\s*\{[^}]*thinking-stars 7s linear infinite/)
    expect(source).toMatch(/\.is-max\s+\.model-thinking__track::after\s*\{[^}]*thinking-stars 4\.5s linear -2s infinite/)
    expect(source).toMatch(/\.is-max\s+\.model-thinking__dots\s*\{[^}]*thinking-stars 11s linear -5s infinite/)
  })
})

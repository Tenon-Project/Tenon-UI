import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * 图表库边界守卫。
 *
 * 全站数据图表统一使用 Apache ECharts。本测试防止 Chart.js 系列依赖以任何
 * 形式回到源码里，也防止出现第三个平行的图表库，导致规范再次分叉。
 */

const webRoot = process.cwd()
const repoRoot = resolve(webRoot, '..')
const pluginsRoot = join(repoRoot, 'plugins')

/** 明确禁止出现的图表库标识。 */
const FORBIDDEN_MARKERS = [
  'chart.js',
  'chartjs',
  'vue-chartjs',
  'apexcharts',
  'highcharts',
  'chartist',
]

/** 允许扫描的源码扩展名。 */
const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.js', '.mjs', '.vue']

/**
 * 递归收集目录下的源码文件。
 *
 * @param dir 起始目录。
 * @param acc 累积结果。
 * @returns 源码文件绝对路径列表。
 */
function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return acc
  }
  for (const entry of entries) {
    if (entry === 'node_modules' || entry === 'dist' || entry.startsWith('.')) continue
    const full = join(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) {
      collectSourceFiles(full, acc)
      continue
    }
    if (SOURCE_EXTENSIONS.some(extension => entry.endsWith(extension))) acc.push(full)
  }
  return acc
}

/**
 * 检查单个文件是否出现被禁标识。
 *
 * @param file 文件绝对路径。
 * @returns 命中的标识列表。
 */
function forbiddenHits(file: string): string[] {
  const source = readFileSync(file, 'utf8').toLowerCase()
  return FORBIDDEN_MARKERS.filter(marker => source.includes(marker))
}

describe('chart library boundary', () => {
  it('does not import any Chart.js family library in the host source', () => {
    const offenders = collectSourceFiles(join(webRoot, 'src'))
      .filter(file => forbiddenHits(file).length > 0)
      .map(file => file.replace(`${repoRoot}/`, ''))

    expect(offenders).toEqual([])
  })

  it('does not import any Chart.js family library in plugin frontend source', () => {
    let pluginDirs: string[] = []
    try {
      pluginDirs = readdirSync(pluginsRoot)
        .map(name => join(pluginsRoot, name, 'frontend'))
        .filter(dir => {
          try {
            return statSync(dir).isDirectory()
          } catch {
            return false
          }
        })
    } catch {
      pluginDirs = []
    }

    const offenders = pluginDirs
      .flatMap(dir => collectSourceFiles(dir))
      .filter(file => forbiddenHits(file).length > 0)
      .map(file => file.replace(`${repoRoot}/`, ''))

    expect(offenders).toEqual([])
  })

  it('declares echarts and no Chart.js package in the host dependencies', () => {
    const manifest = JSON.parse(readFileSync(join(webRoot, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
    }
    const allDependencies = {
      ...manifest.dependencies,
      ...manifest.devDependencies,
    }

    expect(Object.keys(allDependencies)).toContain('echarts')
    expect(Object.keys(allDependencies).filter(name => /chart\.?js/i.test(name))).toEqual([])
  })

  it('keeps the plugin runtime allow-list on echarts instead of chart.js', () => {
    const loader = readFileSync(join(webRoot, 'src/shared/plugin-sdk/runtimeLoader.ts'), 'utf8')

    expect(loader).toContain('"echarts"')
    expect(loader.toLowerCase()).not.toContain('"chart.js"')
  })

  it('exposes PluginChart through the plugin UI entry point', () => {
    const pluginUi = readFileSync(join(webRoot, 'src/shared/plugin-sdk/plugin-ui.ts'), 'utf8')

    expect(pluginUi).toContain('PluginChart')
  })
})

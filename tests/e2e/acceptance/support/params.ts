// 验收参数桥：从 Python 侧写入的 params.browser.json 读取统一参数。
// 浏览器 spec 禁止硬编码端口/凭据/地址——一切经此模块取值。
import { readFileSync } from 'node:fs'

export type AcceptanceParams = Record<string, unknown>

let cache: AcceptanceParams | null = null

export function loadParams(): AcceptanceParams {
  if (cache) return cache
  const file = process.env.ACCEPTANCE_PARAMS_FILE
  if (!file) {
    throw new Error('ACCEPTANCE_PARAMS_FILE 未设置：浏览器 spec 须经 acceptance run 驱动')
  }
  const raw = readFileSync(file, 'utf-8')
  const parsed = JSON.parse(raw) as AcceptanceParams
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error(`验收参数文件非法：${file}`)
  }
  cache = parsed
  return parsed
}

function raw(key: string): unknown {
  const value = loadParams()[key]
  if (value === undefined || value === null || value === '') {
    throw new Error(`验收参数缺失：${key}`)
  }
  return value
}

export function pStr(key: string): string {
  const value = raw(key)
  if (typeof value !== 'string') throw new Error(`验收参数 ${key} 应为字符串`)
  return value
}

export function pNum(key: string): number {
  const value = raw(key)
  if (typeof value === 'number') return value
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value)
  throw new Error(`验收参数 ${key} 应为整数`)
}

export function pBool(key: string): boolean {
  const value = raw(key)
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') return value.toLowerCase() === 'true'
  throw new Error(`验收参数 ${key} 应为布尔`)
}

export function pHas(key: string): boolean {
  const value = loadParams()[key]
  return value !== undefined && value !== null && value !== ''
}

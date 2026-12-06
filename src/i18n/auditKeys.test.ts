import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zhCN from './locales/zh-CN'
import zhTW from './locales/zh-TW'
import en from './locales/en'
import ja from './locales/ja'

const locales = { zhCN, zhTW, en, ja }

const repoRoot = path.resolve(process.cwd(), '..')
const auditKeyPattern = /audit\.(module|action|category)\.[A-Za-z0-9_.-]+/g

function getByPath(source: Record<string, any>, path: string) {
  return path.split('.').reduce((node, key) => node?.[key], source)
}

function collectPythonFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  return entries.flatMap((entry) => {
    if (entry.name === '__pycache__' || entry.name === 'migrations') return []
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) return collectPythonFiles(fullPath)
    if (entry.isFile() && entry.name.endsWith('.py')) return [fullPath]
    return []
  })
}

function collectAuditKeys() {
  const keys = new Set<string>()
  for (const filePath of collectPythonFiles(path.join(repoRoot, 'src', 'apps'))) {
    const content = fs.readFileSync(filePath, 'utf-8')
    for (const match of content.matchAll(auditKeyPattern)) {
      keys.add(match[0])
    }
  }
  return Array.from(keys).sort()
}

describe('audit registry i18n keys', () => {
  const auditKeys = collectAuditKeys()

  it('discovers backend audit registry keys', () => {
    expect(auditKeys.length).toBeGreaterThan(0)
  })

  it.each(Object.entries(locales))('%s includes registered audit labels', (_name, messages) => {
    for (const key of auditKeys) {
      expect(getByPath(messages, key), key).toEqual(expect.any(String))
      expect(getByPath(messages, key), key).not.toBe('')
    }
  })
})

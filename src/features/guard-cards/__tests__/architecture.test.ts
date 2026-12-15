import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, '../../..')

function stripComments(source: string): string {
  return source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
}

describe('guard-cards architecture boundaries', () => {
  it('shared/api/guard.ts does not import UI layers or vuetify', () => {
    const guardApiPath = resolve(ROOT, 'shared/api/guard.ts')
    const source = readFileSync(guardApiPath, 'utf-8')
    const forbiddenImports = ['@/features/guard-cards', '@/views/', '@/components/', 'vuetify']

    for (const specifier of forbiddenImports) {
      expect(source).not.toContain(specifier)
    }
  })

  it('guard-cards blocks and PluginFrameCard.vue never use v-html', () => {
    const blocksDir = resolve(ROOT, 'features/guard-cards/core/blocks')
    const blockFiles = readdirSync(blocksDir)
      .filter((name) => name.endsWith('.vue'))
      .map((name) => resolve(blocksDir, name))
    const files = [...blockFiles, resolve(ROOT, 'features/guard-cards/core/PluginFrameCard.vue')]

    expect(files.length).toBeGreaterThan(1)
    for (const filePath of files) {
      const source = readFileSync(filePath, 'utf-8')
      const cleaned = stripComments(source)
      expect(cleaned, `${filePath} must not use v-html`).not.toContain('v-html')
      expect(source, `${filePath} must not bind v-html`).not.toMatch(/\bv-html\s*=/)
    }
  })

  it('src/views/guard/*.vue never uses JSON.stringify', () => {
    const guardViewsDir = resolve(ROOT, 'views/guard')
    const viewFiles = readdirSync(guardViewsDir)
      .filter((name) => name.endsWith('.vue'))
      .map((name) => resolve(guardViewsDir, name))

    expect(viewFiles.length).toBeGreaterThan(0)
    for (const filePath of viewFiles) {
      const source = readFileSync(filePath, 'utf-8')
      expect(source, `${filePath} must not call JSON.stringify`).not.toContain('JSON.stringify')
    }
  })
})

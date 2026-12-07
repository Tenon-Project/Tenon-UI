import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { developmentFileRoots } from '../../scripts/development-file-roots.mjs'

const directories: string[] = []
afterEach(() => directories.splice(0).forEach(path => rmSync(path, { recursive: true, force: true })))

describe('development static file roots', () => {
  it('allows only the real static dependency directories when dependencies are linked from another workspace', () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'frontend-roots-')))
    directories.push(root)
    const frontend = join(root, 'frontend')
    const plugins = join(root, 'plugins')
    const dependencies = join(root, 'shared-dependencies')
    const fonts = join(dependencies, '@mdi/font/fonts')
    const codicons = join(dependencies, 'monaco-editor/esm/vs/base/browser/ui/codicons/codicon')
    mkdirSync(frontend)
    mkdirSync(plugins)
    mkdirSync(fonts, { recursive: true })
    mkdirSync(codicons, { recursive: true })
    symlinkSync(dependencies, join(frontend, 'node_modules'), 'dir')
    const allowed = developmentFileRoots(frontend, plugins)
    expect(allowed).toEqual([frontend, plugins, fonts, codicons])
    expect(allowed).not.toContain(root)
    expect(allowed).not.toContain(dependencies)
    expect(allowed).not.toContain(join(dependencies, '@mdi/font'))
  })

  it('fails when the declared icon dependency is missing instead of opening a parent directory', () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'frontend-roots-')))
    directories.push(root)
    expect(() => developmentFileRoots(root, join(root, 'plugins'))).toThrow()
  })
})

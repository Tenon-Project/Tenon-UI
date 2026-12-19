import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { pluginAliases } from '../../scripts/plugin-paths.mjs'

it('按导入者定位插件并拒绝跨目录和链接越界', async () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'plugin-paths-')))
  try {
    const { resolveId } = pluginAliases([base])
    const context = { resolve: async (id: string) => ({ id }) }
    const first = join(base, 'group', 'first')
    const second = join(base, 'second')
    for (const root of [first, second]) {
      mkdirSync(join(root, 'tests'), { recursive: true })
      mkdirSync(join(root, 'frontend'))
      writeFileSync(join(root, 'plugin.yaml'), '')
      const id = join(root, 'frontend', 'index.ts')
      writeFileSync(id, '')
      await expect(resolveId.call(context, '@plugin/index.ts', join(root, 'tests', 'a.ts'))).resolves.toEqual({ id })
      await expect(resolveId.call(context, '@plugin-root/plugin.yaml', id)).rejects.toThrow()
    }
    symlinkSync(join(second, 'frontend'), join(first, 'frontend', 'link'), 'dir')
    mkdirSync(join(first, 'data'))
    symlinkSync(join(first, 'data'), join(first, 'private'), 'dir')
    for (const name of ['@plugin/link/index.ts', '@plugin/../plugin.yaml', '@plugin-root/private']) {
      await expect(resolveId.call(context, name, join(first, 'tests', 'test.ts'))).rejects.toThrow()
    }
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

import { existsSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

function inside(root, file) {
  const path = relative(root, file)
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path)
}

export function pluginRoot(directory) {
  let current = realpathSync(directory)
  while (dirname(current) !== current) {
    if (existsSync(join(current, 'plugin.yaml'))) return current
    current = dirname(current)
  }
  throw new Error(`找不到插件清单：${directory}`)
}

export function frontendPath(directory, name = '') {
  const root = pluginRoot(directory)
  const file = realpathSync(resolve(root, 'frontend', name))
  if (!inside(join(root, 'frontend'), file)) throw new Error('路径超出插件前端目录')
  return file
}

export function pluginAliases(roots) {
  return {
    name: 'plugin-relative-imports',
    enforce: 'pre',
    async resolveId(source, importer) {
      const match = /^@(plugin|plugin-root|plugin-tests)\/(.+)$/.exec(source)
      if (!match || !importer) return null
      const directory = dirname(importer.split('?')[0])
      const root = pluginRoot(directory)
      if (!roots.some(base => inside(base, root))) throw new Error('插件不在已配置的插件目录中')
      const [, alias, name] = match
      if (alias !== 'plugin' && !inside(join(root, 'tests'), directory)) {
        throw new Error('仅测试可引用插件根目录或测试目录')
      }
      if (name.split(/[\\/]/).some(part => !part || part.startsWith('.') || ['data', 'venv'].includes(part))) {
        throw new Error('非法插件相对路径')
      }
      const base = alias === 'plugin' ? join(root, 'frontend') : alias === 'plugin-tests' ? join(root, 'tests') : root
      const result = await this.resolve(resolve(base, name), importer, { skipSelf: true })
      const resolved = result && realpathSync(result.id.split('?')[0])
      if (!resolved || !inside(base, resolved) || relative(root, resolved).split(sep).some(
        part => part.startsWith('.') || ['data', 'venv'].includes(part.toLowerCase())
      )) {
        throw new Error(`无法解析插件资源：${source}`)
      }
      return result
    },
  }
}

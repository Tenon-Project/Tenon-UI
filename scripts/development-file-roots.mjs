import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 返回开发服务器允许读取的源码与静态依赖目录。
 * @param {string} frontendRoot 前端源码根目录。
 * @param {string} pluginsRoot 外置插件源码根目录。
 * @param {...string} extraRoots 其余需要允许读取的源码根（如内置插件根）。
 * @returns {string[]} 允许读取的绝对路径。
 */
export function developmentFileRoots(frontendRoot, pluginsRoot, ...extraRoots) {
  const iconFonts = realpathSync(resolve(frontendRoot, 'node_modules/@mdi/font/fonts'))
  const monacoCodicons = realpathSync(resolve(
    frontendRoot,
    'node_modules/monaco-editor/esm/vs/base/browser/ui/codicons/codicon',
  ))
  return [frontendRoot, pluginsRoot, ...extraRoots, iconFonts, monacoCodicons]
}

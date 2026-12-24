/**
 * 语言映射与文件扩展名识别。
 *
 * 远程节点文件编辑器需要按扩展名自动推断语言，Dockerfile 与
 * requirements.txt 这类无扩展名但约定明确的文件也要覆盖。
 */
import type { EditorLanguage } from './types'

/** Monaco 官方内置的语言集合，其余走自定义注册。 */
const BUILTIN_MONACO_LANGUAGES = new Set<EditorLanguage>([
  'plaintext',
  'shell',
  'bat',
  'powershell',
  'json',
  'yaml',
  'dockerfile',
  'python',
  'javascript',
  'typescript',
  'markdown',
  'ini',
  'xml',
  'html',
  'css',
  'sql',
  'go',
  'java',
  'c',
  'cpp',
])

/** 需要宿主自行注册 Monarch 词法的语言集合。 */
const CUSTOM_LANGUAGES = new Set<EditorLanguage>([
  'requirements',
  'known-hosts',
  'regex-list',
])

/** 扩展名到语言的映射表，键为不带点的小写扩展名。 */
const EXTENSION_LANGUAGE_MAP: Readonly<Record<string, EditorLanguage>> = Object.freeze({
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  ksh: 'shell',
  bat: 'bat',
  cmd: 'bat',
  ps1: 'powershell',
  psm1: 'powershell',
  psd1: 'powershell',
  json: 'json',
  jsonc: 'json',
  jsonl: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  py: 'python',
  pyi: 'python',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'typescript',
  md: 'markdown',
  markdown: 'markdown',
  ini: 'ini',
  cfg: 'ini',
  conf: 'ini',
  toml: 'ini',
  properties: 'ini',
  xml: 'xml',
  html: 'html',
  htm: 'html',
  css: 'css',
  scss: 'css',
  less: 'css',
  sql: 'sql',
  go: 'go',
  java: 'java',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  txt: 'plaintext',
  log: 'plaintext',
})

/** 完整文件名到语言的映射表（优先于扩展名匹配）。 */
const FILENAME_LANGUAGE_MAP: Readonly<Record<string, EditorLanguage>> = Object.freeze({
  dockerfile: 'dockerfile',
  'dockerfile.dev': 'dockerfile',
  'dockerfile.prod': 'dockerfile',
  'containerfile': 'dockerfile',
  'requirements.txt': 'requirements',
  'constraints.txt': 'requirements',
  'known_hosts': 'known-hosts',
  '.bashrc': 'shell',
  '.bash_profile': 'shell',
  '.zshrc': 'shell',
  '.profile': 'shell',
  'daemon.json': 'json',
  'compose.yml': 'yaml',
  'compose.yaml': 'yaml',
  'docker-compose.yml': 'yaml',
  'docker-compose.yaml': 'yaml',
})

/**
 * 按文件名推断编辑器语言。
 *
 * 先精确匹配完整文件名（如 `requirements.txt`、`Dockerfile`），
 * 未命中时再按扩展名推断，最终回退 `plaintext`。
 *
 * @param path 文件路径或文件名，允许包含目录。
 * @returns 推断出的语言标识。
 */
export function detectLanguageFromPath(path: string): EditorLanguage {
  const value = String(path || '').trim()
  if (!value) return 'plaintext'
  const normalized = value.replace(/\\/g, '/')
  const segments = normalized.split('/')
  const filename = (segments[segments.length - 1] || '').toLowerCase()
  if (!filename) return 'plaintext'

  const byFilename = FILENAME_LANGUAGE_MAP[filename]
  if (byFilename) return byFilename
  if (filename.startsWith('dockerfile.')) return 'dockerfile'

  const dotIndex = filename.lastIndexOf('.')
  if (dotIndex <= 0 || dotIndex === filename.length - 1) {
    return looksLikeShellScript(filename) ? 'shell' : 'plaintext'
  }
  const extension = filename.slice(dotIndex + 1)
  return EXTENSION_LANGUAGE_MAP[extension] || 'plaintext'
}

/**
 * 无扩展名文件里，常见的脚本命名（install、start、entrypoint）按 Shell 处理。
 *
 * @param filename 已转小写的文件名。
 * @returns 是否按 Shell 脚本处理。
 */
function looksLikeShellScript(filename: string): boolean {
  return /^(install|start|stop|restart|entrypoint|run|build|bootstrap)(\.sh)?$/.test(filename)
}

/**
 * 判断语言是否由 Monaco 内置提供。
 *
 * @param language 语言标识。
 * @returns 内置返回 true。
 */
export function isBuiltinLanguage(language: EditorLanguage): boolean {
  return BUILTIN_MONACO_LANGUAGES.has(language)
}

/**
 * 判断语言是否由宿主自定义注册。
 *
 * @param language 语言标识。
 * @returns 自定义返回 true。
 */
export function isCustomLanguage(language: EditorLanguage): boolean {
  return CUSTOM_LANGUAGES.has(language)
}

/**
 * 判断语言是否属于命令行脚本语言。
 *
 * 命令行语言共享换行策略与命令补全；Windows 的 `bat` 与 `powershell`
 * 与 POSIX `shell` 同属这一类，但语法与可选命令不同。
 *
 * @param language 语言标识。
 * @returns 属于命令行语言返回 true。
 */
export function isCommandLanguage(language: EditorLanguage): boolean {
  return language === 'shell' || language === 'bat' || language === 'powershell'
}

/**
 * 判断语言是否需要 JSON Schema 校验。
 *
 * @param language 语言标识。
 * @returns JSON/YAML 返回 true。
 */
export function supportsSchemaValidation(language: EditorLanguage): boolean {
  return language === 'json' || language === 'yaml'
}

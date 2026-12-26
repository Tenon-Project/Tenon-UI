import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

function readSource(path: string): string {
  return readFileSync(resolve(process.cwd(), path), 'utf8')
}

function walkFiles(dir: string, predicate: (path: string) => boolean): string[] {
  const root = resolve(process.cwd(), dir)
  const files: string[] = []
  for (const entry of readdirSync(root)) {
    const full = join(root, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) {
      files.push(...walkFiles(full.replace(`${process.cwd()}/`, ''), predicate))
    } else if (predicate(full)) {
      files.push(full)
    }
  }
  return files
}

describe('frontend boundary regressions', () => {
  it('keeps upload and OAuth2 login flows behind shared API modules', () => {
    const upload = readSource('src/components/input/uploadFiles.vue')
    const login = readSource('src/layouts/login.vue')

    expect(upload).not.toMatch(/from ['"]axios['"]/)
    expect(upload).not.toContain('axios.')
    expect(upload).toContain('@/shared/api/upload')
    expect(login).not.toMatch(/from ['"]axios['"]/)
    expect(login).not.toContain('apiOAuth2Path')
    expect(login).toContain('verifyOAuth2TwoFactorApi')
  })

  it('keeps shared API layer independent from UI component/view imports', () => {
    const apiFiles = walkFiles('src/shared/api', (path) => /\.(ts|vue)$/.test(path))
    const offenders = apiFiles.filter((path) => {
      const source = readFileSync(path, 'utf8')
      return /from ['"]@\/(components|views)\//.test(source)
    })

    expect(offenders).toEqual([])
  })

  it('uses bounded persisted store paths instead of full-state persistence', () => {
    const userStore = readSource('src/store/userInfo.ts')
    const settingStore = readSource('src/store/webSiteSetting.ts')

    expect(userStore).not.toContain('persist: true')
    expect(userStore).not.toContain('apiUsersPath')
    expect(userStore).toContain('@/shared/api/users')
    expect(settingStore).not.toContain('persist: true')
    expect(userStore).toContain("paths: ['id', 'userName', 'realName', 'avatar', 'email', 'enable2FA', 'isNewUser']")
    expect(settingStore).toContain("paths: ['viewMode']")
  })

  it('loads non-critical images lazily and sanitizes v-html content', () => {
    const login = readSource('src/layouts/login.vue')
    const forgot = readSource('src/views/ForgotPassword.vue')
    const pluginIcon = readSource('src/components/common/PluginIcon.vue')
    const messageDetail = readSource('src/layouts/messages/MessageDetailed.vue')

    expect(login).toContain('loading="lazy"')
    expect(forgot).toContain('loading="lazy"')
    expect(pluginIcon).toContain('loading="lazy"')
    expect(pluginIcon).toContain('sanitizeSvg')
    // 站内消息正文按纯文本插值渲染，不引入原始 HTML 通道
    expect(messageDetail).not.toContain('v-html')
  })

  it('keeps route auth meta compatibility helpers centralized', () => {
    const router = readSource('src/app/router/index.ts')
    const guards = readSource('src/app/router/guards/index.ts')
    const meta = readSource('src/app/router/guards/meta.ts')

    expect(router).toContain('allowsAnonymousAccess')
    expect(guards).toContain('explicitlyRequiresAuth')
    expect(meta).toContain('requiresAuth === false')
    expect(meta).toContain('pass_login === true')
  })

  it('exposes a useful endpoint map over shared path builders', () => {
    const endpoints = readSource('src/shared/api/endpoints.ts')

    expect(endpoints).toContain('apiAuthPath')
    expect(endpoints).toContain('apiUsersPath')
    expect(endpoints).toContain('apiGroupTasksPath')
    expect(endpoints).toContain('groupTasks')
    expect(endpoints).toContain('plugins')
    expect(endpoints).toContain('screen')
  })

  it('keeps Monaco behind the shared editor module', () => {
    const sourceFiles = walkFiles('src', (path) => /\.(vue|ts)$/.test(path) && !path.endsWith('.test.ts'))

    const directMonacoImporters = sourceFiles.filter((file) => {
      const source = readFileSync(file, 'utf8')
      return /from ['"]monaco-editor/.test(source) || /import\(['"]monaco-editor/.test(source)
    })

    // 只有 shared/editor/ 下允许直接引用 monaco-editor；
    // vendor-shims.d.ts 仅补充子路径的类型声明，不参与运行时。
    expect(directMonacoImporters.map((file) => file.replace(`${process.cwd()}/`, '')).sort()).toEqual([
      'src/shared/editor/monaco.ts',
      'src/shared/editor/monacoEntry.ts',
      'src/shared/editor/monacoYamlWorker.ts',
      'src/types/vendor-shims.d.ts',
    ])
  })

  it('does not keep a second code editor implementation around', () => {
    // 排除测试文件：断言里的正则字面量本身会命中，这里只检查运行时代码。
    const sourceFiles = walkFiles('src', (path) => /\.(vue|ts)$/.test(path) && !path.includes('.test.'))
    const aceReferences = sourceFiles.filter((file) => {
      const source = readFileSync(file, 'utf8')
      return /ace-builds|ace\/mode\/|ace\/theme\//.test(source)
    })
    expect(aceReferences).toEqual([])
  })

  it('does not point runtime assets at node_modules', () => {
    const sourceFiles = walkFiles('src', (path) => /\.(vue|ts)$/.test(path) && !path.includes('.test.'))
    const nodeModulesPaths = sourceFiles.filter((file) => {
      const source = readFileSync(file, 'utf8')
      return /basePath['"]?\s*,\s*['"]\/node_modules/.test(source) || /['"]\/node_modules\//.test(source)
    })
    expect(nodeModulesPaths).toEqual([])
  })
})

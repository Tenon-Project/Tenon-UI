import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

describe('router authentication guard', () => {
  it('does not trust client-writable loginStatus storage', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/app/router/index.ts'), 'utf8')

    expect(source).not.toContain("sessionStorage.getItem('loginStatus')")
    expect(source).not.toContain('sessionStorage.getItem("loginStatus")')
    expect(source).toContain('userStore.login_status()')
  })

  it('uses pattern-aware path matching for plugin pages, not literal string equality', () => {
    // Regression: 字面比较会把 route_path 模式 (/projects/:projectId) 与真实 URL 错配，导致所有详情页 404
    const source = readFileSync(resolve(process.cwd(), 'src/app/router/index.ts'), 'utf8')

    expect(source).toContain("const isDefaultPluginPage = to.name === 'pluginPage'")
    expect(source).toContain('resolvePluginNavigation')
    expect(source).not.toContain('item.route_path === targetRoute')
    expect(source).toContain('canAccess: permission => hasPermission(permission)')
    expect(source).toContain('to.meta.pluginPageComponent = found')
  })

  it('uses plugin-scoped frontend API to retrieve detail pages without menu_title', () => {
    // Regression: getPluginComponentsApi() 不带参数只返菜单项，详情页都没 menu_title 会被漏掉
    const source = readFileSync(resolve(process.cwd(), 'src/app/router/index.ts'), 'utf8')

    expect(source).toContain('getPluginFrontendApi(pluginIdParam)')
  })

  it('does not accept legacy plugin page list response shapes', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/app/router/index.ts'), 'utf8')

    expect(source).not.toContain('Array.isArray(res)) return res')
    expect(source).not.toContain('anyRes?.data?.data')
  })

  it('keeps non-current heavy route views out of the initial router module graph', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/app/router/index.ts'), 'utf8')

    expect(source).not.toContain('import ContainerImages from "@/views/admin/ContainerImages.vue"')
    expect(source).not.toContain('import Install from "@/views/Install.vue"')
    expect(source).not.toContain('import UserInfo from "@/views/UserInfo.vue"')
    expect(source).toContain('const ContainerImagesView = () => import("@/views/admin/ContainerImages.vue")')
    expect(source).toContain('const InstallView = () => import("@/views/Install.vue")')
  })

  it('uses the Vite base path so a Panel SPA may coexist with Gitea on one origin', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/app/router/index.ts'), 'utf8')

    expect(source).toContain("const routerBase = import.meta.env.BASE_URL || '/'")
    expect(source).toContain('history: createWebHistory(routerBase)')
    expect(source).not.toContain('createWebHistory(process.env.BASE_URL)')
  })
})

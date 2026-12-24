import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { apiData, loginThroughUi } from './support/auth'

const plugin = 'training-core'
const root = resolve(process.cwd(), '../src/plugins/training/training-core/frontend')
const projectId = '123e4567-e89b-12d3-a456-426614174001'
const repoId = '123e4567-e89b-12d3-a456-426614174002'
const routePath = '/plugins/training-core/code-editor-fixture'
const head = 'a'.repeat(40)
const committed = 'b'.repeat(40)
const baseText = '\uFEFFprint("old")\r\n'
const newText = '\uFEFFprint("new")\r\n'
const samples: Record<string, {language: string; text: string}> = {
  'Go.go': {language:'go', text:'package main\nfunc main() { var n = 42; println(n) }'},
  'Main.java': {language:'java', text:'public class Main { int n = 42; }'},
  'main.cpp': {language:'cpp', text:'int main() { return 42; }'},
  'settings.yaml': {language:'yaml', text:'enabled: true\ncount: 42'},
  'requirements.txt': {language:'requirements', text:'torch==2.10.0\n# pinned'},
  'pyproject.toml': {language:'ini', text:'[project]\nname="fixture"'},
}
const readmeText = '# Repository guide\n\nShort README.'
const meta = { plugin_id: plugin, plugin_name: 'Training Core', component_name: 'ProjectCodeWorkspaceFixture', component_type: 'page',
  entry_file: 'CodeEditorFixture.vue', route_path: routePath, title: '代码', required_permission: 'plugin.training-core.project.read', frontend_dependencies: ['vue-router'] }
const user = { id: 9, userName: 'fixture', realName: 'Fixture', email: 'fixture@example.test',
  enable2FA: false, isNewUser: false, roleId: null, roleIds: [], roleName: null,
  permissions: ['plugin.training-core.project.read', 'plugin.training-core.code.file.write'] }

for (const width of [1440, 1280, 390, 320]) test(`轻编辑文件，${width}px，冲突保留草稿且成功提交刷新`, async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await loginThroughUi(page, { user, redirectTo: '/' })
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  let base = head, submissions = 0, searches = 0, singleReadme = true
  const commitRow = (sha: string, subject: string) => ({ sha, short_sha: sha.slice(0, 7), subject, message: subject, author_name: 'Fixture', committed_at: '2026-12-23T00:00:00Z' })
  await page.route(/^https?:\/\/[^/]+\/api\//, async route => {
    const url = new URL(route.request().url()), path = url.pathname
    if (path === '/api/install/status') return route.fulfill(apiData({ installed: true }))
    if (path === '/api/auth/status') return route.fulfill(apiData({ authenticated: true, user_id: user.id }))
    if (path === '/api/users/me') return route.fulfill(apiData(user))
    if (path === '/api/settings/server-config') return route.fulfill(apiData({ init: true, installed: true, webSite_name: 'Tenon', forceTwoFactorBind: false }))
    if (path === '/api/plugins/') return route.fulfill(apiData([{ id: plugin, name: 'Training Core', status: 'enabled', desired_status: 'enabled', loaded: true }]))
    if (path === '/api/plugins/components' || path === '/api/plugins/training-core/frontend') return route.fulfill(apiData([meta]))
    if (path === '/api/plugins/training-core/static/CodeEditorFixture.vue') {
      return route.fulfill({ status: 200, contentType: 'text/plain', body: `<template><ProjectCodeWorkspace project-id="${projectId}" /></template><script setup lang="ts">import ProjectCodeWorkspace from './components/ProjectCodeWorkspace.vue'</script>` })
    }
    if (path.startsWith('/api/plugins/training-core/static/')) {
      const file = resolve(root, decodeURIComponent(path.slice('/api/plugins/training-core/static/'.length)))
      if (!file.startsWith(root + sep)) return route.fulfill({ status: 404 })
      try { return route.fulfill({ status: 200, contentType: 'text/plain', body: await readFile(file, 'utf8') }) }
      catch { return route.fulfill({ status: 404 }) }
    }
    const prefix = '/api/plugins/training-core/code-repositories'
    if (path === prefix) return route.fulfill(apiData({ list: [{ id: repoId, project_id: projectId, url: 'https://gitea.invalid/test/repo.git', can_edit: true, managed: true, credential_ref: '', status: 'active', default_branch: 'single-readme', created_at: null, updated_at: null }] }))
    if (path === `${prefix}/${repoId}/branches`) return route.fulfill(apiData({ list: [{ name: 'single-readme' }, { name: 'main' }], page: 1, limit: 50, has_more: false, default_branch: 'single-readme' }))
    if (path === `${prefix}/${repoId}/commits`) return route.fulfill(apiData({ list: [...(base === committed ? [commitRow(committed, 'Update train.py')] : []), commitRow(head, 'Initial')], page: 1, limit: 30, has_more: false, ref: url.searchParams.get('ref') || 'main' }))
    if (path === `${prefix}/${repoId}/tree`) {
      const treePath = url.searchParams.get('path') || ''
      if (url.searchParams.has('q')) {
        searches++
        expect(url.searchParams.get('commit')).toBe(head)
        const query = url.searchParams.get('q')
        const searchPage = Number(url.searchParams.get('page'))
        return route.fulfill(apiData({ commit:head,path:'',query,page:searchPage,entries:searchPage===1?[]:[{name:'hidden.py',path:'src/deep/hidden.py',kind:'file',size_bytes:10}],truncated:searchPage===1,next_page:searchPage===1?5:null }))
      }
      const entries = treePath === 'src/deep' ? [{name:'hidden.py',path:'src/deep/hidden.py',kind:'file',size_bytes:10}] : treePath === 'src' ? [{ name: 'config.py', path: 'src/config.py', kind: 'file', size_bytes: 15 },{name:'deep',path:'src/deep',kind:'directory',size_bytes:0}] :
        [{ name: 'src', path: 'src', kind: 'directory', size_bytes: 0 }, { name: 'README.md', path: 'README.md', kind: 'file', size_bytes: Buffer.byteLength(readmeText) }, { name: 'train.py', path: 'train.py', kind: 'file', size_bytes: 20 }, ...Object.entries(samples).map(([name, sample]) => ({name,path:name,kind:'file',size_bytes:Buffer.byteLength(sample.text)}))]
      return route.fulfill(apiData({ commit: url.searchParams.get('commit'), path: treePath, entries: singleReadme && !treePath ? entries.filter(entry => entry.name === 'README.md') : entries }))
    }
    if (path === `${prefix}/${repoId}/file`) {
      const commit = url.searchParams.get('commit')
      const requestedPath = url.searchParams.get('path') || 'train.py'
      const content = Buffer.from(samples[requestedPath]?.text ?? (requestedPath === 'README.md' ? readmeText : requestedPath === 'src/config.py' ? 'batch_size = 4\n' : requestedPath === 'src/deep/hidden.py' ? 'value = 42' : commit === head ? baseText : newText))
      return route.fulfill(apiData({ commit, path: requestedPath, encoding: 'base64', size_bytes: content.length, content: content.toString('base64'), kind: 'file', mode: '100644', editable: true }))
    }
    if (path === `${prefix}/${repoId}/file/commit`) {
      const body = route.request().postDataJSON()
      expect(body).toEqual({ project_id: projectId, branch: 'main', path: 'train.py', base_commit: head, content: newText, message: width === 1280 ? '' : 'Update train.py' })
      submissions++
      if (width === 320 && submissions === 1) {
        base = committed
        return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ status: 0, message: 'Conflict' }) })
      }
      base = committed
      return route.fulfill(apiData({ commit: committed, path: 'train.py', branch: 'main' }))
    }
    return route.fulfill(apiData([]))
  })
  const height = width >= 700 ? 900 : 760
  await page.setViewportSize({ width, height })
  await page.goto(routePath)
  await expect(page.locator('.code-file-panel__entry-button')).toHaveCount(1, { timeout: 60_000 })
  await expect(page.getByRole('heading', { name: 'Repository guide' })).toBeVisible()
  const assertCompactDirectory = async () => {
    await expect(page.locator('.repo-tree')).toHaveCount(0)
    await expect(page.locator('.project-code-workspace__layout--file')).toHaveCount(0)
    const m = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
      const shell = box('.project-code-workspace__shell'), row = box('.code-file-panel__entry:last-child'), readme = document.querySelector('.project-code-workspace__readme-wrap')?.getBoundingClientRect()
      return { height: shell.height, trailing: shell.bottom-row.bottom, readmeGap: readme ? readme.top-shell.bottom : null, width: document.documentElement.scrollWidth }
    })
    console.log('DIRECTORY LAYOUT', width, m)
    expect(m.trailing).toBeLessThanOrEqual(3)
    expect(m.width).toBeLessThanOrEqual(width)
    if (m.readmeGap !== null) expect(m.readmeGap).toBeLessThanOrEqual(14)
    return m
  }
  expect((await assertCompactDirectory()).height).toBeLessThan(220)
  await page.screenshot({ path: testInfo.outputPath(`single-readme-root-${width}.png`), animations: 'disabled' })
  async function setTheme(mode: 'dark' | 'light') {
    if (!await page.locator('[data-test="header-theme-action"]').isVisible()) { await page.keyboard.press('Escape'); await page.locator('[data-test="user-info-menu-button"]').click() }
    await page.locator('[data-test="header-theme-action"]').click()
    await page.locator(`[data-test="theme-option-${mode}"]`).click()
    await expect.poll(() => page.locator('.v-application').evaluate(el => el.classList.contains('v-theme--dark'))).toBe(mode === 'dark')
  }
  if (width === 1440) {
    await setTheme('dark')
    expect((await assertCompactDirectory()).height).toBeLessThan(220)
    await page.screenshot({ path: testInfo.outputPath('single-readme-root-1440-dark.png'), animations: 'disabled' })
    await setTheme('light')
  }
  singleReadme = false
  await page.locator('.code-repository-header__branch').click()
  await page.getByRole('option', { name: 'main', exact: true }).click()
  await expect(page.locator('.code-file-panel__entry-button').filter({ hasText: 'train.py' })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('heading', { name: 'Repository guide' })).toBeVisible()
  await assertCompactDirectory()
  await expect(page.locator('.code-repository-header__repo-name')).toHaveCount(0)
  await expect(page.locator('.project-code-workspace__path')).toHaveCount(0)
  if (width === 1440 || width === 320) {
    await page.getByRole('button', { name: '转到文件', exact: true }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    const search = page.locator('.repo-tree--search input').last()
    await expect(page.locator('.repo-tree__row').filter({hasText:'hidden.py'})).toHaveCount(0)
    await search.fill('hidden.py')
    expect(searches).toBe(0)
    await search.press('Enter')
    await page.getByRole('button',{name:'继续搜索',exact:true}).click()
    await expect(page.locator('.repo-tree__row').filter({hasText:'src/deep/hidden.py'})).toBeVisible()
    await page.screenshot({path:testInfo.outputPath(`search-result-${width}.png`),animations:'disabled'})
    await page.locator('.repo-tree__row').filter({hasText:'src/deep/hidden.py'}).click()
    await expect(page.locator('.code-file-panel__code')).toContainText('value = 42')
    await expect(page.getByRole('dialog')).not.toBeVisible()
    await expect(page.getByRole('button',{name:'返回根目录',exact:true})).toBeVisible()
    expect(searches).toBe(2)
    if (width < 700) await page.locator('.repo-tree__toggle').click()
    await expect(page.locator('.repo-tree__row').filter({hasText:'hidden.py'})).toBeVisible()
    await expect(page.locator('.repo-tree input').last()).toHaveValue('')
    await page.screenshot({path:testInfo.outputPath(`search-located-${width}.png`),animations:'disabled'})
    await page.getByRole('button',{name:'返回根目录',exact:true}).click()
    await expect(page.locator('.project-code-workspace__path')).toHaveCount(0)
    await expect(page.locator('.repo-tree')).toHaveCount(0)
  }
  await page.locator('.code-file-panel__entry-button').filter({ hasText: 'src' }).click()
  await expect(page.locator('.code-file-panel__entry-button').filter({ hasText: 'config.py' })).toBeVisible()
  await assertCompactDirectory()
  await page.screenshot({path:testInfo.outputPath(`directory-${width}.png`),animations:'disabled'})
  await page.locator('.code-file-panel__entry-button').filter({ hasText: 'config.py' }).click()
  await expect(page.locator('.code-file-panel__code')).toContainText('batch_size')
  if (width < 700) await page.locator('.repo-tree__toggle').click()
  await page.locator('.repo-tree__row').filter({ hasText: 'README.md' }).click()
  await expect(page.getByRole('heading', { name: 'Repository guide' })).toBeVisible()
  await expect.poll(async () => (await page.locator('.project-code-workspace__layout').boundingBox())!.height).toBeGreaterThan(350)
  const measure = async () => page.evaluate(() => {
    const bounds = (selector: string) => {
      const r = document.querySelector(selector)!.getBoundingClientRect()
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height), right: Math.round(r.right) }
    }
    return { viewport: innerHeight, layout: bounds('.project-code-workspace__layout'), tree: bounds('.repo-tree'), main: bounds('.project-code-workspace__main'), shell: bounds('.project-code-workspace__shell'), viewer: bounds('.code-file-panel__viewer-main'), bodyHeight: document.scrollingElement!.scrollHeight, contentWidth: document.documentElement.scrollWidth }
  })
  const surfaceColors = async () => page.evaluate(() => {
    const read = (s: string) => { const e = getComputedStyle(document.querySelector(s)!); return { bg: e.backgroundColor, fg: e.color } }
    return { tree: read('.repo-tree'), shell: read('.project-code-workspace__shell'), row: read('.repo-tree__row--active') }
  })
  const relativeLuminance = (rgb: string) => {
    const linear = rgb.match(/\d+/g)!.slice(0,3).map(Number).map(v => v/255).map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4)
    return .2126*linear[0]! + .7152*linear[1]! + .0722*linear[2]!
  }
  const assertSurface = async () => {
    const c = await surfaceColors()
    expect(c.tree.bg).toBe(c.shell.bg)
    expect(c.tree.bg).not.toBe('rgba(0, 0, 0, 0)')
    const a = relativeLuminance(c.tree.fg), b = relativeLuminance(c.tree.bg)
    expect((Math.max(a,b)+.05)/(Math.min(a,b)+.05)).toBeGreaterThanOrEqual(4.5)
    expect(c.row.bg).not.toBe('rgba(0, 0, 0, 0)')
    console.log('SURFACE COLORS', width, c)
  }
  await assertSurface()
  const measureFlushEditor = async () => page.evaluate(() => {
    const rect = (s: string) => document.querySelector(s)!.getBoundingClientRect()
    const toolbar = rect('.code-inline-editor__header')
    const shell = rect('.project-code-workspace__shell')
    const editor = rect('.monaco-editor')
    const frame = document.querySelector('.code-editor__frame')!
    const css = getComputedStyle(frame)
    return { topGap: editor.top-toolbar.bottom, bottomGap: shell.bottom-editor.bottom, leftGap: editor.left-shell.left, rightGap: shell.right-editor.right, radius: css.borderRadius, padding: css.padding, footer: getComputedStyle(document.querySelector('.code-editor__footer')!).display }
  })
  const assertFlushEditor = async () => {
    await expect.poll(async () => {
      const m = await measureFlushEditor()
      return Math.max(Math.abs(m.topGap),Math.abs(m.bottomGap),Math.abs(m.leftGap),Math.abs(m.rightGap))
    }).toBeLessThanOrEqual(2)
    const m = await measureFlushEditor()
    console.log('EDITOR FLUSH', width, m)
    expect(m.radius).toBe('0px')
    expect(m.padding).toBe('0px')
    expect(m.footer).toBe('none')
    await expect(page.locator('.monaco-editor .view-line').first()).toBeVisible()
  }
  const measured = await measure()
  console.log('HEIGHT README', width, JSON.stringify(measured))
  expect(measured.contentWidth).toBeLessThanOrEqual(width)
  expect(measured.layout.bottom).toBeLessThanOrEqual(height)
  expect(measured.shell.height).toBeGreaterThan(width >= 700 ? 400 : 285)
  if (width >= 700) {
    expect(Math.abs(measured.tree.bottom - measured.main.bottom)).toBeLessThanOrEqual(2)
    expect(measured.layout.bottom).toBeGreaterThanOrEqual(height - 30)
    expect(measured.bodyHeight).toBeLessThanOrEqual(height)
  }
  await page.screenshot({ path: testInfo.outputPath(`readme-${width}.png`), animations: 'disabled' })
  if (width === 1440) {
    if (!(await page.locator('.v-application').evaluate(el => el.classList.contains('v-theme--dark')))) await setTheme('dark')
    await expect.poll(() => page.locator('.v-application').evaluate(el => el.classList.contains('v-theme--dark'))).toBe(true)
    await assertSurface()
    const darkMeasured = await measure()
    console.log('HEIGHT DARK README', width, JSON.stringify(darkMeasured))
    expect(darkMeasured.shell.height).toBeGreaterThan(400)
    expect(Math.abs(darkMeasured.tree.bottom - darkMeasured.main.bottom)).toBeLessThanOrEqual(2)
    const colors = await page.locator('.project-code-workspace__shell').evaluate(el => {
      const style = getComputedStyle(el); return {background:style.backgroundColor,foreground:style.color}
    })
    console.log('DARK COLORS', colors)
    expect(colors.background).not.toBe('rgb(255, 255, 255)')
    const luminance = (rgb: string) => {
      const raw = rgb.match(/\d+/g)!.slice(0,3).map(Number).map(v => v/255)
      const linear = raw.map(v => v <= 0.04045 ? v/12.92 : ((v+0.055)/1.055) ** 2.4)
      return 0.2126*linear[0]! + 0.7152*linear[1]! + 0.0722*linear[2]!
    }
    expect((luminance(colors.foreground)+0.05)/(luminance(colors.background)+0.05)).toBeGreaterThanOrEqual(4.5)
    await page.screenshot({ path: testInfo.outputPath('readme-1440-dark.png'), animations: 'disabled' })
    await setTheme('light')
    await expect.poll(() => page.locator('.v-application').evaluate(el => el.classList.contains('v-theme--dark'))).toBe(false)
  }
  await page.getByRole('button', { name: '源码', exact: true }).click()
  await expect(page.locator('.code-file-panel__code')).toContainText('# Repository guide')
  await page.getByRole('button', { name: '编辑文件', exact: true }).click()
  await expect(page.locator('.monaco-editor')).toBeVisible({ timeout: 45_000 })
  await page.locator('.code-inline-editor__tabs').getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Repository guide' })).toBeVisible()
  await page.locator('.code-inline-editor__tabs').getByRole('button', { name: '编辑', exact: true }).click()
  await expect(page.locator('.monaco-editor')).toBeVisible()
  await expect.poll(async () => (await page.locator('.monaco-editor').boundingBox())!.height).toBeGreaterThan(width >= 700 ? 420 : 220)
  const editBox = await page.locator('.code-inline-editor').boundingBox()
  const editMonaco = await page.locator('.monaco-editor').boundingBox()
  console.log('HEIGHT EDIT', width, JSON.stringify({editor:editBox,monaco:editMonaco,viewport:height}))
  expect(editBox!.y + editBox!.height).toBeLessThanOrEqual(height)
  expect(editMonaco!.y + editMonaco!.height).toBeLessThanOrEqual(height + 2)
  await assertFlushEditor()
  if (width === 1440) {
    if (!await page.locator('[data-test="header-theme-action"]').isVisible()) { await page.keyboard.press('Escape'); await page.locator('[data-test="user-info-menu-button"]').click() }
    await page.locator('[data-test="header-theme-action"]').click()
    await page.locator('[data-test="theme-option-dark"]').click()
    await expect.poll(() => page.locator('.v-application').evaluate(el => el.classList.contains('v-theme--dark'))).toBe(true)
    await assertSurface()
    await assertFlushEditor()
    await page.screenshot({ path: testInfo.outputPath('readme-edit-1440-dark.png'), animations: 'disabled' })
    if (!await page.locator('[data-test="header-theme-action"]').isVisible()) { await page.keyboard.press('Escape'); await page.locator('[data-test="user-info-menu-button"]').click() }
    await page.locator('[data-test="header-theme-action"]').click()
    await page.locator('[data-test="theme-option-light"]').click()
    await expect.poll(() => page.locator('.v-application').evaluate(el => el.classList.contains('v-theme--dark'))).toBe(false)
  }
  await page.screenshot({ path: testInfo.outputPath(`readme-edit-${width}.png`), animations: 'disabled' })
  await page.getByRole('button', { name: '取消修改', exact: true }).click()
  if (width < 700) {
    await page.locator('.repo-tree__toggle').click()
    await expect.poll(async () => page.evaluate(() => {
      const tree = document.querySelector('.repo-tree')!.getBoundingClientRect()
      const main = document.querySelector('.project-code-workspace__main')!.getBoundingClientRect()
      return main.top - tree.bottom
    })).toBeGreaterThanOrEqual(0)
    await page.screenshot({ path: testInfo.outputPath(`expanded-tree-${width}.png`), animations: 'disabled' })
  }
  await page.locator('.repo-tree__row').filter({ hasText: 'train.py' }).click()
  await expect(page.locator('.code-file-panel__code')).toContainText('print("old")')
  await page.getByRole('button', { name: '编辑文件', exact: true }).click()
  await expect(page.locator('.monaco-editor')).toBeVisible({ timeout: 45_000 })
  await page.locator('.monaco-editor .view-line').first().click()
  await page.keyboard.press('Home')
  await page.keyboard.press('Shift+End')
  await page.keyboard.insertText('print("new")')
  await page.screenshot({ path: testInfo.outputPath(`editor-${width}.png`), animations: 'disabled' })
  const box = await page.locator('.code-inline-editor').boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(width)
  await page.getByRole('button', { name: '提交修改', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  if (width === 390) {
    await dialog.getByLabel('提交说明').fill('Invalid\u007fmessage')
    await expect(dialog.getByText('提交说明不能含控制字符。')).toBeVisible()
    await expect(dialog.getByRole('button', { name: '提交修改', exact: true })).toBeDisabled()
  }
  if (width !== 1280) await dialog.getByLabel('提交说明').fill('Update train.py')
  await page.screenshot({ path: testInfo.outputPath(`commit-dialog-${width}.png`), animations: 'disabled' })
  const db = await dialog.boundingBox()
  expect(db!.x).toBeGreaterThanOrEqual(0)
  expect(db!.x+db!.width).toBeLessThanOrEqual(width)
  await dialog.getByRole('button', { name: '提交修改', exact: true }).click()
  if (width === 320) {
    await expect(dialog).not.toBeVisible()
    await expect(page.locator('.code-inline-editor').getByText(/当前分支已更新，草稿已保留/)).toBeVisible()
    await expect(page.getByRole('button', { name: '提交修改', exact: true })).toBeDisabled()
    await expect(page.locator('.monaco-editor .view-lines')).toContainText('print("new")')
    await page.getByRole('button', { name: '查看最新内容' }).click()
    await expect(page.locator('.code-inline-editor__latest')).toContainText('print("new")')
    expect(submissions).toBe(1)
  } else {
    await expect(page.getByText('Update train.py', { exact: true })).toBeVisible()
    await expect(page.locator('.code-inline-editor')).toHaveCount(0)
    await expect(page.locator('.code-file-panel__code')).toContainText('print("new")')
    expect(submissions).toBe(1)
    await page.locator('.project-code-workspace__history-btn').click()
    await page.getByRole('option').filter({ hasText: 'Initial' }).click()
    await page.locator('.code-file-panel__entry-button').filter({ hasText: 'train.py' }).click()
    await expect(page.locator('.code-file-panel__code')).toContainText('print("old")')
    await expect(page.getByRole('button', { name: '编辑文件', exact: true })).toHaveCount(0)
  }
  if (width === 1440) {
    await page.getByRole('button', {name:'回到最新',exact:true}).click()
    for (const [filename, sample] of Object.entries(samples)) {
      const selector = await page.locator('.repo-tree').count() ? '.repo-tree__row' : '.code-file-panel__entry-button'
      await page.locator(selector).filter({hasText:filename}).click()
      await expect(page.locator('.code-file-panel__code')).toBeVisible()
      await expect(page.locator('.code-file-panel__code [class^="code-hl--"]').first()).toBeVisible({timeout: 45_000})
      await page.getByRole('button', {name:'编辑文件',exact:true}).click()
      await expect(page.locator('.code-editor__host')).toHaveAttribute('data-editor-language',sample.language)
      await expect(page.locator('.monaco-editor .view-line').first()).toBeVisible({timeout:45_000})
      await expect.poll(async () => page.locator('.monaco-editor .view-line span[class*="mtk"]').evaluateAll(els => new Set(els.map(e=>e.className)).size)).toBeGreaterThan(1)
      console.log('MONACO LANGUAGE',filename,sample.language)
      await expect(page.locator('.project-code-workspace__edit-branch')).toHaveCount(0)
      await page.getByRole('button', {name:'取消修改',exact:true}).click()
    }
  }

})

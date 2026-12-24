import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { apiData, loginThroughUi } from './support/auth'

const plugin = 'training-core'
const root = resolve(process.cwd(), '../src/plugins/training/training-core/frontend')
const projectId = '123e4567-e89b-12d3-a456-426614174001'
const repoId = '123e4567-e89b-12d3-a456-426614174002'
const routePath = '/plugins/training-core/code-editor-submit-fixture'
const head = 'a'.repeat(40), committed = 'b'.repeat(40)
const oldText = 'old content\n', newText = 'new synthetic content\n'
const meta = { plugin_id: plugin, plugin_name: 'Training Core', component_name: 'CodeSubmitFixture', component_type: 'page', entry_file: 'CodeSubmitFixture.vue', route_path: routePath, title: '代码', required_permission: 'plugin.training-core.project.read', frontend_dependencies: ['vue-router'] }
const user = { id: 9, userName: 'fixture', realName: 'Fixture', email: 'fixture@example.test', enable2FA: false, isNewUser: false, roleId: null, roleIds: [], roleName: null, permissions: ['plugin.training-core.project.read', 'plugin.training-core.code.file.write'] }

for (const mode of ['success','unavailable','network'] as const) test(`real inline editor submit ${mode}`, async ({ page }) => {
  test.setTimeout(120_000)
  await loginThroughUi(page, { user, redirectTo: '/' })
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  let base = head, submissions = 0
  const authors = [
    {sha:'c'.repeat(40),short_sha:'ccccccc',subject:'User edit',message:'User edit',author_name:'alice',author_kind:'user',author_avatar:'',committed_at:'2026-12-24T00:00:00Z'},
    {sha:'d'.repeat(40),short_sha:'ddddddd',subject:'Initial',message:'Initial',author_name:'sm-scm-service',author_kind:'system',committed_at:'2026-12-24T00:00:00Z'},
    {sha:'e'.repeat(40),short_sha:'eeeeeee',subject:'External',message:'External',author_name:'External contributor',committed_at:'2026-12-24T00:00:00Z'},
  ]
  const entry = { path: 'README.md', commit: head, encoding: 'base64', size_bytes: Buffer.byteLength(oldText), content: Buffer.from(oldText).toString('base64'), editable: true, mode: '100644', kind: 'file' }
  await page.route(/^https?:\/\/[^/]+\/api\//, async route => {
    const url = new URL(route.request().url()), path = url.pathname
    if (path === '/api/install/status') return route.fulfill(apiData({ installed: true }))
    if (path === '/api/auth/status') return route.fulfill(apiData({ authenticated: true, user_id: user.id }))
    if (path === '/api/users/me') return route.fulfill(apiData(user))
    if (path === '/api/settings/server-config') return route.fulfill(apiData({ init: true, installed: true, webSite_name: 'Tenon', forceTwoFactorBind: false }))
    if (path === '/api/plugins/') return route.fulfill(apiData([{ id: plugin, name: 'Training Core', status: 'enabled', desired_status: 'enabled', loaded: true }]))
    if (path === '/api/plugins/components' || path === '/api/plugins/training-core/frontend') return route.fulfill(apiData([meta]))
    if (path === '/api/plugins/training-core/static/CodeSubmitFixture.vue') return route.fulfill({ status: 200, contentType: 'text/plain', body: `<template><div><CodeInlineEditor project-id="${projectId}" repository-id="${repoId}" branch="main" :file="file" :allowed="true" @saved="saved = true" /><span v-if="saved">verified commit receipt</span><CodeCommitList :commits="authors" :selected-commit="'${head}'" /></div></template><script setup lang="ts">import {ref} from 'vue';import CodeInlineEditor from './components/code/CodeInlineEditor.vue';import CodeCommitList from './components/code/CodeCommitList.vue';const file=${JSON.stringify(entry)};const authors=${JSON.stringify(authors)};const saved=ref(false)</script>` })
    if (path.startsWith('/api/plugins/training-core/static/')) {
      const file = resolve(root, decodeURIComponent(path.slice('/api/plugins/training-core/static/'.length)))
      if (!file.startsWith(root + sep)) return route.fulfill({ status: 404 })
      try { return route.fulfill({ status: 200, contentType: 'text/plain', body: await readFile(file, 'utf8') }) }
      catch { return route.fulfill({ status: 404 }) }
    }
    const prefix = `/api/plugins/training-core/code-repositories/${repoId}`
    if (path === `${prefix}/file/commit`) {
      submissions++
      expect(route.request().postDataJSON()).toEqual({project_id:projectId,branch:'main',path:'README.md',base_commit:head,content:newText,message:''})
      if (mode === 'network') return route.abort('timedout')
      if (mode === 'unavailable') return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({status:0,message:'uncertain'})})
      base = committed
      return route.fulfill(apiData({commit:committed,branch:'main',path:'README.md'}))
    }
    if (path === `${prefix}/commits`) return route.fulfill(apiData({list:[{sha:base,short_sha:base.slice(0,7),subject:'Update',message:'Update',author_name:'fixture',committed_at:'2026-12-24T00:00:00Z'}],page:1,limit:30,has_more:false,ref:'main'}))
    if (path === `${prefix}/file`) return route.fulfill(apiData({...entry,commit:base,content:Buffer.from(newText).toString('base64'),size_bytes:Buffer.byteLength(newText)}))
    return route.fulfill(apiData([]))
  })
  await page.goto(routePath)
  await expect(page.locator('.monaco-editor .view-line').first()).toBeVisible({timeout:60_000})
  await expect(page.locator('.code-commit-list__author')).toHaveText(['alice','系统','External contributor'])
  await expect(page.locator('.code-commit-list').getByRole('img',{name:'alice'})).toHaveCount(1)
  await expect(page.locator('.code-commit-list__avatar')).toHaveCount(2)
  await page.locator('.monaco-editor .view-line').first().click()
  await page.keyboard.press('Home')
  await page.keyboard.press('Shift+End')
  await page.keyboard.insertText(newText.trimEnd())
  await page.getByRole('button',{name:'提交修改',exact:true}).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('dialog').getByRole('button',{name:'提交修改',exact:true}).click()
  await expect.poll(()=>submissions).toBe(1)
  if (mode === 'success') {
    await expect(page.getByText('verified commit receipt')).toBeVisible()
  } else {
    await expect(page.getByRole('dialog')).not.toBeVisible()
    await expect(page.locator('.code-inline-editor [role=alert]')).toContainText('暂未确认提交结果')
    await expect(page.getByRole('button',{name:'提交修改',exact:true})).toBeDisabled()
    await page.getByRole('button',{name:'查看最新内容'}).click()
    await expect(page.locator('.code-inline-editor [role=alert]')).toContainText('暂未发现分支更新')
    base = committed
    await page.getByRole('button',{name:'查看最新内容'}).click()
    await expect(page.locator('.code-inline-editor__latest')).toContainText('new synthetic content')
    await expect(page.getByRole('button',{name:'提交修改',exact:true})).toBeDisabled()
    expect(submissions).toBe(1)
  }
})

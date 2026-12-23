import { expect, type Page, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'

/**
 * Real host Settings page + runtime-loaded workspace plugin SFC. The APIs and
 * identity are isolated fixtures; no production/staging listener is contacted.
 * Backend tests independently enforce config-entry permission filtering.
 */
const pluginId = 'training-workspace'
const envPermission = 'plugin.training-workspace.workspace.environment.manage'
const pluginRoot = resolve(process.cwd(), '../src/plugins/training/training-workspace/frontend')
const base = `/api/plugins/${pluginId}`
const oldRoute = `/plugins/${pluginId}/environment`
const token = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ3cy1jb25maWctZW50cnkifQ.signature'
const entry = {
  plugin_id: pluginId, component_name: 'WorkspaceSettings', component_type: 'config',
  entry_file: 'WorkspaceSettings.vue', title: '开发工作区', title_key: 'training_workspace.menu.workspaceRuntime',
  required_permission: envPermission, frontend_dependencies: ['vue-router','vue-i18n'],
}
const directPage = {
  plugin_id: pluginId, plugin_name: 'Training Workspace', component_name: 'WorkspaceEnvironmentSettings', component_type: 'page',
  entry_file: 'WorkspaceEnvironmentSettings.vue', route_path: oldRoute, title: '工作区环境设置', icon: 'mdi-tune',
  required_permission: envPermission, frontend_dependencies: ['vue-router'],
}
const sessionMenu = {
  plugin_id: pluginId, plugin_name: 'Training Workspace', component_name: 'WorkspaceManager', component_type: 'page',
  entry_file: 'WorkspaceManager.vue', route_path: `/plugins/${pluginId}/sessions`, title: '编辑会话运行管理',
  icon: 'mdi-monitor-edit', required_permission: 'plugin.manage', frontend_dependencies: ['vue-router','vue-i18n'],
}
const apiData = (data: unknown, status=200) => ({status, contentType:'application/json', body: JSON.stringify({status:1,data})})
const id='10000000-0000-4000-8000-000000000001', hash='a'.repeat(64)
const config = {code_server:'4.150.0',architectures:['x86_64'],packages:[],scripts:{build:'',startup:'',timeout_seconds:60},resources:{cpu_millicores:2000,memory_bytes:4*1024**3,disk_bytes:20*1024**3,idle_timeout_seconds:1800}}

async function setup(page:Page, allowed:boolean) {
  const calls={draft:0,config:0,puts:[] as Array<{payload:any;match:string|undefined}>}
  let snapshot={draft_seq:1,draft_hash:hash,active_revision_id:id,active_recipe_hash:'b'.repeat(64),draft:config,history:[],build:null,targets:[],resource_only:false,legacy_migration:{state:'none',candidates:[],selection_hash:null,message:null}}
  await page.route('**/api/**',async route=>{
    const pathname=new URL(route.request().url()).pathname
    if(!pathname.startsWith('/api/'))return route.continue()
    if(pathname==='/api/install/status')return route.fulfill(apiData({installed:true}))
    if(pathname==='/api/auth/status')return route.fulfill(apiData({authenticated:true,user_id:42}))
    if(pathname==='/api/users/me')return route.fulfill(apiData({id:42,userName:'workspace-config-fixture',realName:'Test Admin',email:'test@example.test',enable2FA:false,isNewUser:false,permissions:['plugin.manage','setting.manage',...(allowed?[envPermission]:[])]}))
    if(pathname==='/api/settings/server-config')return route.fulfill(apiData({init:true,installed:true,webSite_name:'Tenon',forceTwoFactorBind:false,email_configured:true}))
    if(pathname==='/api/settings/schema')return route.fulfill(apiData({navigation:[{key:'login_security',title:'登录与安全',order:10,sections:[{key:'security',title:'账户保护'}]}],sections:{security:{login_error_count:{data_type:'int',value:5,ui:{label:'登录失败上限'}}}}}))
    if(pathname==='/api/settings/')return route.fulfill(apiData({security:{login_error_count:5}}))
    if(pathname==='/api/plugins/')return route.fulfill(apiData([{id:pluginId,name:'Training Workspace',status:'enabled',desired_status:'enabled',loaded:true,config_entry:allowed?entry:null}]))
    if(pathname==='/api/plugins/components')return route.fulfill(apiData([]))
    if(pathname===`${base}/frontend`)return route.fulfill(apiData(allowed?[directPage,sessionMenu]:[sessionMenu]))
    if(pathname===`${base}/config`){calls.config++;return route.fulfill(allowed?apiData({section:`plugin.${pluginId}`,schema:{},values:{},entry}):apiData({},403))}
    if(pathname.startsWith(`${base}/static/`)){
      const relative=decodeURIComponent(pathname.slice(`${base}/static/`.length));const file=resolve(pluginRoot,relative)
      if(!file.startsWith(pluginRoot+sep)||!/\.(vue|ts|json|css)$/.test(file)||(!allowed&&!relative.startsWith('i18n/')))return route.fulfill({status:404})
      try{return route.fulfill({status:200,contentType:'text/plain',body:await readFile(file,'utf8')})}catch{return route.fulfill({status:404})}
    }
    if(pathname===`${base}/admin/environment/draft`){calls.draft++;if(!allowed)return route.fulfill(apiData({},403));if(route.request().method()==='PUT'){const payload=route.request().postDataJSON();calls.puts.push({payload,match:route.request().headers()['if-match']});snapshot={...snapshot,draft:payload,draft_seq:2,draft_hash:'c'.repeat(64)}}return route.fulfill(apiData(snapshot))}
    if(pathname===`${base}/admin/environment/catalog`)return route.fulfill(apiData({architectures:{x86_64:['4.150.0','4.151.0'],arm64:[],loongarch64:[]}}))
    if(pathname===`${base}/admin/environment/previews`)return route.fulfill(apiData([]))
    return route.fulfill(apiData([]))
  })
  await page.goto('/login')
  await page.evaluate(jwt=>{localStorage.setItem('tenon-locale','zh-CN');localStorage.setItem('authStorageMode','session');sessionStorage.setItem('accessToken',jwt);sessionStorage.setItem('loginStatus','true');localStorage.setItem('accessToken',jwt);localStorage.setItem('loginStatus','true')},token)
  return calls
}

test.describe('工作区环境设置系统设置入口',()=>{
  test('系统设置内运行真实插件表单，旧深链接兼容且不占独立左侧菜单',async({page})=>{
    const calls=await setup(page,true)
    await page.goto('/admin/settings')
    await expect(page.getByRole('heading',{name:'系统设置',exact:true})).toBeVisible()
    const settingEntry=page.locator('.setting-sidebar').getByText('开发工作区',{exact:true})
    await expect(settingEntry).toBeVisible({timeout:20_000});await expect(page.locator(`a[href="${oldRoute}"]`)).toHaveCount(0)
    await expect(page.locator('a[href="/plugins/training-workspace/sessions"]')).toHaveCount(0)
    await settingEntry.click()
    await expect(page.locator('.settings-section-heading__title')).toHaveText('开发工作区')
    await expect(page.locator('.env-settings--embedded')).toBeVisible({timeout:45_000})
    await expect(page.getByRole('tab',{name:'工作区环境设置',exact:true})).toBeVisible()
    await expect(page.getByRole('tab',{name:'编辑会话运行管理',exact:true})).toBeVisible()
    await expect(page.locator('.env-settings--embedded header h1')).toHaveCount(0)
    await expect(page.getByLabel('code-server 版本')).toHaveValue('4.150.0')
    expect(calls.config).toBe(1);expect(calls.draft).toBeGreaterThan(0)
    await page.getByRole('tab',{name:'资源分配'}).click();await page.getByLabel('CPU（核）').fill('3.5')
    await page.getByRole('button',{name:'保存草稿',exact:true}).click()
    await expect.poll(()=>calls.puts.length).toBe(1)
    expect(calls.puts[0].payload.resources.cpu_millicores).toBe(3500);expect(calls.puts[0].match).toBe('"1"')
    await expect(page).toHaveURL(/\/admin\/settings$/)
    await page.screenshot({path:'/tmp/tenon-workspace-env-system-settings-e2e.png'})
    // Exercise responsive host-teleported confirmation without submitting any action.
    for (const [width,height] of [[1440,900],[390,844]]) {
      await page.setViewportSize({width,height})
      await page.getByRole('button',{name:'构建环境',exact:true}).click()
      const dialog=page.getByRole('dialog',{name:'确认环境变更'})
      await expect(dialog).toBeVisible()
      const card=dialog.locator('.v-card').first()
      await expect.poll(async()=>{const box=await card.boundingBox(); return box?Math.max(Math.abs(box.x+box.width/2-width/2),Math.abs(box.y+box.height/2-height/2)):999}).toBeLessThan(2)
      await dialog.getByRole('button',{name:'取消'}).click()
      await expect(dialog).toBeHidden()
    }
    await page.setViewportSize({width:1440,height:900})
    await page.goto(oldRoute)
    await expect(page.locator('.env-settings')).toBeVisible({timeout:45_000});await expect(page.locator('.env-settings--embedded')).toHaveCount(0)
    await expect(page.getByLabel('code-server 版本')).toHaveValue('4.150.0')
  })
  test('没有专属权限的系统设置访问者看不到配置入口或旧页面',async({page})=>{
    const calls=await setup(page,false);const list=page.waitForResponse(res=>new URL(res.url()).pathname==='/api/plugins/');await page.goto('/admin/settings');await list
    await expect(page.locator('.settings-section-heading__title')).toHaveText('登录与安全')
    await expect(page.locator('.setting-sidebar').getByText('开发工作区',{exact:true})).toHaveCount(0)
    expect(calls.config).toBe(0);expect(calls.draft).toBe(0)
    await page.goto(oldRoute);await expect(page.locator('.env-settings')).toHaveCount(0)
    expect(calls.draft).toBe(0)
  })
})

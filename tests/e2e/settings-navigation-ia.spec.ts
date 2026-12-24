import { expect, type Page, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'

const pluginId = 'training-workspace'
const envPermission = 'plugin.training-workspace.workspace.environment.manage'
const pluginRoot = resolve(process.cwd(), '../src/plugins/training/training-workspace/frontend')
const base = '/api/plugins/training-workspace'
const oldRoute = '/plugins/training-workspace/environment'
const sessionRoute = '/plugins/training-workspace/sessions'
const token = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ3cy1jb25maWctZW50cnkifQ.signature'
const directPage = { plugin_id: pluginId, plugin_name: 'Training Workspace', component_name: 'WorkspaceEnvironmentSettings',
  component_type: 'page', entry_file: 'WorkspaceEnvironmentSettings.vue', route_path: oldRoute,
  title: '工作区环境设置', required_permission: envPermission, frontend_dependencies: ['vue-router','vue-i18n'] }
const sessionMenu = { plugin_id: pluginId, plugin_name: 'Training Workspace', component_name: 'WorkspaceManager',
  component_type: 'page', entry_file: 'WorkspaceManager.vue', route_path: sessionRoute,
  menu_title: '工作区管理', menu_title_key: 'training_workspace.menu.workspaceManagement', menu_icon: 'mdi-monitor-edit',
  menu_order: 98, required_permission: 'plugin.manage', menu_section: 'training', menu_parent: 'training-core-resources',
  menu_parent_title: '训练资源管理', menu_parent_title_key: 'navigation.training.resources',
  menu_parent_icon: 'mdi-tune-vertical', menu_parent_order: 97, frontend_dependencies: ['vue-router','vue-i18n'] }
const trainingMenus = [
  { component_name:'TrainingProjectsList', route_path:'/plugins/training-core/projects', menu_title:'训练项目', menu_title_key:'navigation.training.projects', menu_order:70, required_permission:'plugin.training-core.project.read', menu_parent:'training-core', menu_parent_title:'训练管理',menu_parent_title_key:'navigation.training.operations',menu_parent_icon:'mdi-rocket-launch',menu_parent_order:70,menu_icon:'mdi-rocket-launch' },
  { component_name:'TrainingQueueView', route_path:'/plugins/training-core/queue', menu_title:'调度队列', menu_title_key:'navigation.training.queue', menu_order:71, required_permission:'plugin.training-core.training.scheduler.read',menu_parent:'training-core',menu_parent_title:'训练管理',menu_parent_title_key:'navigation.training.operations',menu_parent_icon:'mdi-rocket-launch',menu_parent_order:70,menu_icon:'mdi-format-list-numbered' },
  { component_name:'TrainingAlerts', route_path:'/plugins/training-core/alerts', menu_title:'告警中心', menu_title_key:'navigation.training.alerts', menu_order:72, required_permission:'plugin.training-core.project.read',menu_parent:'training-core',menu_parent_title:'训练管理',menu_parent_title_key:'navigation.training.operations',menu_parent_icon:'mdi-rocket-launch',menu_parent_order:70,menu_icon:'mdi-bell-alert' },
  { component_name:'TrainingUserPools', route_path:'/plugins/training-core/pools/users',menu_title:'用户额度',menu_title_key:'navigation.training.userQuota',menu_order:97,required_permission:'plugin.manage',menu_parent:'training-core-resources',menu_parent_title:'训练资源管理',menu_parent_title_key:'navigation.training.resources',menu_parent_icon:'mdi-tune-vertical',menu_parent_order:97,menu_icon:'mdi-account-cash' },
].map(item=>({...item,plugin_id:'training-core',plugin_name:'训练中心',component_type:'page',menu_section:'training'}))
const contribution = { plugin_id: pluginId, slot_id: 'settings.workspace-runtime.environment-images',
  component_path: 'WorkspaceEnvironmentSettings.vue', component_path_url: base+'/static/WorkspaceEnvironmentSettings.vue',
  required_permissions: [envPermission], frontend_dependencies: ['vue-router','vue-i18n'], frontend_version: 'test',
  props_schema: {}, slot_priority: 50 }
const apiData = (data: unknown, status=200) => ({status, contentType:'application/json', body: JSON.stringify({status:1,data})})
const id='10000000-0000-4000-8000-000000000001', hash='a'.repeat(64)
const config = {code_server:'4.150.0',architectures:['x86_64'],packages:[],scripts:{build:'',startup:'',timeout_seconds:60},
  resources:{cpu_millicores:2000,memory_bytes:4*1024**3,disk_bytes:20*1024**3,idle_timeout_seconds:1800}}
const groups = [
  ['base','基础设置',10,'base','基本信息'], ['login_security','账户与安全',20,'security','账户保护'],
  ['message','消息通知',30,'message','消息通知'], ['approval','审批与确认',40,'approval','旧版审批模式'],
  ['editor_assist','AI 与编辑器',50,'editor_assist','编辑器辅助'], ['runtime_resources','运行与资源',60,'storage','存储治理'],
  ['node_ops','显示与节点观测',70,'node','节点全局'], ['screen','大屏配置',75,'screen','大屏配置'],
  ['plugin','插件与配置',90,'plugin','插件运行设置'],
] as const
const schema:any={}; const values:any={}
for(const [,, ,section,label] of groups){
 schema[section]={enabled:{data_type:'bool',default_value:true,ui:{label:label+'开关',component:'switch'}}};values[section]={enabled:true}
}
schema.approval={operating_mode:{data_type:'str',default_value:'standard',ui:{label:'审批运行模式'}}}
values.approval={operating_mode:'standard'}
schema.guard={receipt_ttl_seconds:{data_type:'int',default_value:120,ui:{label:'回执有效期(秒)',component:'number'}}}
values.guard={receipt_ttl_seconds:120}
const nav=groups.map(([key,title,order,section,label])=>({key,title,order,sections:[
  {key:section,title:label}, ...(key==='approval'?[{key:'guard',title:'审批与确认'}]:[])]}))
const host={id:'host-demo',display_name:'Panel Local',host_kind:'panel_local',host_instance_id:'instance-demo',node_id:null,
  status:'ready',architecture:'x86_64',labels:{},storage_modes:['node_local'],agent_version:'1.0.0',
  capability_verified_at:null,probe_expires_at:null,last_seen_at:null,cpu_capacity_millicores:8000,
  memory_capacity_bytes:17179869184,disk_capacity_bytes:214748364800,allocated_cpu_millicores:0,
  allocated_memory_bytes:0,allocated_disk_bytes:0,max_running:8,max_starting:2,running_count:0,starting_count:0,draining:false,drain_reason:''}
const project={id:'90fd3c0f-a3cb-41da-b07c-25e0e06629bb',name:'图像分类平台'}
const template={id:'a9d410ae-060d-4a77-9163-f0cf15cb3655',name:'code-server',version:3,architectures:['x86_64'],rollout_state:'active'}
const row={id:'76805f10-386a-46b1-b94e-eddf28a813b4',project_id:project.id,project_name:project.name,name:'vision-lab',
 state:'running',desired_state:'running',runtime_pool_id:'2ce19b4b-8a20-4b93-ae9e-20457f88456b',runtime_template_version_id:template.id,
 resource_class:'standard-2c4g',can_resize:true,version:4,owner_user_id:12,owner_name:'示例用户',owner_email:'demo@example.test',
 idle_timeout_seconds:1800,max_runtime_seconds:43200,last_activity_at:null,last_started_at:null,idle_deadline:null,max_run_deadline:null,
 storage_logical_bytes:0,storage_physical_bytes:0,storage_inodes:0,storage_usage_generation:0,storage_measured_at:null,
 storage_status:'unknown',storage_freshness:'unknown',disk_quota_bytes:20*1024**3,disk_quota_inodes:100000,dirty_state:'unknown',
 unsaved_file_count:0,git_change_count:0,active_terminal_count:0,active_task_count:0,debug_active:false,runtime_status_at:null,
 updated_at:'2026-08-20T08:30:00Z'}
const adminPermissions=['setting.manage','runtime.manage',envPermission,'plugin.manage','user.manage','permission.manage','audit.read',
 'guard.center.access','guard.policy.manage','container_image.manage','package_proxy.read','agent.use','agent.manage','openapi.key.manage','node.view','screen.read',
 'plugin.training-core.project.read','plugin.training-core.training.scheduler.read']

async function setup(page:Page, permissions:string[], enabled=true) {
  const calls={draft:0,hosts:0,puts:[] as Array<{payload:any;match:string|undefined}>}
  const allowed=enabled&&permissions.includes(envPermission), sessions=enabled&&permissions.includes('plugin.manage')
  let snapshot={draft_seq:1,draft_hash:hash,active_revision_id:id,active_recipe_hash:'b'.repeat(64),draft:config,history:[],build:null,targets:[],resource_only:false,legacy_migration:{state:'none',candidates:[],selection_hash:null,message:null}}
  await page.route('**/api/**',async route=>{
    const pathname=new URL(route.request().url()).pathname
    if(!pathname.startsWith('/api/'))return route.continue()
    if(pathname==='/api/install/status')return route.fulfill(apiData({installed:true}))
    if(pathname==='/api/auth/status')return route.fulfill(apiData({authenticated:true,user_id:42}))
    if(pathname==='/api/users/me')return route.fulfill(apiData({id:42,userName:'demo-admin',realName:'示例管理员',email:'demo@example.test',enable2FA:false,isNewUser:false,permissions}))
    if(pathname==='/api/settings/server-config')return route.fulfill(apiData({init:true,installed:true,webSite_name:'Tenon',forceTwoFactorBind:false,email_configured:true}))
    if(pathname==='/api/settings/schema')return route.fulfill(apiData({navigation:nav,sections:schema}))
    if(pathname==='/api/settings/')return route.fulfill(apiData(values))
    if(pathname==='/api/plugins/')return route.fulfill(apiData(enabled?[{id:pluginId,name:'Training Workspace',status:'enabled',desired_status:'enabled',loaded:true}]:[]))
    if(pathname==='/api/plugins/slots/settings.workspace-runtime.environment-images/')return route.fulfill(apiData(allowed?[contribution]:[]))
    if(pathname==='/api/plugins/components'){
      const placement=new URL(route.request().url()).searchParams.get('placement')
      return route.fulfill(apiData(placement==='page'?[...(allowed?[directPage]:[]),...(sessions?[sessionMenu]:[])]:[...trainingMenus.filter(item=>permissions.includes(item.required_permission)),...(sessions?[sessionMenu]:[])]))
    }
    if(pathname===base+'/frontend')return route.fulfill(apiData([...(allowed?[directPage]:[]),...(sessions?[sessionMenu]:[])]))
    if(pathname.startsWith(base+'/static/')){
      const relative=decodeURIComponent(pathname.slice((base+'/static/').length)).replace(/^frontend\//,'')
      const file=resolve(pluginRoot,relative)
      if(!file.startsWith(pluginRoot+sep)||!/\.(vue|ts|json|css)$/.test(file)||(!enabled&&!relative.startsWith('i18n/')))return route.fulfill({status:404})
      try{return route.fulfill({status:200,contentType:'text/plain',body:await readFile(file,'utf8')})}catch{return route.fulfill({status:404})}
    }
    if(pathname===base+'/admin/environment/draft'){calls.draft++;if(!allowed)return route.fulfill(apiData({},403));if(route.request().method()==='PUT'){const payload=route.request().postDataJSON();calls.puts.push({payload,match:route.request().headers()['if-match']});snapshot={...snapshot,draft:payload,draft_seq:2,draft_hash:'c'.repeat(64)}}return route.fulfill(apiData(snapshot))}
    if(pathname===base+'/admin/environment/catalog')return route.fulfill(apiData({architectures:{x86_64:['4.150.0','4.151.0'],arm64:[],loongarch64:[]}}))
    if(pathname===base+'/admin/environment/previews')return route.fulfill(apiData([]))
    if(pathname===base+'/admin/workspaces')return route.fulfill(apiData({projects:[project],templates:[template],runtime_pools:[],items:[row]}))
    if(pathname==='/api/guard/settings')return route.fulfill(apiData({preset:'personal',receipt_ttl_seconds:120,challenge_ttl_seconds:600,offline_ticket_ttl_seconds:900,cooldown_default_seconds:10,personal_approval_force_mfa:false,agent_risk_bump:false,grant_suggest_threshold:3,nudge_interval_minutes:30,daily_digest_time:'09:00',approval_backend:'builtin',approval_backend_by_kind:{},shell_danger_command_mode:'warn',shell_ai_enabled:false,shell_ai_connector:'',shell_ai_model:'',shell_ai_threshold:2,shell_ai_timeout_s:10}))
    if(pathname==='/api/guard/presets')return route.fulfill(apiData({current:'personal',items:[{id:'personal'},{id:'small_team'},{id:'standard'},{id:'strict'}]}))
    if(pathname==='/api/guard/policies')return route.fulfill(apiData({items:[],kinds:[]}))
    if(pathname==='/api/runtime/hosts'){calls.hosts++;return route.fulfill(apiData([host]))}
    if(pathname==='/api/runtime/pools'||pathname==='/api/runtime/ready-images')return route.fulfill(apiData([]))
    if(pathname==='/api/runtime/placement-targets')return route.fulfill(apiData({nodes:[],node_groups:[]}))
    return route.fulfill(apiData([]))
  })
  await page.goto('/login')
  await page.evaluate(jwt=>{localStorage.setItem('tenon-locale','zh-CN');localStorage.setItem('authStorageMode','session');sessionStorage.setItem('accessToken',jwt);sessionStorage.setItem('loginStatus','true');localStorage.setItem('accessToken',jwt);localStorage.setItem('loginStatus','true')},token)
  return calls
}
const shots=process.env.TENON_IA_SHOTS||'/tmp/tenon-settings-ia-shots'
const gotoRuntime=async(page:Page)=>{
  await page.goto('/admin/settings')
  await expect(page.getByRole('heading',{name:'系统设置',exact:true})).toBeVisible({timeout:30_000})
  await page.locator('.setting-sidebar').getByText('运行与资源',{exact:true}).click()
}
test.describe.configure({mode:'default'})
test('admin real settings and sidebar, dynamic environment plus old deep links',async({page})=>{
  const calls=await setup(page,adminPermissions)
  await page.setViewportSize({width:1440,height:900})
  await gotoRuntime(page)
  await expect(page.getByText('Panel Local',{exact:true})).toBeVisible({timeout:30_000})
  await expect(page.getByRole('tab',{name:'环境镜像',exact:true})).toBeVisible()
  expect(await page.locator('.setting-sidebar .setting-sidebar__item').count()).toBe(8)
  await page.screenshot({path:shots+'/settings-runtime-hosts.png'})
  await page.locator('.setting-sidebar').getByText('审批与确认',{exact:true}).click()
  await expect(page.locator('.guard-settings')).toBeVisible({timeout:30_000})
  await expect(page.getByLabel('回执有效期（秒）',{exact:true})).toHaveValue('120',{timeout:30_000})
  await page.screenshot({path:shots+'/settings-approval.png'})
  await page.locator('.setting-sidebar').getByText('运行与资源',{exact:true}).click()
  await page.getByRole('tab',{name:'环境镜像',exact:true}).click()
  await expect(page.locator('.env-settings--embedded')).toBeVisible({timeout:45_000})
  await expect(page.getByLabel('code-server 版本')).toHaveValue('4.150.0')
  await page.screenshot({path:shots+'/settings-environment-desktop.png'})
  await page.getByRole('tab',{name:'资源分配'}).click();await page.getByLabel('CPU（核）').fill('3.5')
  await expect(page.getByText('未保存草稿',{exact:true})).toBeVisible()
  await page.getByRole('tab',{name:'运行主机',exact:true}).click()
  await expect(page.getByRole('dialog',{name:'确认环境变更'})).toBeVisible()
  await page.getByRole('button',{name:'取消',exact:true}).click()
  await expect(page.getByLabel('CPU（核）')).toHaveValue('3.5')
  await page.getByRole('button',{name:'保存草稿',exact:true}).click()
  await expect.poll(()=>calls.puts.length).toBe(1)
  expect(calls.puts[0].payload.resources.cpu_millicores).toBe(3500)
  await page.setViewportSize({width:390,height:844})
  await expect(page.getByText('草稿已保存，当前运行环境保持不变。',{exact:true})).toBeHidden({timeout:15_000})
  await page.screenshot({path:shots+'/settings-environment-mobile.png'})
  await page.getByRole('button',{name:'构建环境',exact:true}).click()
  await expect(page.getByRole('dialog',{name:'确认环境变更'})).toBeVisible()
  await page.getByRole('button',{name:'取消',exact:true}).click()
  await page.setViewportSize({width:1440,height:900})
  await page.goto(oldRoute)
  await expect(page.locator('.env-settings:not(.env-settings--embedded)')).toBeVisible({timeout:45_000})
  await page.goto(sessionRoute)
  await expect(page.getByText('图像分类平台',{exact:true}).first()).toBeVisible({timeout:45_000})
  await expect(page.getByText('示例用户',{exact:true})).toBeVisible()
  await page.screenshot({path:shots+'/workspace-management.png'})
  await expect(page.locator(`a[href="${oldRoute}"]`)).toHaveCount(0)
})
test('host only, plugin disabled and permission independent',async({page})=>{
  const calls=await setup(page,['setting.manage','runtime.manage'],false)
  await gotoRuntime(page)
  await expect(page.getByText('Panel Local',{exact:true})).toBeVisible({timeout:30_000})
  await expect(page.getByRole('tab',{name:'环境镜像',exact:true})).toHaveCount(0)
  expect(calls.draft).toBe(0);expect(calls.hosts).toBeGreaterThan(0)
  await page.screenshot({path:shots+'/settings-disabled-plugin.png'})
})
test('environment-only administrator has no host API or tabs, old deep link stays guarded',async({page})=>{
  const calls=await setup(page,['setting.manage',envPermission])
  await gotoRuntime(page)
  await expect(page.locator('.env-settings--embedded')).toBeVisible({timeout:45_000})
  await expect(page.getByRole('tab',{name:'运行主机',exact:true})).toHaveCount(0)
  expect(calls.hosts).toBe(0)
  await page.screenshot({path:shots+'/settings-env-only.png'})
})
test('ordinary user sidebar has no privileged entries or workspace environment API',async({page})=>{
  const calls=await setup(page,['plugin.training-core.project.read','agent.use'])
  await page.goto('/message')
  await expect(page.getByText('工作台',{exact:true})).toBeVisible({timeout:30_000})
  await expect(page.getByText('系统设置',{exact:true})).toHaveCount(0)
  for(const title of ['容器镜像管理','PyPI 镜像缓存','调度任务','失败任务队列'])await expect(page.getByRole('link',{name:title,exact:true})).toHaveCount(0)
  await expect(page.getByRole('link',{name:'工作区管理',exact:true})).toHaveCount(0)
  await page.screenshot({path:shots+'/sidebar-ordinary-desktop.png'})
  await page.setViewportSize({width:390,height:844})
  const open=page.getByRole('button',{name:'展开侧边菜单'})
  if(await open.isVisible())await open.click()
  await page.screenshot({path:shots+'/sidebar-ordinary-mobile.png'})
  await page.goto(oldRoute)
  await expect(page.locator('.env-settings')).toHaveCount(0)
  expect(calls.draft).toBe(0)
})


test('system services stay together without losing permissions on desktop and mobile',async({page})=>{
  await setup(page,adminPermissions)
  await page.setViewportSize({width:1440,height:1000})
  await page.goto('/message')
  const menu=page.locator('.sidebar-list:visible')
  const titles=['容器镜像管理','PyPI 镜像缓存','调度任务','失败任务队列']
  const check=async()=>{
    for(const title of titles){
      const link=menu.getByRole('link',{name:title,exact:true})
      await expect(link).toHaveCount(1)
      const group=await link.evaluate(el=>{
        let node:Element|null=el
        while(node && !node.parentElement?.classList.contains('sidebar-list'))node=node.parentElement
        while(node){if(node.classList.contains('sidebar-subtitle'))return node.textContent?.trim();node=node.previousElementSibling}
        return null
      })
      expect(group).toBe('系统管理')
    }
  }
  await check()
  await menu.getByRole('link',{name:'PyPI 镜像缓存',exact:true}).scrollIntoViewIfNeeded()
  await page.screenshot({path:shots+'/sidebar-system-desktop.png'})
  await page.setViewportSize({width:390,height:844})
  const open=page.getByRole('button',{name:'展开侧边菜单'})
  if(await open.isVisible())await open.click()
  await check()
  await menu.getByRole('link',{name:'PyPI 镜像缓存',exact:true}).scrollIntoViewIfNeeded()
  await page.screenshot({path:shots+'/sidebar-system-mobile.png'})
})

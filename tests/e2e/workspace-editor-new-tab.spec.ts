import { expect,test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve,sep } from 'node:path'
import { apiData,loginThroughUi } from './support/auth'

const core='training-core', workspacePlugin='training-workspace'
const projectId='123e4567-e89b-12d3-a456-426614174001', repoId='123e4567-e89b-12d3-a456-426614174002', workspaceId='123e4567-e89b-42d3-a456-426614174003'
const root=resolve(process.cwd(),'../src/plugins/training')
const routePath='/plugins/training-core/new-tab-fixture', head='a'.repeat(40)
const coreMeta={plugin_id:core,plugin_name:'Training Core',component_name:'ProjectCodeWorkspaceFixture',component_type:'page',entry_file:'Fixture.vue',route_path:routePath,title:'代码',required_permission:'plugin.training-core.project.read',frontend_dependencies:['vue-router']}
const workspaceMeta={plugin_id:workspacePlugin,plugin_name:'Training Workspace',component_name:'WorkspacePrivateEditorEntry',component_type:'page',entry_file:'WorkspacePrivateEditorEntry.vue',route_path:'/plugins/training-workspace/editor',title:'在线编辑',required_permission:'plugin.training-workspace.workspace.write',frontend_dependencies:['vue-router']}
const user={id:9,userName:'fixture',realName:'Fixture',email:'fixture@example.test',enable2FA:false,isNewUser:false,roleId:null,roleIds:[],roleName:null,permissions:['plugin.training-core.project.read','plugin.training-core.code.file.write','plugin.training-workspace.workspace.write']}
const idePath='/panel/plugins/training/'+projectId+'/workspaces/'+workspaceId+'/code-server'
const secret='wrt2.fixture-only-not-a-real-ticket'

for(const mode of ['normal','blocked','cancel','closed'] as const) test('new IDE tab: '+mode,async({page,context,baseURL},testInfo)=>{
  test.setTimeout(90_000)
  await loginThroughUi(page,{user,redirectTo:'/'})
  await page.unrouteAll({behavior:'ignoreErrors'})
  let getCalls=0,ticketCalls=0,submitCalls=0,startCalls=0
  let delayed=mode==='closed'||mode==='cancel'
  const beforeAssets=async (route:any, file:string) => {
    try { return route.fulfill({status:200,contentType:'text/plain',body:await readFile(file,'utf8')}) } catch { return route.fulfill({status:404}) }
  }
  await context.route('**'+idePath+'/_session',async route=>{
    submitCalls++
    expect(route.request().method()).toBe('POST')
    expect(new URLSearchParams(route.request().postData()||'').get('ticket')).toBe(secret)
    expect(route.request().url()).not.toContain(secret)
    return route.fulfill({status:200,contentType:'text/html',body:'<!DOCTYPE html><title>IDE fixture</title><main>IDE fixture opened</main>'})
  })
  await context.route('**'+idePath,route=>route.fulfill({status:200,contentType:'text/html',body:'<!DOCTYPE html><title>IDE fixture</title><main>IDE fixture opened</main>'}))
  await page.route(/^https?:\/\/[^/]+\/api\//,async route=>{
    const url=new URL(route.request().url()),path=url.pathname
    if(path==='/api/install/status')return route.fulfill(apiData({installed:true}))
    if(path==='/api/auth/status')return route.fulfill(apiData({authenticated:true,user_id:user.id}))
    if(path==='/api/users/me')return route.fulfill(apiData(user))
    if(path==='/api/settings/server-config')return route.fulfill(apiData({init:true,installed:true,webSite_name:'Tenon',forceTwoFactorBind:false}))
    if(path==='/api/plugins/')return route.fulfill(apiData([core,workspacePlugin].map(id=>({id,name:id,status:'enabled',desired_status:'enabled',loaded:true}))))
    if(path==='/api/plugins/components')return route.fulfill(apiData([coreMeta,workspaceMeta]))
    if(path==='/api/plugins/training-core/frontend')return route.fulfill(apiData([coreMeta]))
    if(path==='/api/plugins/training-workspace/frontend')return route.fulfill(apiData([workspaceMeta]))
    if(path==='/api/plugins/training-core/static/Fixture.vue')return route.fulfill({status:200,contentType:'text/plain',body:'<template><ProjectCodeWorkspace project-id="'+projectId+'"/></template><script setup lang="ts">import ProjectCodeWorkspace from "./components/ProjectCodeWorkspace.vue"</script>'})
    for(const plugin of [core,workspacePlugin]){
      const prefix='/api/plugins/'+plugin+'/static/'
      if(path.startsWith(prefix)){const parent=resolve(root,plugin,'frontend'),file=resolve(parent,decodeURIComponent(path.slice(prefix.length))); if(!file.startsWith(parent+sep))return route.fulfill({status:404}); return beforeAssets(route,file)}
    }
    const prefix='/api/plugins/training-core/code-repositories'
    if(path===prefix)return route.fulfill(apiData({list:[{id:repoId,project_id:projectId,url:'https://gitea.invalid/test/repo.git',can_edit:true,managed:true,credential_ref:'',status:'active',default_branch:'main',created_at:null,updated_at:null}]}))
    if(path===prefix+'/'+repoId+'/branches')return route.fulfill(apiData({list:[{name:'main'}],page:1,limit:50,has_more:false,default_branch:'main'}))
    if(path===prefix+'/'+repoId+'/commits')return route.fulfill(apiData({list:[{sha:head,subject:'Initial',message:'Initial',author_name:'Fixture',committed_at:'2026-12-23T00:00:00Z'}],page:1,limit:30,has_more:false,ref:'main'}))
    if(path===prefix+'/'+repoId+'/tree')return route.fulfill(apiData({commit:head,path:'',entries:[]}))
    const editor='/api/plugins/training-workspace/projects/'+projectId+'/editor'
    if(path===editor){
      if(route.request().method()==='POST')startCalls++; else getCalls++
      if(delayed)await new Promise(resolve=>setTimeout(resolve,2500))
      return route.fulfill(apiData({workspace:{id:workspaceId,name:'fixture editor',state:'running',version:3}}))
    }
    if(path===editor+'/ide-ticket'){ticketCalls++;return route.fulfill(apiData({ticket:secret,workspace_id:workspaceId,expires_at:Math.floor(Date.now()/1000)+60,ide_url:'http://127.0.0.1:18443'+idePath,session_exchange_url:'http://127.0.0.1:18443'+idePath+'/_session'}))}
    return route.fulfill(apiData([]))
  })
  await page.goto(routePath)
  const open=page.getByRole('button',{name:'在线编辑',exact:true})
  await expect(open).toBeVisible({timeout:45000})
  if(mode==='blocked'){
    await page.evaluate(()=>{(window as any).__originalPopup=window.open;window.open=()=>null})
    await open.click()
    await expect(page.getByRole('alert')).toContainText('编辑器标签页未能打开')
    expect(getCalls).toBe(0);expect(ticketCalls).toBe(0)
    await page.screenshot({path:testInfo.outputPath('popup-blocked.png')})
    await page.evaluate(()=>{window.open=(window as any).__originalPopup;delete (window as any).__originalPopup})
  }
  const next=context.waitForEvent('page')
  if(mode==='blocked')await page.getByRole('button',{name:'重试',exact:true}).click();else await open.click()
  const tab=await next
  if(delayed){
    await expect(page.getByText('正在打开编辑器',{exact:true})).toBeVisible()
    await page.screenshot({path:testInfo.outputPath('pending-origin.png')})
    if(mode==='closed')await tab.close();else await page.getByRole('button',{name:'取消',exact:true}).click()
    await expect.poll(()=>tab.isClosed()).toBe(true)
    await new Promise(resolve=>setTimeout(resolve,3000))
    expect(ticketCalls).toBe(0);expect(submitCalls).toBe(0)
    expect(page.url()).toContain(routePath)
    return
  }
  await expect.poll(()=>ticketCalls,{timeout:15000}).toBe(1)
  await expect.poll(()=>submitCalls,{timeout:15000}).toBe(1)
  await expect(tab.getByText('IDE fixture opened')).toBeVisible({timeout:15000})
  expect(await tab.evaluate(()=>window.opener)).toBeNull()
  expect(page.url()).toContain(routePath);expect(tab.url()).toContain(idePath)
  expect(ticketCalls).toBe(1);expect(submitCalls).toBe(1);expect(startCalls).toBe(0)
  await expect(page.getByText('正在打开编辑器',{exact:true})).toHaveCount(0)
  expect(await page.evaluate(token=>JSON.stringify({...localStorage,...sessionStorage}).includes(token),secret)).toBe(false)
  await page.screenshot({path:testInfo.outputPath('original-project.png')})
  await tab.close()
})

import { expect, test, type Page } from '@playwright/test'

const fake = (data: unknown) => ({status:200,contentType:'application/json',body:JSON.stringify({status:1,data})})
const rows = [
  { task_id:'7c9fa829-f970-4920-9ec6-2e64bd87c454', task_type:'plugin.node_bundle.sync', queue:'default', status:'failed', attempts:3, failed_at:'2026-12-23T00:31:03Z', error:'Connection to the node timed out while syncing its plugin bundle. The retry policy has reached its configured maximum attempts.', payload:{node_id:'node-alpha',bundle:'workspace',nested:{reason:'timeout'}} },
  { task_id:'5168f096-59ad-42bb-9821-a0f9d143d43b', task_type:'worker.storage.cleanup', queue:'maintenance', status:'failed', attempts:2, failed_at:'2026-12-22T22:32:00Z', error:'Storage backend is temporarily unavailable.', payload:{owner:42,action:'cleanup'} },
  { task_id:'7768f096-59ad-42bb-9821-a0f9d143d43b', task_type:'worker.job.dispatch', queue:'jobs', status:'retrying', attempts:1, failed_at:'2026-12-22T20:12:00Z', error:'Worker was disconnected.', payload:{job:'job-24'} },
]
const stats = {
  queues:['default','telemetry','maintenance','jobs','node_commands','workspace.long.internal.queue.identifier.example'].map((name,index)=>({ name,pending:[8,12,0,2,0,1][index] })),
  handler_count:18,
  handlers:['plugin.node_bundle.sync','worker.job.dispatch','worker.storage.cleanup',...Array.from({length:15},(_,i)=>`workspace.handler.internal.operation.${i}`)],
  dlq:{count:3,recent:[]},
  runtime:{mode:'embedded',embedded_queues:['default','telemetry','maintenance','jobs','workspace.long.internal.queue.identifier.example'],embedded_max_concurrent:8,embedded_poll_interval:1,embedded_poll_timeout:3},
  retry_policies:{
    default:{max_attempts:3,base_delay_ms:500,max_delay_ms:30000,backoff_factor:2,jitter:true},
    fast:{max_attempts:2,base_delay_ms:100,max_delay_ms:2000,backoff_factor:2,jitter:true},
    aggressive:{max_attempts:5,base_delay_ms:1000,max_delay_ms:60000,backoff_factor:2,jitter:true}
  },
  degradation:{policy:{queue_full_threshold:10000,dependency_check_interval:30},circuit_breakers:[
    { name:'tdengine',state:'closed',available:true,failure_count:0,failure_threshold:5,recovery_timeout:30,last_failure_ts:0 },
    { name:'handler:plugin.node_bundle.sync',state:'open',available:false,failure_count:5,failure_threshold:5,recovery_timeout:30,last_failure_ts:1000000 },
  ]}
}

async function setup(page:Page, empty=false, theme='light') {
  const calls:string[]=[]
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname
    if(!path.startsWith('/api/')) return route.continue()
    if(path==='/api/install/status')return route.fulfill(fake({installed:true}))
    if(path==='/api/auth/status')return route.fulfill(fake({authenticated:true,user_id:42}))
    if(path==='/api/users/me')return route.fulfill(fake({id:42,userName:'worker-fixture',realName:'Worker fixture',email:'test@example.test',enable2FA:false,isNewUser:false,permissions:['plugin.manage']}))
    if(path==='/api/workers/stats/')return route.fulfill(fake({...stats,dlq:{count:empty?0:3,recent:[]}}))
    if(path==='/api/workers/dlq/')return route.fulfill(fake({list:empty?[]:rows,maxPage:1,currentPage:1}))
    if(path.startsWith('/api/workers/dlq/')&&route.request().method()==='POST'){calls.push(path);return route.fulfill(fake({}))}
    return route.fulfill(fake([]))
  })
  await page.goto('/login')
  await page.evaluate(({theme})=>{
    const token='eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ3b3JrZXItZml4dHVyZSJ9.signature'
    localStorage.setItem('tenon-locale','zh-CN');localStorage.setItem('tenon-theme',theme)
    localStorage.setItem('authStorageMode','session');sessionStorage.setItem('accessToken',token);sessionStorage.setItem('loginStatus','true');localStorage.setItem('accessToken',token);localStorage.setItem('loginStatus','true')
  },{theme})
  await page.goto('/admin/workers/dlq')
  await expect(page.getByRole('heading',{name:'失败任务队列',exact:true})).toBeVisible()
  return calls
}
test.setTimeout(60_000)
test.use({testIdAttribute:'data-test'})

test('desktop light empty: primary list and compact metrics above fold, secondary details collapsed',async({page})=>{
  await page.setViewportSize({width:1440,height:900})
  await setup(page,true)
  const list=page.getByTestId('worker-list-panel'), runtime=page.getByTestId('worker-runtime-details')
  await expect(list.getByText('暂无失败任务',{exact:true})).toBeVisible()
  await expect(runtime).not.toHaveAttribute('open','')
  await page.evaluate(() => document.fonts.ready)
  await expect.poll(async () => { const box=await list.boundingBox(); return box ? box.y+box.height : Infinity }).toBeLessThan(900)
  await page.screenshot({path:'/tmp/tenon-worker-dlq-light-empty.png',animations:'disabled'})
  await runtime.locator('summary').click()
  await expect(runtime).toHaveAttribute('open','')
  await expect(runtime.getByText('已注册处理器')).toBeVisible()
  await expect(runtime.locator('.worker-handler-row')).toHaveCount(18)
  await expect(runtime.getByText('workspace.long.internal.queue.identifier.example',{exact:true})).toBeVisible()
  await page.screenshot({path:'/tmp/tenon-worker-dlq-light-runtime.png',animations:'disabled',fullPage:true})
})

test('desktop dark populated: view all failure details and use existing retry/ack APIs',async({page})=>{
  await page.setViewportSize({width:1440,height:900})
  const calls=await setup(page,false,'dark')
  await expect(page.locator('.v-application')).toHaveClass(/v-theme--dark/)
  await expect(page.getByTestId('worker-list-panel').getByText('节点插件同步',{exact:true})).toBeVisible()
  await expect(page.getByTestId('worker-task-details')).toHaveCount(3)
  await page.screenshot({path:'/tmp/tenon-worker-dlq-dark-list.png',animations:'disabled'})
  await page.getByTestId('worker-task-details').first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('dialog').getByText(/The retry policy has reached/)).toBeVisible()
  await expect(page.getByRole('dialog').getByText(/node-alpha/)).toBeVisible()
  await page.screenshot({path:'/tmp/tenon-worker-dlq-dark-detail.png',animations:'disabled'})
  await page.getByRole('dialog').getByRole('button',{name:'关闭'}).click()
  await page.getByTestId('worker-retry').first().click()
  await expect.poll(()=>calls.length).toBe(1)
  expect(calls[0]).toContain('/retry/')
  await page.getByTestId('worker-ack').first().click()
  await expect.poll(()=>calls.length).toBe(2)
  expect(calls[1]).toContain('/ack/')
  await page.getByTestId('worker-runtime-details').locator('summary').click()
  await page.screenshot({path:'/tmp/tenon-worker-dlq-dark-runtime.png',animations:'disabled',fullPage:true})
})

test('390px mobile: failure cards and runtime summary remain accessible without page overflow',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await setup(page,false,'dark')
  await expect(page.getByTestId('worker-task-details').first()).toBeVisible()
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  const list=page.getByTestId('worker-list-panel')
  const box=await list.boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x+box!.width).toBeLessThanOrEqual(390)
  await page.screenshot({path:'/tmp/tenon-worker-dlq-mobile-dark.png',animations:'disabled'})
  await page.getByTestId('worker-task-details').first().click()
  await expect(page.getByRole('dialog').getByText(/node-alpha/)).toBeVisible()
})

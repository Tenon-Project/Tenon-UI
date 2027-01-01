// Real application route and real authenticated HTTP. No route fulfills or synthetic API responses.
import { chromium } from 'playwright'
import fs from 'node:fs'
const tokens=JSON.parse(fs.readFileSync(0,'utf8'))
const port=process.env.OS_REPO_BROWSER_PORT||'19387';if(!['19387','19397'].includes(port))throw Error('isolated loopback ports only');const origin='http://127.0.0.1:'+port
const report=process.env.OS_REPO_BROWSER_REPORT
const browser=await chromium.launch({channel:'chrome',headless:true})
const page=await browser.newPage({locale:'zh-CN',viewport:{width:1350,height:850}})
const requests=[],errors=[]
page.on('response',r=>{if(r.url().includes('/api/os-package-proxy/'))requests.push([new URL(r.url()).pathname,r.status()])})
page.on('pageerror',e=>errors.push(e.name+': '+e.message.slice(0,160)))
await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort())
await page.addInitScript(({a,r})=>{
    sessionStorage.setItem('accessToken',a);sessionStorage.setItem('refreshToken',r)
    sessionStorage.setItem('loginStatus','true');localStorage.setItem('locale','zh-CN')
},tokens)
try{
    await page.goto(origin+'/admin/os-package-proxy',{waitUntil:'domcontentloaded',timeout:60000})
    const create=page.getByRole('button',{name:/新建仓库组|Create group/})
    await create.waitFor({timeout:45000});await create.click()
    const dlg=page.getByRole('dialog')
    const slug='ui-'+Date.now(),name='Window '+slug
    await dlg.getByRole('textbox').nth(0).fill(slug);await dlg.getByRole('textbox').nth(1).fill(name)
    const choose=async(box,value)=>{await box.locator('..').click();await page.getByRole('option',{name:value,exact:true}).click()}
    await choose(dlg.getByRole('combobox').first(),'openwrt')
    const save=dlg.getByRole('button',{name:/保存|Save/})
    const request=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/groups/configure'))
    await save.click();const rsp=await request
    if(rsp.status()!==200)throw Error('create status '+rsp.status())
    await page.getByRole('row').filter({hasText:name}).first().waitFor({timeout:10000})
    await page.reload({waitUntil:'domcontentloaded'})
    await page.getByRole('row').filter({hasText:name}).first().waitFor({timeout:30000})
    await page.getByRole('tab',{name:/^软件仓库$|^Repositories$/}).click()
    await page.getByRole('button',{name:/新建托管仓库|New repository|Create repository|New hosted repository/}).click()
    const ed=page.getByRole('dialog')
    await ed.getByRole('textbox').nth(0).fill('apk-'+slug);await ed.getByRole('textbox').nth(1).fill('APK '+name)
    await choose(ed.getByRole('combobox',{name:/仓库组|Repository group/}),name)
    await choose(ed.getByRole('combobox',{name:/APK 索引格式|APK index format/}),'v3')
    await choose(ed.getByRole('combobox',{name:/APK 仓库布局|APK repository layout/}),'openwrt_target')
    await ed.getByRole('textbox',{name:/发行分支|Release branches/}).fill('25.12.5')
    await ed.getByRole('textbox',{name:/目标平台|Targets.*subtargets/}).fill('armsr/armv8')
    await choose(ed.getByRole('combobox',{name:/架构|Architecture/}),'aarch64_generic')
    const posted=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/repositories'))
    await ed.getByRole('button',{name:/保存|Save/}).click()
    const stored=await posted;if(![200,201].includes(stored.status()))throw Error('APK repository '+stored.status())
    await page.getByRole('row').filter({hasText:'APK '+name}).first().waitFor()
    await page.getByRole('button',{name:/缓存策略|Cache policy/}).click()
    await ed.getByLabel(/缓存上限|Cache limit.*bytes/i).first().waitFor()
    await ed.getByRole('button',{name:/取消|Cancel/}).click()
    if(report)await page.screenshot({path:report,fullPage:true})
    await page.setViewportSize({width:390,height:780})
    await page.getByRole('tab',{name:/节点|Node/}).click()
    if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2))throw Error('page horizontally overflows')
    if(requests.some(x=>x[1]>=400)||errors.length)throw Error('unexpected errors: '+JSON.stringify({requests,errors}))
    console.log(JSON.stringify({created:slug,requests:requests.length,mobile:true,apkHosted:true,policy:true}))
} catch(e){
    if(report)await page.screenshot({path:report.replace('.png','-failed.png')}).catch(()=>{})
    console.error(JSON.stringify({path:new URL(page.url()).pathname,text:(await page.locator('body').innerText()).slice(0,450),requests,errors}))
    console.error('CONTROL_TREE',await page.getByRole('dialog').getByRole('combobox').evaluateAll(xs=>xs.map(x=>{const a=[];for(let y=x;y&&a.length<8;y=y.parentElement)a.push(y.tagName+'.'+String(y.className).slice(0,100));return a})))
    throw e
} finally{await browser.close()}

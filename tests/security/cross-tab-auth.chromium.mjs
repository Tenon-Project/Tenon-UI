/** Real Chromium tabs, real token storage/router guard/HTTP client, isolated rotating-token fixture. */
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const fixture = `
import {tokenStorage,authenticationRevision,externalAuthenticationRevision} from '/src/shared/auth/tokenStorage.ts';
import http from '/src/shared/api/http.ts';
import {createRouter,createMemoryHistory} from 'vue-router';
import {installGuards} from '/src/app/router/guards/index.ts';
const router=createRouter({history:createMemoryHistory(),routes:[
  {path:'/login',name:'login',component:{template:'<div/>'},meta:{pass_login:true}},
  {path:'/protected',name:'protected',component:{template:'<div/>'},meta:{requiresAuth:true}}
]});installGuards(router);
window.fixture={tokenStorage,authenticationRevision,externalAuthenticationRevision,router,http,
  async login(user,remember=false) {const result=await http.post('/api/auth/login',{user});tokenStorage.setTokens(result.data.access,result.data.refresh,remember);tokenStorage.setLoginStatus('true')},
  async logout() {await http.post('/api/auth/logout',{});tokenStorage.clear()},
  async protected() {if(router.currentRoute.value.name==='protected')await router.push('/login');await router.push('/protected');return router.currentRoute.value.name},
  async request(path='/fixture/private') {try {const r=await http.get(path);return {user:r.data.user}}catch(e){return {error:e.code||e.response?.data?.code||e.message}}}
};
`

const sessions = new Map()
const revoked = new Set()
let serial = 0, refreshCount = 0, staleRefreshCount = 0, revokedAccessCount = 0
const token = (kind, n) => `fixture.${kind}${n}.signature`
function issue(user) {
  const n = ++serial
  const session = { user, access: token('access', n), refresh: token('refresh', n), expired: false }
  sessions.set(session.access, session)
  return session
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const respond = (res,status,body) => {res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body))}
const readBody = async req => {let buf='';for await(const chunk of req)buf+=chunk;return JSON.parse(buf||'{}')}

const server = await createServer({ configFile: false, root: process.cwd(),
  optimizeDeps: { noDiscovery: true, include: ['vue','vue-router','axios','vue-i18n','qrcode'] },
  resolve: { alias: { '@': process.cwd()+'/src' } }, server: { host: '127.0.0.1', port: 0 },
  plugins: [vue(), { name:'isolated-auth-probe',
    resolveId(id) {if(id==='/__auth_fixture.ts')return '/__auth_fixture.ts'},
    load(id) {if(id==='/__auth_fixture.ts')return fixture},
    configureServer(s) {s.middlewares.use(async (req,res,next) => {
      const path=req.url?.split('?')[0]
      if(path==='/__auth_probe'||path==='/login') {res.setHeader('Content-Type','text/html');res.end('<script type="module" src="/__auth_fixture.ts"></script>');return}
      if(path==='/api/auth/login') {const {user}=await readBody(req);const pair=issue(user);respond(res,200,{status:1,data:pair});return}
      if(path==='/api/auth/refresh') {
        const {refresh}=await readBody(req);refreshCount++
        const session=[...sessions.values()].find(x=>x.refresh===refresh)
        if(!session||revoked.has(refresh)){staleRefreshCount++;respond(res,401,{code:'REFRESH_TOKEN_REVOKED'});return}
        revoked.add(refresh);await sleep(120)
        revoked.add(session.access) // real device session atomically rotates access_jti too
        const pair=issue(session.user);respond(res,200,{status:1,data:pair});return
      }
      const access=(req.headers.authorization||'').replace('Bearer ','')
      if(path==='/api/auth/logout') {
        const session=sessions.get(access);if(session) {revoked.add(session.refresh);revoked.add(access)}
        respond(res,200,{status:1,data:{}});return
      }
      if(path==='/fixture/private'||path==='/fixture/late-private') {
        if(path==='/fixture/late-private')await sleep(280)
        const session=sessions.get(access)
        if(revoked.has(access)){revokedAccessCount++;respond(res,401,{code:'TOKEN_REVOKED'});return}
        if(!session){respond(res,401,{code:'TOKEN_MISSING'});return}
        if(session.expired){await sleep(40);respond(res,401,{code:'TOKEN_EXPIRED'});return}
        respond(res,200,{status:1,data:{user:session.user}});return
      }
      next()
    })}
  }] })
await server.listen()
const origin=`http://127.0.0.1:${server.httpServer.address().port}`
const browser=await chromium.launch({headless:true})
const open = async (context,dropRenewal=false) => {const page=await context.newPage();if(dropRenewal)await page.addInitScript(()=>{const Original=window.BroadcastChannel;window.BroadcastChannel=class extends Original{set onmessage(fn){super.onmessage=event=>{if(event.data?.type!=='renewal')fn(event)}}get onmessage(){return super.onmessage}}});page.on('pageerror',error=>console.error('fixture page error:',error.message));page.on('console',message=>{if(message.type()==='error')console.error('fixture console:',message.text())});page.on('requestfailed',request=>console.error('fixture failed request:',request.url().split('?')[0],request.failure()?.errorText));await page.goto(origin+'/__auth_probe');await page.waitForFunction(()=>!!window.fixture,{},{timeout:10000});return page}
const awaitNoAccess = page=>page.waitForFunction(()=>!!window.fixture&&!fixture.tokenStorage.getAccess(),{},{timeout:5000})
const noPersistentSecrets = page=>page.evaluate(()=>!localStorage.getItem('accessToken')&&!localStorage.getItem('refreshToken'))
const login = (page,user,remember=false)=>page.evaluate(args=>fixture.login(...args),[user,remember])
try {
  const context=await browser.newContext()
  const a=await open(context);await login(a,'alice')
  assert.equal(await a.evaluate(()=>fixture.protected()),'protected')
  const b=await open(context,true) // independent copied URL; deliberately misses renewal broadcasts
  assert.equal(await b.evaluate(()=>fixture.protected()),'protected')
  assert.deepEqual(await b.evaluate(()=>fixture.request()),{user:'alice'})
  await b.reload();await b.waitForFunction(()=>!!window.fixture)
  assert.equal(await b.evaluate(()=>fixture.protected()),'protected')
  assert.equal(await noPersistentSecrets(a),true)
  assert.equal(browser.browserType().name(),'chromium')
  console.log('ordinary login, independent copied-URL tab, reload: shared without persistent credentials')
  // Both tabs hit an expired access token simultaneously; only one rotation may reach the server.
  const expired=await a.evaluate(()=>fixture.tokenStorage.getAccess());sessions.get(expired).expired=true
  const responses=await Promise.all([a.evaluate(()=>fixture.request()),b.evaluate(()=>fixture.request())])
  assert.deepEqual(responses,[{user:'alice'},{user:'alice'}]);assert.equal(refreshCount,1);assert.equal(staleRefreshCount,0)
  assert.equal(await a.evaluate(()=>fixture.tokenStorage.getRefresh()),await b.evaluate(()=>fixture.tokenStorage.getRefresh()))
  console.log('two simultaneous expired requests: one backend token rotation, both replayed successfully even when renewal broadcast is missed')
  const previousAccess=await a.evaluate(()=>fixture.tokenStorage.getAccess());sessions.get(previousAccess).expired=true
  const previousRefreshCount=refreshCount, beforeRevoked=revokedAccessCount
  assert.deepEqual(await Promise.all([a.evaluate(()=>fixture.request()),b.evaluate(()=>fixture.request('/fixture/late-private'))]),[{user:'alice'},{user:'alice'}]);assert.equal(refreshCount-previousRefreshCount,1);assert.equal(revokedAccessCount-beforeRevoked,1);assert.equal(staleRefreshCount,0)
  console.log('delayed old access returns TOKEN_REVOKED after peer rotation: newer same-session token retried once')
  // Explicit logout clears every live tab; backend revocation remains enforced.
  await a.evaluate(()=>fixture.logout());await awaitNoAccess(b)
  assert.equal(await b.evaluate(()=>fixture.protected()),'login')
  console.log('logout clears peer credential and protected route')
  // New login must not silently re-use the previous account on an old page.
  await login(a,'alice');const c=await open(context);assert.equal(await c.evaluate(()=>fixture.protected()),'protected')
  await login(a,'bob');await awaitNoAccess(c)
  assert.equal(await c.evaluate(()=>fixture.tokenStorage.resumeSharedSession()),false)
  const d=await open(context);assert.equal(await d.evaluate(()=>fixture.protected()),'protected')
  assert.deepEqual(await d.evaluate(()=>fixture.request()),{user:'bob'})
  const separate=await browser.newContext();const e=await open(separate)
  assert.equal(await e.evaluate(()=>fixture.protected()),'login');await login(e,'charlie');assert.deepEqual(await e.evaluate(()=>fixture.request()),{user:'charlie'})
  await separate.close()
  console.log('different account generation and browser context do not inherit previous credentials')
  // Actual server rejects a previously valid token as revoked; all live peers clear.
  const bobAccess=await d.evaluate(()=>fixture.tokenStorage.getAccess());revoked.add(bobAccess)
  const beforeRevokeRefresh=refreshCount;await d.evaluate(()=>fixture.request());await awaitNoAccess(a);assert.equal(refreshCount,beforeRevokeRefresh)
  assert.equal(await a.evaluate(()=>fixture.protected()),'login')
  console.log('server TOKEN_REVOKED clears peers without refresh replay')
  // Closing every ordinary-login tab destroys the transferable pair, not just a UI flag.
  await login(a,'alice');for (const p of context.pages()) await p.close()
  const fresh=await open(context);assert.equal(await fresh.evaluate(()=>fixture.protected()),'login');assert.equal(await noPersistentSecrets(fresh),true)
  await login(fresh,'alice',true);await fresh.close()
  const remembered=await open(context);assert.equal(await remembered.evaluate(()=>fixture.protected()),'protected')
  assert.deepEqual(await remembered.evaluate(()=>fixture.request()),{user:'alice'})
  const otherRemembered=await open(context);assert.equal(await otherRemembered.evaluate(()=>fixture.protected()),'protected')
  const rememberedAccess=await remembered.evaluate(()=>fixture.tokenStorage.getAccess());sessions.get(rememberedAccess).expired=true
  const beforeRefresh=refreshCount;assert.deepEqual(await Promise.all([remembered.evaluate(()=>fixture.request()),otherRemembered.evaluate(()=>fixture.request())]),[{user:'alice'},{user:'alice'}]);assert.equal(refreshCount-beforeRefresh,1);assert.equal(staleRefreshCount,0)
  await context.close()
  console.log('all ordinary tabs closed: login required; explicit remember-me still persists')
  const race=await browser.newContext();const oldTab=await open(race), newTab=await open(race);await login(oldTab,'oldaccount');assert.equal(await newTab.evaluate(()=>fixture.protected()),'protected');const oldAccess=await oldTab.evaluate(()=>fixture.tokenStorage.getAccess());sessions.get(oldAccess).expired=true
  const beforeRace=refreshCount;const pending=oldTab.evaluate(()=>fixture.request());for(let i=0;i<100&&refreshCount===beforeRace;i++)await sleep(5);assert.equal(refreshCount-beforeRace,1)
  await login(newTab,'newaccount');const oldResponse=await pending;assert.equal(oldResponse.error,'ERR_CANCELED');await awaitNoAccess(oldTab)
  assert.deepEqual(await newTab.evaluate(()=>fixture.request()),{user:'newaccount'});await race.close()
  console.log('old refresh response cannot write or retry into newly logged-in account')
} finally {await browser.close();await server.close()}

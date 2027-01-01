/**
 * MCP 开放 API —— 外部 Agent 真实链路 E2E（双段，独立验收环境）。
 *
 * 隔离：需独立 Panel（E2E_MCP_BASE 默认 8017 / 独立 SQLite + 无头 install）
 * 与独立前端代理（E2E_MCP_FRONT 默认 4176 → 代理 8017）。设 REAL_MCP_E2E=1
 * 才执行；未设置时整文件跳过，不触碰默认 4173 Playwright 流。
 *
 * Stage A（真浏览器 Playwright，打真实后端，禁 JS 伪造页面状态）：
 *   A1 登录页真实表单 + 前端 RSA 加密提交 → 落地 token
 *   A2 TOTP 绑定（bind/start 取真实 secret → bind/confirm 提交
 *      算法生成的 TOTP 码；绑定是账号准备，属环境准备段）
 *   A3 设置中心 MCP 凭据页：空态 → 创建对话框（名称 / 主体搜索
 *      选择器 / 风险限档 system / 2FA 码 / 回跳地址）→ 提交 →
 *      明文一次性展示（DOM 读取）+ 列表 client_id 出列
 *   A4 OAuth consent：page.request 以主体本人登录态预取票据 →
 *      浏览器打开 /mcp/stepup?ticket= → check 载荷（客户端/风险档）
 *      → 输入 TOTP 批准 → 响应回一次性 code
 *   A5 浏览器吊销凭据（二次确认）→ 吊销影响范围文案断言
 *
 * Stage B（tests/e2e/real/mcp_client_driver.py，独立进程真实 HTTP）：
 *   B1 client_credentials 换 base token + 错误 secret 401
 *   B2 MCP SDK tools/list（write 档不泄漏 system 工具名）
 *   B3 system 档 tools/call → 403 + WWW-Authenticate 逐字段
 *   B4 401 / 405 / unsupported_grant_type
 *   B5 code + PKCE 兑换 step-up token（scope 含 danger、TTL ≤10min）
 *      + code 一次性（重放 400 invalid_grant）
 *   B6 step-up token 重试 system 工具不再被门禁拦截
 *   B7 吊销后 base token 全链路 401（复核层实时失效）
 *
 * 证据：截图与驱动结果 JSON 落 src/test-artifacts/mcp-open-api/。
 */
import { execFile, type ExecFileOptions } from 'node:child_process'
import { createHash, createHmac } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const REAL = process.env.REAL_MCP_E2E === '1'
const FRONT = (process.env.E2E_MCP_FRONT ?? 'http://127.0.0.1:4176').replace(/\/$/, '')
const BACK = (process.env.E2E_MCP_BASE ?? 'http://127.0.0.1:8017').replace(/\/$/, '')
// 独立环境的安装管理员（默认由各 driver 用无头 install 创建；env 可覆盖）。
const ACCOUNT = {
  username: process.env.E2E_USER ?? 'mcp-e2e-admin',
  password: process.env.E2E_PASS ?? 'McpE2e@2026x',
}
const REDIRECT_URI = 'http://127.0.0.1:8473/mcp-callback'
const ART_DIR = path.resolve(process.env.E2E_MCP_ART_DIR ?? 'src/test-artifacts/mcp-open-api')

// 跨用例共享的 TOTP secret（A2 绑定后采集；模块级 loginViaUi 需读取 → 置顶）。
// 其余跨用例状态（token/凭据/PAKE/step-up code）同理——execDriver 等模块级
// 助手函数需读取,块级 let 对其不可见（闭包不捕获外层块变量）。
let totpSecret = ''
let sessionToken = ''
let createdKey = ''
let clientID = ''
let pkce = { verifier: '', challenge: '' }
let stepUpCode = ''

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(ART_DIR, { recursive: true })
  writeFileSync(path.join(ART_DIR, name), await page.screenshot({ mask: [page.locator('.mcp-key-manage__secret-code, input[type="password"], input[autocomplete="one-time-code"]')] }))
  console.log(`[mcp-e2e] shot: ${name}`)
}

/**
 * 页面内读取已渲染的图形验证码 SVG 主字符（主字符为单字符 <text>，
 * 干扰字符为 5 字符串且不透明度极低；主字符按文档序即码序）。
 * 防御性能力：正确凭证常态不触发验证码，仅在登录失败计数后出现。
 */
async function readCaptchaFromSvg(page: Page): Promise<string> {
  const src = (await page.locator('.captcha-image-button img').getAttribute('src')) ?? ''
  expect(src, '验证码应为 data:image/svg').toMatch(/^data:image\/svg/)
  return page.evaluate((raw: string) => {
    const bin = atob(raw.split(',')[1] ?? '')
    const svg = new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)))
    const re = /<text[^>]*?>([^<]+)<\/text>/g
    let m: RegExpExecArray | null
    const chars: string[] = []
    while ((m = re.exec(svg)) !== null) {
      const ch = m[1]
      if (ch.length === 1) chars.push(ch) // 主字符单字符，干扰字符 5 字符
    }
    return chars.join('')
  }, src)
}

/**
 * 真实表单登录（每个浏览器上下文独立执行——Playwright 每测试新上下文，
 * 登录态不跨测试）。覆盖登录页两种真实形态：
 *   1) 未绑 2FA：账号 + 密码直登（正确凭证不触发图形验证码）。
 *   2) 已绑 TOTP（A2 之后）：账号 + 密码提交后出现 `.two-factor-panel`，
 *      真实填入算法生成的 6 位 TOTP 码（首格 maxlength=6 粘入自动分摊六格）。
 * 返回本上下文落地的 access token（同源页面读 storage，仅服务同上下文
 * 内的后续 API 调用；非状态伪造——登录全程真实点击/输入/服务端裁定）。
 */
async function loginViaUi(page: Page): Promise<string> {
  page.setDefaultTimeout(60_000)
  await page.goto(`${FRONT}/login`)
  await page.locator('#login-account').waitFor({ state: 'visible', timeout: 45_000 })
  await page.locator('#login-account').fill(ACCOUNT.username)
  await page.locator('#login-password').fill(ACCOUNT.password)

  // 防御：若后端因失败计数下发图形验证码，读真实 SVG 回填（常态不触发）
  const captchaField = page.locator('input.captcha-answer')
  if (await captchaField.isVisible().catch(() => false)) {
    await captchaField.fill(await readCaptchaFromSvg(page))
  }

  await page.locator('.login-submit').click()

  // 分叉竞态消除：未绑定→URL 即时离开 /login；已绑 TOTP→2FA 面板先于跳转。
  // 两条分支同时 10s 上限竞态，先到者定型（不盲等固定时长）。
  const twoFactorPanel = page.locator('.two-factor-panel')
  await Promise.race([
    page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 10_000 }).catch(() => null),
    twoFactorPanel.waitFor({ state: 'visible', timeout: 10_000 }).catch(() => null),
  ])
  if (await twoFactorPanel.isVisible().catch(() => false)) {
    expect(totpSecret, '出现 2FA 面板却无 TOTP secret（应先过 A2）').toBeTruthy()
    await twoFactorPanel.locator('input.v-otp-input__field').first().fill(totp(totpSecret))
    await page.locator('.login-submit').click()
  }

  await page.waitForURL(url => !url.pathname.startsWith('/login'), { timeout: 60_000 })
  await expect(page.locator('.v-application')).toBeVisible()
  const token = await page.evaluate(() => {
    const inSession = sessionStorage.getItem('accessToken')
    return inSession ?? localStorage.getItem('accessToken') ?? ''
  })
  if (token.split('.').length !== 3) throw new Error('登录后未落地合法 JWT')
  return token
}

/** RFC 6238 TOTP（Node 侧算法生成；绑定/批准走的是真实验证器端点）。
 *
 * base32 → 字节按「绝对位坐标」抽取（string 位流），与后端 pyotp.TOTP
 * 逐位一致（含不到 8 bit 的填充尾位处理）。
 */
function totp(secretBase32: string, stepOffset = 0): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  // 组装 5-bit 绝对位串（忽略填充 '=' 与空白/小写不敏感）
  let bitStr = ''
  for (const rawCh of secretBase32.toUpperCase()) {
    if (rawCh === '=' || rawCh === ' ') continue
    const v = alphabet.indexOf(rawCh)
    if (v < 0) continue
    bitStr += v.toString(2).padStart(5, '0')
  }
  const raw: number[] = []
  for (let i = 0; i + 8 <= bitStr.length; i += 8) {
    raw.push(parseInt(bitStr.slice(i, i + 8), 2))
  }
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepOffset))
  const hmac = createHmac('sha1', Buffer.from(raw)).update(msg).digest()
  const off = hmac[hmac.length - 1] & 0x0f
  const val = ((hmac[off] & 0x7f) << 24) | (hmac[off + 1] << 16) | (hmac[off + 2] << 8) | hmac[off + 3]
  return String(val % 1_000_000).padStart(6, '0')
}

function pkcePair(): { verifier: string; challenge: string } {
  const verifier = createHash('sha256').update(Buffer.alloc(32, Date.now() ^ 0x5f3a)).digest('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  return { verifier, challenge }
}

/**
 * 本地 OAuth 回环回跳服务器（127.0.0.1:8473，与 REDIRECT_URI 一致，已在凭据创建时登记）。
 *
 * 作用：approve 后 consent 页会 `window.location.replace(回跳地址?code=…)`。
 * ① 若该地址无人监听，浏览器渲染连接失败页，无法程序化判定回跳是否发生；
 * ② 更关键的是，页面整体导航会掐断 approve XHR 的响应流，`response.json()`
 *    永远等不到完整 body。
 * 因此 code 从**真实回跳 URL** 里读取（RFC 8252 loopback 回环惯例），
 * 对「重定向确实携带了一次性 code」做直接断言；approve 的 HTTP 200 仍由
 * waitForResponse 兜底断言（状态码在 body 完整前即可取得）。
 */
function startRedirectCapture(): Promise<{ server: Server; port: number }> {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('MCP E2E redirect captured.')
    })
    server.listen(8473, '127.0.0.1', () => {
      resolve({ server, port: (server.address() as { port: number }).port })
    })
    server.on('error', reject)
  })
}

/** 等待某页面 URL 查询中携带 code（回跳由浏览器真实触发；error 参数即失败）。 */async function waitForLoopbackCode(
  page: import('@playwright/test').Page,
  timeoutMs = 30_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const u = new URL(page.url())
    if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') {
      const err = u.searchParams.get('error')
      if (err) throw new Error(`回跳携带 error=${err} description=${u.searchParams.get('error_description') ?? ''}`)
      const code = u.searchParams.get('code')
      if (code) return code
    }
    await page.waitForTimeout(300)
  }
  throw new Error(`回跳 30s 内未携带 code（当前 URL=${page.url()}）`)
}

test.describe('MCP 开放 API 真实链路（独立 8017/4176 环境）', () => {

  // 条件跳过（本 describe 全部用例）：仅在显式 REAL_MCP_E2E=1 +
  // 独立验收环境（独立 8017/4176 + 无头 install）时执行。
  test.beforeAll(() => {
    if (!REAL) test.skip(true, '需独立验收环境（REAL_MCP_E2E=1 + 独立 8017/4176），默认流跳过')
  })

  // 用例共享 登录态/密钥/code 等跨用例状态 → 必须串行。
  test.describe.configure({ mode: 'serial' })

  // 应用 locale 解析链：localStorage 键 → navigator.language。
  // Playwright 默认 context 汇报 en-US → SPA 全程英文渲染，断言中文必失。
  // 锁定 zh-CN（= 应用 DEFAULT_LOCALE）：浏览器语言特性合法模拟，非状态伪造。
  test.use({ locale: 'zh-CN' })

  // 回环回跳捕获服务器（8473，与 REDIRECT_URI 一致）：approve 后 consent 页
  // 真实 window.location.replace 到这里。整流仅 A4 触发回跳，B5 兑换走 HTTP 不导航。
  let redirectServer: Server | null = null
  test.beforeAll(async () => {
    if (!REAL) return
    const cap = await startRedirectCapture()
    redirectServer = cap.server
    console.log(`[mcp-e2e] 回环回跳捕获服务器已启动 127.0.0.1:${cap.port}`)
  })
  test.afterAll(async () => {
    if (redirectServer) await new Promise<void>(resolve => redirectServer!.close(() => resolve()))
  })

  test('A1 登录：真实表单 + 前端 RSA 加密（打独立真后端）', { timeout: 240_000 }, async ({ page }) => {
    sessionToken = await loginViaUi(page)
    await shot(page, 'a1-login.png')
    console.log('[mcp-e2e] A1 登录成功 token 落地 长度', sessionToken.length)
  })

  test('A2 TOTP 绑定：bind/start 取真实 secret → bind/confirm', { timeout: 240_000 }, async ({ page }) => {
    const start = await page.request.post(`${BACK}/api/auth/2fa/bind/start`, {
      headers: { Authorization: `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
      data: {},
    })
    expect(start.status()).toBe(200)
    const startBody = (await start.json()) as { status: number; data?: { qrcode: string; secret?: string } }
    const qrcode = String(startBody.data?.qrcode ?? '')
    const m = qrcode.match(/secret=([A-Z2-7]+)/i)
    expect(m, 'bind/start 应返回 provisioning URI（含 secret）').toBeTruthy()
    totpSecret = m![1].toUpperCase()
    const confirm = await page.request.post(`${BACK}/api/auth/2fa/bind/confirm`, {
      headers: { Authorization: `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
      data: { code: totp(totpSecret), method: 'totp' },
    })
    const confirmBody = (await confirm.json()) as { status: number; message?: unknown }
    expect(
      confirm.status() === 200 && confirmBody.status === 1,
      `bind/confirm 业务成功（status:1）：${JSON.stringify(confirmBody)}`,
    ).toBe(true)
    // 权威复核：state 报表已绑定（防 envelope 假 200 掩盖失败）
    const stateResp = await page.request.get(`${BACK}/api/auth/2fa/state`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    })
    const stateBody = (await stateResp.json()) as { status: number; data?: { bound?: boolean } }
    expect(stateBody.status).toBe(1)
    expect(stateBody.data?.bound, 'A2 绑定后 2fa/state 必须 bound=true').toBe(true)
    console.log('[mcp-e2e] A2 TOTP 绑定完成（state 复核 bound=true）')
  })

  test('A3 MCP 凭据页：空态 → 创建对话框 → 明文一次性展示', { timeout: 240_000 }, async ({ page }) => {
    // 新上下文：真实登录（绑定 TOTP 后自动走两步）
    sessionToken = await loginViaUi(page)
    await page.goto(`${FRONT}/admin/settings/mcp-open-api`)
    // （页面含 SSE/WS 长连接，networkidle 永不满足；以目标元素就绪为门）
    // 初始空态
    await expect(page.getByText('暂无凭据', { exact: false }).first()).toBeVisible({ timeout: 30_000 })
    await shot(page, 'a3-empty.png')
    // 创建对话框
    await page.getByRole('button', { name: '创建凭据' }).first().click()
    const dialog = page.getByRole('dialog').filter({ hasText: '创建开放 API 凭据' })
    await expect(dialog).toBeVisible()
    await dialog.getByLabel('凭据名称', { exact: true }).fill('e2e-mcp-agent')
    // 执行主体：搜索选择器（禁手输 UUID / 主键）——搜索后菜单渲染候选项，真实点击
    const subjectInput = dialog.getByLabel('执行主体用户')
    await subjectInput.click()
    await subjectInput.fill(ACCOUNT.username)
    const subjectOption = page
      .locator('.v-overlay--active .v-list-item')
      .filter({ hasText: ACCOUNT.username })
      .first()
    await expect(subjectOption, '主体搜索应渲染出唯一候选项').toBeVisible({ timeout: 15_000 })
    await subjectOption.click()
    // 风险限档：系统级（需 subject 已绑 TOTP，A2 已备）。
    // v-select 展示框 inputmode=none 不可填，点字段容器（真实指针热区）开菜单
    await dialog.locator('.v-field:has(label:has-text("风险限档"))').click()
    const riskMenu = page.locator('.v-overlay--active .v-list-item')
    await expect(riskMenu.filter({ hasText: '系统级' }).first()).toBeVisible()
    await page.getByText('系统级', { exact: true }).first().click()
    // 二次验证码（消失窗口码，计算即填）
    await dialog.getByLabel('二次验证码（TOTP）').fill(totp(totpSecret))
    await dialog.getByLabel(/Step-up 回跳地址/).fill(REDIRECT_URI)
    // 创建 POST 响应契约观测（失败取证用；只读网络回应，不干预提交）
    const createResponses: string[] = []
    const onResponse = (res: import('@playwright/test').Response): void => {
      if (res.request().method() === 'POST' && res.url().replace(/[?#].*$/, '').endsWith('/api/api_keys/')) {
        createResponses.push(`HTTP ${res.status()}`)
      }
    }
    page.on('response', onResponse)
    // 提交：防止重复触发（防连点）
    await dialog.getByRole('button', { name: '创建凭据', exact: true }).first().click()
    // 明文一次性展示对话框（独立 v-dialog，加载文案 已创建「name」）
    const secretDlg = page.getByRole('dialog').filter({ hasText: '已创建' })
    const secretBox = secretDlg.locator('.mcp-key-manage__secret-code')
    try {
      await expect(secretBox).toBeVisible({ timeout: 45_000 })
    } catch {
      // 失败取证：对话框当前文本 + 创建响应契约，定位"行已建但对话框缺失"类断链
      const dlgText = (await dialog.innerText().catch(() => '')) ?? ''
      throw new Error(
        `明文对话框未出现。对话框文本摘录: ${dlgText.slice(0, 500)} | 创建响应: ${JSON.stringify(createResponses)}`,
      )
    }
    createdKey = ((await secretBox.textContent()) ?? '').trim()
    expect(createdKey, '明文 key 应一次性展示').toMatch(/^sk_sm_/)
    await shot(page, 'a3-secret-dialog.png')
    // 关闭后回列表：client_id（mcpk_ 前缀）出列。
    // 注意：行整行 plainText 无分隔符，client_id 与后邻单元格文本会粘连，
    // 必须按「客户端 ID」列单元格单独提取（列序：凭据/客户端ID/执行主体/…）。
    await secretDlg.getByRole('button', { name: '关闭' }).first().click()
    const row = page.locator('tr', { hasText: 'e2e-mcp-agent' }).first()
    await row.waitFor({ timeout: 30_000 })
    expect(await row.locator('td').first().filter({ hasText: 'e2e-mcp-agent' }).count(), '行首（凭据名）列应含名称').toBeGreaterThan(0)
    await expect(row.getByText('系统级', { exact: true }).first()).toBeVisible()
    clientID = ((await row.locator('td').nth(1).textContent()) ?? '').trim()
    expect(clientID, 'client_id（mcpk_ 前缀）应完整出列且无粘连').toMatch(/^mcpk_[A-Za-z0-9_-]{6,}$/)
    console.log(`[mcp-e2e] A3 凭据创建成功 client_id=${clientID}`)
  })

  test('A4 OAuth consent：票据预取 → /mcp/stepup 批准 → 一次性 code', { timeout: 240_000 }, async ({ page }) => {
    pkce = pkcePair()
    // 新上下文：真实登录刷新主体本人登录态（consent 为 SPA 登录态路由）
    sessionToken = await loginViaUi(page)
    // ticket 请求体观测（失败取证用；只读网络，不干预提交）
    const ticketBodies: string[] = []
    const onTicketReq = (req: import('@playwright/test').Request): void => {
      if (req.method() === 'POST' && req.url().includes('/api/oauth/mcp/stepup/ticket')) {
        ticketBodies.push(req.postData() ?? '(no body)')
      }
    }
    page.on('request', onTicketReq)
    const ticketResp = await page.request.post(`${BACK}/api/oauth/mcp/stepup/ticket`, {
      headers: { Authorization: `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
      data: {
        client_id: clientID,
        scope: 'mcp:read mcp:write mcp:system',
        code_challenge: pkce.challenge,
        redirect_uri: REDIRECT_URI,
      },
    })
    const tBody = (await ticketResp.json()) as { ticket?: string; consent_url?: string; message?: unknown; error?: string }
    const ticketCond =
      ticketResp.status() === 200 && Boolean(tBody.consent_url && tBody.ticket)
    expect(
      ticketCond,
      `stepup ticket（主体本人登录态）：HTTP ${ticketResp.status()} ${JSON.stringify(tBody).slice(0, 400)} | 客户端字段: clientID=${JSON.stringify(clientID)} scopeLen=${'mcp:read mcp:write mcp:system'.length} challengeLen=${pkce.challenge.length} redirect=${JSON.stringify(REDIRECT_URI)}`,
    ).toBe(true)
    expect(tBody.consent_url).toContain('/mcp/stepup?ticket=')
    // 身份伪造负例：ticket 端点只认凭据 subject 的登录态（本账号即 subject，
    // 越权代承诺由 tests/security 覆盖；此处断言合法主体 200）
    // 浏览器打开 consent 页
    await page.goto(`${FRONT}${tBody.consent_url}`)
    await expect(page.getByText('高危操作授权请求', { exact: false }).first()).toBeVisible({ timeout: 30_000 })
    // check 载荷：客户端 ID + 风险档（system 红色警示）
    await expect(page.locator('code.mcp-stepup__mono').first()).toContainText(clientID)
    await expect(page.getByText('系统级', { exact: true }).first()).toBeVisible()
    await shot(page, 'a4-consent-payload.png')
    // 批准：TOTP（后端 allow_trust_window=False，必须真实动态码）
    // approve 仅断言 HTTP 200（状态码在 body 完整前即可取得）；consent 页
    // 立即回跳 loopback 会掐断响应流，code 改从真实回跳 URL 读取（见文件头说明）。
    const respPromise = page.waitForResponse(
      res => res.url().includes('/api/oauth/mcp/stepup/approve') && res.status() === 200,
    )
    await page.getByLabel('TOTP 验证码').fill(totp(totpSecret))
    await page.getByRole('button', { name: /批准并授权/ }).click()
    const resp = await respPromise
    expect(resp.status(), 'approve 应回 200（一次性 code 签发成功）').toBe(200)
    // 真实回环回跳：浏览器已 window.location.replace(redirect?code=…)
    stepUpCode = await waitForLoopbackCode(page)
    expect(stepUpCode, '回跳 code 应为一次性授权码（非空且长度 ≥16）').toMatch(/^[A-Za-z0-9_-]{16,}$/)
    await shot(page, 'a4-approved-redirection.png')
    // 一次性 code 重放 approve：票据已消费 → 后端拒绝（code 不回放）
    const replay = await page.request.post(`${BACK}/api/oauth/mcp/stepup/approve`, {
      headers: { Authorization: `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
      data: { ticket: tBody.ticket, code: totp(totpSecret) },
    })
    expect(replay.status(), '票据重放应 4xx（一次性消费）').toBeGreaterThanOrEqual(400)
    await shot(page, 'a4-approved-redirection.png')
    console.log('[mcp-e2e] A4 consent 批准 + code 签发 + 重放拒绝')
  })

  test('B1-B6 外部客户端驱动（凭据激活态）：base→list→403→invalid→step-up→重试', { timeout: 240_000 }, async () => {
    const out = await execDriver('full')
    const parsed = parseDriver(out)
    expect(parsed.ok, `B驱动未全绿: ${out.split('\n').pop()}`).toBe(true)
    expect(parsed.results['403_gate']).toBe('passed')
    expect(parsed.results['code_single_use']).toBe('passed')
    expect(parsed.results['b6_gate_passed']).toBe(true)
    writeFileSync(path.join(ART_DIR, 'b-driver-full.json'), JSON.stringify(parsed, null, 2))
    console.log('[mcp-e2e] B1-B6 外部 MCP 客户端全链', JSON.stringify(parsed.results))
  })

  test('A5 浏览器吊销凭据（二次确认 + 影响范围文案）', { timeout: 240_000 }, async ({ page }) => {
    // 新上下文：先真实登录
    await loginViaUi(page)
    await page.goto(`${FRONT}/admin/settings/mcp-open-api`)
    const row = page.locator('tr', { hasText: '系统级' }).first()
    await row.waitFor({ timeout: 30_000 })
    // 行内操作：v-tooltip 包裹 v-btn(icon=mdi-key-remove)。
    // Vuetify 3 的 mdi 图标渲染为 <i class="v-icon mdi mdi-key-remove">（无 svg 子节点），
    // 直接按图标类名定位按钮。
    await row.locator('button:has(.mdi-key-remove)').first().click()
    // 吊销确认对话框（影响范围文案 + 不可恢复提示）
    const dangerDlg = page.getByRole('dialog').filter({ hasText: '吊销该凭据？' })
    await expect(dangerDlg).toBeVisible({ timeout: 15_000 })
    await expect(dangerDlg.getByText('吊销不可恢复', { exact: false })).toBeVisible()
    await dangerDlg.getByRole('button', { name: '吊销' }).click()
    // 状态列翻转为"已吊销"
    await page.getByText('已吊销', { exact: true }).first().waitFor({ timeout: 30_000 })
    await shot(page, 'a5-revoked.png')
    console.log('[mcp-e2e] A5 凭据已吊销（UI 状态翻转为 已吊销）')
  })

  test('B7 吊销后客户端全链路 401（复核层实时失效）', { timeout: 240_000 }, async () => {
    const out = await execDriver('post-revoke')
    const parsed = parseDriver(out)
    expect(parsed.ok, `B7 吊销后应 401: ${out.split('\n').pop()}`).toBe(true)
    expect(parsed.results['revoked_reject']).toBe('passed')
    writeFileSync(path.join(ART_DIR, 'b-driver-post-revoke.json'), JSON.stringify(parsed, null, 2))
    console.log('[mcp-e2e] B7 吊销后 client_credentials 实时 401')
  })

  test('收尾：证据归档', { timeout: 240_000 }, async () => {
    console.log('[mcp-e2e] EVIDENCE:', JSON.stringify({ art: ART_DIR }))
  })
})

function parseDriver(out: string): { ok: boolean; results: Record<string, unknown> } {
  const line = out.split('\n').filter(Boolean).pop() ?? ''
  return JSON.parse(line) as { ok: boolean; results: Record<string, unknown> }
}

async function execDriver(phase: string): Promise<string> {
  const out = await execFileAsync('python3', [
    path.resolve(__dirname, '../../../src/tests/e2e/real/mcp_client_driver.py'),
  ], {
    cwd: path.resolve(__dirname, '../..'),
    env: {
      ...process.env,
      E2E_PHASE: phase,
      E2E_MCP_BASE: BACK,
      E2E_SECRET: createdKey,
      E2E_CLIENT_ID: clientID,
      E2E_REDIRECT_URI: REDIRECT_URI,
      E2E_VERIFIER: pkce.verifier,
      E2E_CHALLENGE: pkce.challenge,
      E2E_STEPUP_CODE: stepUpCode,
      E2E_LIST_PATH: '/tmp',
    },
    timeout: 300_000,
  })
  return out
}

function execFileAsync(
  file: string,
  args: string[],
  options: ExecFileOptions,
): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { encoding: 'utf-8', ...options } as ExecFileOptions, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`driver 失败: ${stderr?.slice(0, 2_000) ?? ''}\n${String(error).slice(0, 500)}`))
        return
      }
      resolve(stdout ?? '')
    })
  })
}

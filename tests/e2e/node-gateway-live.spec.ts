import { expect, test } from '@playwright/test'
import WebSocket from 'ws'

const nodeUuid = process.env.TENON_GATEWAY_E2E_NODE_UUID!
const username = process.env.TENON_GATEWAY_E2E_USERNAME!
const password = process.env.TENON_GATEWAY_E2E_PASSWORD!

test('登录后的节点实时页通过真实 API 票据连接 Gateway WebSocket', async ({ page }) => {
  let wsTicketResponse: {
    status: number
    ticket: string
    wsUrl: string
  } | null = null
  let liveFrame: Record<string, unknown> | null = null

  page.on('response', async response => {
    const url = new URL(response.url())
    if (url.pathname !== `/api/nodes/${nodeUuid}/ws-ticket` || response.request().method() !== 'POST') {
      return
    }
    const body = await response.json().catch(() => null)
    wsTicketResponse = {
      status: response.status(),
      ticket: String(body?.data?.ticket || ''),
      wsUrl: String(body?.data?.ws_url || ''),
    }
  })

  page.on('websocket', socket => {
    if (!new URL(socket.url()).pathname.startsWith(`/ws/node/live/${nodeUuid}/`)) return
    socket.on('framereceived', frame => {
      if (typeof frame.payload !== 'string') return
      try {
        const parsed = JSON.parse(frame.payload) as Record<string, unknown>
        if (parsed.action === 'node:update_usage_data') liveFrame = parsed
      } catch {}
    })
  })

  await page.goto('/login')
  await page.locator('#login-account').fill(username)
  await page.locator('#login-password').fill(password)
  await page.locator('.login-submit').click()
  await page.waitForURL(url => !url.pathname.startsWith('/login'))
  await expect(page.locator('.app-header')).toBeVisible()

  await page.goto(`/node_manager/node#${nodeUuid}`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.app-header')).toBeVisible()
  await expect.poll(() => wsTicketResponse?.status ?? 0).toBe(200)
  await expect.poll(() => wsTicketResponse?.ticket ?? '').not.toBe('')
  await expect.poll(() => liveFrame?.action ?? '').not.toBe('')

  expect(wsTicketResponse?.wsUrl).toContain(`/ws/node/live/${nodeUuid}/`)
  const replayStatus = await new Promise<number>((resolve, reject) => {
    const replaySocket = new WebSocket(wsTicketResponse!.wsUrl)
    replaySocket.once('unexpected-response', (_request, response) => {
      response.resume()
      resolve(response.statusCode ?? 0)
    })
    replaySocket.once('open', () => {
      replaySocket.close()
      reject(new Error('已消费的节点实时票据再次连接成功'))
    })
    replaySocket.once('error', error => reject(error))
  })
  expect(replayStatus).toBe(401)
})

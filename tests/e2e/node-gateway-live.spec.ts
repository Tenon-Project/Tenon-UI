import { expect, test, type WebSocketRoute } from '@playwright/test'
import WebSocket from 'ws'

const nodeUuid = process.env.TENON_GATEWAY_E2E_NODE_UUID!
const username = process.env.TENON_GATEWAY_E2E_USERNAME!
const password = process.env.TENON_GATEWAY_E2E_PASSWORD!

test('登录后的节点实时页通过真实票据连接并重连 Gateway WebSocket', async ({ page }) => {
  let ticketCount = 0
  let liveFrameCount = 0
  let wsTicketResponse: {
    status: number
    ticket: string
    wsUrl: string
  } | null = null
  let liveFrame: Record<string, unknown> | null = null
  const liveSockets: WebSocketRoute[] = []

  await page.routeWebSocket(new RegExp(`/ws/node/live/${nodeUuid}/`), socket => {
    liveSockets.push(socket)
    const upstream = socket.connectToServer()
    socket.onMessage(message => upstream.send(message))
    upstream.onMessage(message => {
      if (typeof message === 'string') {
        try {
          const parsed = JSON.parse(message) as Record<string, unknown>
          if (parsed.action === 'node:update_usage_data') {
            liveFrame = parsed
            liveFrameCount += 1
          }
        } catch {}
      }
      socket.send(message)
    })
  })

  page.on('response', async response => {
    const url = new URL(response.url())
    if (url.pathname !== `/api/nodes/${nodeUuid}/ws-ticket` || response.request().method() !== 'POST') {
      return
    }
    ticketCount += 1
    const body = await response.json().catch(() => null)
    wsTicketResponse = {
      status: response.status(),
      ticket: String(body?.data?.ticket || ''),
      wsUrl: String(body?.data?.ws_url || ''),
    }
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

  const firstConnectionTicketCount = ticketCount
  const firstConnectionFrameCount = liveFrameCount
  const firstConnectionSocketCount = liveSockets.length
  const firstTicket = wsTicketResponse!.ticket
  liveSockets.at(-1)!.close({ code: 4001, reason: 'e2e forced reconnect' })
  await expect.poll(() => liveSockets.length, { timeout: 30_000 }).toBeGreaterThan(firstConnectionSocketCount)
  await expect.poll(() => ticketCount, { timeout: 30_000 }).toBeGreaterThan(firstConnectionTicketCount)
  await expect.poll(() => liveFrameCount, { timeout: 30_000 }).toBeGreaterThan(firstConnectionFrameCount)
  await expect.poll(() => wsTicketResponse?.ticket ?? '').not.toBe(firstTicket)
  expect(wsTicketResponse?.status).toBe(200)

  expect(wsTicketResponse?.wsUrl).toContain(`/ws/node/live/${nodeUuid}/`)
  const replayUrl = new URL(wsTicketResponse!.wsUrl, process.env.TENON_GATEWAY_E2E_PANEL_URL)
  replayUrl.protocol = replayUrl.protocol === 'https:' ? 'wss:' : 'ws:'
  const replayStatus = await new Promise<number>((resolve, reject) => {
    const replaySocket = new WebSocket(replayUrl.toString())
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

import { expect, test } from '@playwright/test'
import { apiData } from './support/auth'

const NODE_UUID = '11111111-1111-1111-1111-111111111111'

test('节点终端原生剪贴板内容通过xterm数据通道且不追加回车', async ({ page, context }) => {
  await page.route('**/*', route => new URL(route.request().url()).pathname.startsWith('/api/')
    ? route.fulfill(apiData({})) : route.continue())
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.routeWebSocket('**/ws/**', () => {})
  const inputs: string[] = []
  await page.route(`**/api/nodes/${NODE_UUID}/ws-ticket**`, route => {
    const data = route.request().postDataJSON() as { kind?: string }
    const kind = data?.kind === 'terminal' ? 'terminal' : 'live'
    return route.fulfill(apiData({
      ticket: 'e2e-ticket',
      ws_url: `/ws/node/${kind}/${NODE_UUID}/?ticket=e2e-ticket`,
      expires_in: 30,
    }))
  })
  let pushTerminalOutput: ((data: string) => void) | undefined
  await page.routeWebSocket(`**/ws/node/terminal/${NODE_UUID}/**`, socket => {
    pushTerminalOutput = (data: string) => socket.send(JSON.stringify({ action: 'terminal:output', data }))
    socket.onMessage(message => {
      const frame = JSON.parse(String(message)) as { action: string; data?: unknown }
      if (frame.action === 'terminal:login') {
        socket.send(JSON.stringify({ action: 'terminal:ready', data: { session_id: 'clipboard-fixture' } }))
        pushTerminalOutput?.('terminal-copy-fixture')
      }
      if (frame.action === 'terminal:input') inputs.push(String(frame.data))
    })
  })
  await page.goto('/tests/e2e/support/terminal/index.html')
  await page.getByTestId('terminal-connect').click()
  const textarea = page.locator('#terminal .xterm-helper-textarea')
  await expect(textarea).toBeFocused()

  // The real browser paste event reaches xterm's native Clipboard handler.
  const paste = async (value: string) => {
    await textarea.evaluate((element, text) => {
      const clipboard = new DataTransfer()
      clipboard.setData('text/plain', text)
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true }))
    }, value)
  }
  await paste('alpha\r\n中文\nbeta')
  await expect.poll(() => inputs).toEqual(['alpha\r中文\rbeta'])

  // Host shell can negotiate bracketed paste. Preserve xterm's exact bytes.
  pushTerminalOutput?.('\u001b[?2004h')
  await page.waitForTimeout(100)
  await paste('one\ntwo')
  await expect.poll(() => inputs).toEqual(['alpha\r中文\rbeta', '\u001b[200~one\rtwo\u001b[201~'])

  // Platform key chords should not generate a second remote input.
  await page.evaluate(() => navigator.clipboard.writeText('keyboard-paste'))
  await textarea.focus()
  await page.keyboard.press('Meta+V')
  await expect.poll(() => inputs).toContain('\u001b[200~keyboard-paste\u001b[201~')
  expect(inputs.filter(value => value.includes('keyboard-paste'))).toHaveLength(1)
  await page.evaluate(() => navigator.clipboard.writeText('shift-paste'))
  await page.keyboard.press('Control+Shift+V')
  await expect.poll(() => inputs).toContain('\u001b[200~shift-paste\u001b[201~')
  expect(inputs.filter(value => value.includes('shift-paste'))).toHaveLength(1)

  // Copy selection then Ctrl+C still signals the terminal.
  await textarea.focus()
  await page.keyboard.press('Meta+A')
  const beforeCopy = inputs.length
  await page.keyboard.press('Control+Shift+C')
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('terminal-copy-fixture')
  expect(inputs).toHaveLength(beforeCopy)
  await page.evaluate(() => navigator.clipboard.writeText('clipboard-sentinel'))
  await page.keyboard.press('Meta+C')
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('terminal-copy-fixture')
  expect(inputs).toHaveLength(beforeCopy)
  await page.keyboard.press('Control+C')
  await expect.poll(() => inputs.at(-1)).toBe('\u0003')
  // xterm itself emits the committed IME text, not a parallel compositionend sender.
  const beforeIme = inputs.length
  await textarea.evaluate(element => {
    const field = element as HTMLTextAreaElement
    field.value = ''
    field.dispatchEvent(new CompositionEvent('compositionstart', { data: '', bubbles: true }))
    field.value = '汉字'
    field.dispatchEvent(new CompositionEvent('compositionupdate', { data: '汉字', bubbles: true }))
    field.dispatchEvent(new CompositionEvent('compositionend', { data: '汉字', bubbles: true }))
  })
  await expect.poll(() => inputs.slice(beforeIme)).toEqual(['汉字'])


  // The lower field owns its normal clipboard input, until explicit submit.
  const draft = page.locator('.terminal-input-bar input')
  await draft.focus()
  await page.evaluate(() => navigator.clipboard.writeText('draft-only'))
  const beforeDraft = inputs.length
  await page.keyboard.press('Meta+V')
  await expect(draft).toHaveValue('draft-only')
  expect(inputs).toHaveLength(beforeDraft)
  await draft.evaluate(element => element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })))
  expect(inputs).toHaveLength(beforeDraft)
  await draft.press('Enter')
  await expect.poll(() => inputs.at(-1)).toBe('draft-only\r')

  // A denied browser clipboard permission must not send stale or partial text.
  const cdp = await context.newCDPSession(page)
  const { targetInfo } = await cdp.send('Target.getTargetInfo')
  await cdp.send('Browser.setPermission', {
    permission: { name: 'clipboard-read' },
    setting: 'denied',
    origin: new URL(page.url()).origin,
    browserContextId: targetInfo.browserContextId,
  })
  await textarea.focus()
  const beforeDenied = inputs.length
  await page.keyboard.press('Control+Shift+V')
  await expect(page.getByText('终端无法访问剪贴板，请检查浏览器权限，或使用系统的复制粘贴菜单。')).toBeVisible()
  expect(inputs).toHaveLength(beforeDenied)
})

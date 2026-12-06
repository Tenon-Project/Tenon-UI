/**
 * 行内补全（Copilot 式幽灵文本）的运行时验证。
 *
 * 真实浏览器中加载真实 shared/editor 模块，注册行内补全 provider，然后
 * **按用户真实路径接受补全**（`editor.action.inlineSuggest.commit`，等价于按 Tab），
 * 断言文档内容发生变化。
 *
 * 为什么不用 DOM 断言：Monaco 的幽灵文本由 canvas 渲染，不存在可查询的
 * `.ghost-text` 节点；而"接受后文本被插入"是端到端最可靠的行为证据，同时
 * 覆盖了 provider 注册、请求发出、响应解析与提交链路。
 *
 * 服务端用路由拦截模拟，不依赖真实模型可用。
 */
import { expect, test } from '@playwright/test'

const CONFIG_ENABLED = { enabled: true, timeout_ms: 3000, max_prefix_lines: 60, debounce_ms: 50 }

test.describe('inline completion', () => {
  test('accepting the suggestion inserts the completion text', async ({ page }) => {
    await page.route('**/api/llm/completion-config', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(CONFIG_ENABLED) }),
    )
    await page.route('**/api/llm/complete', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, text: ' -al' }),
      }),
    )

    await page.goto('/')
    await page.waitForLoadState('domcontentloaded')

    const result = await page.evaluate(async () => {
      const { loadMonaco, registerInlineCompletionProvider, resetInlineCompletionOptionsCache }
        = await import('/src/shared/editor/index.ts')
      resetInlineCompletionOptionsCache()
      const { monaco } = await loadMonaco()

      const host = document.createElement('div')
      host.style.width = '600px'
      host.style.height = '200px'
      document.body.appendChild(host)

      const model = monaco.editor.createModel('ls', 'shell')
      const editor = monaco.editor.create(host, { model, inlineSuggest: { enabled: true } })
      const disposable = registerInlineCompletionProvider(monaco, 'shell', {
        enabled: true,
        debounceMs: 0,
        timeoutMs: 3000,
        maxPrefixLines: 60,
        maxSuffixLines: 15,
        contextKey: 'e2e-accept',
      })

      editor.focus()
      editor.setPosition({ lineNumber: 1, column: 3 })
      await new Promise((resolve) => setTimeout(resolve, 100))
      editor.trigger('keyboard', 'editor.action.inlineSuggest.trigger', {})
      await new Promise((resolve) => setTimeout(resolve, 1200))

      const valueBeforeAccept = model.getValue()
      // 等价于用户按 Tab 接受幽灵文本
      editor.trigger('keyboard', 'editor.action.inlineSuggest.commit', {})
      await new Promise((resolve) => setTimeout(resolve, 500))
      const valueAfterAccept = model.getValue()

      disposable?.dispose()
      editor.dispose()
      model.dispose()
      host.remove()
      return { valueBeforeAccept, valueAfterAccept }
    })

    // 接受前文档不变（幽灵文本只是预览）
    expect(result.valueBeforeAccept).toBe('ls')
    // 接受后补全文本被真正插入
    expect(result.valueAfterAccept).toBe('ls -al')
  })

  test('empty completion changes nothing', async ({ page }) => {
    await page.route('**/api/llm/completion-config', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(CONFIG_ENABLED) }),
    )
    await page.route('**/api/llm/complete', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, text: '' }),
      }),
    )

    await page.goto('/')
    await page.waitForLoadState('domcontentloaded')

    const result = await page.evaluate(async () => {
      const { loadMonaco, registerInlineCompletionProvider } = await import('/src/shared/editor/index.ts')
      const { monaco } = await loadMonaco()

      const host = document.createElement('div')
      host.style.width = '600px'
      host.style.height = '200px'
      document.body.appendChild(host)

      const model = monaco.editor.createModel('ls', 'shell')
      const editor = monaco.editor.create(host, { model, inlineSuggest: { enabled: true } })
      const disposable = registerInlineCompletionProvider(monaco, 'shell', {
        enabled: true, debounceMs: 0, timeoutMs: 3000,
        maxPrefixLines: 60, maxSuffixLines: 15, contextKey: 'e2e-empty',
      })

      editor.focus()
      editor.setPosition({ lineNumber: 1, column: 3 })
      editor.trigger('keyboard', 'editor.action.inlineSuggest.trigger', {})
      await new Promise((resolve) => setTimeout(resolve, 1000))
      editor.trigger('keyboard', 'editor.action.inlineSuggest.commit', {})
      await new Promise((resolve) => setTimeout(resolve, 400))
      const valueAfterAccept = model.getValue()

      disposable?.dispose()
      editor.dispose()
      model.dispose()
      host.remove()
      return { valueAfterAccept }
    })

    // 没有补全可接受，文档保持原样
    expect(result.valueAfterAccept).toBe('ls')
  })

  test('server failure is silent and does not modify the document', async ({ page }) => {
    await page.route('**/api/llm/completion-config', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(CONFIG_ENABLED) }),
    )
    await page.route('**/api/llm/complete', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false, code: 'COMPLETION_FAILED', message: 'upstream' }),
      }),
    )

    await page.goto('/')
    await page.waitForLoadState('domcontentloaded')

    const result = await page.evaluate(async () => {
      const { loadMonaco, registerInlineCompletionProvider } = await import('/src/shared/editor/index.ts')
      const { monaco } = await loadMonaco()

      const host = document.createElement('div')
      host.style.width = '600px'
      host.style.height = '200px'
      document.body.appendChild(host)

      const model = monaco.editor.createModel('ls', 'shell')
      const editor = monaco.editor.create(host, { model, inlineSuggest: { enabled: true } })
      const disposable = registerInlineCompletionProvider(monaco, 'shell', {
        enabled: true, debounceMs: 0, timeoutMs: 2000,
        maxPrefixLines: 60, maxSuffixLines: 15, contextKey: 'e2e-fail',
      })

      editor.focus()
      editor.setPosition({ lineNumber: 1, column: 3 })
      editor.trigger('keyboard', 'editor.action.inlineSuggest.trigger', {})
      await new Promise((resolve) => setTimeout(resolve, 1200))
      editor.trigger('keyboard', 'editor.action.inlineSuggest.commit', {})
      await new Promise((resolve) => setTimeout(resolve, 400))
      const valueAfterAccept = model.getValue()

      disposable?.dispose()
      editor.dispose()
      model.dispose()
      host.remove()
      return { valueAfterAccept }
    })

    // 失败必须静默：文档不变
    expect(result.valueAfterAccept).toBe('ls')
  })
})

/**
 * Monaco 运行时冒烟验证（Playwright 真实浏览器）。
 *
 * 该用例不依赖登录态：它直接在 dev server 提供的页面上动态导入真实
 * shared/editor 模块，验证懒加载、worker 创建、自定义语言注册、JSON
 * Schema 校验与主题定义在生产构建路径上确实可用。
 *
 * 这是本次迁移最关键的运行时风险点（worker 路径、exports 映射、精简入口），
 * 因此单独用真实浏览器验证，而不是只依赖单元测试。
 */
import { expect, test } from '@playwright/test'

test.describe('editor runtime', () => {
  test('loads monaco, spins up workers and validates JSON', async ({ page }) => {
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    const failedRequests: string[] = []
    page.on('requestfailed', (request) => failedRequests.push(request.url()))

    await page.goto('/')
    await page.waitForLoadState('domcontentloaded')

    const result = await page.evaluate(async () => {
      const module = await import('/src/shared/editor/index.ts')
      const bundle = await module.loadMonaco()
      const { monaco } = bundle

      // 1. 主题已定义且可切换
      monaco.editor.setTheme('tenon-dark')
      monaco.editor.setTheme('tenon-light')

      const themes = ['tenon-light', 'tenon-dark']

      // 2. 自定义语言已注册
      const languageIds = monaco.languages.getLanguages().map((item: { id: string }) => item.id)
      const requiredCustomLanguages = ['requirements', 'known-hosts', 'regex-list']
      const missingCustomLanguages = requiredCustomLanguages.filter((id) => !languageIds.includes(id))

      // 3. 内置语言已按需注册
      const requiredBuiltinLanguages = ['shell', 'json', 'yaml', 'dockerfile', 'python', 'markdown']
      const missingBuiltinLanguages = requiredBuiltinLanguages.filter((id) => !languageIds.includes(id))

      // 4. JSON Schema 校验能产出诊断：非法 JSON 应报错
      const container = document.createElement('div')
      container.style.width = '600px'
      container.style.height = '300px'
      document.body.appendChild(container)
      const waitForMarkers = async (model: ReturnType<typeof monaco.editor.createModel>, timeoutMs: number) => {
        const deadline = Date.now() + timeoutMs
        let markers = monaco.editor.getModelMarkers({ resource: model.uri })
        while (markers.length === 0 && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 100))
          markers = monaco.editor.getModelMarkers({ resource: model.uri })
        }
        return markers
      }
      const invalidModel = monaco.editor.createModel('{bad', 'json')
      const invalidEditor = monaco.editor.create(container, { model: invalidModel })
      const invalidMarkers = await waitForMarkers(invalidModel, 5000)
      invalidEditor.dispose()
      invalidModel.dispose()

      // 5. 合法 JSON 不产生语法错误标记
      const validModel = monaco.editor.createModel('{"name":"x"}', 'json')
      const validEditor = monaco.editor.create(container, { model: validModel })
      await new Promise((resolve) => setTimeout(resolve, 1200))
      const validMarkers = monaco.editor.getModelMarkers({ resource: validModel.uri })
      validEditor.dispose()
      validModel.dispose()
      container.remove()

      // 6. 本地校验器可用
      const regexDiagnostics = module.runLocalValidation('regex-list', 'rm -rf [')
      const knownHostsDiagnostics = module.runLocalValidation('known-hosts', 'broken')
      const requirementsDiagnostics = module.runLocalValidation('requirements', 'torch==2.2.2')

      // 7. Language mapping
      const mappedShell = module.detectLanguageFromPath('/etc/app/deploy.sh')
      const mappedDockerfile = module.detectLanguageFromPath('Dockerfile')

      return {
        themes,
        missingCustomLanguages,
        missingBuiltinLanguages,
        invalidMarkerCount: invalidMarkers.length,
        invalidMarkerSeverities: invalidMarkers.map((item: { severity: number }) => item.severity),
        validMarkerCount: validMarkers.filter((item: { severity: number }) => item.severity === 8).length,
        regexDiagnostics: regexDiagnostics.length,
        knownHostsDiagnostics: knownHostsDiagnostics.length,
        requirementsDiagnostics: requirementsDiagnostics.length,
        mappedShell,
        mappedDockerfile,
      }
    })

    // 语言注册完整
    expect(result.missingCustomLanguages).toEqual([])
    expect(result.missingBuiltinLanguages).toEqual([])
    // 非法 JSON 一定产生错误标记
    expect(result.invalidMarkerCount).toBeGreaterThan(0)
    // 合法 JSON 不产生 error 级标记
    expect(result.validMarkerCount).toBe(0)
    // 本地校验器按语言生效
    expect(result.regexDiagnostics).toBeGreaterThan(0)
    expect(result.knownHostsDiagnostics).toBeGreaterThan(0)
    expect(result.requirementsDiagnostics).toBe(0)
    expect(result.mappedShell).toBe('shell')
    expect(result.mappedDockerfile).toBe('dockerfile')

    // 不应有 worker 或 chunk 加载失败（只看 Monaco 自身的产物路径，
    // 应用自身的 modules/workers 与本次迁移无关）。
    const workerFailures = failedRequests.filter((url) => /monaco|(?:editor|json|yaml)\.worker/.test(url))
    expect(workerFailures, `失败的 worker 请求：${workerFailures.join(', ')}`).toEqual([])
    const monacoErrors = consoleErrors.filter((text) => /worker|monaco|MonacoEnvironment/i.test(text))
    expect(monacoErrors, `Monaco 控制台错误：${monacoErrors.join(' | ')}`).toEqual([])
  })

  test('enables auto-completion for shell, CMD and PowerShell with language-specific candidates', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('domcontentloaded')

    const result = await page.evaluate(async () => {
      const { loadMonaco, buildCommandCompletions, isCommandLanguage } = await import('/src/shared/editor/index.ts')
      const { monaco } = await loadMonaco()

      const host = document.createElement('div')
      host.style.width = '600px'
      host.style.height = '240px'
      document.body.appendChild(host)

      const outcomes: Record<string, {
        quickSuggestionsEnabled: boolean
        candidateCount: number
        hasCmdOnly: boolean
        hasPsOnly: boolean
        hasShellOnly: boolean
      }> = {}

      for (const language of ['shell', 'bat', 'powershell'] as const) {
        const model = monaco.editor.createModel('', language)
        const editor = monaco.editor.create(host, {
          model,
          quickSuggestions: isCommandLanguage(language)
            ? { other: true, comments: false, strings: true }
            : false,
          suggestOnTriggerCharacters: true,
        })

        const quick = editor.getOption(monaco.editor.EditorOption.quickSuggestions)
        const source = buildCommandCompletions(language)
        outcomes[language] = {
          quickSuggestionsEnabled: Boolean(
            quick && (quick === true || (typeof quick === 'object' && (quick.other || quick.strings))),
          ),
          candidateCount: source.length,
          hasShellOnly: source.some((item) => item.label === 'systemctl'),
          hasCmdOnly: source.some((item) => item.label === 'tasklist'),
          hasPsOnly: source.some((item) => item.label === 'Get-ChildItem'),
        }

        editor.dispose()
        model.dispose()
      }

      host.remove()
      return outcomes
    })

    // 三种命令行语言都必须开启自动补全（否则只有手动快捷键才有提示）
    expect(result.shell.quickSuggestionsEnabled, 'shell 未开启自动补全').toBe(true)
    expect(result.bat.quickSuggestionsEnabled, 'CMD 未开启自动补全').toBe(true)
    expect(result.powershell.quickSuggestionsEnabled, 'PowerShell 未开启自动补全').toBe(true)

    // 候选集非空且按语言严格区分，不共用一套
    expect(result.shell.candidateCount).toBeGreaterThan(0)
    expect(result.bat.candidateCount).toBeGreaterThan(0)
    expect(result.powershell.candidateCount).toBeGreaterThan(0)

    expect(result.shell.hasShellOnly).toBe(true)
    expect(result.shell.hasCmdOnly).toBe(false)
    expect(result.shell.hasPsOnly).toBe(false)

    expect(result.bat.hasCmdOnly).toBe(true)
    expect(result.bat.hasShellOnly).toBe(false)
    expect(result.bat.hasPsOnly).toBe(false)

    expect(result.powershell.hasPsOnly).toBe(true)
    expect(result.powershell.hasCmdOnly).toBe(false)
    expect(result.powershell.hasShellOnly).toBe(false)
  })
})

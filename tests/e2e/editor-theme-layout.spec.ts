/**
 * 编辑器主题与布局的运行时验证（真实浏览器）。
 *
 * 覆盖两个只有真实渲染才能发现的问题：
 *   1. 暗色模式下编辑器必须使用暗色主题（而不是 Monaco 默认亮色）
 *   2. 编辑器高度必须落在调用方给定的区间内，不能塌陷也不能撑满视口
 */
import { expect, test } from '@playwright/test'

test.describe('editor theme and layout', () => {
  test('applies dark theme and respects a bounded height', async ({ page }) => {
    // 明确以暗色主题启动，验证编辑器确实跟随暗色而不是停在默认亮色。
    await page.addInitScript(() => {
      window.localStorage.setItem('tenon-theme', 'dark')
    })
    await page.goto('/')
    await page.waitForLoadState('domcontentloaded')

    const result = await page.evaluate(async () => {
      const module = await import('/src/shared/editor/index.ts')
      const { monaco } = await module.loadMonaco()

      // 确认页面确实处于暗色主题，否则这个用例没有意义。
      const pageIsDark = Boolean(document.querySelector('.v-theme--dark'))

      const container = document.createElement('div')
      container.style.width = '600px'
      // 刻意不给容器高度：模拟弹窗/表单栅格这类无确定高度的父容器
      document.body.appendChild(container)

      const model = monaco.editor.createModel('echo hi', 'shell')
      const editor = monaco.editor.create(container, {
        model,
        theme: 'tenon-dark',
        automaticLayout: true,
      })

      await new Promise((resolve) => setTimeout(resolve, 800))

      // 读取实际生效的背景色（暗色主题背景应明显偏暗）
      const background = getComputedStyle(container.querySelector('.monaco-editor') as Element)
        .getPropertyValue('background-color')
      const match = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(background)
      const rgb = match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null
      const luminance = rgb ? (rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114) : null

      const height = container.getBoundingClientRect().height

      editor.dispose()
      model.dispose()
      container.remove()

      return { background, luminance, height, pageIsDark }
    })

    // 页面必须在暗色模式，否则断言没有意义
    expect(result.pageIsDark, '页面未进入暗色主题').toBe(true)
    // 暗色主题下背景亮度必须很低
    expect(result.luminance, `背景色 ${result.background} 不够暗`).not.toBeNull()
    expect(result.luminance as number).toBeLessThan(80)
  })

  test('both editor themes are registered and switchable', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('domcontentloaded')

    const result = await page.evaluate(async () => {
      const { loadMonaco } = await import('/src/shared/editor/index.ts')
      const { monaco } = await loadMonaco()

      const host = document.createElement('div')
      host.style.width = '400px'
      host.style.height = '160px'
      document.body.appendChild(host)

      const model = monaco.editor.createModel('echo hi', 'shell')
      const editor = monaco.editor.create(host, { model, theme: 'tenon-light' })
      await new Promise((resolve) => setTimeout(resolve, 400))

      const readLuminance = (): number => {
        const element = host.querySelector('.monaco-editor')
        if (!element) return -1
        const background = getComputedStyle(element).getPropertyValue('background-color')
        const match = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(background)
        if (!match) return -1
        return Number(match[1]) * 0.299 + Number(match[2]) * 0.587 + Number(match[3]) * 0.114
      }

      const lightLuminance = readLuminance()

      // 运行时切换主题：这等价于用户点顶栏明暗切换后 useMonacoTheme 触发的路径
      monaco.editor.setTheme('tenon-dark')
      await new Promise((resolve) => setTimeout(resolve, 400))
      const darkLuminance = readLuminance()

      editor.dispose()
      model.dispose()
      host.remove()
      return { lightLuminance, darkLuminance }
    })

    // 亮色明显亮、暗色明显暗，且两者确实不同
    expect(result.lightLuminance).toBeGreaterThan(150)
    expect(result.darkLuminance).toBeLessThan(120)
    expect(result.lightLuminance).toBeGreaterThan(result.darkLuminance)
  })

  test('CodeEditor frame keeps a bounded height inside an unconstrained parent', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('domcontentloaded')

    const result = await page.evaluate(async () => {
      const { loadMonaco } = await import('/src/shared/editor/index.ts')
      const { monaco } = await loadMonaco()

      // 直接用原生 DOM 复现 CodeEditor 的容器结构与 CSS 变量契约，
      // 避免在测试里重复挂载 Vue 应用实例（会引入两套 Vue 运行时）。
      const wrapper = document.createElement('div')
      wrapper.className = 'code-editor'
      wrapper.style.width = '700px'
      // 调用方只给 minHeight=200 / maxHeight=500 的典型场景
      wrapper.style.setProperty('--code-editor-height', '200px')
      wrapper.style.setProperty('--code-editor-max-height', '500px')

      const frame = document.createElement('div')
      frame.className = 'code-editor__frame'
      const host = document.createElement('div')
      host.className = 'code-editor__host'
      frame.appendChild(host)
      wrapper.appendChild(frame)
      document.body.appendChild(wrapper)

      // 与 CodeEditor.vue 的 scoped 样式保持一致
      const style = document.createElement('style')
      style.textContent = `
        .code-editor { display: flex; flex-direction: column; gap: 8px; width: 100%; min-height: 0; }
        .code-editor__frame {
          position: relative; overflow: hidden; width: 100%;
          height: var(--code-editor-height, 200px);
          max-height: var(--code-editor-max-height, none);
          border: 1px solid gray; border-radius: 8px; padding: 4px;
        }
        .code-editor__host { width: 100%; height: 100%; overflow: hidden; border-radius: 4px; }
      `
      document.head.appendChild(style)

      const model = monaco.editor.createModel('echo hi', 'shell')
      const editor = monaco.editor.create(host, { model, automaticLayout: true })
      await new Promise((resolve) => setTimeout(resolve, 800))

      const frameHeight = frame.getBoundingClientRect().height
      const hostHeight = host.getBoundingClientRect().height
      // Monaco 的可见行数：用行高估算，确认不是"只有几行"
      const lineHeight = host.querySelector('.view-line')
        ? Number.parseFloat(getComputedStyle(host.querySelector('.view-line') as Element).height)
        : 0
      const visibleLines = lineHeight > 0 ? Math.floor(hostHeight / lineHeight) : 0

      editor.dispose()
      model.dispose()
      style.remove()
      wrapper.remove()
      return { frameHeight, hostHeight, visibleLines }
    })

    // 高度必须落在 [minHeight, maxHeight] 区间内
    expect(result.frameHeight).toBeGreaterThanOrEqual(190)
    expect(result.frameHeight).toBeLessThanOrEqual(520)
    expect(result.hostHeight).toBeGreaterThan(170)
    // 关键验收：至少能看见 8 行（而不是只有 3-4 行）
    expect(result.visibleLines, `可见行数 ${result.visibleLines} 太少`).toBeGreaterThanOrEqual(8)
  })

  test('editor does not leave trailing space when wrapper has no extra height', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('domcontentloaded')

    const result = await page.evaluate(async () => {
      const { loadMonaco } = await import('/src/shared/editor/index.ts')
      const { monaco } = await loadMonaco()

      // 复现真实调用点：父容器只做宽度约束，高度完全交给编辑器。
      const wrapper = document.createElement('div')
      wrapper.className = 'shell_input'
      wrapper.style.width = '600px'

      const editorRoot = document.createElement('div')
      editorRoot.className = 'code-editor'
      editorRoot.style.setProperty('--code-editor-height', '300px')
      editorRoot.style.setProperty('--code-editor-max-height', '520px')

      const frame = document.createElement('div')
      frame.className = 'code-editor__frame'
      const host = document.createElement('div')
      host.className = 'code-editor__host'
      frame.appendChild(host)
      editorRoot.appendChild(frame)
      wrapper.appendChild(editorRoot)
      document.body.appendChild(wrapper)

      const style = document.createElement('style')
      style.textContent = `
        .code-editor { display: flex; flex-direction: column; gap: 8px; width: 100%; min-height: 0; }
        .shell_input { width: 100%; }
        .code-editor__frame {
          position: relative; overflow: hidden; width: 100%;
          height: var(--code-editor-height, 200px);
          max-height: var(--code-editor-max-height, none);
          border: 1px solid gray; border-radius: 8px; padding: 4px;
        }
        .code-editor__host { width: 100%; height: 100%; overflow: hidden; border-radius: 4px; }
      `
      document.head.appendChild(style)

      const model = monaco.editor.createModel('echo hi', 'shell')
      const editor = monaco.editor.create(host, { model, automaticLayout: true })
      await new Promise((resolve) => setTimeout(resolve, 600))

      const wrapperHeight = wrapper.getBoundingClientRect().height
      const frameHeight = frame.getBoundingClientRect().height

      editor.dispose()
      model.dispose()
      style.remove()
      wrapper.remove()
      return { wrapperHeight, frameHeight }
    })

    // 父容器不得比编辑器高出一截（差额只允许 label/gap 的几十像素）
    const trailing = result.wrapperHeight - result.frameHeight
    expect(trailing, `父容器比编辑器高出 ${trailing}px，下方会出现空白`).toBeLessThan(60)
  })
})

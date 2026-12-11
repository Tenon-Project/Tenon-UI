import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import 'vuetify/styles'
import '@/styles/theme.scss'

const fixtures: HTMLElement[] = []

afterEach(() => {
  fixtures.splice(0).forEach(el => el.remove())
})

function collectVueFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const full = resolve(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectVueFiles(full))
    } else if (entry.isFile() && entry.name.endsWith('.vue')) {
      files.push(full)
    }
  }
  return files
}

describe('全局模态框样式契约', () => {
  it('模态框内 v-divider 不再附加 10px 上下空白，v-alert 不随 flex 纵向拉伸', () => {
    const dialog = document.createElement('div')
    dialog.className = 'v-dialog'
    dialog.innerHTML = `
      <div class="v-overlay__content">
        <div class="v-card">
          <div class="v-card-title">标题</div>
          <hr class="v-divider" />
          <div class="v-card-text">
            <div class="v-alert">提示</div>
          </div>
          <hr class="v-divider" />
          <div class="v-card-actions">
            <button class="v-btn">确定</button>
          </div>
        </div>
      </div>
    `
    document.body.append(dialog)
    fixtures.push(dialog)

    const divider = dialog.querySelector('.v-divider')!
    const title = dialog.querySelector('.v-card-title')!
    const alert = dialog.querySelector('.v-alert')!
    const actions = dialog.querySelector('.v-card-actions')!
    const btn = actions.querySelector('.v-btn')!

    expect(getComputedStyle(divider).marginTop).toBe('0px')
    expect(getComputedStyle(divider).marginBottom).toBe('0px')
    expect(getComputedStyle(title).minHeight).toBe('48px')
    expect(getComputedStyle(title).padding).toBe('10px 18px')
    expect(getComputedStyle(title).fontSize).toBe('15px')
    expect(getComputedStyle(alert).flex).toContain('0 0 auto')
    expect(getComputedStyle(btn).borderRadius).toBe('8px')
  })

  it('带 :title 属性生成的 v-card-item 模态头沿用同一套紧凑基线', () => {
    const dialog = document.createElement('div')
    dialog.className = 'v-dialog'
    dialog.style.setProperty('--v-theme-surface', '255, 255, 255')
    dialog.style.setProperty('--v-theme-on-surface', '16, 24, 40')
    dialog.innerHTML = `
      <div class="v-overlay__content">
        <div class="v-card">
          <div class="v-card-item">
            <div class="v-card-item__content">
              <div class="v-card-title">标题</div>
            </div>
          </div>
        </div>
      </div>
    `
    document.body.append(dialog)
    fixtures.push(dialog)

    const item = dialog.querySelector('.v-card-item')!
    const innerTitle = item.querySelector('.v-card-title')!

    expect(getComputedStyle(item).minHeight).toBe('48px')
    expect(getComputedStyle(item).padding).toBe('10px 18px')
    expect(getComputedStyle(innerTitle).padding).toBe('0px')
    expect(getComputedStyle(innerTitle).fontSize).toBe('15px')
  })

  it('全仓模态框模板不得再保留巨型标题内边距、pt-6 空洞或 bg-primary 大色块标题', () => {
    const srcRoot = resolve(process.cwd(), 'src')
    const vueFiles = collectVueFiles(srcRoot)

    for (const file of vueFiles) {
      const content = readFileSync(file, 'utf8')
      if (!content.includes('<v-dialog')) continue

      expect(content, `${file} 不应保留 bg-primary 模态标题`).not.toMatch(/<v-card-title[^>]*\bbg-primary\b/)
      expect(content, `${file} 不应保留 pt-6 冗余顶距`).not.toMatch(/<v-card-text[^>]*\bpt-6\b/)
      expect(content, `${file} 不应保留 2.25rem 超大弹窗头字号`).not.toContain('font-size: 2.25rem')
      expect(content, `${file} 不应保留 36px 弹窗头内边距`).not.toContain('padding: 36px 40px 32px')
      expect(content, `${file} 不应保留 76px 过高确认框头`).not.toContain('min-height: 76px')
    }
  })

  it('分栏列表容器去除 outlined 单行白框并解除副标题单行截断', () => {
    const list = document.createElement('div')
    list.className = 'v-list sm-outlined-list'
    list.innerHTML = `
      <div class="v-list-item v-list-item--one-line">
        <div class="v-list-item__content">
          <div class="v-list-item-title">cache:node_output:delete</div>
          <div class="v-list-item-subtitle">
            <div>用途: 访问缓存命名空间 node_output</div>
            <div>影响: 仅通过宿主逻辑命名空间读写</div>
            <div>系统提示: 允许插件访问逻辑缓存命名空间 node_output。</div>
          </div>
        </div>
      </div>
    `
    document.body.append(list)
    fixtures.push(list)

    const item = list.querySelector('.v-list-item')!
    const title = list.querySelector('.v-list-item-title')!
    const subtitle = list.querySelector('.v-list-item-subtitle')!

    expect(getComputedStyle(list).paddingTop).toBe('0px')
    expect(getComputedStyle(list).borderRadius).toBe('8px')
    expect(getComputedStyle(list).borderTopWidth).toBe('1px')
    expect(getComputedStyle(item).alignItems).toBe('flex-start')
    expect(getComputedStyle(title).whiteSpace).toBe('normal')
    expect(getComputedStyle(title).overflow).toBe('visible')
    expect(getComputedStyle(subtitle).display).toBe('flex')
    expect(getComputedStyle(subtitle).overflow).toBe('visible')
    expect(getComputedStyle(subtitle).textOverflow).toBe('clip')
    expect(getComputedStyle(subtitle).whiteSpace).toBe('normal')
  })
})

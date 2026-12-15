import { afterEach, describe, expect, it } from 'vitest'
import 'vuetify/styles'
import '@/styles/theme.scss'
import '@/styles/surfaces.scss'

const fixtures: HTMLElement[] = []
function surface() {
  const panel = document.createElement('section')
  panel.className = 'sm-detail-panel'
  panel.innerHTML = '<header class="sm-detail-panel__header"><h2 class="sm-detail-panel__title">Resource</h2><div class="sm-detail-panel__tools"><button class="v-btn">Close</button></div></header><div class="sm-detail-panel__body">Facts</div>'
  document.body.append(panel)
  fixtures.push(panel)
  return panel
}
afterEach(() => { fixtures.splice(0).forEach(element => element.remove()) })

describe('公共表面样式契约', () => {
  it('固定操作列表头与其他表头同色，正文保持表格底色', () => {
    const table = document.createElement('div')
    table.className = 'v-table sm-list-table--pinned-actions'
    table.style.setProperty('--v-theme-surface', '30, 30, 30')
    table.style.setProperty('--sm-table-header-background', 'rgb(42, 42, 42)')
    table.innerHTML = '<div class="v-table__wrapper"><table><thead><tr><th>Name</th><th>Actions</th></tr></thead><tbody><tr><td>Item</td><td>Actions</td></tr></tbody></table></div>'
    document.body.append(table)
    fixtures.push(table)
    const headers = table.querySelectorAll('th')
    expect(getComputedStyle(headers[0]!).backgroundColor).toBe('rgb(42, 42, 42)')
    expect(getComputedStyle(headers[1]!).backgroundColor).toBe(getComputedStyle(headers[0]!).backgroundColor)
    expect(getComputedStyle(table.querySelector('td:last-child')!).backgroundColor).toBe('rgb(30, 30, 30)')
  })

  it('滚动面板固定头部，仅内容滚动，不改变未启用面板', () => {
    const ordinary = surface()
    const scrollable = surface()
    scrollable.classList.add('sm-detail-panel--scrollable')
    expect(getComputedStyle(scrollable).overflow).toBe('hidden')
    expect(Number.parseFloat(getComputedStyle(scrollable).minHeight)).toBe(0)
    expect(getComputedStyle(scrollable.querySelector('header')!).flexShrink).toBe('0')
    expect(getComputedStyle(scrollable.querySelector('.sm-detail-panel__body')!).overflowY).toBe('auto')
    expect(getComputedStyle(ordinary.querySelector('.sm-detail-panel__body')!).overflowY).not.toBe('auto')
  })
  it('末列固定仅作用于显式启用的表格，并继承主题底色', () => {
    const pinned = document.createElement('div')
    pinned.className = 'sm-list-table--pinned-actions'
    pinned.style.setProperty('--v-theme-surface', '30, 30, 30')
    pinned.innerHTML = '<div class="v-table__wrapper"><table><tbody><tr><td>Label</td><td>Actions</td></tr></tbody></table></div>'
    document.body.append(pinned)
    fixtures.push(pinned)
    const cells = pinned.querySelectorAll('td')
    expect(getComputedStyle(cells[1]!).position).toBe('sticky')
    expect(Number.parseFloat(getComputedStyle(cells[1]!).right)).toBe(0)
    expect(getComputedStyle(cells[1]!).backgroundColor).toBe('rgb(30, 30, 30)')
    expect(getComputedStyle(cells[0]!).position).not.toBe('sticky')
  })
  it('页头标题可收缩，元信息和主操作拥有独立布局区域', () => {
    const header = document.createElement('header')
    header.className = 'sm-page-header'
    header.innerHTML = '<div class="sm-page-header__row"><div class="sm-page-header__identity"><h1 class="sm-page-header__title">Resource</h1></div><div class="sm-page-header__tools"></div></div><div class="sm-page-header__meta">Owner</div><button class="sm-page-header__primary">Submit</button>'
    document.body.append(header)
    fixtures.push(header)
    expect(getComputedStyle(header).display).toBe('grid')
    expect(Number.parseFloat(getComputedStyle(header.querySelector('.sm-page-header__identity')!).minWidth)).toBe(0)
    expect(getComputedStyle(header.querySelector('.sm-page-header__meta')!).gridColumn.replace(/\s/g, '')).toBe('1/-1')
  })
  it('展开内容使用统一300毫秒的过渡时长', () => {
    const panel = document.createElement('div')
    panel.className = 'sm-expand-content expand-transition-enter-active'
    document.body.append(panel)
    fixtures.push(panel)
    expect(getComputedStyle(panel).transitionDuration).toMatch(/^(300ms|0\.3s)$/)
  })
  it('异步高度过渡共享时长且只裁切动画内容', () => {
    const panel = document.createElement('div')
    panel.className = 'sm-expand-content sm-expand-content--measured'
    document.body.append(panel)
    fixtures.push(panel)
    expect(getComputedStyle(panel).overflow).toBe('hidden')
    const transition = getComputedStyle(panel).transition
    expect(transition).toContain('opacity')
    expect(transition).toContain('transform')
  })
  it('底部面板共享圆角、滚动边界和固定标题栏', () => {
    const sheet = document.createElement('div')
    sheet.className = 'v-dialog v-bottom-sheet sm-bottom-sheet'
    sheet.style.setProperty('--sm-sheet-radius', '24px')
    sheet.innerHTML = '<div class="v-bottom-sheet__content v-overlay__content"><section class="v-card sm-bottom-sheet__surface"><header class="sm-detail-panel__header">Details</header><div class="sm-detail-panel__body">Content</div></section></div>'
    document.body.append(sheet)
    fixtures.push(sheet)
    const content = sheet.querySelector('.v-overlay__content')!
    const panel = sheet.querySelector('section')!
    expect(getComputedStyle(content).width).toBe('100%')
    expect(getComputedStyle(panel).borderTopLeftRadius).toBe('24px')
    expect(getComputedStyle(panel).borderBottomLeftRadius).toBe('0px')
    expect(getComputedStyle(panel).overflow).toBe('hidden')
    expect(getComputedStyle(sheet.querySelector('header')!).flexShrink).toBe('0')
    expect(getComputedStyle(sheet.querySelector('.sm-detail-panel__body')!).overflowY).toBe('auto')
    expect(Number.parseFloat(getComputedStyle(sheet.querySelector('.sm-detail-panel__body')!).minHeight)).toBe(0)
  })
  it('两个独立详情面板继承同一个间距变量', () => {
    const first = surface()
    const second = surface()
    const host = document.createElement('div')
    host.style.setProperty('--sm-detail-padding', '24px')
    host.append(first, second)
    document.body.append(host)
    fixtures.push(host)
    for (const panel of [first, second]) {
      expect(getComputedStyle(panel.querySelector('header')!).padding).toBe('24px')
      expect(getComputedStyle(panel.querySelector('.sm-detail-panel__body')!).padding).toBe('24px')
      expect(getComputedStyle(panel.querySelector('button')!).minWidth).toBe('44px')
    }
  })

  it('面板跟随所属主题的surface/on-surface令牌', () => {
    const light = surface()
    const dark = surface()
    light.style.setProperty('--v-theme-surface', '255, 255, 255')
    light.style.setProperty('--v-theme-on-surface', '20, 20, 20')
    dark.style.setProperty('--v-theme-surface', '30, 30, 30')
    dark.style.setProperty('--v-theme-on-surface', '240, 240, 240')
    expect(getComputedStyle(light).backgroundColor).toBe('rgb(255, 255, 255)')
    expect(getComputedStyle(light).color).toBe('rgb(20, 20, 20)')
    expect(getComputedStyle(dark).backgroundColor).toBe('rgb(30, 30, 30)')
    expect(getComputedStyle(dark).color).toBe('rgb(240, 240, 240)')
  })

  it('表格和操作区仅在显式使用公共类时应用布局', () => {
    const table = document.createElement('div')
    table.className = 'v-table v-table--density-compact sm-list-table'
    table.innerHTML = '<div class="v-table__wrapper"><table><tbody><tr><td><span class="v-chip">State</span></td></tr></tbody></table></div>'
    document.body.append(table)
    fixtures.push(table)
    expect(getComputedStyle(table.querySelector('td')!).verticalAlign).toBe('middle')
    const actions = document.createElement('div')
    actions.className = 'sm-row-actions sm-row-actions--start'
    document.body.append(actions)
    fixtures.push(actions)
    expect(getComputedStyle(actions).display).toBe('flex')
    expect(getComputedStyle(actions).justifyContent).toBe('flex-start')
    const untouched = document.createElement('div')
    document.body.append(untouched)
    fixtures.push(untouched)
    expect(getComputedStyle(untouched).display).not.toBe('flex')
  })

  it('按钮不做大小写转换，长本地化文案保持原文的阅读形态', () => {
    const button = document.createElement('button')
    button.className = 'v-btn'
    button.textContent = 'Permission Approval'
    document.body.append(button)
    fixtures.push(button)
    const style = getComputedStyle(button)
    expect(style.textTransform).toBe('none')
    // happy-dom 对 normal 字距返回空串，只要不是 Vuetify 的 0.0892...em 加宽值即可
    expect(['', 'normal'].includes(style.letterSpacing)).toBe(true)
    expect(Number.parseFloat(style.textIndent || '0')).toBe(0)
  })

  it('时间选择器的 AM/PM 保留惯例的全大写写法', () => {
    const ampm = document.createElement('div')
    ampm.className = 'v-time-picker-controls__ampm'
    ampm.innerHTML = '<button class="v-btn">AM</button>'
    document.body.append(ampm)
    fixtures.push(ampm)
    expect(getComputedStyle(ampm.querySelector('button')!).textTransform).toBe('uppercase')
  })
})

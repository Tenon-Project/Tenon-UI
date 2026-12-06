import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import 'vuetify/styles'
import '@/styles/theme.scss'
import '@/styles/surfaces.scss'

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

describe('全站表格与表单样式及数据溢出防护契约', () => {
  it('表格容器、表头、长文本单元格、单元格内 Chip 与分页栏具备防溢出约束', () => {
    const host = document.createElement('div')
    host.className = 'app-main-content'
    host.innerHTML = `
      <div class="v-table v-data-table">
        <div class="v-table__wrapper">
          <table>
            <thead>
              <tr>
                <th>超长表头列名</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>https://example.invalid/${'a'.repeat(160)}</code>
                  <span class="v-chip"><span class="v-chip__content">${'tag-'.repeat(40)}</span></span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="v-data-table-footer"></div>
      </div>
    `
    document.body.append(host)
    fixtures.push(host)

    const table = host.querySelector('.v-table')!
    const wrapper = host.querySelector('.v-table__wrapper')!
    const th = host.querySelector('thead th')!
    const td = host.querySelector('tbody td')!
    const code = host.querySelector('tbody td code')!
    const chip = host.querySelector('tbody td .v-chip')!
    const chipContent = host.querySelector('tbody td .v-chip__content')!
    const footer = host.querySelector('.v-data-table-footer')!

    expect(getComputedStyle(table).maxWidth).toBe('100%')
    expect(getComputedStyle(table).minWidth).toMatch(/^0(px)?$/)
    expect(getComputedStyle(wrapper).overflowX).toBe('auto')
    expect(getComputedStyle(wrapper).maxWidth).toBe('100%')

    expect(getComputedStyle(th).whiteSpace).toBe('nowrap')
    expect(getComputedStyle(th).fontSize).toBe('12px')
    expect(getComputedStyle(td).overflowWrap).toBe('anywhere')
    expect(getComputedStyle(td).verticalAlign).toBe('middle')
    expect(getComputedStyle(code).overflowWrap).toBe('anywhere')

    expect(getComputedStyle(chip).maxWidth).toBe('100%')
    expect(getComputedStyle(chipContent).overflow).toBe('hidden')
    expect(getComputedStyle(chipContent).textOverflow).toBe('ellipsis')

    expect(getComputedStyle(footer).flexWrap).toBe('wrap')
  })

  it('表单输入控件、下拉选中文本、错误提示、开关标签与插件原生表单具备防溢出约束', () => {
    const form = document.createElement('div')
    form.innerHTML = `
      <div class="v-input">
        <div class="v-input__control">
          <div class="v-field">
            <div class="v-field__field">
              <label class="v-field-label">超长字段标题</label>
              <div class="v-field__input">
                <div class="v-select__selection">
                  <span class="v-select__selection-text">${'very-long-option-'.repeat(20)}</span>
                </div>
                <span class="v-chip"><span class="v-chip__content">${'chip-'.repeat(30)}</span></span>
              </div>
            </div>
          </div>
        </div>
        <div class="v-input__details">
          <div class="v-messages__message">${'error-'.repeat(40)}</div>
        </div>
      </div>
      <div class="v-selection-control">
        <label class="v-label">${'switch-label-'.repeat(20)}</label>
      </div>
      <div class="tenon-plugin-field">
        <label class="tenon-plugin-field-label">插件字段</label>
        <select></select>
      </div>
    `
    document.body.append(form)
    fixtures.push(form)

    const input = form.querySelector('.v-input')!
    const field = form.querySelector('.v-field')!
    const fieldInput = form.querySelector('.v-field__input')!
    const selection = form.querySelector('.v-select__selection')!
    const selectionText = form.querySelector('.v-select__selection-text')!
    const chipContent = form.querySelector('.v-field__input .v-chip__content')!
    const message = form.querySelector('.v-messages__message')!
    const switchLabel = form.querySelector('.v-selection-control .v-label')!
    const pluginSelect = form.querySelector('.tenon-plugin-field select')!

    expect(getComputedStyle(input).minWidth).toMatch(/^0(px)?$/)
    expect(getComputedStyle(input).maxWidth).toBe('100%')
    expect(getComputedStyle(field).borderRadius).toBe('8px')
    expect(getComputedStyle(fieldInput).minWidth).toMatch(/^0(px)?$/)
    expect(getComputedStyle(selection).overflow).toBe('hidden')
    expect(getComputedStyle(selectionText).textOverflow).toBe('ellipsis')
    expect(getComputedStyle(selectionText).whiteSpace).toBe('nowrap')
    expect(getComputedStyle(chipContent).textOverflow).toBe('ellipsis')
    expect(getComputedStyle(message).overflowWrap).toBe('anywhere')
    expect(getComputedStyle(switchLabel).overflowWrap).toBe('anywhere')
    expect(getComputedStyle(pluginSelect).boxSizing).toBe('border-box')
    expect(getComputedStyle(pluginSelect).maxWidth).toBe('100%')
  })

  it('Vuetify 全局 defaults 统一表单 outlined 风格与表格 hover 交互', () => {
    const vuetifyPath = resolve(process.cwd(), 'src/plugins/vuetify.ts')
    const content = readFileSync(vuetifyPath, 'utf8')

    for (const component of ['VTextField', 'VSelect', 'VAutocomplete', 'VTextarea', 'VCombobox', 'VFileInput']) {
      expect(content).toMatch(new RegExp(`${component}:\\s*\\{[\\s\\S]*?variant:\\s*'outlined'`))
    }
    for (const tableComponent of ['VTable', 'VDataTable', 'VDataTableServer']) {
      expect(content).toMatch(new RegExp(`${tableComponent}:\\s*\\{[\\s\\S]*?hover:\\s*true`))
    }
  })

  it('全仓弹窗不得使用超过 340px 的固定 min-width 导致窄屏横向溢出', () => {
    const srcRoot = resolve(process.cwd(), 'src')
    const vueFiles = collectVueFiles(srcRoot)

    for (const file of vueFiles) {
      const content = readFileSync(file, 'utf8')
      for (const match of content.matchAll(/<v-dialog\b[^>]*\bmin-width="(\d+)(?:px)?"/g)) {
        const minWidth = Number(match[1])
        expect(minWidth, `${file} 的 v-dialog min-width=${minWidth}px 会在窄屏溢出`).toBeLessThanOrEqual(340)
      }
    }
  })
})

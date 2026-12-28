import { readdirSync, readFileSync } from 'node:fs'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { expect, it } from 'vitest'
import StateIllustration from '@/components/common/StateIllustration.vue'
import { themePreference } from '@/shared/theme/preference'

it('浅色与深色插图配对，且只使用本地矢量图形', () => {
  const root = 'public/illustrations'
  const files = readdirSync(root + '/light').filter(name => name.endsWith('.svg')).sort()
  expect(files.length).toBeGreaterThan(0)
  expect(readdirSync(root + '/dark').filter(name => name.endsWith('.svg')).sort()).toEqual(files)
  for (const mode of ['light', 'dark']) {
    for (const file of files) {
      const source = readFileSync(root + '/' + mode + '/' + file, 'utf8')
      expect(source).not.toMatch(/(?:\son\w+\s*=|href\s*=|url\((?!#)|<!DOCTYPE|<\?xml)/i)
      const doc = new DOMParser().parseFromString(source, 'image/svg+xml')
      expect(doc.documentElement.localName).toBe('svg')
      for (const node of doc.querySelectorAll('*')) {
        expect(['svg', 'g', 'title', 'path', 'rect', 'circle', 'ellipse', 'defs', 'clippath']).toContain(node.localName.toLowerCase())
      }
    }
  }
})

it('切换主题后更新图片，拒绝路径和外部 URL', async () => {
  const initial = themePreference.preference.value
  const wrapper = mount(StateIllustration, { props: { name: 'no-data' } })
  try {
    for (const mode of ['light', 'dark'] as const) {
      themePreference.setPreference(mode)
      await nextTick()
      expect(wrapper.attributes('src')).toBe('/illustrations/' + mode + '/no-data.svg')
    }
    for (const name of ['../private', 'https://example.org/x', 'a%2fb', 'x?y', 'x#fragment']) {
      await wrapper.setProps({ name })
      expect(wrapper.attributes('src')).toBe('/illustrations/dark/no-data.svg')
    }
    expect(wrapper.attributes('alt')).toBe('')
  } finally {
    wrapper.unmount()
    themePreference.setPreference(initial)
  }
})

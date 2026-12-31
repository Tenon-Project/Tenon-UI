import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi, afterEach } from 'vitest'
import { createVuetify } from 'vuetify'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'
import ja from '@/i18n/locales/ja'
import zhCN from '@/i18n/locales/zh-CN'
import zhTW from '@/i18n/locales/zh-TW'
import LogViewer from '../common/logViewer/LogViewer.vue'
import LogStorageSettings from './LogStorageSettings.vue'

vi.mock('@/shared/session/user', () => ({ hasPermission: () => true }))
vi.mock('@/shared/api/logStorage', () => ({
  getLogStorageConfig: async () => ({ driver: 'django', active_migration_id: '1' }),
  getLogStorageHealth: async () => ({ pending_count: '42' }),
  getLogMigration: async () => ({ id: '1', state: 'paused', copied: '10', failed: '0' }),
}))

afterEach(() => { vi.unstubAllGlobals() })

it('切换语言时同步更新已打开的日志设置、迁移状态和查看器', async () => {
  vi.stubGlobal('visualViewport', new EventTarget())
  const messages = { 'zh-CN': zhCN, 'zh-TW': zhTW, en, ja }
  const missing = vi.fn()
  const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages, fallbackLocale: false, missing })
  const settings = mount(LogStorageSettings, { global: { plugins: [i18n, createVuetify()] } })
  const viewer = mount(LogViewer, { global: { plugins: [i18n] }, props: {
    resourceKey: 'test', finished: true, streams: [{ value: 'out', label: 'stdout' }],
    source: { page: async () => ({
      items: [], nextCursor: null, coverage: 'pending_only' as const,
      epoch: '1', asOf: '0', history: 'full' as const,
    }) },
  } })
  await settings.get('.v-list-item').trigger('click')
  for (const locale of ['zh-CN', 'en', 'ja', 'zh-TW'] as const) {
    i18n.global.locale.value = locale
    await flushPromises()
    const labels = messages[locale].businessLogs
    expect(Object.keys(labels)).toEqual(Object.keys(en.businessLogs))
    expect(document.body.textContent).toContain(labels.primary)
    expect(document.body.textContent).toContain('42')
    expect(document.body.textContent).toContain(labels.paused)
    expect(viewer.get('select').attributes('aria-label')).toBe(labels.stream)
    expect(viewer.text()).toContain(labels.partial)
  }
  expect(missing).not.toHaveBeenCalled()
  settings.unmount()
  viewer.unmount()
})

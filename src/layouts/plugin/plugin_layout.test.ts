import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

describe('plugin layout response contracts', () => {
  it('uses only the current API envelope for plugin lists', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/layouts/plugin/plugin_layout.vue'), 'utf8')

    expect(source).toContain('Array.isArray(res.data) ? res.data : []')
    expect(source).not.toContain('Array.isArray(res)) return res')
    expect(source).not.toContain('data.data')
  })

  it('wires reload and unload to the modern plugin management page', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/layouts/plugin/plugin_layout.vue'), 'utf8')

    expect(source).toContain('reloadPluginApi')
    expect(source).toContain('unloadPluginApi')
    expect(source).toContain('async function handleReload(pluginId: string)')
    expect(source).toContain('async function handleUnload(pluginId: string)')
    expect(source).toContain('@click="handleReload(selectedPlugin.id)"')
    expect(source).toContain('@click="handleUnload(selectedPlugin.id)"')
    expect(source).toContain("await finishPluginAction('reload', res, pluginId)")
    expect(source).not.toContain('@/scripts/apis/plugins')
  })

  it('exposes a generic settings form for plugins without custom config entries', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/layouts/plugin/plugin_layout.vue'), 'utf8')

    expect(source).toContain('function hasDeclaredSettings')
    expect(source).toContain('hasCustomConfigEntry(plugin) || hasDeclaredSettings(plugin)')
    expect(source).toContain('const genericConfigFields = computed')
    expect(source).toContain('v-else-if="genericConfigFields.length"')
    expect(source).toContain('async function saveGenericConfig()')
    expect(source).toContain('updatePluginConfigApi(configPluginId.value, values)')
    expect(source).not.toContain('if (!entry || !entry.entry_file) throw')
  })

  it('groups plugins by declared group with custom fallback and collapsible headers', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/layouts/plugin/plugin_layout.vue'), 'utf8')

    // 分组值域与固定顺序：custom 为兜底分组，与后端 manifest group 白名单对应
    expect(source).toContain("type PluginGroupKey = 'auth' | 'message' | 'training' | 'ops' | 'ups' | 'devtools' | 'custom'")
    expect(source).toContain(
      "const PLUGIN_GROUP_ORDER: readonly PluginGroupKey[] = ['auth', 'message', 'training', 'ops', 'ups', 'devtools', 'custom']",
    )
    // 未知或未声明分组的插件归入 custom 兜底
    expect(source).toContain("declared && PLUGIN_GROUP_ORDER.includes(declared) ? declared : 'custom'")
    // 分组头可折叠且键盘可达，组标题走 i18n
    expect(source).toContain('$t(`plugin.group.${group.key}`)')
    expect(source).toContain('@click="toggleGroup(group.key)"')
    expect(source).toContain('@keydown.enter.prevent="toggleGroup(group.key)"')
    expect(source).toContain('v-if="!groupCollapsed(group.key)"')
    expect(source).toContain(':aria-expanded="!groupCollapsed(group.key)"')
  })

  it('routes builtin plugins to data purge instead of uninstall in the danger zone', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/layouts/plugin/plugin_layout.vue'), 'utf8')

    // 内置插件判定与危险区互斥分支：内置只保留清除数据，外置保留删除插件
    expect(source).toContain('function isBuiltinPlugin(plugin: PluginInfo | null | undefined): boolean')
    expect(source).toContain('v-if="isBuiltinPlugin(selectedPlugin)"')
    expect(source).toContain(`v-else-if="selectedPlugin.status !== 'uninstalling'"`)
    expect(source).toContain('@click="handlePurgeData(selectedPlugin.id)"')
    expect(source).toContain('@click="handleDelete(selectedPlugin.id)"')
    expect(source).toContain(':disabled="purgeInProgressFor(selectedPlugin.id)"')
    // 清除载荷与后端契约一致：confirm + plugin_id + cleanup_options
    expect(source).toContain('purgePluginDataApi(plugin.id, { ...purgeCleanupOptions.value })')
    expect(source).toContain('getPluginPurgeProgressApi(pluginId)')
    // 至少勾选一项才允许提交；进度轮询随对话框关闭与组件卸载停止
    expect(source).toContain('const canSubmitPurge = computed<boolean>(() => Object.values(purgeCleanupOptions.value).some(Boolean))')
    expect(source).toContain('watch(purgeDialog')
    expect(source).toContain('stopPurgePolling()')
    expect(source).toContain("document.addEventListener('visibilitychange', handlePurgeVisibilityChange)")
    // 外置插件不得出现清除数据入口
    expect(source).toContain(`v-else-if="selectedPlugin.status !== 'uninstalling'"`)
  })
})

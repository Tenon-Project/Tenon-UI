import axios from '@/shared/api/http'
import { loadPluginVueComponent } from '@/scripts/plugins/runtimeLoader'
import { apiScreenPath } from '@/shared/api/paths'

export class ScreenPluginHook {
  static unwrapApiResponse(res) {
    return res?.data?.status !== undefined ? res.data : res
  }

  /**
   * 从 API 获取已注册的 Hook 配置
   * @returns {Promise<{panels: Object, stats: Object}>}
   */
  static async loadHooks() {
    const res = this.unwrapApiResponse(await axios.get(apiScreenPath('/hooks')))
    return res?.data || {
      panels: { hidden: [], replaced: {}, added: [] },
      stats: { hidden: [], added: [] },
    }
  }

  /**
   * 动态加载插件 Vue 组件
   * @param {string} pluginId - 插件 ID
   * @param {string} entryFile - 入口文件名（如 'GpuPanel.vue'）
   * @returns {Promise<Component>}
   */
  static async loadComponent(pluginId, entryFile) {
    const panel = typeof entryFile === 'string' ? {} : (entryFile || {})
    const normalizedEntry = typeof entryFile === 'string' ? entryFile : panel.entry_file
    if (!normalizedEntry) {
      throw new Error('大屏插件面板缺少前端入口')
    }
    return loadPluginVueComponent(pluginId, normalizedEntry, panel)
  }
}

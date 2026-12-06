import axios from '@/shared/api/http'
import { markRaw } from 'vue'
import { apiScreenPath } from "@/shared/api/paths"
import { loadPluginVueComponent } from "@/scripts/plugins/runtimeLoader"

interface ScreenPanelComponentMeta {
  entry_file?: string
  frontend_dependencies?: string[] | string
  styles?: string[] | string
  scripts?: string[] | string
  props?: Record<string, unknown>
}

export class ScreenPluginHook {
  static unwrapApiResponse(res: any) {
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
  static async loadComponent(pluginId: string, panelOrEntryFile: string | ScreenPanelComponentMeta) {
    const entryFile = typeof panelOrEntryFile === 'string' ? panelOrEntryFile : panelOrEntryFile.entry_file
    if (!entryFile) {
      throw new Error('大屏插件面板缺少前端入口')
    }
    const componentMeta = typeof panelOrEntryFile === 'string' ? {} : panelOrEntryFile
    const component = await loadPluginVueComponent(pluginId, entryFile, componentMeta)
    return markRaw(component)
  }
}

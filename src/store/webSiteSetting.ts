import {defineStore} from 'pinia'
import {getServerConfigApi} from "@/shared/api/setting";

export interface ServerConfigState {
    init: boolean
    installed: boolean | null
    webSite_name: string | null
    forceTwoFactorBind: boolean | null
    email_configured: boolean | null
}

interface WebsiteSettingState {
  serverConfig: ServerConfigState
  viewMode: {
    nodeAddMode: string
    nodeList: string
  }
}

export interface WebsiteSettingGlobal extends WebsiteSettingState {
  updateServerConfig: (force?: boolean) => Promise<ServerConfigState | null>
  updateViewMode: (page: string) => string | undefined
}

export const useWebsiteSettingStore = defineStore('WebsiteSetting', {
  state: (): WebsiteSettingState => {
    return {
      serverConfig: {
        init: false,
        installed: null,
        webSite_name: null,
        forceTwoFactorBind: null,
        email_configured: null
      },
      viewMode: {
        nodeAddMode: "Single",
        nodeList: "SimpleView"
      }
    }
  },
  actions: {
    updateViewMode(page: string) {
      switch (page) {
        case "nodeList":
          this.viewMode.nodeList = this.viewMode.nodeList === "SimpleView" ? "AdvancedView" : "SimpleView"
          return this.viewMode.nodeList
        case "nodeAddMode":
          this.viewMode.nodeAddMode = this.viewMode.nodeAddMode === "Single" ? "Multiple" : "Single"
          return this.viewMode.nodeAddMode
      }
    },
    async updateServerConfig(force = false) {
      if (!this.serverConfig) this.serverConfig = { init: false, installed: null, webSite_name: null, forceTwoFactorBind: null, email_configured: null }
      if (this.serverConfig.init && !force) return this.serverConfig;
      try {
        const response = await getServerConfigApi()
        this.serverConfig = response.data
        this.serverConfig.init = true
        return this.serverConfig
      } catch {
        this.serverConfig.init = false
        return null
      }
    }
  },
  persist: {
    paths: ['viewMode']
  }
})

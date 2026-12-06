/// <reference types="vite/client" />

import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}

declare module '*.json' {
  const value: Record<string, unknown>
  export default value
}

type TenonPermission = string | string[]

interface TenonUserGlobal {
  init: boolean
  email: string | null
  group?: unknown
  id: number | string | null
  enable2FA: boolean
  realName: string | null
  userName: string | null
  isNewUser: boolean
  permissions: string[]
  getUserInfo: () => Promise<unknown>
  login: (
    username: string,
    password: string,
    twoFactorCode?: string | null,
    captchaPayload?: Record<string, unknown> | null,
  ) => Promise<void>
  logout: () => Promise<unknown>
  login_status: () => Promise<boolean>
  check_user_permission: (permission: TenonPermission) => boolean
}

interface TenonDialogGlobal {
  init_Dialog: (component: unknown, other_data?: Record<string, unknown>) => Promise<unknown>
  confirm: (
    title: string,
    text: string,
    confirm_text?: string | null,
    close_text?: string | null,
    persistent?: boolean,
  ) => Promise<unknown>
  showInputDialog: (
    title?: string,
    label?: string,
    hint?: string,
    type?: string,
    persistent?: boolean,
    value?: string | number | null,
    max?: number | null,
    min?: number | null,
    submit?: ((value: unknown) => Promise<unknown> | unknown) | null,
  ) => Promise<unknown>
  showInput_Dialog: TenonDialogGlobal['showInputDialog']
  showVerifyTwoFactorDialog: () => Promise<string>
  showBindTwoFactorDialog: (inputLen?: number) => Promise<void>
}

interface TenonWebsiteSettingGlobal {
  serverConfig: {
    init: boolean
    installed: boolean | null
    webSite_name: string | null
    forceTwoFactorBind: boolean | null
    email_configured: boolean | null
  }
  viewMode: {
    nodeAddMode: string
    nodeList: string
  }
  updateServerConfig: (force?: boolean) => Promise<TenonWebsiteSettingGlobal['serverConfig'] | null>
  updateViewMode: (page: string) => string | undefined
}

declare global {
  interface Window {
    $user: TenonUserGlobal
  }
}

declare module '@vue/runtime-core' {
  interface ComponentCustomProperties {
    $t: (key: string, params?: Record<string, unknown> | unknown[] | string | number | null) => string
    $i18n: unknown
    $router: Router
    $route: RouteLocationNormalizedLoaded
    $user: TenonUserGlobal
    $dialog: TenonDialogGlobal
    $web_config: TenonWebsiteSettingGlobal
    $default_title: string
  }
}

export {}

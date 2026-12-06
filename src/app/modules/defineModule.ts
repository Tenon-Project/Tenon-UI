import type { RouteRecordRaw } from 'vue-router'

export interface AppModuleManifest {
  id: string
  routes: RouteRecordRaw[]
  menuItems?: AppMenuItem[]
  permissions?: string[]
  install?: () => void | Promise<void>
}

export interface AppMenuItem {
  id: string
  label: string
  icon?: string
  route?: string
  permission?: string | string[]
  order?: number
  children?: AppMenuItem[]
}

export function defineModule(manifest: AppModuleManifest): AppModuleManifest {
  return manifest
}

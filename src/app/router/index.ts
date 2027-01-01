import {createRouter, createWebHistory} from 'vue-router'
import type { RouteLocationNormalized, RouteRecordRaw } from 'vue-router'
import {useUserStore} from "@/store/userInfo";
import {useWebsiteSettingStore} from "@/store/webSiteSetting";
import pinia from "@/plugins/pinia";
import {getInstallStatusApi} from "@/shared/api/install";
import {getPluginFrontendApi} from "@/shared/api/plugins";
import type { PluginPageComponentMeta } from "@/shared/plugin-sdk/pageResolver";
import { LOCALE_CHANGED_EVENT, i18n } from "@/i18n";
import { getAllRoutes } from '@/app/modules/registry';
import { hasPermission } from '@/shared/session/user';
import { installGuards } from '@/app/router/guards';
import { allowsAnonymousAccess } from '@/app/router/guards/meta';
import {loginRedirectParts,restoreInternalRedirect} from '@/shared/utils/safeNavigation';
import { createAuthorizationRevision, createPluginPageNavigationResolver } from '@/shared/plugin-sdk/pageNavigation';
import { authenticationRevision, tokenStorage } from '@/shared/auth/tokenStorage';

const userStore = useUserStore(pinia)
const webConfigStore = useWebsiteSettingStore(pinia)
const UserInfoView = () => import("@/views/UserInfo.vue")
const AboutView = () => import("@/views/About.vue")
const ErrorView = () => import("@/views/Error.vue")
const DefaultAppBarButton = () => import("@/components/header/AppBar_Btn/default.vue")
const InstallView = () => import("@/views/Install.vue")
const ContainerImagesView = () => import("@/views/admin/ContainerImages.vue")
const PackageProxyView = () => import("@/views/admin/PackageProxy.vue")
// 生产部署可以把 Panel SPA 挂在反向代理的受控子路径下（例如 /panel/），
// 同一公共域名的根路径则可继续留给 Gitea/Git 数据面。必须使用 Vite 注入的
// BASE_URL；旧的 process.env.BASE_URL 在 Vite 的浏览器包中并不可靠。
const routerBase = import.meta.env.BASE_URL || '/'

interface InstallStatusResponse {
  installed?: boolean
  data?: { installed?: boolean }
}
function unwrapResponseData<T>(res: unknown, fallback: T[]): T[] {
  const anyRes = res as any
  if (Array.isArray(anyRes?.data)) return anyRes.data
  return fallback
}

/** 依据路由 meta（titleKey/title）重新计算 document.title，供路由守卫与插件页在 i18n 就绪后调用。 */
export function updateDocumentTitle(to: RouteLocationNormalized) {
  const {t, te} = i18n.global
  const defaultTitle = webConfigStore.serverConfig?.init && webConfigStore.serverConfig.webSite_name
    ? webConfigStore.serverConfig.webSite_name
    : 'Tenon'
  const titleKey = typeof to.meta.titleKey === 'string' ? to.meta.titleKey : ''
  const title = typeof to.meta.title === 'string' ? to.meta.title : ''
  const routeTitle = titleKey && te(titleKey) ? t(titleKey) : title
  const separator = t('app.titleSeparator')
  document.title = routeTitle ? defaultTitle + separator + routeTitle : defaultTitle
}

// Module routes are registered via the module registry.
// Only routes that don't belong to any module remain here.
const moduleRoutes = getAllRoutes()

const routes: RouteRecordRaw[] = [
  {
    path: '/install',
    name: "install",
    component: InstallView,
    meta: {
      titleKey: "routes.install",
      pass_login: true,
      pass_bind_two_factor: true,
      hide_sidebar: true,
      hide_app_bar: true,
    }
  },
  {
    path: '/userInfo',
    name: "userInfo",
    components: {
      default: UserInfoView,
      appBarBtn: DefaultAppBarButton
    },
    meta: {
      titleKey: "routes.userInfo",
      requiresAuth: true,
    }
  },
  {
    path: "/admin/container-images",
    name: "containerImages",
    components: {
      default: ContainerImagesView,
      appBarBtn: DefaultAppBarButton
    },
    meta: {
      titleKey: "routes.containerImages",
      permission: "container_image.manage",
      menu: { id: 'admin.containerImages', icon: 'mdi-docker', order: 60, section: 'system' }
    }
  },
  {
    path: "/admin/os-package-proxy",
    name: "osPackageProxy",
    components: { default: () => import("@/views/admin/OsPackageProxy.vue"), appBarBtn: DefaultAppBarButton },
    meta: { titleKey: "osRepo.title", permission: "os_package_proxy.read",
      menu: { id: 'admin.osPackageProxy', icon: 'mdi-server-network', order: 62, section: 'system' } }
  },
  {
    path: "/admin/package-proxy",
    name: "packageProxy",
    components: {
      default: PackageProxyView,
      appBarBtn: DefaultAppBarButton
    },
    meta: {
      titleKey: "routes.packageProxy",
      permission: "package_proxy.read",
      menu: { id: 'admin.packageProxy', icon: 'mdi-package-variant-closed', order: 61, section: 'system' },
      settingsEmbed: {
        order: 76,
        section: 'host',
        group: 'runtime_resources',
        titleKey: 'packageProxy.title',
        permission: 'package_proxy.read',
        component: () => import("@/components/settings/PackageProxyCacheSettings.vue"),
      }
    }
  },
  {
    path: "/about/",
    name: "about",
    components: {
      default: AboutView,
      appBarBtn: DefaultAppBarButton
    },
    meta: {
      titleKey: "routes.about",
      pass_bind_two_factor: true,
      menu: { id: 'other.about', icon: 'mdi-information-outline', order: 900, section: 'other' }
    }
  },
  ...moduleRoutes,
  {
    path: '/error/:errorCode',
    component: ErrorView,
    meta: {
      titleKey: "routes.error",
      pass_login: true,
      pass_bind_two_factor: true
    }
  },
  {
    path: '/:pathMatch(.*)*',
    component: ErrorView,
    meta: { titleKey: 'routes.error', pass_login: true, routeError: 404 },
  }
]

function showRouteError(to: RouteLocationNormalized, code: number) {
  to.meta.routeError = code
  to.meta.titleKey = 'routes.error'
  updateDocumentTitle(to)
}

export function createAppRouter() {
const router = createRouter({
  history: createWebHistory(routerBase),
  routes,
})

if (typeof window !== 'undefined') {
  window.addEventListener(LOCALE_CHANGED_EVENT, () => {
    updateDocumentTitle(router.currentRoute.value)
  })
}

// Lightweight token-presence guard (fast sync check before async login_status)
installGuards(router)

const buildLoginRedirect = (to: RouteLocationNormalized) => {
  const {redirect,hash}=loginRedirectParts(to.fullPath)
  return {name:'login',query:{redirect},hash}
}

// 缓存安装状态，避免每次导航都发请求
let installStatusChecked = false

router.beforeEach(async (to, from, next) => {
  if (allowsAnonymousAccess(to) && to.name !== 'login' && to.name !== 'install') {
    return next()
  }
  if (installStatusChecked && webConfigStore.serverConfig.installed) {
    if (to.name === 'install') return next('/')
    return next()
  }
  try {
    const res = await getInstallStatusApi()
    const installStatus = res as InstallStatusResponse
    const installed = installStatus.installed ?? installStatus.data?.installed
    if (!installed) {
      if (to.name !== 'install') {
        return next('/install')
      }
      return next()
    }
    installStatusChecked = true
    webConfigStore.serverConfig.installed = true
    if (to.name === 'install') {
      return next('/')
    }
  } catch {
    webConfigStore.serverConfig.installed = null
    if (to.name === 'install') {
      showRouteError(to, 500)
      return next()
    }
    return next()
  }
  next()
})

router.beforeEach((to, from, next) => {
  if (to.name !== 'pluginPage' && !to.meta.pluginPage) updateDocumentTitle(to)
  next();
});

router.beforeEach(async (to, from, next) => {
  if (allowsAnonymousAccess(to)) {
    return await next()
  }
  try {
    if (await userStore.login_status()) return next()
  } catch {
    if (tokenStorage.getAccess()) {
      showRouteError(to, 500)
      return next()
    }
  }
  return await next(buildLoginRedirect(to))
});

// 初始化服务端配置文件（仅首次或强制刷新时请求）
router.beforeEach(async (to, from, next) => {
  if (allowsAnonymousAccess(to)) {
    return await next()
  }
  if (to.meta.routeError) return next()
  await webConfigStore.updateServerConfig(false).catch(() => null)
  await next()
})

router.beforeEach((to, from, next) => {
  const permission = to.meta.permission as any
  if (!to.meta.routeError && permission && !hasPermission(permission, to)) showRouteError(to, 403)
  next()
});

const authorizationRevision = createAuthorizationRevision(() => JSON.stringify([userStore.init, userStore.id, [...userStore.permissions].sort(), authenticationRevision.value]))
const resolvePluginNavigation = createPluginPageNavigationResolver({
  loadComponents: async pluginIdParam => {
    const res = await getPluginFrontendApi(pluginIdParam)
    return unwrapResponseData<PluginPageComponentMeta>(res, [])
  },
  authorizationScope: () => String(authorizationRevision.value),
  canAccess: permission => hasPermission(permission),
})

router.beforeEach(async (to, from, next) => {
  if (to.meta.routeError || (to.name !== 'pluginPage' && !to.meta.pluginPage)) return next()
  const pluginIdParam = String(to.params.pluginId || '')
  if (!pluginIdParam) {
    showRouteError(to, 404)
    return next()
  }
  try {
    const targetRoute = to.path
    const isDefaultPluginPage = to.name === 'pluginPage'
    const found = await resolvePluginNavigation({
      pluginId: pluginIdParam,
      path: targetRoute,
      isDefaultPluginPage,
    }, { pluginId: String(from.params.pluginId || ''), path: from.path })
    if (!found) {
      showRouteError(to, 404)
      return next()
    }
    to.meta.pluginPageComponent = found
    // 插件声明了 menu_title_key 时交给 updateDocumentTitle 走 i18n；否则保持原回退链。
    to.meta.titleKey = typeof found.menu_title_key === 'string' ? found.menu_title_key.trim() : ''
    to.meta.title = found.menu_title || found.title || found.component_name
    updateDocumentTitle(to)
    return next()
  } catch (error) {
    const status = (error as { response?: { status?: number } } | null)?.response?.status
    showRouteError(to, status && [403, 404, 502, 504].includes(status) ? status : 500)
    return next()
  }
})

router.beforeEach((to, from, next) => {
  if (to.meta.routeError || allowsAnonymousAccess(to)) {
    return next()
  }
  if (userStore.isNewUser && to.name !== 'init_user') {
    return next("/init_user")
  }
  return next()
})

router.beforeEach(async (to, from, next) => {
  if (to.meta.routeError || allowsAnonymousAccess(to)) {
    return await next()
  }
  const forceBind = Boolean(webConfigStore.serverConfig?.forceTwoFactorBind)
  const allowedRoute = to.name === 'two_factor_required' || to.name === 'init_user'
  if (forceBind && !userStore.enable2FA && !allowedRoute) {
    const {redirect,hash}=loginRedirectParts(to.fullPath)
    return await next({
      name: 'two_factor_required',
      query: {redirect},hash,
    })
  }
  if ((!forceBind || userStore.enable2FA) && to.name === 'two_factor_required') {
    const redirect = restoreInternalRedirect(to.query.redirect,to.hash) || '/'
    return await next(redirect)
  }
  return await next()
})

return router
}

const router = createAppRouter()

export default router

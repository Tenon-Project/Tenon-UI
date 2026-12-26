<template>
  <v-app>
    <LayoutsHeader
      :show-agent-launcher="showAgentAppBarLauncher"
      @open-agent="openAgentDock"
    />
    <v-main class="app-main">
      <SystemLoadingPage
        v-if="isSystemLoading"
        :target-route-name="targetRouteName"
        :target-route-path="targetRoutePath"
      />
      <ErrorView v-else-if="route.meta.routeError" />
      <template v-else>
        <AuthLayout v-if="isAuthSurfaceRoute" />
        <router-view v-else-if="isFlushRoute" v-slot="{ Component, route: activeRoute }">
          <Transition
            name="tenon-route"
            @before-leave="lockLeavingRouteGeometry"
            @after-leave="unlockLeavingRouteGeometry"
            @leave-cancelled="unlockLeavingRouteGeometry"
          >
            <component :is="Component" :key="routeViewKey(activeRoute)" />
          </Transition>
        </router-view>
        <div
          v-else
          class="app-main-content"
        >
          <router-view v-slot="{ Component, route: activeRoute }">
            <Transition
              name="tenon-route"
              @before-leave="lockLeavingRouteGeometry"
              @after-leave="unlockLeavingRouteGeometry"
              @leave-cancelled="unlockLeavingRouteGeometry"
            >
              <component :is="Component" :key="routeViewKey(activeRoute)" />
            </Transition>
          </router-view>
        </div>
      </template>
    </v-main>
    <GuardSelfConfirmationHost />
    <PluginGlobalWidgets v-if="!isInitializationRoute && !route.meta.routeError" />
    <AgentChatDock
      v-if="agentAvailable && agentDockVisible"
      v-model:opened="agentDockOpened"
      :show-launcher="route.name !== 'agent' && !isSystemLoading"
    />
  </v-app>
</template>

<script setup lang="ts">
import {computed, onBeforeUnmount, onMounted, provide, readonly, ref, watch} from "vue";
import {useRoute, useRouter} from "vue-router";
import LayoutsHeader from "@/layouts/default/Header.vue";
import AuthLayout from "@/layouts/AuthLayout.vue";
import ErrorView from "@/views/Error.vue";
import GuardSelfConfirmationHost from "@/features/guard-cards/surfaces/GuardSelfConfirmationHost.vue";
import PluginGlobalWidgets from "@/components/plugin/PluginGlobalWidgets.vue";
import SystemLoadingPage from "@/components/common/SystemLoadingPage.vue";
import AgentChatDock from "@/views/agent/AgentChatDock.vue";
import {hasPermission} from "@/shared/session/user";
import {useAgentPreferences} from "@/views/agent/composables/useAgentPreferences";
import { MOTION_DURATION } from "@/shared/motion/tokens";
import { observePageTables } from "@/shared/layout/pageTables";
import { WORKSPACE_ROUTE_LOADING } from "@/shared/layout/workspaceRouteLoading";

let stopPageTables: (() => void) | undefined
onMounted(() => {
  const main = document.querySelector<HTMLElement>('.app-main')
  if (main) stopPageTables = observePageTables(main)
})
onBeforeUnmount(() => stopPageTables?.())

const route = useRoute()
const router = useRouter()
const isInitializationRoute = computed(() => route?.name === 'init_user')

const appReady = ref(false)
const routePending = ref(false)
const routeLoadingVisible = ref(false)
const workspaceRouteLoading = ref(false)
let workspaceRoutePending = false
let pendingRouteFullPath: string | null = null
provide(WORKSPACE_ROUTE_LOADING, readonly(workspaceRouteLoading))
let routeLoadingTimer: ReturnType<typeof setTimeout> | null = null
const targetRouteName = ref<string | null>(null)
const targetRoutePath = ref<string | null>(null)

const isFlushRoute = computed(() => route?.meta?.hide_sidebar)

function routeViewKey(activeRoute: { path: string; matched?: Array<{ path?: string }> }): string {
  // 嵌套布局壳（如集群工作区）切换子路由时复用父壳实例，避免整框卸载重挂。
  if ((activeRoute.matched?.length ?? 0) > 1 && activeRoute.matched?.[0]?.path) {
    return activeRoute.matched[0].path
  }
  return activeRoute.path
}

/**
 * 路由退场切到 position: absolute 前锁定当前渲染几何位置与宽度，
 * 避免受 padding-box 包含块变化或通用宽度规则影响，出现退场瞬间宽度闪跳。
 */
function lockLeavingRouteGeometry(el: Element) {
  if (!(el instanceof HTMLElement)) return
  const { offsetLeft, offsetTop, offsetWidth } = el
  if (offsetWidth <= 0) return
  el.style.boxSizing = 'border-box'
  el.style.left = `${offsetLeft}px`
  el.style.top = `${offsetTop}px`
  el.style.right = 'auto'
  el.style.width = `${offsetWidth}px`
  el.style.maxWidth = `${offsetWidth}px`
  el.style.margin = '0'
}

function unlockLeavingRouteGeometry(el: Element) {
  if (!(el instanceof HTMLElement)) return
  el.style.boxSizing = ''
  el.style.left = ''
  el.style.top = ''
  el.style.right = ''
  el.style.width = ''
  el.style.maxWidth = ''
  el.style.margin = ''
}
const showAppBar = computed(() => (route?.matched?.length ?? 0) > 0 && !route?.meta?.hide_app_bar)
const isSystemLoading = computed(() => !appReady.value || (routePending.value && routeLoadingVisible.value))

function clearRouteLoadingTimer() {
  if (routeLoadingTimer !== null) {
    clearTimeout(routeLoadingTimer)
    routeLoadingTimer = null
  }
}

function finishRoutePending() {
  clearRouteLoadingTimer()
  routePending.value = false
  routeLoadingVisible.value = false
  workspaceRoutePending = false
  workspaceRouteLoading.value = false
  pendingRouteFullPath = null
}
const agentDockOpened = ref(false)
// 浮动助手只对能用 Agent 的人显示；无权限时连启动按钮都不该出现。
const canUseAgent = computed(() => hasPermission('agent.use'))
// 悬浮按钮显隐来自每用户个性化偏好：确认偏好前不渲染（避免闪烁），
// 加载失败回退显示——入口不是安全边界，不应因网络问题永久消失。
const {dockVisible: agentDockVisible, load: loadAgentPreferences} = useAgentPreferences()
const AUTH_SURFACE_NAMES = new Set(['login', 'forgotPassword'])
const isAuthSurfaceRoute = computed(() => (
  Boolean(route?.meta?.auth_surface) || AUTH_SURFACE_NAMES.has(String(route?.name || ''))
))
const agentAvailable = computed(() => (
  appReady.value && route.matched.length > 0 && !isAuthSurfaceRoute.value
  && !route.meta.pass_login && !route.meta.routeError && !isInitializationRoute.value
  && route.name !== 'two_factor_required' && canUseAgent.value
))
const showAgentAppBarLauncher = computed(() => (
  agentAvailable.value
  && agentDockVisible.value
  && showAppBar.value
  && !agentDockOpened.value
  && route?.name !== 'agent'
))
function openAgentDock() {
  agentDockOpened.value = true
}
watch(agentAvailable, (allowed) => {
  if (!allowed) agentDockOpened.value = false
  if (allowed && !agentDockVisible.value) void loadAgentPreferences().catch(() => {})
}, {immediate: true})

function isAuthSurfaceTransition(
  to: { name?: unknown; meta?: Record<string, unknown> },
  from: { name?: unknown; meta?: Record<string, unknown> },
): boolean {
  const toAuth = Boolean(to?.meta?.auth_surface) || AUTH_SURFACE_NAMES.has(String(to?.name || ''))
  const fromAuth = Boolean(from?.meta?.auth_surface) || AUTH_SURFACE_NAMES.has(String(from?.name || ''))
  return toAuth && fromAuth
}

const unregisterBeforeEach = router.beforeEach((to, from) => {
  targetRouteName.value = (to?.name as string) || null
  targetRoutePath.value = to?.path || null
  clearRouteLoadingTimer()
  // 同一路由记录内的 query/hash 变化，以及登录/找回密码同属认证工作台内的切换，
  // 不应卸载整个页面并闪出全屏 SystemLoadingPage。
  const shouldTrack = to.path !== from.path && !isAuthSurfaceTransition(to, from)
  // A lazy child route must not replace the already mounted workspace shell.
  // Only this layout consumes the local loading signal.
  const sameWorkspace = to.matched?.[0]?.name === 'clusterWorkspace'
    && from.matched?.[0]?.name === 'clusterWorkspace'
    && to.matched[0].path === from.matched[0].path
  workspaceRoutePending = Boolean(shouldTrack && sameWorkspace)
  pendingRouteFullPath = to.fullPath ?? to.path
  routePending.value = shouldTrack && !workspaceRoutePending
  routeLoadingVisible.value = false
  workspaceRouteLoading.value = false
  if (shouldTrack) {
    routeLoadingTimer = setTimeout(() => {
      if (workspaceRoutePending) workspaceRouteLoading.value = true
      else if (routePending.value) routeLoadingVisible.value = true
    }, MOTION_DURATION.routeLoadingDelay)
  }
})
const unregisterAfterEach = router.afterEach(to => {
  if (!to || pendingRouteFullPath === (to.fullPath ?? to.path)) finishRoutePending()
})
const unregisterOnError = router.onError((_error, to) => {
  if (!to || pendingRouteFullPath === (to.fullPath ?? to.path)) finishRoutePending()
})

router.isReady().finally(() => {
  appReady.value = true
  finishRoutePending()
})

onBeforeUnmount(() => {
  clearRouteLoadingTimer()
  unregisterBeforeEach()
  unregisterAfterEach()
  unregisterOnError()
})
</script>

<style scoped>
@media screen and (max-width: 1279px) {
  .app-main {
    padding-left: 0;
    transition: none;
  }
}

.app-main {
  position: relative;
}

.app-main-content {
  --page-inset: 24px;
  position: relative;
  box-sizing: border-box;
  width: 100%;
  min-height: 100%;
  padding: var(--page-inset);
}

.app-main-content > :deep(.tenon-route-leave-active) {
  inset: var(--page-inset) var(--page-inset) auto;
}

@media screen and (max-width: 960px) {
  .app-main-content {
    --page-inset: 18px;
    padding-bottom: calc(var(--page-inset) + env(safe-area-inset-bottom, 0px));
  }
}

@media screen and (max-width: 600px) {
  .app-main-content {
    --page-inset: 12px;
  }
}
</style>

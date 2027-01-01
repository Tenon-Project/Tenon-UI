<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, provide } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getPluginFrontendApi } from "@/shared/api/plugins"
import {
  resolvePluginPageComponent,
  type PluginPageComponentMeta,
} from "@/shared/plugin-sdk/pageResolver"
import { extractPluginRouteParams } from '@/shared/plugin-sdk/routePathMatch'
import message from "@/scripts/utils/message"
import { showRequestError } from "@/scripts/utils/apiError"
import { loadPluginVueComponent } from "@/scripts/plugins/runtimeLoader"
import { createPluginHttpClient } from "@/scripts/plugins/pluginHttpClient"
import { updateDocumentTitle } from "@/app/router"
import { markRaw } from 'vue'
import { hasPermission, useSessionUserStore } from '@/shared/session/user'
import { authenticationRevision, externalAuthenticationRevision } from '@/shared/auth/tokenStorage'
import { createAuthorizationRevision } from '@/shared/plugin-sdk/pageNavigation'
import {
  getPendingPluginUpdate,
  resolvePendingPluginUpdate,
  createPluginLifecycleGuard,
} from '@/shared/plugin-sdk/editGuard'
import {
  onPluginRevoked,
  pluginRenderRevision,
  reconcilePluginRuntimeState,
  startPluginRuntimeSync,
} from '@/shared/plugin-sdk/runtimeSync'
import AppSkeleton from '@/components/common/AppSkeleton.vue'

const DEFAULT_PAGE_ICON = 'mdi-puzzle-outline'

interface PluginComponent extends PluginPageComponentMeta {
  component_type: string
  component_name: string
  plugin_name?: string
  route_path?: string
  entry_file?: string
  plugin_id?: string
  menu_title?: string
  title?: string
  icon?: string
  menu_icon?: string
  props?: Record<string, any>
  styles?: string[] | string
  scripts?: string[] | string
  frontend_dependencies?: string[] | string
  component?: any
  error?: string
}

function unwrapResponseData<T>(res: any, fallback: T[]): T[] {
  if (Array.isArray(res?.data)) return res.data
  return fallback
}

const route = useRoute()
const router = useRouter()
const user = useSessionUserStore()
const authorizationRevision = createAuthorizationRevision(() => JSON.stringify([user.init, user.id, [...user.permissions].sort(), authenticationRevision.value]))
const { t, te } = useI18n()

const loading = ref<boolean>(true)
const components = ref<PluginComponent[]>([])
const pluginId = ref<string | null>(null)
const loadedComponents = ref<PluginComponent[]>([])
const pendingUpdate = computed(() => (pluginId.value ? getPendingPluginUpdate(pluginId.value) : null))
const updateBannerBusy = ref(false)
const currentRenderRevision = computed(() => (pluginId.value ? (pluginRenderRevision[pluginId.value] || 0) : 0))
let stopRevokedListener: (() => void) | null = null

async function handlePendingUpdateAction(action: 'save_and_update' | 'discard_and_update' | 'cancel') {
  if (!pluginId.value || updateBannerBusy.value) return
  updateBannerBusy.value = true
  try {
    const res = await resolvePendingPluginUpdate(pluginId.value, action)
    if (!res.applied && (res.reason === 'save_failed' || res.reason === 'save_handler_missing')) {
      message.showError(null, '保存未成功，已保留当前页面与未保存输入')
    } else if (!res.applied && res.reason === 'incompatible_api_blocked') {
      message.showWarning(null, '新版接口不兼容，已阻止继续提交，请复制保留的输入快照后再切换新版')
    }
  } finally {
    updateBannerBusy.value = false
  }
}

function copyRecoverySnapshot() {
  const snapshot = pendingUpdate.value?.recoverySnapshot
  if (!snapshot || typeof navigator === 'undefined' || !navigator.clipboard) return
  void navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2)).then(() => {
    message.showSuccess(null, '已复制未保存输入快照到剪贴板')
  })
}
let editor: ReturnType<typeof createPluginLifecycleGuard> | undefined
watch([pluginId, () => route.path], ([id], _, cleanup) => {
  if (!id) return
  const guard = createPluginLifecycleGuard(id)
  editor = guard
  cleanup(() => {
    guard.dispose()
    editor = undefined
  })
}, { flush: 'sync' })

function markEdited(event: Event) {
  if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable]')) {
    editor?.reportDirty(true)
  }
}

const pluginHttpClient = createPluginHttpClient()
let loadRequestSeq = 0
let authorizationInvalidated = false
let identityRequestSeq = 0

provide('httpClient', pluginHttpClient)

const pageMeta = computed(() => loadedComponents.value[0] || components.value[0] || {})
/** 页面标题：优先使用插件声明的 menu_title_key 走 i18n，键缺失时回退 menu_title。 */
function resolveMenuTitleKey(meta: PluginComponent): string {
  const key = meta.menu_title_key
  return typeof key === 'string' ? key.trim() : ''
}

const pageTitle = computed(() => {
  const meta = pageMeta.value
  const titleKey = resolveMenuTitleKey(meta)
  if (titleKey && te(titleKey)) return t(titleKey)
  return meta.menu_title || meta.title || meta.component_name || t('routes.pluginPage')
})
const pageIcon = computed(() => pageMeta.value.menu_icon || pageMeta.value.icon || DEFAULT_PAGE_ICON)

/** 合并 manifest 静态 props 与当前动态路由参数，路由参数始终以当前 URL 为准。 */
function componentRouteProps(comp: PluginComponent): Record<string, unknown> {
  return {
    ...(comp.props || {}),
    ...extractPluginRouteParams(comp.route_path || '', route.path),
  }
}

async function loadVueComponent(currentPluginId: string, comp: PluginComponent) {
  return loadPluginVueComponent(currentPluginId, comp.entry_file!, comp)
}

function resolveRouteMetaComponent(currentPluginId: string): PluginComponent | null {
  const metaComponent = route.meta?.pluginPageComponent
  if (!metaComponent || typeof metaComponent !== 'object' || Array.isArray(metaComponent)) return null
  return resolvePluginPageComponent([metaComponent as PluginComponent], {
    pluginId: currentPluginId,
    path: route.path,
    isDefaultPluginPage: route.name === 'pluginPage',
    canAccess: permission => hasPermission(permission),
  }) as PluginComponent | null
}

async function resolveCurrentPageComponent(currentPluginId: string): Promise<PluginComponent | null> {
  const routedComponent = authorizationInvalidated ? null : resolveRouteMetaComponent(currentPluginId)
  if (routedComponent) return routedComponent

  const res = await getPluginFrontendApi(currentPluginId)
  const currentPath = route.path
  return resolvePluginPageComponent(unwrapResponseData<PluginComponent>(res, []), {
    pluginId: currentPluginId,
    path: currentPath,
    isDefaultPluginPage: route.name === 'pluginPage',
    canAccess: permission => hasPermission(permission),
  }) as PluginComponent | null
}

async function loadComponents() {
  const currentPluginId = pluginId.value
  if (!currentPluginId || !user.init) return
  const requestSeq = ++loadRequestSeq
  loading.value = true
  loadedComponents.value = []
  try {
    const selected = await resolveCurrentPageComponent(currentPluginId)
    if (requestSeq !== loadRequestSeq) return
    authorizationInvalidated = false
    components.value = selected ? [selected] : []
    for (const comp of components.value) {
      if (comp.entry_file) {
        try {
          const component = await loadVueComponent(currentPluginId, comp)
          if (requestSeq !== loadRequestSeq) return
          loadedComponents.value.push({ ...comp, component: markRaw(component) })
        } catch (e: any) {
          if (requestSeq !== loadRequestSeq) return
          console.error(t('plugin.dynamicPage.componentLoadConsole', { name: comp.component_name }), e)
          loadedComponents.value.push({ ...comp, component: undefined, error: e.message })
        }
      } else {
        loadedComponents.value.push({ ...comp, component: undefined })
      }
    }
  } catch (e) {
    if (requestSeq !== loadRequestSeq) return
    showRequestError(message, null, e, t('plugin.dynamicPage.loadFailed'))
  } finally {
    if (requestSeq === loadRequestSeq) {
      loading.value = false
      // 插件 i18n 消息在组件加载阶段才合并，首次访问需在合并后重算文档标题，
      // 否则 menu_title_key 声明的页面在浏览器标签页上会短暂显示未翻译的 menu_title。
      if (loadedComponents.value.length > 0) {
        updateDocumentTitle(route)
      }
    }
  }
}

onMounted(() => {
  startPluginRuntimeSync()
  pluginId.value = route.params.pluginId as string
  if (pluginId.value) {
    loadComponents()
    void reconcilePluginRuntimeState(false)
  }
  stopRevokedListener = onPluginRevoked((ev) => {
    const current = pluginId.value
    if (!current) return
    if (ev.pluginId && ev.pluginId !== current) return
    loadRequestSeq++
    authorizationInvalidated = true
    components.value = []
    loadedComponents.value = []
    if (ev.reason === 'plugin_disabled' || ev.reason === 'plugin_uninstalled') {
      message.showWarning(null, '当前插件已禁用或卸载，已退出受限页面')
      void router.replace('/')
      return
    }
    if (ev.reason === 'permission_revoked') {
      void user.getUserInfo().then(() => {
        void loadComponents()
      })
    }
  })
})

onUnmounted(() => {
  stopRevokedListener?.()
  stopRevokedListener = null
})

watch([() => route.params.pluginId, () => route.path], ([val]) => {
  if (val) {
    pluginId.value = val as string
    loadComponents()
    void reconcilePluginRuntimeState(false)
  }
})
watch(currentRenderRevision, (next, prev) => {
  if (next !== prev && pluginId.value && user.init) {
    authorizationInvalidated = true
    void loadComponents()
  }
})
watch(authorizationRevision, () => {
  loadRequestSeq++
  authorizationInvalidated = true
  components.value = []
  loadedComponents.value = []
  loading.value = true
  if (user.init) void loadComponents()
}, { flush: 'sync' })
watch(externalAuthenticationRevision, async () => {
  const request = ++identityRequestSeq
  const authentication = authenticationRevision.value
  user.init = false
  user.permissions = []
  user.userName = null
  try { await user.getUserInfo(() => request === identityRequestSeq && authentication === authenticationRevision.value) }
  catch (error: unknown) {
    if (request !== identityRequestSeq) return
    loading.value = false
    showRequestError(message, null, error, t('plugin.dynamicPage.loadFailed'))
  }
}, { flush: 'sync' })
</script>

<template>
  <section class="sm-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon :icon="pageIcon" size="26" />
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ pageTitle }}</h1>
        </div>
      </div>
    </header>

    <v-alert
      v-if="pendingUpdate"
      :type="pendingUpdate.incompatible ? 'error' : 'warning'"
      variant="tonal"
      class="mb-4"
      density="comfortable"
    >
      <div class="d-flex flex-wrap align-center justify-space-between ga-2">
        <div>
          <template v-if="pendingUpdate.incompatible">
            插件已发布不兼容新版本，已阻止继续提交；请先保存或复制输入快照后再切换新版。
          </template>
          <template v-else-if="pendingUpdate.awaitingSubmit">
            插件有新版本就绪，正在等待当前提交完成，不会重复发送。
          </template>
          <template v-else-if="pendingUpdate.submitStatusUnknown">
            当前提交状态尚未确认，请核对结果后再决定是否切换到新版本。
          </template>
          <template v-else>
            插件已有新版本（{{ pendingUpdate.version || pendingUpdate.buildHash.slice(0, 8) }}），当前页面存在未保存输入。
          </template>
        </div>
        <div class="d-flex align-center ga-2">
          <v-btn
            v-if="pendingUpdate.recoverySnapshot"
            size="small"
            variant="outlined"
            @click="copyRecoverySnapshot"
          >
            复制输入快照
          </v-btn>
          <v-btn
            v-if="!pendingUpdate.incompatible && !pendingUpdate.awaitingSubmit"
            size="small"
            color="primary"
            :loading="updateBannerBusy"
            @click="handlePendingUpdateAction('save_and_update')"
          >
            保存并更新
          </v-btn>
          <v-btn
            v-if="!pendingUpdate.awaitingSubmit"
            size="small"
            variant="outlined"
            :loading="updateBannerBusy"
            @click="handlePendingUpdateAction('discard_and_update')"
          >
            放弃更改并更新
          </v-btn>
          <v-btn
            size="small"
            variant="text"
            @click="handlePendingUpdateAction('cancel')"
          >
            稍后
          </v-btn>
        </div>
      </div>
    </v-alert>

    <div class="plugin-page__content" @input.capture="markEdited" @change.capture="markEdited">
      <div v-if="loading" class="py-4" role="status">
        <AppSkeleton variant="detail" />
      </div>
      <div v-else-if="loadedComponents.length === 0" class="text-center py-8">
        <v-icon size="64" color="grey-lighten-1">mdi-puzzle-outline</v-icon>
        <div class="mt-2 text-grey">{{ $t('plugin.empty.noFrontend') }}</div>
      </div>
      <div v-else class="plugin-page__stack">
        <div v-for="comp in loadedComponents" :key="comp.component_name" class="plugin-page__component">
          <div v-if="comp.error" class="text-red text-center py-4">
            {{ $t('plugin.dynamicPage.componentLoadFailed', {name: comp.component_name, error: comp.error}) }}
          </div>
          <component
            v-else-if="comp.component"
            :is="comp.component"
            :plugin-id="comp.plugin_id"
            v-bind="componentRouteProps(comp)"
          />
          <div v-else class="text-grey text-center py-4">
            {{ $t('plugin.dynamicPage.componentNoEntry', {name: comp.component_name}) }}
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.plugin-page__content {
  min-width: 0;
}

.plugin-page__stack {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}

.plugin-page__component {
  min-width: 0;
}

/* 对齐插件子页内部页头、卡片圆角与主系统控制面尺度，避免标题字号倒挂或容器双层留白 */
.plugin-page__component :deep(header h1),
.plugin-page__component :deep(h1.text-h4),
.plugin-page__component :deep(h2.text-h4) {
  font-size: 18px !important;
  font-weight: 700 !important;
  line-height: 1.35 !important;
  letter-spacing: 0 !important;
}

.plugin-page__component :deep(h1.text-h5),
.plugin-page__component :deep(h2.text-h5) {
  font-size: 16px !important;
  font-weight: 700 !important;
  line-height: 1.4 !important;
  letter-spacing: 0 !important;
}

.plugin-page__component :deep(.v-card) {
  border-radius: var(--sm-radius);
}

.plugin-page__component :deep(.v-table) {
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: var(--sm-radius);
}

.plugin-page__component :deep(.v-card .v-table) {
  border: 0;
  border-radius: 0;
}
</style>

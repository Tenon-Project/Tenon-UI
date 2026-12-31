<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { hasPermission } from '@/shared/session/user'
import { PollingClient } from '@/shared/polling'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import { safeHttpUrl } from '@/shared/utils/safeNavigation'
import {
  getRoute,
  listPolicies,
  listRoutes,
  revokeRoute,
  type GatewayPolicyItem,
  type GatewayRouteItem,
  type GatewayRouteState,
} from '@/shared/api/pluginGateway'
import GatewayPolicyDialog from './GatewayPolicyDialog.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import GuardConfirmDialog from '@/features/guard-cards/surfaces/GuardConfirmDialog.vue'
import { useGuard } from '@/views/guard/composables/useGuard'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'

const { t } = useI18n()
const router = useRouter()
const route = useRoute()
const { run, confirmOpen, confirmPreflight, completeConfirm, cancelConfirm } = useGuard()

const canView = computed(() => hasPermission('plugin.gateway.view'))
const canManage = computed(() => hasPermission('plugin.gateway.manage'))
const canRevoke = computed(() => hasPermission('plugin.gateway.revoke'))

const activeTab = ref<'routes' | 'policies'>(
  route.query.tab === 'policies' ? 'policies' : 'routes',
)

// Routes state & filters (initialized from URL query so refresh/back restores filter state)
const routeFilters = reactive({
  plugin: typeof route.query.plugin === 'string' ? route.query.plugin : '',
  node: typeof route.query.node === 'string' ? route.query.node : '',
  state: (typeof route.query.state === 'string' ? route.query.state : '') as GatewayRouteState | '',
  host: typeof route.query.host === 'string' ? route.query.host : '',
  search: typeof route.query.search === 'string' ? route.query.search : '',
  ordering: (typeof route.query.ordering === 'string' ? route.query.ordering : '-updated_at') as
    | 'updated_at'
    | '-updated_at'
    | 'expires_at'
    | '-expires_at'
    | 'service'
    | '-service',
  page: Number(route.query.page) >= 1 ? Number(route.query.page) : 1,
  pageSize: 20,
})

const routesList = ref<GatewayRouteItem[]>([])
const routesTotal = ref(0)
const headRevision = ref(0)
const routesLoading = ref(false)

// Policies state & filters
const policyFilters = reactive({
  plugin: '',
  service: '',
  enabled: '' as '' | boolean,
  page: 1,
  pageSize: 20,
})

const policiesList = ref<GatewayPolicyItem[]>([])
const policiesTotal = ref(0)
const policiesLoading = ref(false)

// Dialogs
const policyDialogOpen = ref(false)
const editingPolicy = ref<GatewayPolicyItem | null>(null)

const detailDialogOpen = ref(false)
const selectedRoute = ref<GatewayRouteItem | null>(null)

const revokeDialogOpen = ref(false)
const revokingRoute = ref<GatewayRouteItem | null>(null)
const revokeReason = ref('')
const revokeSubmitting = ref(false)
const revokeConflict = ref(false)

let routesAbort: AbortController | null = null
let policiesAbort: AbortController | null = null

const stateColorMap: Record<string, string> = {
  active: 'success',
  pending: 'info',
  failed: 'error',
  revoked: 'grey',
  expired: 'warning',
}

const routeStateOptions = computed(() => [
  { title: t('pluginGateway.filters.all'), value: '' },
  { title: t('pluginGateway.states.active'), value: 'active' },
  { title: t('pluginGateway.states.pending'), value: 'pending' },
  { title: t('pluginGateway.states.failed'), value: 'failed' },
  { title: t('pluginGateway.states.revoked'), value: 'revoked' },
  { title: t('pluginGateway.states.expired'), value: 'expired' },
])

const routeOrderingOptions = computed(() => [
  { title: t('pluginGateway.ordering.updatedDesc'), value: '-updated_at' },
  { title: t('pluginGateway.ordering.updatedAsc'), value: 'updated_at' },
  { title: t('pluginGateway.ordering.expiresAsc'), value: 'expires_at' },
  { title: t('pluginGateway.ordering.expiresDesc'), value: '-expires_at' },
  { title: t('pluginGateway.ordering.serviceAsc'), value: 'service' },
  { title: t('pluginGateway.ordering.serviceDesc'), value: '-service' },
])

const policyEnabledOptions = computed(() => [
  { title: t('pluginGateway.filters.all'), value: '' },
  { title: t('pluginGateway.filters.enabledOnly'), value: true },
  { title: t('pluginGateway.filters.disabledOnly'), value: false },
])

const routesPageCount = computed(() => Math.max(1, Math.ceil(routesTotal.value / routeFilters.pageSize)))
const policiesPageCount = computed(() => Math.max(1, Math.ceil(policiesTotal.value / policyFilters.pageSize)))

function syncUrlQuery(): void {
  const nextQuery: Record<string, string> = { tab: activeTab.value }
  if (activeTab.value === 'routes') {
    if (routeFilters.plugin.trim()) nextQuery.plugin = routeFilters.plugin.trim()
    if (routeFilters.node.trim()) nextQuery.node = routeFilters.node.trim()
    if (routeFilters.state) nextQuery.state = routeFilters.state
    if (routeFilters.host.trim()) nextQuery.host = routeFilters.host.trim()
    if (routeFilters.search.trim()) nextQuery.search = routeFilters.search.trim()
    if (routeFilters.ordering !== '-updated_at') nextQuery.ordering = routeFilters.ordering
    if (routeFilters.page > 1) nextQuery.page = String(routeFilters.page)
  }
  router.replace({ query: nextQuery }).catch(() => undefined)
}

async function fetchRoutes(externalSignal?: AbortSignal): Promise<void> {
  if (!canView.value) return
  routesAbort?.abort()
  const controller = new AbortController()
  routesAbort = controller
  if (externalSignal) {
    externalSignal.addEventListener('abort', () => controller.abort(), { once: true })
  }

  routesLoading.value = true
  try {
    const res = await listRoutes(
      {
        plugin: routeFilters.plugin,
        node: routeFilters.node,
        state: routeFilters.state,
        host: routeFilters.host,
        search: routeFilters.search,
        ordering: routeFilters.ordering,
        page: routeFilters.page,
        page_size: routeFilters.pageSize,
      },
      controller.signal,
    )
    if (controller.signal.aborted) return
    routesList.value = res.data.items || []
    routesTotal.value = res.data.total || 0
    headRevision.value = res.data.head_revision || 0
  } catch (error: unknown) {
    if (controller.signal.aborted || (error as { name?: string })?.name === 'CanceledError') return
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    if (routesAbort === controller) {
      routesLoading.value = false
    }
  }
}

async function fetchPolicies(externalSignal?: AbortSignal): Promise<void> {
  if (!canView.value) return
  policiesAbort?.abort()
  const controller = new AbortController()
  policiesAbort = controller
  if (externalSignal) {
    externalSignal.addEventListener('abort', () => controller.abort(), { once: true })
  }

  policiesLoading.value = true
  try {
    const res = await listPolicies(
      {
        plugin: policyFilters.plugin,
        service: policyFilters.service,
        enabled: policyFilters.enabled,
        page: policyFilters.page,
        page_size: policyFilters.pageSize,
      },
      controller.signal,
    )
    if (controller.signal.aborted) return
    policiesList.value = res.data.items || []
    policiesTotal.value = res.data.total || 0
  } catch (error: unknown) {
    if (controller.signal.aborted || (error as { name?: string })?.name === 'CanceledError') return
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    if (policiesAbort === controller) {
      policiesLoading.value = false
    }
  }
}

function refreshCurrentTab(): void {
  syncUrlQuery()
  if (activeTab.value === 'routes') {
    void fetchRoutes()
  } else {
    void fetchPolicies()
  }
}

function resetRouteFilters(): void {
  routeFilters.plugin = ''
  routeFilters.node = ''
  routeFilters.state = ''
  routeFilters.host = ''
  routeFilters.search = ''
  routeFilters.ordering = '-updated_at'
  routeFilters.page = 1
  refreshCurrentTab()
}

function resetPolicyFilters(): void {
  policyFilters.plugin = ''
  policyFilters.service = ''
  policyFilters.enabled = ''
  policyFilters.page = 1
  void fetchPolicies()
}

/**
 * 严格遵循规范：未发布入口（state !== 'active' 或 availability !== 'ready' 或 accessible === false）
 * 绝不渲染为可点击外部链接！
 */
function accessibleEntryHref(item: GatewayRouteItem): string | null {
  if (!item.accessible || item.state !== 'active' || item.availability !== 'ready') {
    return null
  }
  return safeHttpUrl(item.url)
}

async function openRouteDetail(item: GatewayRouteItem): Promise<void> {
  selectedRoute.value = item
  detailDialogOpen.value = true
  try {
    const fresh = await getRoute(item.id)
    if (fresh?.data && selectedRoute.value?.id === item.id) {
      selectedRoute.value = fresh.data
    }
  } catch {
    // 保留列表快照以防临时网络抖动
  }
}

function openCreatePolicy(): void {
  if (!canManage.value) return
  editingPolicy.value = null
  policyDialogOpen.value = true
}

function openEditPolicy(item: GatewayPolicyItem): void {
  if (!canManage.value) return
  editingPolicy.value = item
  policyDialogOpen.value = true
}

function onPolicySaved(): void {
  void fetchPolicies()
  void fetchRoutes()
}

function openRevokeDialog(item: GatewayRouteItem): void {
  if (!canRevoke.value) return
  revokingRoute.value = item
  revokeReason.value = ''
  revokeConflict.value = false
  revokeDialogOpen.value = true
}

async function confirmRevokeRoute(): Promise<void> {
  if (!revokingRoute.value || revokeSubmitting.value || !canRevoke.value) return
  const target = revokingRoute.value
  revokeSubmitting.value = true
  revokeConflict.value = false

  const idempotencyKey = `rev-${target.id}-v${target.version}-${Date.now()}`
  const reason = revokeReason.value.trim() || 'admin_revoked'

  try {
    const mutation = {
      expected_version: target.version,
      reason,
      idempotency_key: idempotencyKey,
    }
    const guardRes = await run({
      kind: 'plugin.gateway.route_revoke',
      payload: {
        route_id: target.id,
        expected_version: target.version,
        mutation,
      },
      reason,
      submit: (receipt) => revokeRoute(target.id, mutation, receipt.token),
      submitPending: () => revokeRoute(target.id, mutation),
    })

    if (guardRes.state === 'cancelled') return
    if (guardRes.state === 'denied') throw new Error(guardRes.message)
    if (guardRes.state === 'pending_approval') {
      message.showInfo(null, t('pluginGateway.routes.revokeDialog.pendingApproval'))
      revokeDialogOpen.value = false
      revokingRoute.value = null
      return
    }

    message.showSuccess(null, t('pluginGateway.routes.revokeDialog.success'))
    revokeDialogOpen.value = false
    revokingRoute.value = null
    void fetchRoutes()
  } catch (error: unknown) {
    const status = (error as { response?: { status?: number } })?.response?.status
    if (status === 409) {
      revokeConflict.value = true
      void fetchRoutes()
      return
    }
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    revokeSubmitting.value = false
  }
}

// 使用宿主共享 PollingClient（内置退避、abort、页面可见性节流与去重，禁止裸 setInterval）
const backgroundPoller = new PollingClient(
  async (signal) => {
    if (activeTab.value === 'routes') {
      await fetchRoutes(signal)
    } else {
      await fetchPolicies(signal)
    }
  },
  {
    interval: 10000,
    enabled: () =>
      canView.value &&
      !document.hidden &&
      !policyDialogOpen.value &&
      !revokeDialogOpen.value,
  },
)

watch(activeTab, () => {
  refreshCurrentTab()
})

onMounted(() => {
  refreshCurrentTab()
  backgroundPoller.start()
})

onBeforeUnmount(() => {
  backgroundPoller.stop()
  routesAbort?.abort()
  policiesAbort?.abort()
})
</script>

<template>
  <section class="sm-page sm-page--wide gateway-page" data-testid="plugin-gateway-page">
    <header class="sm-page__header d-flex flex-wrap align-center justify-space-between ga-3">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-transit-connection-variant</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('pluginGateway.title') }}</h1>
          <p class="text-body-2 text-medium-emphasis mb-0">
            {{ $t('pluginGateway.subtitle') }}
          </p>
        </div>
      </div>

      <div class="d-flex flex-wrap align-center ga-2">
        <v-chip
          v-if="headRevision > 0"
          size="small"
          color="primary"
          variant="tonal"
          data-testid="gateway-head-revision"
        >
          {{ $t('pluginGateway.routes.headRevision', { revision: headRevision }) }}
        </v-chip>
        <v-btn
          variant="text"
          prepend-icon="mdi-arrow-left"
          data-testid="back-to-plugins-btn"
          @click="router.push('/plugins')"
        >
          {{ $t('pluginGateway.backToPlugins') }}
        </v-btn>
        <v-btn
          v-if="canManage"
          color="primary"
          variant="elevated"
          prepend-icon="mdi-plus"
          data-testid="create-policy-btn"
          @click="openCreatePolicy"
        >
          {{ $t('pluginGateway.policies.create') }}
        </v-btn>
        <v-btn
          icon="mdi-refresh"
          variant="tonal"
          color="primary"
          :loading="routesLoading || policiesLoading"
          data-testid="gateway-refresh-btn"
          @click="refreshCurrentTab"
        />
      </div>
    </header>

    <section class="sm-panel">
      <v-tabs v-model="activeTab" color="primary" class="px-4 pt-2">
        <v-tab value="routes" data-testid="tab-routes">
          {{ $t('pluginGateway.tabs.routes') }}
        </v-tab>
        <v-tab value="policies" data-testid="tab-policies">
          {{ $t('pluginGateway.tabs.policies') }}
        </v-tab>
      </v-tabs>

      <v-divider />

      <div v-if="activeTab === 'routes'" class="pa-4">
        <div class="d-grid ga-3 mb-4 filter-grid">
          <v-text-field
            v-model="routeFilters.search"
            :label="$t('pluginGateway.filters.search')"
            prepend-inner-icon="mdi-magnify"
            variant="outlined"
            density="compact"
            hide-details
            clearable
            data-testid="route-filter-search"
            @keyup.enter="routeFilters.page = 1; refreshCurrentTab()"
            @click:clear="routeFilters.page = 1; refreshCurrentTab()"
          />
          <v-text-field
            v-model="routeFilters.plugin"
            :label="$t('pluginGateway.filters.plugin')"
            variant="outlined"
            density="compact"
            hide-details
            clearable
            data-testid="route-filter-plugin"
            @keyup.enter="routeFilters.page = 1; refreshCurrentTab()"
          />
          <v-select
            v-model="routeFilters.state"
            :items="routeStateOptions"
            item-title="title"
            item-value="value"
            :label="$t('pluginGateway.filters.state')"
            variant="outlined"
            density="compact"
            hide-details
            data-testid="route-filter-state"
            @update:model-value="routeFilters.page = 1; refreshCurrentTab()"
          />
          <v-select
            v-model="routeFilters.ordering"
            :items="routeOrderingOptions"
            item-title="title"
            item-value="value"
            :label="$t('pluginGateway.filters.ordering')"
            variant="outlined"
            density="compact"
            hide-details
            data-testid="route-filter-ordering"
            @update:model-value="routeFilters.page = 1; refreshCurrentTab()"
          />
          <div class="d-flex align-center ga-2">
            <v-btn
              variant="tonal"
              color="primary"
              data-testid="route-apply-filters-btn"
              @click="routeFilters.page = 1; refreshCurrentTab()"
            >
              {{ $t('common.actions.search') }}
            </v-btn>
            <v-btn variant="text" data-testid="route-reset-filters-btn" @click="resetRouteFilters">
              {{ $t('pluginGateway.filters.reset') }}
            </v-btn>
          </div>
        </div>

        <AppEmptyState
          v-if="!routesLoading && routesList.length === 0"
          icon="mdi-transit-connection-variant"
          :title="$t('pluginGateway.routes.emptyTitle')"
          :description="$t('pluginGateway.routes.emptyDescription')"
          data-testid="routes-empty-state"
        />

        <v-table v-else density="comfortable" class="gateway-table" data-testid="routes-table">
          <thead>
            <tr>
              <th>{{ $t('pluginGateway.routes.columns.service') }}</th>
              <th>{{ $t('pluginGateway.routes.columns.entry') }}</th>
              <th>{{ $t('pluginGateway.routes.columns.resource') }}</th>
              <th>{{ $t('pluginGateway.routes.columns.state') }}</th>
              <th>{{ $t('pluginGateway.routes.columns.expires') }}</th>
              <th class="text-right">{{ $t('pluginGateway.routes.columns.actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="rt in routesList" :key="rt.id" :data-testid="`route-row-${rt.id}`">
              <td class="max-cell">
                <div class="font-weight-medium text-truncate" :title="`${rt.owner_plugin_id} / ${rt.service}`">
                  {{ rt.owner_plugin_id }} / {{ rt.service }}
                </div>
                <div class="text-caption text-medium-emphasis">
                  {{ rt.access }} · {{ rt.endpoint.transport }}
                </div>
              </td>
              <td class="max-cell">
                <template v-if="accessibleEntryHref(rt)">
                  <a
                    :href="accessibleEntryHref(rt)!"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="text-primary text-decoration-none font-weight-medium d-inline-flex align-center ga-1 text-truncate max-w-full"
                    :title="rt.url"
                    :data-testid="`route-open-link-${rt.id}`"
                  >
                    <span class="text-truncate">{{ rt.url }}</span>
                    <v-icon size="14">mdi-open-in-new</v-icon>
                  </a>
                </template>
                <template v-else>
                  <div class="text-body-2 text-medium-emphasis text-truncate" :title="rt.url" :data-testid="`route-unpublished-url-${rt.id}`">
                    <code>{{ rt.url }}</code>
                  </div>
                  <v-chip size="x-small" color="warning" variant="tonal" class="mt-1">
                    {{ $t('pluginGateway.availability.notAccessible') }}
                  </v-chip>
                </template>
              </td>
              <td class="max-cell">
                <div class="text-body-2 text-truncate" :title="rt.resource_id">{{ rt.resource_id }}</div>
                <div class="text-caption text-medium-emphasis">
                  {{
                    $t('pluginGateway.routes.versionBadge', {
                      version: rt.version,
                      policyVersion: rt.policy_version,
                      generation: rt.endpoint.generation,
                    })
                  }}
                </div>
              </td>
              <td>
                <div class="d-flex flex-wrap align-center ga-1">
                  <v-chip :color="stateColorMap[rt.state] || 'grey'" size="small" variant="tonal">
                    {{ $t(`pluginGateway.states.${rt.state}`) }}
                  </v-chip>
                  <v-chip size="x-small" variant="outlined">
                    {{
                      $t('pluginGateway.routes.replicasBadge', {
                        applied: rt.applied_replicas,
                        required: rt.required_replicas,
                      })
                    }}
                  </v-chip>
                </div>
                <div v-if="rt.error_code" class="text-caption text-error mt-1">
                  {{ rt.error_code }}
                </div>
              </td>
              <td class="text-body-2">
                {{ rt.expires_at ? displayBrowserDateTime(rt.expires_at) : $t('pluginGateway.routes.indefinite') }}
              </td>
              <td class="text-right">
                <div class="d-inline-flex align-center ga-1">
                  <v-btn
                    size="small"
                    variant="text"
                    :data-testid="`route-detail-btn-${rt.id}`"
                    @click="openRouteDetail(rt)"
                  >
                    {{ $t('pluginGateway.routes.viewDetail') }}
                  </v-btn>
                  <v-btn
                    v-if="canRevoke && (rt.state === 'active' || rt.state === 'pending')"
                    size="small"
                    color="error"
                    variant="tonal"
                    :data-testid="`route-revoke-btn-${rt.id}`"
                    @click="openRevokeDialog(rt)"
                  >
                    {{ $t('pluginGateway.routes.revoke') }}
                  </v-btn>
                </div>
              </td>
            </tr>
          </tbody>
        </v-table>

        <div v-if="routesTotal > routeFilters.pageSize" class="d-flex justify-end mt-4">
          <v-pagination
            v-model="routeFilters.page"
            :length="routesPageCount"
            density="comfortable"
            @update:model-value="refreshCurrentTab"
          />
        </div>
      </div>

      <div v-else class="pa-4">
        <div class="d-grid ga-3 mb-4 filter-grid-policies">
          <v-text-field
            v-model="policyFilters.plugin"
            :label="$t('pluginGateway.filters.plugin')"
            variant="outlined"
            density="compact"
            hide-details
            clearable
            data-testid="policy-filter-plugin"
            @keyup.enter="policyFilters.page = 1; fetchPolicies()"
          />
          <v-text-field
            v-model="policyFilters.service"
            :label="$t('pluginGateway.filters.service')"
            variant="outlined"
            density="compact"
            hide-details
            clearable
            data-testid="policy-filter-service"
            @keyup.enter="policyFilters.page = 1; fetchPolicies()"
          />
          <v-select
            v-model="policyFilters.enabled"
            :items="policyEnabledOptions"
            item-title="title"
            item-value="value"
            :label="$t('pluginGateway.filters.enabled')"
            variant="outlined"
            density="compact"
            hide-details
            data-testid="policy-filter-enabled"
            @update:model-value="policyFilters.page = 1; fetchPolicies()"
          />
          <div class="d-flex align-center ga-2">
            <v-btn variant="tonal" color="primary" @click="policyFilters.page = 1; fetchPolicies()">
              {{ $t('common.actions.search') }}
            </v-btn>
            <v-btn variant="text" @click="resetPolicyFilters">
              {{ $t('pluginGateway.filters.reset') }}
            </v-btn>
          </div>
        </div>

        <AppEmptyState
          v-if="!policiesLoading && policiesList.length === 0"
          icon="mdi-shield-check-outline"
          :title="$t('pluginGateway.policies.emptyTitle')"
          :description="$t('pluginGateway.policies.emptyDescription')"
          data-testid="policies-empty-state"
        />

        <v-table v-else density="comfortable" class="gateway-table" data-testid="policies-table">
          <thead>
            <tr>
              <th>{{ $t('pluginGateway.policies.columns.service') }}</th>
              <th>{{ $t('pluginGateway.policies.columns.entryRules') }}</th>
              <th>{{ $t('pluginGateway.policies.columns.targetRules') }}</th>
              <th>{{ $t('pluginGateway.policies.columns.publicAccess') }}</th>
              <th>{{ $t('pluginGateway.policies.columns.outageMode') }}</th>
              <th>{{ $t('pluginGateway.policies.columns.status') }}</th>
              <th class="text-right">{{ $t('pluginGateway.policies.columns.actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="pol in policiesList" :key="pol.id" :data-testid="`policy-row-${pol.id}`">
              <td class="max-cell">
                <div class="font-weight-medium text-truncate" :title="`${pol.owner_plugin_id} / ${pol.service}`">
                  {{ pol.owner_plugin_id }} / {{ pol.service }}
                </div>
              </td>
              <td>{{ pol.entry_rules.length }}</td>
              <td>{{ pol.target_rules.length }}</td>
              <td>
                <v-chip :color="pol.allow_public ? 'warning' : 'default'" size="small" variant="tonal">
                  {{
                    pol.allow_public
                      ? $t('pluginGateway.policies.publicAllowed')
                      : $t('pluginGateway.policies.publicForbidden')
                  }}
                </v-chip>
              </td>
              <td class="text-body-2">
                {{ pol.outage_mode }}
                <span v-if="pol.outage_mode === 'grace' && pol.grace_seconds">
                  ({{ pol.grace_seconds }}s)
                </span>
              </td>
              <td>
                <v-chip :color="pol.enabled ? 'success' : 'grey'" size="small" variant="tonal">
                  v{{ pol.version }}
                </v-chip>
              </td>
              <td class="text-right">
                <v-btn
                  v-if="canManage"
                  size="small"
                  variant="tonal"
                  color="primary"
                  :data-testid="`policy-edit-btn-${pol.id}`"
                  @click="openEditPolicy(pol)"
                >
                  {{ $t('pluginGateway.policies.edit') }}
                </v-btn>
              </td>
            </tr>
          </tbody>
        </v-table>

        <div v-if="policiesTotal > policyFilters.pageSize" class="d-flex justify-end mt-4">
          <v-pagination
            v-model="policyFilters.page"
            :length="policiesPageCount"
            density="comfortable"
            @update:model-value="() => fetchPolicies()"
          />
        </div>
      </div>
    </section>

    <GatewayPolicyDialog
      v-model="policyDialogOpen"
      :policy="editingPolicy"
      @saved="onPolicySaved"
    />

    <!-- 路由详情弹窗 -->
    <v-dialog v-model="detailDialogOpen" max-width="680">
      <v-card v-if="selectedRoute" data-testid="route-detail-dialog">
        <v-card-title class="d-flex align-center justify-space-between px-5 py-3">
          <span>{{ $t('pluginGateway.routes.detailTitle') }}</span>
          <v-btn icon="mdi-close" variant="text" density="comfortable" @click="detailDialogOpen = false" />
        </v-card-title>
        <v-divider />
        <v-card-text class="px-5 py-4">
          <div class="detail-kv-grid">
            <div class="text-medium-emphasis">{{ $t('pluginGateway.routes.fields.routeId') }}</div>
            <div class="text-break"><code>{{ selectedRoute.id }}</code></div>

            <div class="text-medium-emphasis">{{ $t('pluginGateway.routes.fields.url') }}</div>
            <div class="text-break"><code>{{ selectedRoute.url }}</code></div>

            <div class="text-medium-emphasis">{{ $t('pluginGateway.routes.fields.transport') }}</div>
            <div>{{ selectedRoute.endpoint.transport }} ({{ selectedRoute.endpoint.proof_kind }})</div>

            <div v-if="selectedRoute.endpoint.node_uuid" class="text-medium-emphasis">
              {{ $t('pluginGateway.routes.fields.nodeUuid') }}
            </div>
            <div v-if="selectedRoute.endpoint.node_uuid" class="text-break">
              <code>{{ selectedRoute.endpoint.node_uuid }}</code>
            </div>

            <div class="text-medium-emphasis">{{ $t('pluginGateway.routes.fields.endpointGeneration') }}</div>
            <div>g{{ selectedRoute.endpoint.generation }}</div>

            <div class="text-medium-emphasis">{{ $t('pluginGateway.routes.fields.revision') }}</div>
            <div>#{{ selectedRoute.revision }} (v{{ selectedRoute.version }})</div>

            <div class="text-medium-emphasis">{{ $t('pluginGateway.routes.replicasBadge', { applied: selectedRoute.applied_replicas, required: selectedRoute.required_replicas }) }}</div>
            <div>
              <v-chip
                v-for="rep in selectedRoute.replicas"
                :key="rep.gateway_id"
                size="x-small"
                class="mr-1 mb-1"
                variant="tonal"
              >
                {{ rep.gateway_id }}: #{{ rep.applied_revision }}
              </v-chip>
              <span v-if="selectedRoute.replicas.length === 0">-</span>
            </div>

            <div class="text-medium-emphasis">{{ $t('pluginGateway.routes.fields.lastSyncAt') }}</div>
            <div>{{ selectedRoute.last_sync_at ? displayBrowserDateTime(selectedRoute.last_sync_at) : '-' }}</div>

            <div class="text-medium-emphasis">{{ $t('pluginGateway.routes.fields.outageMode') }}</div>
            <div>{{ selectedRoute.outage_mode }}</div>

            <div class="text-medium-emphasis">{{ $t('pluginGateway.routes.fields.remainingOutage') }}</div>
            <div>{{ selectedRoute.remaining_outage_seconds ?? '-' }}</div>

            <div class="text-medium-emphasis">{{ $t('pluginGateway.routes.fields.errorCode') }}</div>
            <div>{{ selectedRoute.error_code || '-' }}</div>
          </div>
        </v-card-text>
      </v-card>
    </v-dialog>

    <!-- 强制撤销确认弹窗 -->
    <v-dialog v-model="revokeDialogOpen" max-width="520" persistent>
      <v-card v-if="revokingRoute" data-testid="route-revoke-dialog">
        <v-card-title class="px-5 py-3">
          {{ $t('pluginGateway.routes.revokeDialog.title') }}
        </v-card-title>
        <v-divider />
        <v-card-text class="px-5 py-4">
          <v-alert type="warning" variant="tonal" class="mb-4">
            {{
              $t('pluginGateway.routes.revokeDialog.warning', {
                url: revokingRoute.url,
                version: revokingRoute.version,
              })
            }}
          </v-alert>
          <v-alert v-if="revokeConflict" type="error" variant="tonal" class="mb-4">
            {{ $t('pluginGateway.routes.revokeDialog.conflict') }}
          </v-alert>
          <v-text-field
            v-model="revokeReason"
            :label="$t('pluginGateway.routes.revokeDialog.reasonLabel')"
            :placeholder="$t('pluginGateway.routes.revokeDialog.reasonPlaceholder')"
            variant="outlined"
            density="comfortable"
            hide-details
            data-testid="route-revoke-reason-input"
          />
        </v-card-text>
        <v-divider />
        <v-card-actions class="px-5 py-3">
          <v-spacer />
          <v-btn variant="text" :disabled="revokeSubmitting" @click="revokeDialogOpen = false">
            {{ $t('common.actions.cancel') }}
          </v-btn>
          <v-btn
            color="error"
            variant="elevated"
            :loading="revokeSubmitting"
            :disabled="revokeSubmitting"
            data-testid="route-revoke-confirm-btn"
            @click="confirmRevokeRoute"
          >
            {{ $t('pluginGateway.routes.revokeDialog.confirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <GuardConfirmDialog
      v-if="confirmPreflight"
      :model-value="confirmOpen"
      :preflight="confirmPreflight"
      @update:model-value="val => { if (!val) cancelConfirm() }"
      @confirmed="completeConfirm"
      @cancelled="cancelConfirm"
    />
  </section>
</template>

<style scoped>
.filter-grid {
  display: grid;
  grid-template-columns: 1.4fr 1fr 0.9fr 1fr auto;
  align-items: center;
}

.filter-grid-policies {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr auto;
  align-items: center;
}

.max-cell {
  max-width: 260px;
}

.max-w-full {
  max-width: 100%;
}

.detail-kv-grid {
  display: grid;
  grid-template-columns: 160px minmax(0, 1fr);
  gap: 10px 16px;
  font-size: 0.9rem;
}

@media (max-width: 960px) {
  .filter-grid,
  .filter-grid-policies {
    grid-template-columns: minmax(0, 1fr);
  }

  .max-cell {
    max-width: 180px;
  }

  .detail-kv-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }
}
</style>

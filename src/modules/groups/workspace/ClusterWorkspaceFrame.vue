<script setup lang="ts">
import { computed, inject, onMounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import nodeGroupApi from '@/shared/api/node_group'
import { hasPermission } from '@/shared/session/user'
import { WORKSPACE_ROUTE_LOADING } from '@/shared/layout/workspaceRouteLoading'

import {
  CLUSTER_WORKSPACE_GROUPS,
  CLUSTER_WORKSPACE_SECTIONS,
  clusterWorkspaceSectionForRoute,
  type ClusterWorkspaceSection,
} from './operations'
import {
  CLUSTER_WORKSPACE_CONTEXT,
  type ClusterWorkspaceGroupOption,
  type ClusterWorkspaceTargetSummary,
} from './context'
import { clusterGroupIdFromQuery, clusterWorkspaceQuery } from './target'

const STORAGE_KEY = 'tenon.cluster-workspace.group-id'
const MAX_GROUP_PAGES = 100

const route = useRoute()
const router = useRouter()
const childRouteLoading = inject(WORKSPACE_ROUTE_LOADING, ref(false))
function finishChildLeave(_element: Element, done: () => void): void { done() }
const groups = ref<ClusterWorkspaceGroupOption[]>([])
const selectedGroupId = ref<number | null>(routeGroupId() ?? storedGroupId())
const loadingGroups = ref(false)
const groupsResolved = ref(false)
const groupsError = ref('')
const selectedGroupSummary = ref<ClusterWorkspaceTargetSummary>({ memberCount: 0, onlineCount: 0, loading: false, error: false })
let summaryGeneration = 0

const visibleSections = computed(() => CLUSTER_WORKSPACE_SECTIONS.filter(section => hasPermission(section.permission)))
const groupedSections = computed(() => CLUSTER_WORKSPACE_GROUPS
  .map(group => ({
    ...group,
    sections: visibleSections.value.filter(section => section.group === group.id),
  }))
  .filter(group => group.sections.length > 0))
const activeSection = computed(() => clusterWorkspaceSectionForRoute(route.name))
const selectedGroup = computed(() => groups.value.find(group => group.id === selectedGroupId.value) ?? null)
const groupSelectItems = computed(() => groups.value.map(group => ({ title: group.name, value: group.id })))
const targetStateKey = computed<string | null>(() => {
  if (loadingGroups.value || selectedGroupSummary.value.loading) return 'clusterWorkspace.syncing'
  if (groupsError.value || selectedGroupSummary.value.error) return 'clusterWorkspace.unavailable'
  return null
})

function normalizePositiveId(value: unknown): number | null {
  const text = Array.isArray(value) ? value[0] : value
  if (typeof text !== 'string' && typeof text !== 'number') return null
  const numeric = Number(text)
  return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : null
}

function routeGroupId(): number | null {
  return clusterGroupIdFromQuery(route.query)
}

function storedGroupId(): number | null {
  try {
    return normalizePositiveId(localStorage.getItem(STORAGE_KEY))
  } catch {
    return null
  }
}

function normalizeGroups(payload: unknown): ClusterWorkspaceGroupOption[] {
  const envelope = payload as { data?: unknown }
  const data = envelope?.data ?? payload
  const page = data as { list?: unknown[]; data?: { list?: unknown[] } }
  const rows = Array.isArray(data) ? data : page?.list ?? page?.data?.list ?? []

  return rows.flatMap((item): ClusterWorkspaceGroupOption[] => {
    if (!item || typeof item !== 'object') return []
    const row = item as { id?: unknown; group_id?: unknown; name?: unknown; group_name?: unknown }
    const id = normalizePositiveId(row.id ?? row.group_id)
    const name = typeof row.name === 'string'
      ? row.name.trim()
      : typeof row.group_name === 'string'
        ? row.group_name.trim()
        : ''
    return id && name ? [{ id, name }] : []
  })
}

function maxGroupPage(payload: unknown): number {
  const envelope = payload as { data?: unknown }
  const data = (envelope?.data ?? payload) as { maxPage?: unknown; data?: { maxPage?: unknown } }
  const numeric = Number(data?.maxPage ?? data?.data?.maxPage ?? 1)
  return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : 1
}

async function persistSelection(groupId: number | null, preserveRouteQuery = false): Promise<void> {
  try {
    if (groupId) localStorage.setItem(STORAGE_KEY, String(groupId))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage can be unavailable in hardened browser contexts; the URL remains authoritative.
  }

  const routeId = routeGroupId()
  if (routeId === groupId) return
  const query = preserveRouteQuery
    ? { ...route.query, ...(groupId ? { group_id: String(groupId) } : {}) }
    : clusterWorkspaceQuery(groupId)
  await router.replace({ name: route.name || 'clusterWorkspaceOverview', query })
}

async function reloadGroups(): Promise<void> {
  loadingGroups.value = true
  groupsResolved.value = false
  groupsError.value = ''
  try {
    const firstPage = await nodeGroupApi.getNodeGroupListApi({ page: 1, pageSize: 100 })
    const allGroups = normalizeGroups(firstPage)
    const pageCount = maxGroupPage(firstPage)
    if (pageCount > MAX_GROUP_PAGES) throw new Error('cluster group page count exceeds safety limit')
    // 目标选择器必须覆盖全部可见集群；按小批次加载，避免 100+ 集群时
    // 丢失 URL 恢复目标，也避免一次性制造过多并发请求。
    for (let start = 2; start <= pageCount; start += 4) {
      const pageNumbers = Array.from(
        { length: Math.min(4, pageCount - start + 1) },
        (_, index) => start + index,
      )
      const pages = await Promise.all(pageNumbers.map(page => (
        nodeGroupApi.getNodeGroupListApi({ page, pageSize: 100 })
      )))
      pages.forEach(page => allGroups.push(...normalizeGroups(page)))
    }
    groups.value = Array.from(
      new Map(allGroups.map(group => [group.id, group])).values(),
    )
    const requested = routeGroupId() ?? selectedGroupId.value
    const nextGroupId = requested && groups.value.some(group => group.id === requested)
      ? requested
      : groups.value[0]?.id ?? null
    selectedGroupId.value = nextGroupId
    await persistSelection(nextGroupId, true)
    groupsResolved.value = true
    await reloadSelectedGroupSummary(nextGroupId)
  } catch {
    groupsError.value = 'clusterWorkspace.groupLoadError'
    summaryGeneration += 1
    selectedGroupSummary.value = { memberCount: 0, onlineCount: 0, loading: false, error: true }
  } finally {
    loadingGroups.value = false
  }
}

async function reloadSelectedGroupSummary(groupId: number | null): Promise<void> {
  const generation = ++summaryGeneration
  selectedGroupSummary.value = { memberCount: 0, onlineCount: 0, loading: Boolean(groupId), error: false }
  if (!groupId) return
  try {
    const response = await nodeGroupApi.get_group_info(groupId) as { data?: { node_list?: unknown[] } }
    if (generation !== summaryGeneration) return
    const nodes = Array.isArray(response?.data?.node_list) ? response.data.node_list : []
    selectedGroupSummary.value = {
      memberCount: nodes.length,
      onlineCount: nodes.filter(node => Boolean((node as { online?: unknown })?.online)).length,
      loading: false,
      error: false,
    }
  } catch {
    if (generation === summaryGeneration) {
      selectedGroupSummary.value = { memberCount: 0, onlineCount: 0, loading: false, error: true }
    }
  }
}

async function navigate(routeName: string): Promise<void> {
  const query = clusterWorkspaceQuery(selectedGroupId.value)
  await router.push({ name: routeName, query })
}

async function selectGroup(groupId: number): Promise<void> {
  if (!groups.value.some(group => group.id === groupId)) return
  selectedGroupId.value = groupId
  await persistSelection(groupId, true)
}

function isActive(section: ClusterWorkspaceSection): boolean {
  return activeSection.value?.id === section.id
}

function navigateFromMobile(event: Event): void {
  const routeName = (event.target as HTMLSelectElement).value
  if (routeName) void navigate(routeName)
}

watch(
  () => route.query.group_id,
  (value) => {
    if (!groupsResolved.value) return
    const next = normalizePositiveId(value)
    const visibleNext = next && groups.value.some(group => group.id === next) ? next : null
    if (visibleNext !== selectedGroupId.value) selectedGroupId.value = visibleNext
  },
)

watch(selectedGroupId, value => {
  if (!groupsResolved.value) return
  void persistSelection(value)
  void reloadSelectedGroupSummary(value)
})

provide(CLUSTER_WORKSPACE_CONTEXT, {
  groups,
  selectedGroupId,
  selectedGroup,
  selectedGroupSummary,
  loadingGroups,
  reloadGroups,
  selectGroup,
  navigate,
})

onMounted(() => {
  void reloadGroups()
})
</script>

<template>
  <section class="cluster-workspace">
    <header class="cluster-workspace__pulse" :aria-label="$t('clusterWorkspace.ariaTarget')">
      <div class="cluster-workspace__identity">
        <h1>{{ selectedGroup?.name || $t('clusterWorkspace.selectTarget') }}</h1>
      </div>

      <div class="cluster-workspace__target">
        <span class="cluster-workspace__target-label">{{ $t('clusterWorkspace.switchGroup') }}</span>
        <v-select
          v-model="selectedGroupId"
          :items="groupSelectItems"
          :loading="loadingGroups"
          :disabled="loadingGroups || groups.length === 0"
          density="compact"
          hide-details
          :aria-label="$t('clusterWorkspace.ariaTarget')"
        />
      </div>

      <div class="cluster-workspace__phase" aria-live="polite">
        <span
          class="cluster-workspace__phase-dot"
          :class="{ 'cluster-workspace__phase-dot--error': groupsError || selectedGroupSummary.error }"
        />
        <span>
          <template v-if="targetStateKey">{{ $t(targetStateKey) }}</template>
          <template v-if="selectedGroup && !selectedGroupSummary.error">
            <template v-if="targetStateKey"> · </template>
            {{ $t('clusterWorkspace.members', { online: selectedGroupSummary.onlineCount, total: selectedGroupSummary.memberCount }) }}
          </template>
        </span>
        <v-btn
          v-if="selectedGroup && selectedGroupSummary.error && !groupsError"
          data-testid="summary-retry"
          variant="text"
          size="x-small"
          @click="reloadSelectedGroupSummary(selectedGroupId)"
        >
          {{ $t('clusterWorkspace.retry') }}
        </v-btn>
      </div>
    </header>

    <v-alert v-if="groupsError" type="error" variant="tonal" class="cluster-workspace__alert">
      <div class="cluster-workspace__alert-content">
        <span>{{ $t(groupsError) }}</span>
        <v-btn variant="text" size="small" @click="reloadGroups">{{ $t('clusterWorkspace.retry') }}</v-btn>
      </div>
    </v-alert>

    <div class="cluster-workspace__mobile-nav">
      <label for="cluster-workspace-section">{{ $t('clusterWorkspace.ariaNav') }}</label>
      <select
        id="cluster-workspace-section"
        :value="activeSection?.routeName || ''"
        @change="navigateFromMobile"
      >
        <option v-for="section in visibleSections" :key="section.id" :value="section.routeName">
          {{ $t(section.labelKey) }}
        </option>
      </select>
    </div>

    <div class="cluster-workspace__layout">
      <aside class="cluster-workspace__rail">
        <nav :aria-label="$t('clusterWorkspace.ariaNav')">
          <section v-for="group in groupedSections" :key="group.id" class="cluster-workspace__nav-group">
            <h2>{{ $t(group.labelKey) }}</h2>
            <v-btn
              v-for="section in group.sections"
              :key="section.id"
              class="cluster-workspace__nav-item"
              :class="{ 'cluster-workspace__nav-item--active': isActive(section) }"
              :variant="isActive(section) ? 'tonal' : 'text'"
              :aria-current="isActive(section) ? 'page' : undefined"
              @click="navigate(section.routeName)"
            >
              <v-icon :icon="section.icon" size="19" />
              <span class="cluster-workspace__nav-label">{{ $t(section.labelKey) }}</span>
            </v-btn>
          </section>
        </nav>
      </aside>

      <main class="cluster-workspace__content" :aria-busy="childRouteLoading">
        <div v-if="childRouteLoading" class="workspace-route-loading" data-test="workspace-route-loading" role="status" :aria-label="$t('app.loading.ariaLabel')">
          <v-skeleton-loader type="heading, divider, article, table-row@3" />
        </div>
        <div v-show="!childRouteLoading" class="cluster-workspace__route-view">
          <router-view v-slot="{ Component, route: activeRoute }">
            <Transition name="tenon-route" @leave="finishChildLeave">
              <component :is="Component" :key="activeRoute.path" />
            </Transition>
          </router-view>
        </div>
      </main>
    </div>
  </section>
</template>

<style scoped>
.cluster-workspace {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: min(var(--sm-page-max-width, 1600px), 100%);
  margin: 0 auto;
  min-width: 0;
}

.cluster-workspace__pulse {
  display: grid;
  grid-template-columns: minmax(220px, 1fr) minmax(240px, 360px) auto;
  align-items: center;
  gap: 18px;
  padding: 14px 16px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-left: 3px solid rgb(var(--v-theme-primary));
  border-radius: var(--sm-radius);
  background: rgb(var(--v-theme-surface));
  box-shadow: var(--sm-shadow);
}

.cluster-workspace__identity {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.cluster-workspace__identity h1 {
  margin: 0;
  overflow: hidden;
  font-size: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cluster-workspace__identity > span:last-child,
.cluster-workspace__phase,
.cluster-workspace__eyebrow,
.cluster-workspace__target-label {
  color: var(--sm-muted);
  font-size: 12px;
}

.cluster-workspace__eyebrow,
.cluster-workspace__target-label {
  font-weight: 700;
}

.cluster-workspace__target {
  display: grid;
  grid-template-columns: auto minmax(160px, 1fr);
  align-items: center;
  gap: 10px;
}

.cluster-workspace__phase {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  white-space: normal;
}

.cluster-workspace__phase-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgb(var(--v-theme-success));
  box-shadow: 0 0 0 4px rgba(var(--v-theme-success), 0.12);
}

.cluster-workspace__phase-dot--error {
  background: rgb(var(--v-theme-error));
  box-shadow: 0 0 0 4px rgba(var(--v-theme-error), 0.12);
}

.cluster-workspace__alert-content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.cluster-workspace__layout {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  align-items: start;
  gap: 16px;
  min-width: 0;
}

.cluster-workspace__mobile-nav {
  display: none;
}

.cluster-workspace__rail {
  position: sticky;
  top: calc(var(--v-layout-top, 64px) + 16px);
  overflow: auto;
  max-height: calc(100dvh - var(--v-layout-top, 64px) - 32px);
  padding: 8px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: var(--sm-radius);
  background: rgb(var(--v-theme-surface));
  box-shadow: var(--sm-shadow);
}

.cluster-workspace__nav-group + .cluster-workspace__nav-group {
  padding-top: 8px;
  margin-top: 8px;
  border-top: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
}

.cluster-workspace__nav-group h2 {
  margin: 0 8px 4px;
  color: var(--sm-muted);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.06em;
}

.cluster-workspace__nav-item {
  width: 100%;
  min-height: 40px;
  padding: 5px 8px;
  margin: 1px 0;
  justify-content: flex-start;
  text-transform: none;
}

.cluster-workspace__nav-item :deep(.v-btn__content) {
  width: 100%;
  justify-content: flex-start;
  gap: 9px;
}

.cluster-workspace__nav-label {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 700;
}

.cluster-workspace__nav-item--active {
  color: rgb(var(--v-theme-primary));
}

.cluster-workspace__content {
  min-width: 0;
}

.cluster-workspace__route-view,
.workspace-route-loading {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
}

.workspace-route-loading :deep(.v-skeleton-loader) {
  width: 100%;
}

.cluster-workspace__content :deep(.sm-page) {
  width: 100%;
  max-width: none;
  margin: 0;
  gap: 16px;
}

@media (max-width: 900px) {
  .cluster-workspace__pulse {
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .cluster-workspace__target {
    grid-template-columns: 70px minmax(0, 1fr);
  }

  .cluster-workspace__layout {
    grid-template-columns: 1fr;
  }

  .cluster-workspace__rail {
    display: none;
  }

  .cluster-workspace__mobile-nav {
    display: grid;
    gap: 6px;
    padding: 12px;
    border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
    border-radius: var(--sm-radius);
    background: rgb(var(--v-theme-surface));
  }

  .cluster-workspace__mobile-nav label {
    color: var(--sm-muted);
    font-size: 12px;
    font-weight: 700;
  }

  .cluster-workspace__mobile-nav select {
    min-height: 44px;
    padding: 0 10px;
    border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
    border-radius: 6px;
    background: rgb(var(--v-theme-surface));
    color: rgb(var(--v-theme-on-surface));
  }
}

@media (max-width: 560px) {
  .cluster-workspace__pulse {
    padding: 12px;
  }

}
</style>

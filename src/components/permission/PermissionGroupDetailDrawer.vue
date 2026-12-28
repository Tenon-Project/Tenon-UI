<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import permissionApi from '@/shared/api/permission'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import { isNodeExpired } from '@/shared/auth/permissionEditor'
import { usePermissionContextLookup } from '@/composables/usePermissionContextLookup'
import UserAvatar from '@/components/users/UserAvatar.vue'
import type {
  PermissionCatalogItem,
  PermissionGroupDetail,
  PermissionGroupSummary,
} from '@/types/permission'

const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(defineProps<{
  group: PermissionGroupSummary | null
  refreshKey?: number
  catalog: PermissionCatalogItem[]
  canManage?: boolean
  isSimpleMode?: boolean
  isOperatorSuperuser?: boolean
  operatorMaxWeight?: number | null
}>(), {
  refreshKey: 0,
  canManage: false,
  isSimpleMode: true,
  isOperatorSuperuser: true,
  operatorMaxWeight: null,
})

const emit = defineEmits<{
  edit: [group: PermissionGroupSummary]
  clone: [group: PermissionGroupSummary]
  delete: [group: PermissionGroupSummary]
}>()

const { locale, t, te } = useI18n()
const { warmContextLabels, formatContextBadge } = usePermissionContextLookup()

const loading = ref(false)
const detail = ref<PermissionGroupDetail | null>(null)
let fetchSeq = 0

const activeDetail = computed<PermissionGroupDetail | null>(() => (
  detail.value && detail.value.id === props.group?.id ? detail.value : null
))
const activeGroup = computed<PermissionGroupSummary | null>(() => activeDetail.value || props.group)
const isSuperAdmin = computed(() => activeGroup.value?.key === 'super_admin')
const canModifyGroup = computed(() => {
  if (!props.canManage || !activeGroup.value || isSuperAdmin.value) return false
  if (props.isOperatorSuperuser) return true
  if (activeGroup.value.builtin) return false
  if (props.operatorMaxWeight != null) {
    return activeGroup.value.weight < props.operatorMaxWeight
  }
  return false
})

function resolveGroupName(name?: string, nameKey?: string): string {
  if (nameKey && te(nameKey)) return t(nameKey)
  return name || '—'
}

function resolveCatalogLabel(item: PermissionCatalogItem): string {
  const loc = String(locale.value)
  if (item.source === 'plugin' && item.labelI18n) {
    return item.labelI18n[loc] || item.labelI18n['zh-CN'] || item.labelI18n.en || Object.values(item.labelI18n)[0] || item.code
  }
  if (item.labelKey && te(item.labelKey)) return t(item.labelKey)
  return item.labelKey || item.code
}

const catalogMap = computed(() => new Map(props.catalog.map((item) => [item.code, item])))

const allowedCodes = computed(() => {
  const map = activeDetail.value?.effectivePermissions || {}
  return Object.entries(map)
    .filter(([, entry]) => entry.allowed)
    .map(([code]) => code)
})

const riskBreakdown = computed(() => {
  const counts: Record<string, number> = { read: 0, write: 0, admin: 0, danger: 0 }
  for (const code of allowedCodes.value) {
    const risk = String(catalogMap.value.get(code)?.riskLevel || 'read')
    if (risk in counts) counts[risk] += 1
  }
  return counts
})

interface EffectiveModuleGroup {
  key: string
  title: string
  items: Array<{ code: string; label: string; riskLevel: string }>
}

const effectiveByModule = computed<EffectiveModuleGroup[]>(() => {
  const map = new Map<string, EffectiveModuleGroup>()
  for (const code of allowedCodes.value) {
    const catItem = catalogMap.value.get(code)
    const parts = code.split('.')
    const ns = catItem?.source === 'plugin' && parts.length >= 2 ? `plugin.${parts[1]}` : parts[0]
    let group = map.get(ns)
    if (!group) {
      const nsKey = `permission.namespace.${ns}`
      group = {
        key: ns,
        title: te(nsKey) ? t(nsKey) : ns,
        items: [],
      }
      map.set(ns, group)
    }
    group.items.push({
      code,
      label: catItem ? resolveCatalogLabel(catItem) : code,
      riskLevel: String(catItem?.riskLevel || 'read'),
    })
  }
  return Array.from(map.values()).sort((a, b) => a.title.localeCompare(b.title))
})

function riskColor(risk: string): string {
  if (risk === 'danger') return 'error'
  if (risk === 'admin') return 'warning'
  if (risk === 'write') return 'info'
  return 'success'
}

async function loadDetail(): Promise<void> {
  const targetId = props.group?.id
  if (!targetId) return
  if (detail.value && detail.value.id !== targetId) {
    detail.value = null
  }
  const seq = ++fetchSeq
  loading.value = true
  try {
    const res = await permissionApi.getGroupDetail(targetId)
    if (seq !== fetchSeq) return
    detail.value = res
    warmContextLabels([
      ...(res.parentLinks || []).map((p) => p.contexts),
      ...(res.members || []).map((m) => m.contexts),
    ])
  } catch {
    if (seq === fetchSeq) detail.value = null
  } finally {
    if (seq === fetchSeq) loading.value = false
  }
}

watch(
  () => [open.value, props.group?.id, props.refreshKey] as const,
  ([isOpen, gid]) => {
    if (isOpen && gid) {
      void loadDetail()
    } else if (!isOpen) {
      fetchSeq += 1
      detail.value = null
    }
  },
  { immediate: true },
)
</script>

<template>
  <v-navigation-drawer
    v-model="open"
    location="right"
    temporary
    width="540"
    :inert="!open"
    class="role-detail-drawer"
  >
    <div v-if="open && activeGroup" class="sm-detail-panel sm-detail-panel--scrollable">
      <header class="sm-detail-panel__header">
        <div class="sm-detail-panel__heading">
          <v-avatar :color="activeGroup.badgeColor || 'primary'" variant="tonal" size="40" aria-hidden="true">
            <v-icon icon="mdi-shield-account-outline" size="22" />
          </v-avatar>
          <div class="min-w-0">
            <h2 class="sm-detail-panel__title text-h6 font-weight-bold">
              {{ resolveGroupName(activeGroup.name, activeGroup.nameKey) }}
            </h2>
            <p v-if="activeGroup.description" class="text-caption text-medium-emphasis ma-0 mt-1">
              {{ activeGroup.description }}
            </p>
            <div class="d-flex flex-wrap ga-1 mt-2">
              <v-chip
                size="x-small"
                :color="activeGroup.disable ? 'error' : 'success'"
                variant="tonal"
              >
                {{ activeGroup.disable ? t('common.status.disabled') : t('common.status.enabled') }}
              </v-chip>
              <v-chip v-if="activeGroup.builtin" size="x-small" variant="tonal">
                {{ t('permissionManagement.builtin') }}
              </v-chip>
              <v-chip v-if="!isSimpleMode" size="x-small" color="primary" variant="tonal">
                {{ t('permissionManagement.fields.weight') }}: {{ activeGroup.weight }}
              </v-chip>
              <code v-if="!isSimpleMode" class="text-caption text-medium-emphasis align-self-center ml-1">
                {{ activeGroup.key }}
              </code>
            </div>
          </div>
        </div>
        <div class="sm-detail-panel__tools">
          <v-btn
            icon="mdi-close"
            variant="text"
            size="small"
            :aria-label="t('common.actions.close')"
            @click="open = false"
          />
        </div>
      </header>

      <v-progress-linear v-if="loading" indeterminate color="primary" />

      <div class="sm-detail-panel__body d-flex flex-column ga-5">
        <div v-if="canManage" class="d-flex flex-wrap ga-2">
          <v-btn
            size="small"
            variant="tonal"
            :color="canModifyGroup ? 'primary' : undefined"
            :prepend-icon="canModifyGroup ? 'mdi-pencil-outline' : 'mdi-eye-outline'"
            @click="emit('edit', activeGroup)"
          >
            {{ canModifyGroup ? t('common.actions.edit') : t('permissionManagement.extraActions.viewFullPermissions') }}
          </v-btn>
          <v-btn
            v-if="!isSuperAdmin"
            size="small"
            variant="outlined"
            prepend-icon="mdi-content-copy"
            @click="emit('clone', activeGroup)"
          >
            {{ t('permissionManagement.extraActions.cloneGroup') }}
          </v-btn>
          <v-btn
            v-if="canModifyGroup && !activeGroup.builtin"
            size="small"
            variant="tonal"
            color="error"
            prepend-icon="mdi-delete-outline"
            @click="emit('delete', activeGroup)"
          >
            {{ t('common.actions.delete') }}
          </v-btn>
        </div>

        <!-- Overview Metrics -->
        <div class="role-drawer__facts">
          <div>
            <span>{{ t('permissionManagement.fields.memberCount') }}</span>
            <strong>{{ activeGroup.memberCount }}</strong>
          </div>
          <div>
            <span>{{ t('permissionManagement.fields.nodeCount') }}</span>
            <strong>{{ activeGroup.nodeCount }}</strong>
          </div>
          <div>
            <span>{{ t('permissionManagement.fields.creator') }}</span>
            <strong>{{ activeGroup.creator || (activeGroup.builtin ? t('permissionManagement.builtin') : '—') }}</strong>
          </div>
          <div>
            <span>{{ t('permissionManagement.detail.updatedAt') }}</span>
            <strong>{{ displayBrowserDateTime(activeGroup.updatedAt, '—') }}</strong>
          </div>
        </div>

        <!-- Parent Inheritance -->
        <section v-if="activeDetail && activeDetail.parentLinks.length > 0">
          <h3 class="role-drawer__section-title">{{ t('permissionManagement.fields.parentGroups') }}</h3>
          <div class="d-flex flex-wrap ga-2">
            <div
              v-for="link in activeDetail.parentLinks"
              :key="`${link.parentId}-${link.id ?? ''}`"
              class="role-drawer__parent-item"
            >
              <v-chip
                size="small"
                variant="tonal"
                color="primary"
                prepend-icon="mdi-arrow-up-left"
              >
                {{ resolveGroupName(link.parentName, link.parentNameKey) }}
                <span v-if="!isSimpleMode && link.parentWeight !== undefined" class="ml-1 text-caption opacity-75">
                  (w:{{ link.parentWeight }})
                </span>
              </v-chip>
              <v-chip
                v-for="(val, key) in link.contexts"
                :key="key"
                size="x-small"
                color="secondary"
                variant="tonal"
                :title="`${key}=${val}`"
              >
                {{ formatContextBadge(String(key), String(val), t) }}
              </v-chip>
              <v-chip v-if="isNodeExpired(link.expiresAt)" size="x-small" color="warning" variant="tonal">
                {{ t('permissionManagement.mode.expiredRuleIgnored') }}
              </v-chip>
              <v-chip v-else-if="link.expiresAt" size="x-small" variant="tonal" prepend-icon="mdi-clock-outline">
                {{ displayBrowserDateTime(link.expiresAt, link.expiresAt) }}
              </v-chip>
            </div>
          </div>
        </section>

        <!-- Assigned Members -->
        <section>
          <div class="d-flex align-center justify-space-between mb-2">
            <h3 class="role-drawer__section-title mb-0">{{ t('permissionManagement.detail.members') }}</h3>
            <v-chip size="x-small" variant="tonal">{{ activeGroup.memberCount }}</v-chip>
          </div>

          <div v-if="activeDetail?.members && activeDetail.members.length > 0" class="d-flex flex-column ga-2">
            <div v-for="(member, idx) in activeDetail.members" :key="member.membershipId ?? `${member.id}-${idx}`" class="role-drawer__member-row">
              <div class="d-flex align-center ga-2 min-w-0">
                <UserAvatar :name="member.userName" :real-name="member.realName" :disabled="Boolean(member.disable)" :size="28" />
                <div class="min-w-0">
                  <div class="text-body-2 font-weight-medium text-truncate">{{ member.userName }}</div>
                  <div v-if="member.realName || member.email" class="text-caption text-medium-emphasis text-truncate">
                    {{ [member.realName, member.email].filter(Boolean).join(' · ') }}
                  </div>
                </div>
              </div>
              <div class="d-flex align-center ga-1 flex-shrink-0">
                <v-chip
                  v-for="(val, key) in member.contexts"
                  :key="key"
                  size="x-small"
                  color="secondary"
                  variant="tonal"
                  :title="`${key}=${val}`"
                >
                  {{ formatContextBadge(String(key), String(val), t) }}
                </v-chip>
                <v-chip v-if="member.disable" size="x-small" color="error" variant="tonal">
                  {{ t('common.status.disabled') }}
                </v-chip>
                <v-chip v-else-if="isNodeExpired(member.expiresAt)" size="x-small" color="warning" variant="tonal">
                  {{ t('permissionManagement.mode.expiredRuleIgnored') }}
                </v-chip>
              </div>
            </div>
            <div v-if="activeGroup.memberCount > activeDetail.members.length" class="text-caption text-medium-emphasis">
              {{ t('permissionManagement.detail.membersMore', { shown: activeDetail.members.length, total: activeGroup.memberCount }) }}
            </div>
          </div>
          <p v-else-if="!loading" class="text-caption text-medium-emphasis ma-0">
            {{ t('permissionManagement.detail.noMembers') }}
          </p>
        </section>

        <!-- Effective Permissions Summary -->
        <section v-if="activeDetail">
          <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-2">
            <h3 class="role-drawer__section-title mb-0">{{ t('permissionManagement.detail.effectiveSummary') }}</h3>
            <v-chip size="x-small" color="primary" variant="tonal">
              {{ t('permissionManagement.detail.effectiveCount', { count: allowedCodes.length }) }}
            </v-chip>
          </div>

          <div v-if="allowedCodes.length > 0" class="d-flex flex-wrap ga-1 mb-3">
            <v-chip v-if="riskBreakdown.read" size="x-small" color="success" variant="tonal">
              {{ t('permissionManagement.risk.read') }}: {{ riskBreakdown.read }}
            </v-chip>
            <v-chip v-if="riskBreakdown.write" size="x-small" color="info" variant="tonal">
              {{ t('permissionManagement.risk.write') }}: {{ riskBreakdown.write }}
            </v-chip>
            <v-chip v-if="riskBreakdown.admin" size="x-small" color="warning" variant="tonal">
              {{ t('permissionManagement.risk.admin') }}: {{ riskBreakdown.admin }}
            </v-chip>
            <v-chip v-if="riskBreakdown.danger" size="x-small" color="error" variant="tonal">
              {{ t('permissionManagement.risk.danger') }}: {{ riskBreakdown.danger }}
            </v-chip>
          </div>

          <v-expansion-panels v-if="effectiveByModule.length > 0" variant="accordion" multiple>
            <v-expansion-panel v-for="mod in effectiveByModule" :key="mod.key">
              <v-expansion-panel-title class="text-body-2">
                <div class="d-flex align-center justify-space-between w-100 pr-2">
                  <span class="font-weight-medium">{{ mod.title }}</span>
                  <v-chip size="x-small" variant="tonal" color="primary">{{ mod.items.length }}</v-chip>
                </div>
              </v-expansion-panel-title>
              <v-expansion-panel-text>
                <div class="d-flex flex-wrap ga-1">
                  <v-chip
                    v-for="perm in mod.items"
                    :key="perm.code"
                    size="x-small"
                    :color="riskColor(perm.riskLevel)"
                    variant="tonal"
                    :title="perm.code"
                  >
                    {{ perm.label }}
                  </v-chip>
                </div>
              </v-expansion-panel-text>
            </v-expansion-panel>
          </v-expansion-panels>
          <p v-else class="text-caption text-medium-emphasis ma-0">
            {{ t('permissionManagement.empty.noNodes') }}
          </p>
        </section>
      </div>
    </div>
  </v-navigation-drawer>
</template>

<style scoped>
.role-detail-drawer {
  max-width: calc(100vw - 16px);
}

.role-drawer__section-title {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 700;
  color: var(--sm-muted);
  letter-spacing: 0.02em;
}

.role-drawer__facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.role-drawer__facts > div {
  display: grid;
  min-width: 0;
  gap: 4px;
  padding: 10px 12px;
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-surface-variant), 0.48);
}

.role-drawer__facts span {
  font-size: 11px;
  color: var(--sm-muted);
}

.role-drawer__facts strong {
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.role-drawer__parent-item {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.role-drawer__member-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-surface-variant), 0.36);
}
</style>

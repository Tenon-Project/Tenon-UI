<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatBrowserDateTimeInput, parseBrowserDateTimeInput } from '@/shared/time/datetime'
import { getUserListPageApi } from '@/shared/api/users'
import permissionApi from '@/shared/api/permission'
import resourceGrantsApi, {
  type ResourceEffectType,
  type ResourceGrantItem,
  type ResourcePrincipalType,
  type ResourceRoleTemplateItem,
  type ResourceScopeCatalogItem,
  type ResourceScopeType,
} from '@/shared/api/resourceGrants'

const props = defineProps<{
  modelValue: boolean
  scopeType: ResourceScopeType
  scopeId: string
  editingGrant?: ResourceGrantItem | null
  templates: ResourceRoleTemplateItem[]
  catalog: ResourceScopeCatalogItem[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: []
}>()

interface PrincipalOption {
  id: number
  title: string
  subtitle: string
}

const i18nApi = useI18n()
const { t } = i18nApi
const hasKey = (key: string): boolean => (typeof i18nApi.te === 'function' ? i18nApi.te(key) : false)
const currentLocale = (): string => String(i18nApi.locale?.value || 'zh-CN')

const weekdayOptions = computed(() => [
  { label: t('common.weekdays.monday'), bit: 1 << 0 },
  { label: t('common.weekdays.tuesday'), bit: 1 << 1 },
  { label: t('common.weekdays.wednesday'), bit: 1 << 2 },
  { label: t('common.weekdays.thursday'), bit: 1 << 3 },
  { label: t('common.weekdays.friday'), bit: 1 << 4 },
  { label: t('common.weekdays.saturday'), bit: 1 << 5 },
  { label: t('common.weekdays.sunday'), bit: 1 << 6 },
])

const principalTypeItems = computed(() => [
  { title: t('permissionManagement.resourceGrants.principalTypes.user'), value: 'user' as const },
  { title: t('permissionManagement.resourceGrants.principalTypes.permissionGroup'), value: 'permission_group' as const },
])

const effectItems = computed(() => [
  { title: t('permissionManagement.resourceGrants.effects.allowOption'), value: 'allow' as const },
  { title: t('permissionManagement.resourceGrants.effects.denyOption'), value: 'deny' as const },
])

const principalType = ref<ResourcePrincipalType>('user')
const principalId = ref<number | string | null>(null)
const principalOptions = ref<PrincipalOption[]>([])
const principalLoading = ref(false)
const effect = ref<ResourceEffectType>('allow')
const roleTemplateKey = ref<string>('')
const permissionCodes = ref<string[]>([])
const showFineGrained = ref(false)
const scheduleEnabled = ref(false)
const weekdaysMask = ref<number>(127)
const startTime = ref<string>('09:00')
const endTime = ref<string>('18:00')
const expiresAt = ref<string>('')
const expiresAtError = ref<string>('')
const note = ref<string>('')
const saving = ref(false)
const errorMsg = ref('')

let principalFetchSeq = 0
let searchTimer: ReturnType<typeof setTimeout> | null = null

/**
 * 打开对话框时的原始过期时刻。
 *
 * 未改动过期时间控件时原样回传该值：``datetime-local`` 只到分钟且不带秒，
 * 用它反推会丢掉秒与时区信息，导致每次编辑都在静默改写过期时刻。
 */
const originalExpiresAt = ref<string | null>(null)
const expiresAtDirty = ref(false)

const isEditing = computed(() => Boolean(props.editingGrant))

const mergedPrincipalOptions = computed<PrincipalOption[]>(() => {
  const list = [...principalOptions.value]
  const currentNum = principalId.value !== null && principalId.value !== '' ? Number(principalId.value) : NaN
  if (Number.isSafeInteger(currentNum) && currentNum > 0 && !list.some((item) => item.id === currentNum)) {
    const fallbackName = props.editingGrant?.principalId === currentNum && props.editingGrant?.principalName
      ? props.editingGrant.principalName
      : `#${currentNum}`
    list.unshift({
      id: currentNum,
      title: fallbackName,
      subtitle: `#${currentNum}`,
    })
  }
  return list
})

function resolveItemLabel(item: ResourceScopeCatalogItem): string {
  const loc = currentLocale()
  if (item.isPlugin && item.labelI18n) {
    return item.labelI18n[loc] || item.labelI18n['zh-CN'] || item.labelI18n.en || Object.values(item.labelI18n)[0] || item.code
  }
  if (item.labelKey && hasKey(item.labelKey)) return t(item.labelKey)
  return item.code
}

function resolveItemDescription(item: ResourceScopeCatalogItem): string {
  const loc = currentLocale()
  if (item.isPlugin && item.descriptionI18n) {
    return (
      item.descriptionI18n[loc]
      || item.descriptionI18n['zh-CN']
      || item.descriptionI18n.en
      || Object.values(item.descriptionI18n)[0]
      || ''
    )
  }
  if (item.descriptionKey && hasKey(item.descriptionKey)) return t(item.descriptionKey)
  return ''
}

function permissionTooltipText(item: ResourceScopeCatalogItem): string {
  const desc = resolveItemDescription(item)
  return desc ? `${desc} (${item.code})` : item.code
}

const groupedCatalog = computed(() => {
  const groups: Record<string, ResourceScopeCatalogItem[]> = {}
  for (const item of props.catalog) {
    const key = item.isPlugin
      ? t('permissionManagement.resourceGrants.pluginGroup', { module: item.moduleId })
      : (item.categoryId || t('permissionManagement.resourceGrants.basicGroup'))
    if (!groups[key]) groups[key] = []
    groups[key].push(item)
  }
  return groups
})

async function fetchPrincipals(keyword = ''): Promise<void> {
  const seq = ++principalFetchSeq
  principalLoading.value = true
  try {
    if (principalType.value === 'user') {
      const res = await getUserListPageApi({ page: 1, pageSize: 30, search: keyword.trim() })
      if (seq !== principalFetchSeq) return
      const rawList = Array.isArray(res?.data?.list) ? res.data.list : []
      principalOptions.value = rawList
        .filter((u: Record<string, unknown>) => Number.isSafeInteger(Number(u.id)))
        .map((u: Record<string, unknown>) => {
          const id = Number(u.id)
          const username = String(u.userName || u.username || `#${id}`)
          const secondary = String(u.realName || u.email || `#${id}`)
          return { id, title: username, subtitle: secondary }
        })
    } else {
      const res = await permissionApi.listGroups(keyword.trim(), 1, 50)
      if (seq !== principalFetchSeq) return
      principalOptions.value = (res?.list || [])
        .filter((g) => Number.isSafeInteger(Number(g.id)))
        .map((g) => ({
          id: Number(g.id),
          title: g.name || g.key || `#${g.id}`,
          subtitle: g.key ? `${g.key} (#${g.id})` : `#${g.id}`,
        }))
    }
  } catch {
    if (seq === principalFetchSeq) principalOptions.value = []
  } finally {
    if (seq === principalFetchSeq) principalLoading.value = false
  }
}

function onPrincipalSearch(value: string | null): void {
  if (isEditing.value || !props.modelValue) return
  if (searchTimer) clearTimeout(searchTimer)
  const keyword = typeof value === 'string' ? value : ''
  searchTimer = setTimeout(() => {
    void fetchPrincipals(keyword)
  }, 250)
}

onUnmounted(() => {
  if (searchTimer) clearTimeout(searchTimer)
})

/**
 * 标记过期时间控件被用户改动，并清空上一次的字段级错误。
 *
 * @param value 控件当前值
 */
function onExpiresAtInput(value: string | null): void {
  expiresAt.value = value ?? ''
  expiresAtDirty.value = true
  expiresAtError.value = ''
}

interface ResolvedExpiresAt {
  ok: boolean
  value: string | null
}

/**
 * 计算提交给 API 的过期时刻。
 *
 * @returns ``ok`` 为 false 时表示字段校验失败，调用方应中止提交
 */
function resolveExpiresAt(): ResolvedExpiresAt {
  if (!expiresAtDirty.value) {
    return { ok: true, value: originalExpiresAt.value }
  }
  if (!expiresAt.value.trim()) {
    expiresAtError.value = ''
    return { ok: true, value: null }
  }
  const parsed = parseBrowserDateTimeInput(expiresAt.value)
  if (!parsed.ok) {
    // 夏令时跳过的时段不能当成"清空过期时间"，否则授权会变成永久有效。
    expiresAtError.value = parsed.reason === 'nonexistent'
      ? t('permissionManagement.resourceGrants.expiresNonexistent')
      : t('permissionManagement.resourceGrants.expiresInvalid')
    return { ok: false, value: null }
  }
  expiresAtError.value = parsed.ambiguous
    ? t('permissionManagement.resourceGrants.expiresAmbiguous')
    : ''
  return { ok: true, value: parsed.instant.toISOString() }
}

watch(
  () => [props.modelValue, props.editingGrant] as const,
  ([open, grant]) => {
    if (!open) return
    errorMsg.value = ''
    expiresAtError.value = ''
    expiresAtDirty.value = false
    if (grant) {
      principalType.value = grant.principalType
      principalId.value = grant.principalId
      effect.value = grant.effect
      roleTemplateKey.value = grant.roleTemplateKey || ''
      permissionCodes.value = [...(grant.permissionCodes || [])]
      showFineGrained.value = permissionCodes.value.length > 0
      scheduleEnabled.value = grant.scheduleEnabled
      weekdaysMask.value = grant.weekdays ?? 127
      startTime.value = grant.startTime || '09:00'
      endTime.value = grant.endTime || '18:00'
      originalExpiresAt.value = grant.expiresAt ?? null
      expiresAt.value = formatBrowserDateTimeInput(grant.expiresAt)
      note.value = grant.note || ''
    } else {
      principalType.value = 'user'
      principalId.value = null
      effect.value = 'allow'
      roleTemplateKey.value = props.templates[0]?.key || ''
      permissionCodes.value = []
      showFineGrained.value = false
      scheduleEnabled.value = false
      weekdaysMask.value = 127
      startTime.value = '09:00'
      endTime.value = '18:00'
      originalExpiresAt.value = null
      expiresAt.value = ''
      note.value = ''
      void fetchPrincipals('')
    }
  },
  { immediate: true },
)

watch(principalType, () => {
  if (!props.modelValue || isEditing.value) return
  principalId.value = null
  principalOptions.value = []
  void fetchPrincipals('')
})

function toggleWeekday(bit: number): void {
  weekdaysMask.value = (weekdaysMask.value & bit) ? (weekdaysMask.value & ~bit) : (weekdaysMask.value | bit)
}

function togglePermCode(code: string): void {
  const idx = permissionCodes.value.indexOf(code)
  if (idx >= 0) permissionCodes.value.splice(idx, 1)
  else permissionCodes.value.push(code)
}

async function submit(): Promise<void> {
  errorMsg.value = ''
  const parsedPid = Number(principalId.value)
  if (!isEditing.value && (!Number.isSafeInteger(parsedPid) || parsedPid <= 0)) {
    errorMsg.value = t('permissionManagement.resourceGrants.invalidPrincipal')
    return
  }
  if (!roleTemplateKey.value && permissionCodes.value.length === 0) {
    errorMsg.value = t('permissionManagement.resourceGrants.roleOrPermRequired')
    return
  }
  const resolvedExpires = resolveExpiresAt()
  if (!resolvedExpires.ok) {
    return
  }
  const isoExpires = resolvedExpires.value
  saving.value = true
  try {
    if (isEditing.value && props.editingGrant) {
      await resourceGrantsApi.updateGrant(props.editingGrant.id, {
        effect: effect.value,
        roleTemplateKey: roleTemplateKey.value || null,
        permissionCodes: permissionCodes.value,
        scheduleEnabled: scheduleEnabled.value,
        weekdays: weekdaysMask.value,
        startTime: scheduleEnabled.value ? startTime.value : null,
        endTime: scheduleEnabled.value ? endTime.value : null,
        expiresAt: isoExpires,
        note: note.value,
      })
    } else {
      await resourceGrantsApi.createGrant({
        principalType: principalType.value,
        principalId: parsedPid,
        scopeType: props.scopeType,
        scopeId: props.scopeId,
        effect: effect.value,
        roleTemplateKey: roleTemplateKey.value,
        permissionCodes: permissionCodes.value,
        scheduleEnabled: scheduleEnabled.value,
        weekdays: weekdaysMask.value,
        startTime: scheduleEnabled.value ? startTime.value : null,
        endTime: scheduleEnabled.value ? endTime.value : null,
        expiresAt: isoExpires,
        note: note.value,
      })
    }
    emit('saved')
    emit('update:modelValue', false)
  } catch (err: unknown) {
    errorMsg.value = err instanceof Error ? err.message : t('permissionManagement.resourceGrants.saveFailed')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="680" @update:model-value="emit('update:modelValue', $event)">
    <v-card>
      <v-card-title class="d-flex align-center justify-space-between">
        <span>
          {{ isEditing
            ? t('permissionManagement.resourceGrants.editorTitleEdit')
            : t('permissionManagement.resourceGrants.editorTitleCreate') }}
        </span>
        <v-btn
          icon="mdi-close"
          variant="text"
          size="small"
          :aria-label="t('common.actions.close')"
          @click="emit('update:modelValue', false)"
        />
      </v-card-title>
      <v-divider />
      <v-card-text class="d-flex flex-column ga-4">
        <v-alert v-if="errorMsg" type="error" variant="tonal" density="compact">{{ errorMsg }}</v-alert>

        <div class="d-flex ga-3">
          <v-select
            v-model="principalType"
            :disabled="isEditing"
            :items="principalTypeItems"
            :label="t('permissionManagement.resourceGrants.principalTypeLabel')"
            density="compact"
            variant="outlined"
            style="max-width: 160px"
          />
          <v-autocomplete
            v-model="principalId"
            :disabled="isEditing"
            :items="mergedPrincipalOptions"
            :loading="principalLoading"
            item-title="title"
            item-value="id"
            :label="principalType === 'user'
              ? t('permissionManagement.resourceGrants.selectUser')
              : t('permissionManagement.resourceGrants.selectGroup')"
            :placeholder="t('permissionManagement.resourceGrants.searchPrincipalPlaceholder')"
            :no-data-text="t('common.feedback.noData')"
            density="compact"
            variant="outlined"
            clearable
            data-test="grant-principal-autocomplete"
            @update:search="onPrincipalSearch"
          >
            <template #item="{ props: itemProps, item }">
              <v-list-item v-bind="itemProps" :subtitle="item.raw?.subtitle" />
            </template>
          </v-autocomplete>
          <v-select
            v-model="effect"
            :items="effectItems"
            :label="t('permissionManagement.resourceGrants.columns.effect')"
            density="compact"
            variant="outlined"
            style="max-width: 180px"
          />
        </div>

        <v-select
          v-model="roleTemplateKey"
          :items="templates"
          item-title="name"
          item-value="key"
          :label="t('permissionManagement.resourceGrants.roleTemplateLabel')"
          clearable
          density="compact"
          variant="outlined"
        />

        <div>
          <v-btn variant="text" size="small" prepend-icon="mdi-tune" @click="showFineGrained = !showFineGrained">
            {{ showFineGrained
              ? t('permissionManagement.resourceGrants.collapseFineGrained')
              : t('permissionManagement.resourceGrants.expandFineGrained') }}
          </v-btn>
          <div v-if="showFineGrained" class="mt-2 pa-3 rounded border" style="max-height: 240px; overflow-y: auto">
            <div v-for="(items, groupName) in groupedCatalog" :key="groupName" class="mb-3">
              <div class="text-caption font-weight-bold mb-1">{{ groupName }}</div>
              <div class="d-flex flex-wrap ga-1">
                <v-tooltip
                  v-for="item in items"
                  :key="item.code"
                  :text="permissionTooltipText(item)"
                  location="top"
                >
                  <template #activator="{ props: tipProps }">
                    <v-chip
                      v-bind="tipProps"
                      size="small"
                      :title="permissionTooltipText(item)"
                      :color="permissionCodes.includes(item.code) ? (item.riskLevel === 'danger' ? 'error' : 'primary') : undefined"
                      :variant="permissionCodes.includes(item.code) ? 'flat' : 'outlined'"
                      @click="togglePermCode(item.code)"
                    >
                      {{ resolveItemLabel(item) }}
                    </v-chip>
                  </template>
                </v-tooltip>
              </div>
            </div>
          </div>
        </div>

        <v-expansion-panels variant="accordion">
          <v-expansion-panel :title="t('permissionManagement.resourceGrants.advancedConstraintsTitle')">
            <v-expansion-panel-text class="d-flex flex-column ga-3">
              <v-switch
                v-model="scheduleEnabled"
                :label="t('permissionManagement.resourceGrants.scheduleEnabledLabel')"
                density="compact"
                hide-details
              />
              <div v-if="scheduleEnabled" class="d-flex flex-column ga-2">
                <div class="d-flex flex-wrap ga-1">
                  <v-chip
                    v-for="w in weekdayOptions"
                    :key="w.bit"
                    size="small"
                    :color="(weekdaysMask & w.bit) ? 'primary' : undefined"
                    :variant="(weekdaysMask & w.bit) ? 'flat' : 'outlined'"
                    @click="toggleWeekday(w.bit)"
                  >
                    {{ w.label }}
                  </v-chip>
                </div>
                <div class="d-flex ga-3">
                  <v-text-field v-model="startTime" :label="t('common.form.startTime')" type="time" density="compact" variant="outlined" />
                  <v-text-field v-model="endTime" :label="t('common.form.endTime')" type="time" density="compact" variant="outlined" />
                </div>
              </div>
              <v-text-field
                :model-value="expiresAt"
                :label="t('permissionManagement.resourceGrants.expiresAtLabel')"
                type="datetime-local"
                density="compact"
                variant="outlined"
                :error-messages="expiresAtError"
                @update:model-value="onExpiresAtInput"
              />
              <v-text-field
                v-model="note"
                :label="t('permissionManagement.resourceGrants.noteLabel')"
                density="compact"
                variant="outlined"
              />
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>
      </v-card-text>
      <v-divider />
      <v-card-actions class="justify-end">
        <v-btn variant="text" @click="emit('update:modelValue', false)">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" :loading="saving" @click="submit">{{ t('common.actions.save') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatBrowserDateTimeInput, parseBrowserDateTimeInput } from '@/shared/time/datetime'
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

const WEEKDAY_OPTIONS = [
  { label: '周一', bit: 1 << 0 },
  { label: '周二', bit: 1 << 1 },
  { label: '周三', bit: 1 << 2 },
  { label: '周四', bit: 1 << 3 },
  { label: '周五', bit: 1 << 4 },
  { label: '周六', bit: 1 << 5 },
  { label: '周日', bit: 1 << 6 },
]

const principalType = ref<ResourcePrincipalType>('user')
const principalId = ref<string>('')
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

const { t } = useI18n()

/**
 * 打开对话框时的原始过期时刻。
 *
 * 未改动过期时间控件时原样回传该值：``datetime-local`` 只到分钟且不带秒，
 * 用它反推会丢掉秒与时区信息，导致每次编辑都在静默改写过期时刻。
 */
const originalExpiresAt = ref<string | null>(null)
const expiresAtDirty = ref(false)

const isEditing = computed(() => Boolean(props.editingGrant))

const groupedCatalog = computed(() => {
  const groups: Record<string, ResourceScopeCatalogItem[]> = {}
  for (const item of props.catalog) {
    const key = item.isPlugin ? `插件: ${item.moduleId}` : (item.categoryId || '基础')
    if (!groups[key]) groups[key] = []
    groups[key].push(item)
  }
  return groups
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
      principalId.value = String(grant.principalId)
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
      principalId.value = ''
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
    }
  },
  { immediate: true },
)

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
    errorMsg.value = '请输入有效的用户或权限组 ID'
    return
  }
  if (!roleTemplateKey.value && permissionCodes.value.length === 0) {
    errorMsg.value = '请选择资源角色模板或至少勾选一项细分权限'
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
    errorMsg.value = err instanceof Error ? err.message : '保存授权失败'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="680" @update:model-value="emit('update:modelValue', $event)">
    <v-card>
      <v-card-title class="d-flex align-center justify-space-between">
        <span>{{ isEditing ? '编辑访问授权' : '添加访问授权' }}</span>
        <v-btn icon="mdi-close" variant="text" size="small" @click="emit('update:modelValue', false)" />
      </v-card-title>
      <v-divider />
      <v-card-text class="d-flex flex-column ga-4">
        <v-alert v-if="errorMsg" type="error" variant="tonal" density="compact">{{ errorMsg }}</v-alert>

        <div class="d-flex ga-3">
          <v-select
            v-model="principalType"
            :disabled="isEditing"
            :items="[{ title: '用户', value: 'user' }, { title: '权限组', value: 'permission_group' }]"
            label="主体类型"
            density="compact"
            variant="outlined"
            style="max-width: 160px"
          />
          <v-text-field
            v-model="principalId"
            :disabled="isEditing"
            :label="principalType === 'user' ? '用户 ID' : '权限组 ID'"
            type="number"
            density="compact"
            variant="outlined"
          />
          <v-select
            v-model="effect"
            :items="[{ title: '允许 (Allow)', value: 'allow' }, { title: '显式拒绝 (Deny)', value: 'deny' }]"
            label="效果"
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
          label="资源角色模板（可选）"
          clearable
          density="compact"
          variant="outlined"
        />

        <div>
          <v-btn variant="text" size="small" prepend-icon="mdi-tune" @click="showFineGrained = !showFineGrained">
            {{ showFineGrained ? '收起按功能域精细微调' : '展开按功能域精细微调（含插件权限）' }}
          </v-btn>
          <div v-if="showFineGrained" class="mt-2 pa-3 rounded border" style="max-height: 240px; overflow-y: auto">
            <div v-for="(items, groupName) in groupedCatalog" :key="groupName" class="mb-3">
              <div class="text-caption font-weight-bold mb-1">{{ groupName }}</div>
              <div class="d-flex flex-wrap ga-1">
                <v-chip
                  v-for="item in items"
                  :key="item.code"
                  size="small"
                  :color="permissionCodes.includes(item.code) ? (item.riskLevel === 'danger' ? 'error' : 'primary') : undefined"
                  :variant="permissionCodes.includes(item.code) ? 'flat' : 'outlined'"
                  @click="togglePermCode(item.code)"
                >
                  {{ item.code }}
                </v-chip>
              </div>
            </div>
          </div>
        </div>

        <v-expansion-panels variant="accordion">
          <v-expansion-panel title="高级约束：本地时区时间窗与过期时间（可选）">
            <v-expansion-panel-text class="d-flex flex-column ga-3">
              <v-switch v-model="scheduleEnabled" label="启用星期与时间段限制（按项目本地时区）" density="compact" hide-details />
              <div v-if="scheduleEnabled" class="d-flex flex-column ga-2">
                <div class="d-flex flex-wrap ga-1">
                  <v-chip
                    v-for="w in WEEKDAY_OPTIONS"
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
                  <v-text-field v-model="startTime" label="开始时间" type="time" density="compact" variant="outlined" />
                  <v-text-field v-model="endTime" label="结束时间" type="time" density="compact" variant="outlined" />
                </div>
              </div>
              <v-text-field
                :model-value="expiresAt"
                label="绝对过期时间（留空永久生效）"
                type="datetime-local"
                density="compact"
                variant="outlined"
                :error-messages="expiresAtError"
                @update:model-value="onExpiresAtInput"
              />
              <v-text-field v-model="note" label="备注" density="compact" variant="outlined" />
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>
      </v-card-text>
      <v-divider />
      <v-card-actions class="justify-end">
        <v-btn variant="text" @click="emit('update:modelValue', false)">取消</v-btn>
        <v-btn color="primary" :loading="saving" @click="submit">保存</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

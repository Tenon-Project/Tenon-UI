<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getUserInfoByIdApi, getUserListPageApi } from '@/shared/api/users'
import { debounce } from '@/scripts/utils/debounce'
import UserAvatar from '@/components/users/UserAvatar.vue'
import type { UserListItem } from '@/types/user'

const props = withDefaults(defineProps<{
  modelValue: number | null
  label?: string
  placeholder?: string
  disabled?: boolean
  clearable?: boolean
  density?: 'default' | 'comfortable' | 'compact'
  hideDetails?: boolean | 'auto'
  excludeIds?: number[]
  enabledOnly?: boolean
}>(), {
  label: '',
  placeholder: '',
  disabled: false,
  clearable: true,
  density: 'compact',
  hideDetails: true,
  excludeIds: () => [],
  enabledOnly: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: number | null]
  select: [user: UserListItem | null]
}>()

const { t } = useI18n()

const loading = ref(false)
const items = ref<UserListItem[]>([])
const cachedSelected = ref<UserListItem | null>(null)
let listSeq = 0
let detailSeq = 0

const excludedSet = computed(() => new Set(props.excludeIds))

const mergedItems = computed<UserListItem[]>(() => {
  const list = items.value.filter((u) => !excludedSet.value.has(Number(u.id)))
  if (
    cachedSelected.value
    && !excludedSet.value.has(Number(cachedSelected.value.id))
    && !list.some((u) => Number(u.id) === Number(cachedSelected.value?.id))
  ) {
    return [cachedSelected.value, ...list]
  }
  return list
})

async function fetchUsers(keyword = ''): Promise<void> {
  const seq = ++listSeq
  loading.value = true
  try {
    const params: Record<string, unknown> = {
      page: 1,
      pageSize: 30,
      search: keyword.trim(),
    }
    if (props.enabledOnly) params.status = 'enabled'
    const res = await getUserListPageApi(params, { suppressErrorToast: true })
    if (seq !== listSeq) return
    const raw = Array.isArray(res?.data?.list) ? (res.data.list as UserListItem[]) : []
    items.value = raw.filter((u) => Number.isSafeInteger(Number(u.id)))
  } catch {
    if (seq === listSeq) items.value = []
  } finally {
    if (seq === listSeq) loading.value = false
  }
}

const debouncedFetch = debounce((keyword: string) => {
  void fetchUsers(keyword)
}, 250)

function onSearch(keyword: string | null): void {
  const query = typeof keyword === 'string' ? keyword : ''
  if (cachedSelected.value && query.trim() === String(cachedSelected.value.userName || '').trim()) {
    return
  }
  debouncedFetch(query)
}

function onUpdate(val: number | null): void {
  const normalized = val !== null && val !== undefined && Number.isSafeInteger(Number(val))
    ? Number(val)
    : null
  const found = normalized !== null
    ? mergedItems.value.find((u) => Number(u.id) === normalized) || null
    : null
  cachedSelected.value = found
  emit('update:modelValue', normalized)
  emit('select', found)
}

function itemSubtitle(user: UserListItem): string {
  const parts: string[] = []
  if (user.realName) parts.push(String(user.realName))
  if (user.email) parts.push(String(user.email))
  if (user.primaryGroupName) parts.push(String(user.primaryGroupName))
  return parts.join(' · ')
}

watch(
  () => props.modelValue,
  async (uid) => {
    if (!uid) {
      cachedSelected.value = null
      return
    }
    const existing = mergedItems.value.find((u) => Number(u.id) === Number(uid))
    if (existing) {
      cachedSelected.value = existing
      return
    }
    const seq = ++detailSeq
    try {
      const res = await getUserInfoByIdApi(uid, { suppressErrorToast: true })
      if (seq !== detailSeq) return
      const data = res?.data as UserListItem | undefined
      if (data && Number(data.id) === Number(uid)) {
        cachedSelected.value = data
      }
    } catch {
      // ignore missing user fallback
    }
  },
  { immediate: true },
)

void fetchUsers('')

onBeforeUnmount(() => {
  listSeq += 1
  detailSeq += 1
  debouncedFetch.cancel()
})
</script>

<template>
  <v-autocomplete
    class="user-selector"
    :model-value="modelValue"
    :items="mergedItems"
    :loading="loading"
    :disabled="disabled"
    :clearable="clearable"
    :density="density"
    :hide-details="hideDetails"
    :label="label || t('common.form.selectUser')"
    :placeholder="placeholder || t('userManagement.filters.searchPlaceholder')"
    :no-data-text="t('common.empty.noData')"
    item-title="userName"
    item-value="id"
    no-filter
    variant="outlined"
    autocomplete="off"
    @update:search="onSearch"
    @update:model-value="onUpdate"
  >
    <template #selection="{ item }">
      <div class="user-selector__selection">
        <UserAvatar :name="item.raw?.userName" :real-name="item.raw?.realName" :disabled="Boolean(item.raw?.disable)" :size="20" />
        <span class="font-weight-medium text-truncate">{{ item.raw?.userName }}</span>
        <span v-if="item.raw?.realName" class="text-caption text-medium-emphasis text-truncate">({{ item.raw.realName }})</span>
      </div>
    </template>
    <template #item="{ props: itemProps, item }">
      <v-list-item v-bind="itemProps" :title="item.raw?.userName" :subtitle="itemSubtitle(item.raw)">
        <template #prepend>
          <UserAvatar :name="item.raw?.userName" :real-name="item.raw?.realName" :disabled="Boolean(item.raw?.disable)" :size="28" class="mr-2" />
        </template>
        <template v-if="item.raw?.disable" #append>
          <v-chip size="x-small" color="error" variant="tonal">{{ t('common.status.disabled') }}</v-chip>
        </template>
      </v-list-item>
    </template>
  </v-autocomplete>
</template>

<style scoped>
.user-selector :deep(.v-field__input) {
  flex-wrap: nowrap;
  overflow: hidden;
}

.user-selector__selection {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
}
</style>

<script setup lang="ts">
import { getCurrentInstance, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import permission from '@/shared/api/permission'
import { debounce } from '@/scripts/utils/debounce'
import type { PermissionGroupSummary } from '@/types/permission'

const props = withDefaults(defineProps<{
  select?: number | string | null
}>(), {
  select: null,
})

const emit = defineEmits<{
  update: [groupId: number]
}>()

const roleInputPrefix = useId()
const select_copy = ref<number | null>(null)
const search = ref('')
const loading = ref(false)
const list = ref<PermissionGroupSummary[]>([])
const currentPage = ref(1)
const maxPage = ref(1)
let reqSeq = 0

function syncSelectedRole(value: number | string | null | undefined): void {
  select_copy.value = value == null || value === '' ? null : Number(value)
}

function loadRoles(query = '', page = 1, pageSize = 20): void {
  const seq = ++reqSeq
  loading.value = true
  permission.listGroups(String(query ?? ''), page, pageSize).then((res) => {
    if (seq !== reqSeq) return
    const data = res ?? { maxPage: 0, currentPage: page, list: [] }
    maxPage.value = Number(data.maxPage ?? 0)
    currentPage.value = Number(data.currentPage ?? page)
    list.value = Array.isArray(data.list) ? data.list : []
  }).catch(() => {
    if (seq !== reqSeq) return
    maxPage.value = 0
    currentPage.value = page
    list.value = []
  }).finally(() => {
    if (seq === reqSeq) loading.value = false
  })
}

const debouncedSearch = debounce((val: string) => {
  loadRoles(val, 1, 20)
}, 250)

const instance = getCurrentInstance()

function resolveGroupName(item: Pick<PermissionGroupSummary, 'name' | 'nameKey'>): string {
  const proxy = instance?.proxy as { $te?: (key: string) => boolean; $t?: (key: string) => string } | null | undefined
  if (item.nameKey && typeof proxy?.$te === 'function' && typeof proxy?.$t === 'function' && proxy.$te(item.nameKey)) {
    return proxy.$t(item.nameKey)
  }
  return item.name
}

function onSearchInput(val: string | null): void {
  search.value = val ?? ''
}

function onSelectRole(id: number): void {
  select_copy.value = id
  emit('update', id)
}

onMounted(() => {
  syncSelectedRole(props.select)
  loadRoles()
})

watch(() => props.select, (val) => {
  syncSelectedRole(val)
})

watch(search, (val) => {
  debouncedSearch(String(val ?? ''))
})

onBeforeUnmount(() => {
  reqSeq += 1
  debouncedSearch.cancel()
})

defineExpose({
  select_copy,
  search,
  list,
  currentPage,
  maxPage,
  loadRoles,
})
</script>

<template>
  <div class="role-picker-table">
    <div class="mb-2">
      <v-text-field
        :model-value="search"
        density="compact"
        :label="$t('permissionManagement.placeholders.searchGroup')"
        prepend-inner-icon="mdi-magnify"
        variant="outlined"
        single-line
        clearable
        hide-details
        @update:model-value="onSearchInput"
      />
    </div>
    <div v-if="loading" class="text-caption text-medium-emphasis py-1" role="status">{{ $t('common.feedback.loading') }}</div>
    <v-table density="compact">
      <thead>
        <tr>
          <th scope="col" class="text-left" style="width: 64px">
            {{ $t('permissionManagement.fields.select') }}
          </th>
          <th scope="col" class="text-left">
            {{ $t('permissionManagement.fields.groupName') }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in list" :key="item.id" class="cursor-pointer" @click="onSelectRole(item.id)">
          <td>
            <input
              :id="`${roleInputPrefix}-${item.id}`"
              type="radio"
              :name="roleInputPrefix"
              :value="item.id"
              :checked="select_copy === item.id"
              @click.stop
              @input="onSelectRole(item.id)"
            >
          </td>
          <td>
            <label
              :for="`${roleInputPrefix}-${item.id}`"
              class="d-flex align-center ga-2 py-2 cursor-pointer"
              @click.prevent
            >
              <span class="role-color-dot" :class="`bg-${item.badgeColor || 'primary'}`" aria-hidden="true" />
              <span class="font-weight-medium">
                {{ resolveGroupName(item) }}
              </span>
              <span v-if="item.description" class="text-caption text-medium-emphasis">{{ item.description }}</span>
            </label>
          </td>
        </tr>
        <tr v-if="!loading && list.length === 0">
          <td colspan="2" class="text-center text-medium-emphasis py-4">
            {{ $t('common.empty.noData') }}
          </td>
        </tr>
      </tbody>
    </v-table>
    <v-pagination
      v-if="maxPage > 1"
      v-model="currentPage"
      :length="maxPage"
      :total-visible="6"
      density="compact"
      rounded="circle"
      class="mt-2"
      @update:model-value="page => loadRoles(search, Number(page))"
    />
  </div>
</template>

<style scoped>
.role-color-dot {
  width: 10px;
  height: 10px;
  border-radius: 999px;
  flex-shrink: 0;
}
</style>

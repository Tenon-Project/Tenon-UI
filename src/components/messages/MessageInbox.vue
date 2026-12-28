<template>
  <div class="inbox-shell" :class="{ 'inbox-shell--mobile-detail': mobileShowDetail }">
    <aside class="inbox-sidebar">
      <div class="inbox-search-row">
        <v-text-field
          :model-value="keyword"
          :placeholder="t('messages.searchPlaceholder')"
          prepend-inner-icon="mdi-magnify"
          density="compact"
          variant="outlined"
          clearable
          hide-details
          single-line
          data-testid="message-search"
          @update:model-value="handleKeywordInput"
          @click:clear="clearKeyword"
        />
        <v-btn
          size="small"
          variant="tonal"
          :color="selectionMode ? 'primary' : undefined"
          icon="mdi-checkbox-multiple-marked-outline"
          :title="t('messages.actions.batchSelect')"
          @click="toggleSelectionMode"
        />
      </div>

      <div class="inbox-status-bar">
        <v-btn-toggle
          :model-value="method"
          mandatory
          divided
          density="compact"
          variant="outlined"
          color="primary"
          class="inbox-status-toggle"
          @update:model-value="setMethod"
        >
          <v-btn value="all">
            {{ t('messages.filters.all') }}
            <span v-if="stats.total" class="status-count">({{ format.maximumNumber(stats.total) }})</span>
          </v-btn>
          <v-btn value="unread">
            {{ t('messages.filters.unread') }}
            <span v-if="stats.unread" class="status-count">({{ format.maximumNumber(stats.unread) }})</span>
          </v-btn>
          <v-btn value="starred">
            {{ t('messages.filters.starred') }}
            <span v-if="stats.starred" class="status-count">({{ format.maximumNumber(stats.starred) }})</span>
          </v-btn>
          <v-btn value="read">{{ t('messages.filters.read') }}</v-btn>
        </v-btn-toggle>
      </div>

      <div class="inbox-filter-chips">
        <v-select
          :model-value="selectedCategory"
          :items="[{ id: '', label: t('messages.filters.allCategories'), icon: 'mdi-inbox-multiple-outline' }, ...categoryChips]"
          item-title="label" item-value="id" variant="outlined" density="compact"
          hide-details prepend-inner-icon="mdi-filter-variant"
          :aria-label="t('messages.filters.allCategories')"
          @update:model-value="setCategory"
        >
          <template #item="{ props: option, item }">
            <v-list-item v-bind="option" :prepend-icon="item.raw.icon">
              <template #append>
                <span v-if="stats.categoryUnread[item.value]">{{ stats.categoryUnread[item.value] }}</span>
              </template>
            </v-list-item>
          </template>
        </v-select>
      </div>

      <div v-if="selectionMode" class="inbox-batch-bar">
        <v-checkbox-btn
          :model-value="allSelected"
          density="compact"
          color="primary"
          @update:model-value="toggleSelectAll"
        />
        <span class="batch-count">{{ t('messages.batch.selected', { count: selectedIds.length }) }}</span>
        <div class="batch-actions">
          <v-btn size="x-small" variant="text" :disabled="selectedIds.length === 0" @click="runBatch('mark_read')">
            {{ t('messages.actions.markRead') }}
          </v-btn>
          <v-btn size="x-small" variant="text" :disabled="selectedIds.length === 0" @click="runBatch('mark_unread')">
            {{ t('messages.actions.markUnread') }}
          </v-btn>
          <v-btn size="x-small" variant="text" color="error" :disabled="selectedIds.length === 0" @click="runBatch('delete')">
            {{ t('common.actions.delete') }}
          </v-btn>
        </div>
      </div>

      <div class="inbox-list" @keydown="handleListKeydown">
        <div v-if="listLoading && items.length === 0" class="pa-3">
          <v-skeleton-loader type="list-item-three-line@5" />
        </div>

        <div v-else-if="items.length === 0" class="inbox-list-empty">
          <StateIllustration :name="keyword.trim() || selectedCategory ? 'no-search-results' : 'no-messages'" :width="160" />
          <strong>{{ keyword.trim() ? t('common.feedback.noRelatedData') : t('messages.empty.listTitle') }}</strong>
          <v-btn
            v-if="keyword.trim() || selectedCategory"
            size="small"
            variant="tonal"
            color="primary"
            prepend-icon="mdi-filter-remove-outline"
            @click="resetFilters"
          >
            {{ t('common.actions.clear') }}
          </v-btn>
        </div>

        <template v-else>
          <MessageListItem
            v-for="item in items"
            :key="item.id"
            :item="item"
            :active="currentId === item.id"
            :selection-mode="selectionMode"
            :selected="selectedIds.includes(item.id)"
            @select="selectMessage"
            @toggle-select="toggleSelectItem"
            @toggle-star="handleToggleStar"
            @toggle-read="handleToggleRead"
          />
        </template>
      </div>

      <div v-if="maxPage > 1" class="inbox-pagination">
        <v-pagination
          v-model="currentPage"
          :length="maxPage"
          density="compact"
          size="small"
          total-visible="5"
          @update:model-value="loadList()"
        />
      </div>
    </aside>

    <main class="inbox-detail">
      <MessageDetailPane
        :detail="detail"
        :loading="detailLoading"
        :load-failed="detailLoadFailed"
        :show-back-button="mobileShowDetail"
        @back="mobileShowDetail = false"
        @delete="handleDeleteCurrent"
        @toggle-star="handleToggleStar"
        @toggle-read="handleToggleRead"
      />
    </main>
  </div>
</template>

<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import confirmDialog from '@/scripts/utils/confirmDialog'
import message from '@/scripts/utils/message'
import format from '@/scripts/utils/format'
import { debounce } from '@/scripts/utils/debounce'
import { unwrapApiResponse } from '@/shared/api/response'
import {
  batchOperateMessagesApi,
  deleteAllApi,
  deleteByIdApi,
  getByIdApi,
  getListApi,
  patchMessageStateApi,
  readAllApi,
  type MessageBatchAction,
  type MessageFilterMethod,
  type MessageItem,
  type MessageListResponse,
} from '@/shared/api/message'
import { useMessageCenter } from '@/shared/composables/useMessageCenter'
import MessageListItem from './MessageListItem.vue'
import MessageDetailPane from './MessageDetailPane.vue'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const {
  meta,
  refreshMeta,
  setUnreadCount,
  subscribeRealtime,
  resolveCategoryMeta,
} = useMessageCenter()

const items = ref<MessageItem[]>([])
const listLoading = ref(false)
const method = ref<MessageFilterMethod>('all')
const selectedCategory = ref('')
const keyword = ref('')
const currentPage = ref(1)
const maxPage = ref(1)
const stats = ref({
  total: 0,
  unread: 0,
  read: 0,
  starred: 0,
  categoryUnread: {} as Record<string, number>,
})

const currentId = ref<number | null>(null)
const detail = ref<MessageItem | null>(null)
const detailLoading = ref(false)
const detailLoadFailed = ref(false)
const mobileShowDetail = ref(false)
let detailSeq = 0
let listSeq = 0

const selectionMode = ref(false)
const selectedIds = ref<number[]>([])

const categoryChips = computed(() =>
  meta.value.categories.map((c) => resolveCategoryMeta(c.id)),
)

const allSelected = computed(
  () => items.value.length > 0 && items.value.every((i) => selectedIds.value.includes(i.id)),
)

const loadList = async (mode: 'refresh' | 'select' | 'filter' = 'refresh') => {
  const seq = ++listSeq
  listLoading.value = true
  try {
    const res = await getListApi({
      method: method.value,
      currentPage: currentPage.value,
      pageSize: 20,
      keyword: keyword.value.trim(),
      category: selectedCategory.value,
    })
    if (seq !== listSeq) return
    const payload = unwrapApiResponse<Partial<MessageListResponse>>(res) || {}
    items.value = Array.isArray(payload.list) ? payload.list : []
    maxPage.value = Math.max(1, Number(payload.maxPage ?? 1))
    stats.value = {
      total: Number(payload.total ?? 0),
      unread: Number(payload.unread ?? 0),
      read: Number(payload.read ?? 0),
      starred: Number(payload.starred ?? 0),
      categoryUnread: (payload.categoryUnread && typeof payload.categoryUnread === 'object')
        ? payload.categoryUnread
        : {},
    }
    setUnreadCount(stats.value.unread)
    selectedIds.value = selectedIds.value.filter((id) => items.value.some((it) => it.id === id))

    if (mode === 'filter' && currentId.value && !items.value.some(item => item.id === currentId.value)) {
      detailSeq++
      currentId.value = null
      detail.value = null
      detailLoading.value = false
      detailLoadFailed.value = false
      mobileShowDetail.value = false
    }

    if (mode === 'select' && !currentId.value && items.value.length > 0) {
      const target = items.value.find((it) => !it.read) || items.value[0]
      if (target) void selectMessage(target.id, false)
    }
  } catch {
    if (seq === listSeq) {
      items.value = []
    }
  } finally {
    if (seq === listSeq) {
      listLoading.value = false
    }
  }
}

const selectMessage = async (id: number, openMobile = true) => {
  currentId.value = id
  if (openMobile) mobileShowDetail.value = true
  const seq = ++detailSeq
  detailLoading.value = true
  detailLoadFailed.value = false
  try {
    const res = await getByIdApi(id)
    if (seq !== detailSeq || currentId.value !== id) return
    const payload = unwrapApiResponse<MessageItem>(res)
    if (!payload || typeof payload !== 'object') {
      detail.value = null
      detailLoadFailed.value = true
      return
    }
    detail.value = payload
    const listItem = items.value.find((it) => it.id === id)
    if (listItem && !listItem.read) {
      listItem.read = true
      listItem.readAt = payload.readAt
      stats.value.unread = Math.max(0, stats.value.unread - 1)
      stats.value.read += 1
      setUnreadCount(stats.value.unread)
    }
  } catch {
    if (seq !== detailSeq) return
    detail.value = null
    detailLoadFailed.value = true
  } finally {
    if (seq === detailSeq) detailLoading.value = false
  }
}

const handleToggleStar = async (item: MessageItem) => {
  const nextStarred = !item.starred
  try {
    const res = await patchMessageStateApi(item.id, { starred: nextStarred })
    const updated = unwrapApiResponse<MessageItem>(res)
    if (updated) {
      const row = items.value.find((it) => it.id === item.id)
      if (row) row.starred = updated.starred
      if (detail.value?.id === item.id) detail.value.starred = updated.starred
      stats.value.starred = Math.max(0, stats.value.starred + (updated.starred ? 1 : -1))
    }
  } catch (err: any) {
    message.showApiError(null, err?.response?.data || err)
  }
}

const handleToggleRead = async (item: MessageItem) => {
  const nextRead = !item.read
  try {
    const res = await patchMessageStateApi(item.id, { read: nextRead })
    const updated = unwrapApiResponse<MessageItem>(res)
    if (updated) {
      const row = items.value.find((it) => it.id === item.id)
      if (row) {
        row.read = updated.read
        row.readAt = updated.readAt
      }
      if (detail.value?.id === item.id) {
        detail.value.read = updated.read
        detail.value.readAt = updated.readAt
      }
      stats.value.unread = Math.max(0, stats.value.unread + (updated.read ? -1 : 1))
      stats.value.read = Math.max(0, stats.value.read + (updated.read ? 1 : -1))
      setUnreadCount(stats.value.unread)
    }
  } catch (err: any) {
    message.showApiError(null, err?.response?.data || err)
  }
}

const handleDeleteCurrent = (target: MessageItem) => {
  confirmDialog(t('messages.dialogs.deleteCurrentTitle'), t('messages.dialogs.deleteText'), async () => {
    const res = await deleteByIdApi(target.id)
    message.showApiSuccess(null, res, 'api.message.deleted')
    detail.value = null
    currentId.value = null
    mobileShowDetail.value = false
    await loadList('select')
  })
}

const markAllRead = async () => {
  const res = await readAllApi()
  message.showApiSuccess(null, res, 'api.message.readAll')
  await loadList()
  if (detail.value) detail.value.read = true
}

const deleteAllRead = () => {
  confirmDialog(t('messages.dialogs.deleteReadTitle'), t('messages.dialogs.deleteReadText'), async () => {
    const res = await deleteAllApi()
    message.showApiSuccess(null, res, 'api.message.deletedRead')
    detail.value = null
    currentId.value = null
    await loadList('select')
  })
}

const setMethod = (next: MessageFilterMethod) => {
  if (!next || next === method.value) return
  method.value = next
  currentPage.value = 1
  void loadList('filter')
}

const setCategory = (catId: string) => {
  if (selectedCategory.value === catId) return
  selectedCategory.value = catId
  currentPage.value = 1
  void loadList('filter')
}

const debouncedSearch = debounce(() => {
  currentPage.value = 1
  void loadList('filter')
}, 300)

const handleKeywordInput = (val: string | null) => {
  keyword.value = typeof val === 'string' ? val : ''
  debouncedSearch()
}

const clearKeyword = () => {
  keyword.value = ''
  currentPage.value = 1
  void loadList('filter')
}

const resetFilters = () => {
  keyword.value = ''
  selectedCategory.value = ''
  currentPage.value = 1
  void loadList('filter')
}

const toggleSelectionMode = () => {
  selectionMode.value = !selectionMode.value
  if (!selectionMode.value) selectedIds.value = []
}

const toggleSelectItem = (id: number) => {
  const idx = selectedIds.value.indexOf(id)
  if (idx >= 0) selectedIds.value.splice(idx, 1)
  else selectedIds.value.push(id)
}

const toggleSelectAll = () => {
  if (allSelected.value) selectedIds.value = []
  else selectedIds.value = items.value.map((i) => i.id)
}

const runBatch = async (action: MessageBatchAction) => {
  if (selectedIds.value.length === 0) return
  const execute = async () => {
    await batchOperateMessagesApi({ action, messageIds: [...selectedIds.value] })
    if (action === 'delete' && currentId.value && selectedIds.value.includes(currentId.value)) {
      currentId.value = null
      detail.value = null
    }
    selectedIds.value = []
    selectionMode.value = false
    await loadList()
  }
  if (action === 'delete') {
    confirmDialog(t('messages.dialogs.batchDeleteTitle'), t('messages.dialogs.deleteText'), () => { void execute() })
    return
  }
  await execute()
}

const handleListKeydown = (e: KeyboardEvent) => {
  if (items.value.length === 0) return
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  e.preventDefault()
  const idx = items.value.findIndex((it) => it.id === currentId.value)
  const nextIdx = e.key === 'ArrowDown'
    ? Math.min(items.value.length - 1, idx + 1)
    : Math.max(0, idx <= 0 ? 0 : idx - 1)
  const target = items.value[nextIdx]
  if (target) void selectMessage(target.id, false)
}

let unsubscribeRealtime: (() => void) | null = null

watch(
  () => route.query.id,
  (rawId) => {
    const parsed = Number(rawId)
    if (Number.isInteger(parsed) && parsed > 0 && parsed !== currentId.value) {
      void selectMessage(parsed, true)
      void router.replace({ name: 'message', query: {} })
    }
  },
)

onMounted(async () => {
  await refreshMeta()
  const queryId = Number(route.query.id)
  if (Number.isInteger(queryId) && queryId > 0) {
    await loadList()
    void selectMessage(queryId, true)
  } else {
    await loadList('select')
  }
  unsubscribeRealtime = subscribeRealtime((ev) => {
    if (ev.type === 'newMessage') void loadList()
  })
})

onUnmounted(() => {
  debouncedSearch.cancel()
  unsubscribeRealtime?.()
})

defineExpose({
  refresh: () => loadList(),
  markAllRead,
  deleteAllRead,
  stats,
})
</script>

<style scoped>
.inbox-shell {
  display: grid;
  grid-template-columns: 380px minmax(0, 1fr);
  min-height: 640px;
  height: calc(100dvh - 180px);
  max-height: 860px;
}

.inbox-sidebar {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid rgba(var(--v-border-color), 0.14);
}

.inbox-search-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px 8px;
}

.inbox-status-bar {
  padding: 0 14px 8px;
}

.inbox-status-toggle {
  width: 100%;
}

.inbox-status-toggle :deep(.v-btn) {
  flex: 1 1 0;
  min-width: 0;
  padding: 0 6px;
  font-size: 12.5px;
  text-transform: none;
  letter-spacing: 0;
}

.status-count {
  margin-left: 2px;
  font-size: 11px;
  opacity: 0.72;
}

.inbox-filter-chips {
  padding: 0 14px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.1);
}

.inbox-batch-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  background: rgba(var(--v-theme-primary), 0.08);
  border-bottom: 1px solid rgba(var(--v-theme-primary), 0.18);
}

.batch-count {
  font-size: 12px;
  font-weight: 600;
}

.batch-actions {
  margin-left: auto;
  display: inline-flex;
  gap: 2px;
}

.inbox-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}

.inbox-list-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 280px;
  padding: 24px;
  color: rgba(var(--v-theme-on-surface), 0.56);
  text-align: center;
}

.inbox-pagination {
  padding: 8px;
  border-top: 1px solid rgba(var(--v-border-color), 0.1);
}

.inbox-detail {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

@media screen and (min-width: 961px) {
  .inbox-list-empty {
    min-height: 100%;
  }

  .inbox-list-empty > .state-illustration {
    display: none;
  }
}

@media screen and (max-width: 960px) {
  .inbox-shell {
    grid-template-columns: 1fr;
    height: auto;
    max-height: none;
  }

  .inbox-sidebar {
    border-right: 0;
  }

  .inbox-shell:not(.inbox-shell--mobile-detail) .inbox-detail {
    display: none;
  }

  .inbox-shell--mobile-detail .inbox-sidebar {
    display: none;
  }
}
</style>

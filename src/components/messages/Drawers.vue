<template>
  <aside v-show="drawer" class="message-drawer">
    <div class="message-search">
      <v-text-field
        :model-value="keyword"
        :label="t('common.actions.search')"
        density="compact"
        variant="outlined"
        prepend-inner-icon="mdi-magnify"
        clearable
        hide-details
        single-line
        @update:model-value="handleKeywordInput"
        @click:clear="clearKeyword"
      />
    </div>
    <div class="message-toolbar">
      <v-btn-toggle
        :model-value="method"
        class="message-filter"
        mandatory
        divided
        density="compact"
        variant="outlined"
        @update:model-value="setFilter"
      >
        <v-btn value="all" class="message-filter__btn" @click="setFilter('all')">
          <span class="message-filter__label">
            {{ t('messages.filters.all') }}
            <span v-if="data.total" class="message-filter__count">
              ({{ format.maximumNumber(data.total) }})
            </span>
          </span>
        </v-btn>
        <v-btn value="unread" class="message-filter__btn" @click="setFilter('unread')">
          <span class="message-filter__label">
            {{ t('messages.filters.unread') }}
            <span v-if="data.unread" class="message-filter__count">
              ({{ format.maximumNumber(data.unread) }})
            </span>
          </span>
        </v-btn>
        <v-btn value="read" class="message-filter__btn" @click="setFilter('read')">
          <span class="message-filter__label">
            {{ t('messages.filters.read') }}
          </span>
        </v-btn>
      </v-btn-toggle>

      <div class="message-actions">
        <v-tooltip :text="t('messages.tooltips.markAllRead')">
          <template v-slot:activator="{ props }">
            <v-btn
              v-bind="props"
              class="message-action"
              size="small"
              density="comfortable"
              variant="tonal"
              color="primary"
              icon="mdi-email-check-outline"
              :aria-label="t('messages.tooltips.markAllRead')"
              :disabled="data.unread <= 0"
              @click="readAll"
            />
          </template>
        </v-tooltip>
        <v-tooltip :text="t('messages.tooltips.deleteRead')">
          <template v-slot:activator="{ props }">
            <v-btn
              v-bind="props"
              class="message-action"
              size="small"
              density="comfortable"
              variant="text"
              color="error"
              icon="mdi-trash-can-outline"
              :aria-label="t('messages.tooltips.deleteRead')"
              :disabled="data.read <= 0"
              @click="confirmDialog(t('messages.dialogs.deleteReadTitle'), t('messages.dialogs.deleteReadText'), deleteAll)"
            />
          </template>
        </v-tooltip>
      </div>
    </div>
    <v-row class="content">
      <div v-if="messageList.length === 0 && keyword.trim()" class="message-empty-state">
        <StateIllustration name="no-search-results" :width="116" />
        <strong>{{ t('common.feedback.noRelatedData') }}</strong>
        <v-btn
          size="small"
          variant="tonal"
          color="primary"
          prepend-icon="mdi-filter-remove-outline"
          @click="clearKeyword"
        >
          {{ t('common.actions.clear') }}
        </v-btn>
      </div>
      <MTable
        v-else
        ref="MTableRef"
        :list="messageList"
        :total="data.maxPage"
        :current-page="currentPage"
        class="table"
        @pageChange="handlePageChange"
        @select="onSelect"/>
    </v-row>
  </aside>

</template>

<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import {computed, nextTick, ref, onMounted, onUnmounted} from "vue";
import MTable from "@/components/messages/MTable.vue";
import message from "@/scripts/utils/message";
import bus from "vue3-eventbus";
import confirmDialog from '@/scripts/utils/confirmDialog'
import bus_constant from "@/scripts/constant/bus_constant";
import {deleteAllApi, getListApi, readAllApi} from "@/shared/api/message";
import format from "../../scripts/utils/format";
import {useI18n} from "vue-i18n";
import { unwrapApiResponse } from "@/shared/api/response";
import { debounce } from "@/scripts/utils/debounce";

interface MessageListItem {
  id: string | number
  title: string
  read: boolean
  createTime: string
  [key: string]: unknown
}

interface MessageListState {
  list: MessageListItem[]
  maxPage: number
  read: number
  total: number
  unread: number
}

type MessageFilter = 'all' | 'unread' | 'read'

/**
 * 注册事件
 */
const emit = defineEmits(['select', 'deleteAll'])
const {t} = useI18n()
const drawer = ref(true)
const confirmDialogDisplay = ref(false)
const method = ref<MessageFilter>('all')
const currentPage = ref(1)
const MTableRef = ref()
const defaultOpen = ref('all')
const autoSelected = ref(false)
const keyword = ref('')

/**
 * 表格数据
 */
const data = ref<MessageListState>({
  list: [],
  maxPage: 1,
  read: 0,
  total: 0,
  unread: 0,
})

const defaultState: MessageListState = {
  list: [],
  maxPage: 1,
  read: 0,
  total: 0,
  unread: 0,
}

const normalizeState = (payload: unknown): MessageListState => {
  const next = unwrapApiResponse<unknown>(payload)
  const source = next && typeof next === 'object' && !Array.isArray(next)
    ? next as Partial<MessageListState>
    : {}
  return {
    ...defaultState,
    ...source,
    list: Array.isArray(source.list) ? source.list : [],
    maxPage: Number(source.maxPage ?? defaultState.maxPage),
    read: Number(source.read ?? defaultState.read),
    total: Number(source.total ?? defaultState.total),
    unread: Number(source.unread ?? defaultState.unread),
  }
}
const messageList = computed(() => Array.isArray(data.value.list) ? data.value.list : [])
/**
 * 获取表格数据列表
 */
const getList = () => {
  const searchKeyword = keyword.value.trim()
  let params = {
    method: method.value,
    currentPage: currentPage.value,
    pageSize: 20,
    keyword: searchKeyword,
  }
  getListApi(params).then(r => {
    data.value = normalizeState(r)
    autoSelectFirst()
  }).catch(() => {
    data.value = { ...defaultState }
  })
}

const applyKeywordSearch = () => {
  currentPage.value = 1
  autoSelected.value = false
  getList()
}

const debouncedKeywordSearch = debounce(applyKeywordSearch, 350)

const handleKeywordInput = (value: string | null) => {
  keyword.value = typeof value === 'string' ? value : ''
  debouncedKeywordSearch()
}

const clearKeyword = () => {
  if (!keyword.value) {
    return
  }
  keyword.value = ''
  applyKeywordSearch()
}

const autoSelectFirst = () => {
  if (autoSelected.value || messageList.value.length === 0) {
    return
  }
  const target = messageList.value.find(item => !item.read) || messageList.value[0]
  if (!target) {
    return
  }
  autoSelected.value = true
  nextTick(() => {
    MTableRef.value?.setActive?.(target.id)
    onSelect(target.id)
  })
}

/**
 * 获取全部消息
 */
const setFilter = (nextMethod: MessageFilter | null) => {
  if (!nextMethod || nextMethod === method.value) {
    return
  }
  currentPage.value = 1
  method.value = nextMethod
  autoSelected.value = false
  getList()
}

/**
 * 删除所有已读消息
 */
const deleteAll = () => {
  deleteAllApi().then((r) => {
      message.showApiSuccess(null, r, 'api.message.deletedRead')
      confirmDialogDisplay.value = false
      emit('deleteAll')
      autoSelected.value = false
      getList()
      bus.emit('update:Unread')
    })
}


const readAll = () => {
  readAllApi().then((r) => {
      message.showApiSuccess(null, r, 'api.message.readAll')
      getList()
      /*触发全局事件，更新未读消息数量*/
      bus.emit('update:Unread')
    })
}

/**
 * 服务端详情读取成功后再反映已读状态，避免详情请求失败时本地和服务端不一致。
 */
const markRead = (id: string | number) => {
  const item = messageList.value.find((candidate) => candidate.id === id)
  if (!item || item.read) return
  item.read = true
  data.value.unread = Math.max(0, data.value.unread - 1)
  data.value.read += 1
  bus.emit('update:Unread')
}

const onSelect = (id: string | number) => {
  emit('select', id)
}
/**
 * 分页
 * @param current
 */
const handlePageChange = (current: number) => {
  currentPage.value = current
  getList()
}

const handleToggleDrawer = () => {
  drawer.value = !drawer.value
}

const handleUpdateMessage = () => {
  getList()
}

const refreshAndSelectFirst = () => {
  autoSelected.value = false
  getList()
}

onMounted(() => {
  getList()
  bus.on(bus_constant.TO_MESSAGE, handleToggleDrawer)
  bus.on(bus_constant.UPDATE_MESSAGE, handleUpdateMessage)
})

onUnmounted(() => {
  debouncedKeywordSearch.cancel()
  bus.off(bus_constant.TO_MESSAGE, handleToggleDrawer)
  bus.off(bus_constant.UPDATE_MESSAGE, handleUpdateMessage)
})

defineExpose({
  getList,
  refreshAndSelectFirst,
  markRead,
});


</script>

<style scoped>

.message-drawer :deep(.v-navigation-drawer__content) {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.message-search {
  flex: 0 0 auto;
  padding: 14px 16px 6px;
}

.message-search :deep(.v-field) {
  border-radius: 8px;
}

.message-toolbar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 16px 10px;
}

.message-filter {
  flex: 1 1 auto;
  min-width: 0;
}

.message-filter :deep(.v-btn) {
  flex: 1 1 0;
  min-width: 0;
  height: 32px;
  padding: 0 8px;
  letter-spacing: 0;
  text-transform: none;
}

.message-filter__label {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  overflow: hidden;
  font-size: 13px;
  line-height: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.message-filter__count {
  margin-left: 2px;
  color: rgba(var(--v-theme-on-surface), 0.62);
}

.message-actions {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.message-action {
  border-radius: 8px;
  letter-spacing: 0;
}

.content {
  flex: 1 1 auto;
  min-height: 0;
  margin: 0;
}

.message-empty-state {
  width: 100%;
  min-height: 230px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 10px;
  color: rgba(var(--v-theme-on-surface), 0.62);
  text-align: center;
}

.message-empty-state .v-btn {
  border-radius: 8px;
  letter-spacing: 0;
}

.table {
  width: 100%;
}

</style>

<template>
  <div class="main">
    <v-table class="table" fixed-header>
      <thead>
      <tr>
        <th class="table-header">{{ t('messages.fields.title') }}</th>
        <th class="table-header">{{ t('common.fields.time') }}</th>
      </tr>
      </thead>
      <tbody>
      <tr class="msg-row"
          v-for="(item) in list"
          @click="eva => { onClick(item.id) }"
          :key="item.id"
          :class="{ 'active': activeId === item.id }">
        <td>
          <span class="title" :title="item.title">
              <v-badge v-if="!item.read" color="error" dot>
                <v-icon :icon="item.read ? 'mdi-email-open' : 'mdi-email'"></v-icon>
              </v-badge>
              <v-icon v-else :icon="item.read ? 'mdi-email-open' : 'mdi-email'"></v-icon>
              {{ item.title }}
              <v-icon
                v-if="item.linkUrl"
                class="title__link"
                icon="mdi-link-variant"
                size="14"
                :aria-label="t('messages.fields.hasLink')"
              />
            </span>
        </td>
        <td class="td-date">
          <span class="date">
            {{ displayDateTime(item.createTime) }}
          </span>
        </td>
      </tr>
      </tbody>
    </v-table>
    <div class="footer">
      <v-pagination
        color="#1867C0FF"
        v-model="pageData.currentPage"
        v-if="pageData.maxPage>1"
        :length="pageData.maxPage"
        size="small"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import {ref, watch} from 'vue';
import {useI18n} from "vue-i18n";
import { displayBrowserDateTime } from "@/shared/time/datetime";

const activeId = ref()
const {t} = useI18n()
const displayDateTime = (value: string | null | undefined) => displayBrowserDateTime(value, value || '--')
interface MessageListItem {
  id: string | number
  title: string
  read: boolean
  createTime: string
  linkUrl?: string
}

const props = withDefaults(defineProps<{
  list?: MessageListItem[]
  total?: number
  currentPage?: number
}>(), {
  list: () => [],
  total: 0,
  currentPage: 1,
})
const list = ref(props.list)
const pageData = ref({
  currentPage: props.currentPage,
  maxPage: props.total,
})

const emit = defineEmits<{
  select: [id: string | number]
  pageChange: [page: number]
}>()
/**
 * 向父组件发送点击事件
 * @param {Number}id
 */
const onClick = (id: string | number) => {
  if (activeId.value !== id) emit('select', id)
  activeId.value = (id === activeId.value ? null : id)
}

const setActive = (id: string | number | null) => {
  activeId.value = id
}

watch(() => props.list, (n) => {
  list.value = n
})

watch(() => pageData.value.currentPage, (val) => {
  emit('pageChange', val)
})
watch(() => props.total, (n) => {
  pageData.value.maxPage = n
})
watch(() => props.currentPage, (n) => {
  pageData.value.currentPage = n
})

defineExpose({
  setActive,
})
</script>


<style scoped>
.main {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.table {
  /*滚动条隐藏*/
  height: 97%;
}

.footer {
  height: 3%;
}

.table-header {
  text-align: center;
}

.table-header:first-child {
  max-width: 30%;
}

.title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  display: inline-block;
  max-width: 150px;
}

.title__link {
  margin-left: 4px;
  vertical-align: middle;
  opacity: 0.7;
}

.td-date {
  padding-right: 0;
}

.date {
  font-size: 0.8em;
}

.msg-row {
  transition: transform var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)), opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.msg-row:hover {
  box-shadow: 0 0 10px rgba(0, 0, 0, 0.1);
  /*transform: translateY(-2px);*/
}


.msg-row.active {
  box-shadow: 0 0 15px rgba(0, 0, 0, 0.3);
  background-color: rgb(24, 103, 192, 0.3);
  /*color: white;*/
  /*background: rgba(0, 0, 0, 0.05);*/
  /*transform: scale(0.9);*/
}

</style>

<style scoped>
/*隐藏滚动条*/
.v-table__wrapper {
  overflow: hidden;
  scrollbar-width: none;
  -ms-overflow-style: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

/*鼠标滑到时显示滚动条*/

.v-table__wrapper:hover{
  overflow: auto;
}
.v-table__wrapper::-webkit-scrollbar {
  width: 10px;
  height: 10px;
}
</style>

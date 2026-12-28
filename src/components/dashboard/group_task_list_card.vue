<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import format from "@/scripts/utils/format";
import { displayBrowserDateTime } from "@/shared/time/datetime";
import NotData from "@/components/emptyState/notData.vue";
import {getListApi} from "@/shared/api/clusterTask";

export default defineComponent({
  name: "group_task_list_card",
  components: {NotData},
  data() {
    return {
      data: [],
      loading: true
    }
  },
  created() {
    this.getTasks()
  },
  methods: {
    getTasks() {
      this.loading = true
      getListApi({page: 1, pageSize: 5}).then(r => {
        this.data = Array.isArray(r.data?.list) ? r.data.list : []
      }).catch((err) => { console.warn('加载任务列表失败:', err) }).finally(() => {
        this.loading = false
      })
    },
    formatDuration(seconds) {
      return format.secondToStr(seconds, this.$t)
    },
    getWeekText(week = []) {
      let text = []
      for (let w of week) {
        switch (w) {
          case 1:
            text.push(this.$t('cluster.task.schedule.weekdays.monday'))
            break
          case 2:
            text.push(this.$t('cluster.task.schedule.weekdays.tuesday'))
            break
          case 3:
            text.push(this.$t('cluster.task.schedule.weekdays.wednesday'))
            break
          case 4:
            text.push(this.$t('cluster.task.schedule.weekdays.thursday'))
            break
          case 5:
            text.push(this.$t('cluster.task.schedule.weekdays.friday'))
            break
          case 6:
            text.push(this.$t('cluster.task.schedule.weekdays.saturday'))
            break
          case 7:
            text.push(this.$t('cluster.task.schedule.weekdays.sunday'))
            break
        }
      }
      return text
    },
    getTypeMeta(item) {
      if (item.exec_type === 'interval') {
        return {
          color: 'info',
          icon: 'mdi-timer-sync-outline',
          text: this.$t('dashboard.clusterTasks.interval')
        }
      }
      if (item.exec_type === 'date-time') {
        return {
          color: 'primary',
          icon: 'mdi-calendar-clock',
          text: this.$t('dashboard.clusterTasks.dateTime')
        }
      }
      return {
        color: 'success',
        icon: 'mdi-calendar-refresh-outline',
        text: this.$t('dashboard.clusterTasks.cycle')
      }
    },
    getRunTimeText(item) {
      if (item.exec_type === 'interval') return this.formatDuration(item.interval || 0)
      if (item.exec_type === 'date-time') return displayBrowserDateTime(item.that_time, this.$t('common.fields.unknown'))
      if (item.exec_type === 'cycle') return item.cycle?.time || this.$t('common.fields.unknown')
      return this.$t('common.fields.unknown')
    },
    openTask(item) {
      this.$router.push({name: 'clusterTask', query: {search: item.name}})
    }
  }
})
</script>

<template>
  <div class="task-list">
    <template v-if="loading">
      <div v-for="i in 3" :key="i" class="task-item task-item--loading">
        <v-skeleton-loader class="task-item__skeleton" type="list-item-two-line"/>
      </div>
    </template>

    <template v-else-if="data.length > 0">
      <article
        v-for="item in data"
        :key="item.uuid || item.id"
        class="task-item"
        @click="openTask(item)"
      >
        <div class="task-item__top">
          <strong>{{ item.name }}</strong>
          <v-chip
            :color="item.enable ? 'success' : 'default'"
            label
            size="x-small"
            variant="tonal"
          >
            {{ item.enable ? $t('dashboard.clusterTasks.enabled') : $t('dashboard.clusterTasks.disabled') }}
          </v-chip>
        </div>
        <div class="task-item__meta">
          <v-chip
            :color="getTypeMeta(item).color"
            label
            size="small"
            variant="tonal"
          >
            <v-icon :icon="getTypeMeta(item).icon" size="14" start/>
            {{ getTypeMeta(item).text }}
          </v-chip>
          <span class="task-item__time">
            <v-icon icon="mdi-clock-outline" size="14"/>
            {{ getRunTimeText(item) }}
          </span>
        </div>
        <div v-if="item.exec_type === 'cycle'" class="task-item__week">
          <v-chip
            v-for="t in getWeekText(item.cycle?.week)"
            :key="t"
            color="success"
            label
            size="x-small"
            variant="tonal"
          >
            {{ t }}
          </v-chip>
        </div>
      </article>
    </template>

    <not-data illustration="no-scheduled-jobs" v-else/>
  </div>
</template>

<style scoped>
.task-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.task-item {
  padding: 12px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.26);
  cursor: pointer;
}

.task-item__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
}

.task-item__top strong {
  overflow: hidden;
  font-size: 14px;
  font-weight: 750;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-item__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.task-item__time {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  gap: 4px;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
}

.task-item__week {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.task-item--loading {
  cursor: default;
}

.task-item__skeleton {
  background: transparent;
}
</style>

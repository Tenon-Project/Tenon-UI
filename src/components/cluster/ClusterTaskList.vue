<template>
  <v-table v-if="list.length > 0">
    <thead>
    <tr>
      <th class="text-left">
        {{ t('cluster.task.fields.name') }}
      </th>
      <th class="text-left">
        {{ t('cluster.task.fields.cluster') }}
      </th>
      <th class="text-left">
        {{ t('cluster.task.fields.runCount') }}
      </th>
      <th class="text-left">
        {{ t('cluster.task.fields.type') }}
      </th>

      <th class="text-left">
        {{ t('cluster.task.fields.runTime') }}
      </th>
      <th class="text-left">
        {{ t('cluster.task.fields.nextRun') }}
      </th>
      <th class="text-left">
        {{ t('cluster.task.fields.enabled') }}
      </th>
      <th class="text-center">
        {{ t('common.fields.actions') }}
      </th>
    </tr>
    </thead>
    <tbody>
    <tr
      v-for="item in list"
      :key="item.name"
    >
      <td>
        <div class="task-name-cell">
          <span>{{ item.name }}</span>
          <v-chip
            v-if="item.suspend_reason"
            size="x-small"
            color="warning"
            variant="tonal"
          >
            {{ t('cluster.task.guard.suspended') }}
          </v-chip>
          <v-chip
            v-if="item.guard"
            size="x-small"
            color="info"
            variant="tonal"
            class="task-name-cell__guard"
            @click="openGuard(item.guard)"
          >
            {{ guardLabel(item.guard) }}
          </v-chip>
        </div>
        <div v-if="item.owner_name" class="task-name-cell__owner">
          {{ t('cluster.task.fields.owner') }}: {{ item.owner_name }}
        </div>
        <div v-if="item.suspend_reason" class="task-name-cell__reason">
          {{ suspendReasonText(item.suspend_reason) }}
        </div>
      </td>
      <td>{{ item.node_group_name }}</td>
      <td>{{ item.exec_count === null ? t('cluster.task.schedule.unlimited') : item.exec_count }}</td>
      <td>
        <span v-if="item.exec_type === 'interval'">
          {{ t('cluster.task.schedule.interval') }}
        </span>
        <span v-if="item.exec_type === 'date-time'">
          {{ t('cluster.task.schedule.dateTime') }}
        </span>
        <span v-if="item.exec_type === 'cycle'">
          {{ t('cluster.task.schedule.recurring') }}
        </span>
      </td>
      <td v-if="item.exec_type === 'interval'">{{ format.secondToStr(item.interval, t) }}</td>
      <td v-if="item.exec_type === 'date-time'">{{ displayDateTime(item.that_time) }}</td>
      <td v-if="item.exec_type === 'cycle'">
        {{ t('cluster.task.schedule.at') }}
        <v-tooltip location="top">
          <v-chip
            v-for="(t, tIdx) in getWeekText(item.cycle.week)"
            :key="tIdx"
            class="week-chip"
            color="green">
            {{ t }}
          </v-chip>
          <template #activator="{props}">
            <VIcon v-bind="props">mdi-information-outline</VIcon>
          </template>
        </v-tooltip>
        {{ t('cluster.task.schedule.of') }}
        {{ item.cycle.time }}
      </td>
      <td>{{ displayDateTime(item.next_run) }}</td>
      <td>
        <v-checkbox
          :model-value="item.enable"
          @click="changeEnable(item)"
          hide-details
        />
      </td>
      <td class="text-center">
        <v-btn variant="text" @click="$emit('onEdit',item.uuid)">{{ t('common.actions.edit') }}</v-btn>
        <v-btn variant="text" @click="$emit('onShow',item.uuid)">{{ t('common.actions.detail') }}</v-btn>
        <v-btn variant="text" color="primary" v-if="item.latest_batch_id" @click="$emit('onShowDiff', item.uuid, item.latest_batch_id)">
          {{ t('cluster.task.actions.batchDiff') }}
        </v-btn>
        <v-btn variant="text" color="error" @click="$emit('onDelete',item.uuid)">{{ t('common.actions.delete') }}</v-btn>
      </td>
    </tr>
    </tbody>
  </v-table>
  <not-data illustration="no-scheduled-jobs" v-else/>
</template>

<script setup lang="ts">
import format from "@/scripts/utils/format";
import NotData from "@/components/emptyState/notData.vue";
import { displayBrowserDateTime } from "@/shared/time/datetime";
import {useI18n} from "vue-i18n";

const {t} = useI18n()
const displayDateTime = (value: string | null | undefined) => displayBrowserDateTime(value, value || '-')
interface ClusterTaskCycle {
  week: number[]
  time: string
}
interface ClusterTaskGuardRef {
  guard_id: string
  subsystem: 'confirm' | 'approval' | string
  status: string
}
interface ClusterTaskItem {
  uuid: string
  name: string
  node_group_name: string
  exec_count: number | null
  exec_type: 'interval' | 'date-time' | 'cycle' | string
  interval: number
  that_time: string
  cycle: ClusterTaskCycle
  enable: boolean
  next_run?: string | null
  skip_if_running?: boolean
  latest_batch_id?: string | null
  owner_id?: number | null
  owner_name?: string
  suspend_reason?: string
  guard?: ClusterTaskGuardRef | null
}

const guardLabel = (guard: ClusterTaskGuardRef) => {
  if (guard.subsystem === 'confirm') {
    if (guard.status === 'challenged') return t('cluster.task.guard.pendingConfirm')
    if (guard.status === 'confirmed' || guard.status === 'cooling') {
      return t('cluster.task.guard.cooling')
    }
  }
  if (guard.status === 'approved' || guard.status === 'dispatched') {
    return t('cluster.task.guard.approved')
  }
  if (guard.status === 'assessing') return t('cluster.task.guard.assessing')
  return t('cluster.task.guard.pendingApproval')
}

const suspendReasonText = (reason: string) => {  const keys: Record<string, string> = {
    owner_invalid: 'cluster.task.guard.reasonOwnerInvalid',
    schedule_not_approved: 'cluster.task.guard.reasonNotApproved',
    schedule_push_failed: 'cluster.task.guard.reasonPushFailed',
    guard_unavailable: 'cluster.task.guard.reasonGuardUnavailable',
  }
  const key = keys[reason]
  return key ? t(key) : reason
}

const openGuard = (guard: ClusterTaskGuardRef) => {
  emit('openGuard', guard)
}

const emit = defineEmits<{
  changeEnable: [uuid: string]
  onDelete: [uuid: string]
  onShow: [uuid: string]
  onEdit: [uuid: string]
  onShowDiff: [uuid: string, batchId: string]
  openGuard: [guard: ClusterTaskGuardRef]
}>()
withDefaults(defineProps<{
  list: ClusterTaskItem[]
}>(), {
  list: () => [],
})
/**
 * 获取周文本
 * @param week
 */
const getWeekText = (week: number[] = []) => {
  const text: string[] = []
  for (let w of week) {
    switch (w) {
      case 1:
        text.push(t('cluster.task.schedule.weekdays.monday'))
        break
      case 2:
        text.push(t('cluster.task.schedule.weekdays.tuesday'))
        break
      case 3:
        text.push(t('cluster.task.schedule.weekdays.wednesday'))
        break
      case 4:
        text.push(t('cluster.task.schedule.weekdays.thursday'))
        break
      case 5:
        text.push(t('cluster.task.schedule.weekdays.friday'))
        break
      case 6:
        text.push(t('cluster.task.schedule.weekdays.saturday'))
        break
      case 7:
        text.push(t('cluster.task.schedule.weekdays.sunday'))
        break
    }
  }
  return text
}

/**
 * 改变任务启用状态
 */
const changeEnable = ({uuid}: ClusterTaskItem) => {
  emit('changeEnable', uuid)
}
</script>


<style scoped>
.week-chip {
  margin: 2px;
}

.task-name-cell {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.task-name-cell__guard {
  cursor: pointer;
}

.task-name-cell__owner,
.task-name-cell__reason {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  line-height: 18px;
}

.task-name-cell__reason {
  color: rgb(var(--v-theme-warning));
}
</style>

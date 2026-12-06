<template>
  <v-dialog
    :model-value="status"
    persistent
    scrollable
    width="calc(100vw - 32px)"
    max-width="900"
  >
    <v-card class="cluster-task-dialog__card">
      <v-card-title class="cluster-task-dialog__title">
        {{ title || t('cluster.task.createTitle') }}
      </v-card-title>
      <v-card-text class="cluster-task-dialog__body">
        <div class="cluster-task-form">
          <div class="cluster-task-form__field">
            <v-text-field
              v-model="formData.taskName"
              :label="t('cluster.task.fields.name')"
              :hint="t('cluster.task.form.nameHint')"
              variant="outlined"
              persistent-hint
              :error-messages="errors.taskName"
              @update:model-value="clearError('taskName')"
              required
              density="comfortable"
            />
          </div>
          <div class="cluster-task-form__field">
            <v-autocomplete
              v-model="formData.group"
              variant="outlined"
              density="comfortable"
              :items="groupList"
              item-value="group_id"
              item-title="group_name"
              :label="groupList.length > 0 ? t('cluster.task.form.group') : t('cluster.task.form.noGroup')"
              :hint="t('cluster.task.form.groupHint')"
              persistent-hint
              :error-messages="errors.group"
              @update:search="onSearchGroup"
              @update:model-value="clearError('group')"
              required
            />
          </div>
          <div class="cluster-task-form__field">
            <!--只能输入整数-->
            <v-text-field
              v-model="formData.execCount"
              @input="inputUtil.integer"
              step="1"
              type="number"
              :label="formData.execType === 'date-time' ? t('cluster.task.form.execCountDisabled') : t('cluster.task.form.execCount')"
              :hint="formData.execType === 'date-time' ? t('cluster.task.form.execCountDisabledHint') : t('cluster.task.form.execCountHint')"
              variant="outlined"
              persistent-hint
              :disabled="formData.execType === 'date-time'"
              :error-messages="errors.execCount"
              @update:model-value="clearError('execCount')"
              density="comfortable"
            />
          </div>
          <div class="cluster-task-form__field">
            <v-select
              v-model="formData.execType"
              :label="t('cluster.task.form.commandType')"
              :items="execType"
              :hint="t('cluster.task.form.commandTypeHint')"
              variant="outlined"
              persistent-hint
              :error-messages="errors.execType"
              @update:model-value="clearError('execType')"
              density="comfortable"
            />
          </div>
          <div
            v-if="formData.execType === 'interval'"
            class="cluster-task-form__schedule cluster-task-form__schedule--interval cluster-task-form__span-2"
          >
            <IntervalExec v-model="formData.execInterval" />
          </div>
          <div v-if="errors.execInterval.length" class="form-error form-error--wide">
            {{ errors.execInterval[0] }}
          </div>
          <div
            v-if="formData.execType === 'cycle'"
            class="cluster-task-form__schedule cluster-task-form__schedule--cycle cluster-task-form__span-2"
          >
            <CycleExec v-model="formData.execCycle" />
          </div>
          <div v-if="errors.execCycle.length" class="form-error form-error--wide">
            {{ errors.execCycle[0] }}
          </div>
          <div
            v-if="formData.execType === 'date-time'"
            class="cluster-task-form__schedule cluster-task-form__schedule--date-time cluster-task-form__span-2"
          >
            <DateTimeExec v-model="formData.execTime" />
          </div>
          <div v-if="errors.execTime.length" class="form-error form-error--wide">
            {{ errors.execTime[0] }}
          </div>
          <div class="cluster-task-form__field">
            <v-text-field
              v-model="formData.execPath"
              :label="t('cluster.task.form.execPath')"
              :hint="t('cluster.task.form.execPathHint')"
              variant="outlined"
              persistent-hint
              required
              density="comfortable"
            />
          </div>
          <div class="cluster-task-form__field cluster-task-form__toggle">
            <v-checkbox
              v-model="formData.enable"
              hide-details
              :label="t('cluster.task.form.defaultEnabled')"
            />
          </div>
          <div class="cluster-task-form__command cluster-task-form__span-2">
            <ClusterCommand
              v-model="formData.command"
              :error-messages="errors.command"
              :min-height="260"
              @update:model-value="clearError('command')"
            />
          </div>
        </div>
      </v-card-text>
      <v-card-actions class="cluster-task-dialog__actions">
        <v-spacer></v-spacer>
        <v-btn color="green" @click="emit('submit', formData)">{{ t('common.actions.confirm') }}</v-btn>
        <v-btn color="red" @click="emit('close')">{{ t('common.actions.cancel') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import type {PropType} from 'vue'
import IntervalExec from '@/components/cluster/form/IntervalExec.vue'
import inputUtil from '@/scripts/utils/inputUtil'
import CycleExec from '@/components/cluster/form/CycleExec.vue'
import DateTimeExec from '@/components/cluster/form/DateTimeExec.vue'
import ClusterCommand from '@/components/cluster/form/ClusterCommand.vue'
import {useI18n} from 'vue-i18n'

const {t} = useI18n()

type ExecType = 'date-time' | 'cycle' | 'interval' | null
interface ClusterTaskForm {
  taskName: string
  group: string | number | null
  execCount: string
  execType: ExecType
  execTime: string
  execCycle: {
    week: number[]
    time: string
  }
  execInterval: number
  command: string
  execPath: string | null
  enable: boolean
}
type ClusterTaskErrorKey = 'taskName' | 'group' | 'execType' | 'command' | 'execCount' | 'execTime' | 'execCycle' | 'execInterval'
type ClusterTaskErrors = Record<ClusterTaskErrorKey, string[]>
interface NodeGroupOption {
  group_id: string | number
  group_name: string
}

const emit = defineEmits<{
  close: []
  searchGroup: [value: string]
  submit: [data: ClusterTaskForm]
}>()

const defaultFormData = (enable = true): ClusterTaskForm => ({
  taskName: '',
  group: null,
  execCount: '',
  execType: null,
  execTime: '',
  execCycle: {
    week: [],
    time: ''
  },
  execInterval: 0,
  command: '',
  execPath: null,
  enable
})

const props = defineProps({
  status: {
    type: Boolean,
    default: false,
    required: true
  },
  title: {
    type: String,
    default: ''
  },
  groupList: {
    type: Array as PropType<NodeGroupOption[]>,
    default: () => []
  },
  errors: {
    type: Object as PropType<ClusterTaskErrors>,
    default: () => ({
      taskName: [],
      group: [],
      execType: [],
      command: [],
      execCount: [],
      execTime: [],
      execCycle: [],
      execInterval: []
    })
  },
  data: {
    type: Object as PropType<Partial<ClusterTaskForm>>,
    default: () => ({})
  }
})

const execType = computed(() => [
  {
    title: t('cluster.task.schedule.dateTime'),
    value: 'date-time'
  },
  {
    title: t('cluster.task.schedule.recurring'),
    value: 'cycle'
  },
  {
    title: t('cluster.task.schedule.interval'),
    value: 'interval'
  },
])

const formData = ref<ClusterTaskForm>(defaultFormData())

const clearForm = () => {
  formData.value = defaultFormData(false)
}
const clearError = (field: ClusterTaskErrorKey) => {
  props.errors[field] = []
}
const onSearchGroup = (value: string | null) => {
  emit('searchGroup', value ?? '')
}

defineExpose({clearForm, formData})
watch(() => props.data, v => {
  const defaults = defaultFormData()
  formData.value = {
    ...defaults,
    ...v,
    execCycle: {...defaults.execCycle, ...v.execCycle}
  }
}, {immediate: true})
</script>


<style scoped>
.cluster-task-dialog__card {
  max-height: calc(100dvh - 32px);
  min-width: 0;
}

.cluster-task-dialog__title {
  flex: 0 0 auto;
  min-height: 48px;
  padding: 11px 18px;
  white-space: normal;
  word-break: break-word;
}

.cluster-task-dialog__body {
  overflow-y: auto;
  padding: 16px 18px;
}

.cluster-task-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}

.cluster-task-form__field,
.cluster-task-form__schedule,
.cluster-task-form__command {
  min-width: 0;
}

.cluster-task-form__span-2,
.form-error--wide {
  grid-column: 1 / -1;
}

.cluster-task-form__schedule {
  display: grid;
  gap: 20px;
}

.cluster-task-form__schedule--interval {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.cluster-task-form__schedule--cycle {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.cluster-task-form__schedule--date-time {
  grid-template-columns: minmax(0, 1fr);
}

.cluster-task-form__schedule :deep(.form-item) {
  width: 100% !important;
  min-width: 0;
  padding: 0;
}

.cluster-task-form__toggle {
  display: flex;
  align-items: center;
  min-height: 56px;
}

/*
 * 高度由 ClusterCommand 的 min-height 声明，容器不再重复设高，
 * 否则父子各设一次会在编辑器下方留下空白。
 */
.cluster-task-form__command {
  min-width: 0;
}

.form-error {
  min-width: 0;
  color: rgb(var(--v-theme-error));
  font-size: 12px;
  line-height: 18px;
}

.cluster-task-dialog__actions {
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 8px;
  min-height: 48px;
  padding: 10px 18px;
}

@media screen and (max-width: 720px) {
  .cluster-task-dialog__card {
    max-height: calc(100dvh - 16px);
  }

  .cluster-task-dialog__title {
    padding: 10px 14px;
  }

  .cluster-task-dialog__body {
    padding: 14px;
  }

  .cluster-task-form,
  .cluster-task-form__schedule--interval,
  .cluster-task-form__schedule--cycle {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }

  .cluster-task-dialog__actions {
    padding-inline: 16px;
  }

  .cluster-task-dialog__actions :deep(.v-btn) {
    flex: 1 1 120px;
  }
}
</style>

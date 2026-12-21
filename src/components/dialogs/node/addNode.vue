<script setup lang="ts">
import { ref, computed, onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWebsiteSettingStore } from '@/store/webSiteSetting'
import SingleMode from '@/components/dialogs/node/create/single_mode.vue'
import MultipleMode from '@/components/dialogs/node/create/multiple_mode.vue'
import InstallProgressPanel from '@/components/nodeControl/InstallProgressPanel.vue'
import { getNodeInstallTaskApi } from '@/shared/api/node_install'
import {
  installStatusColor,
  isInstallRunningStatus,
  normalizeInstallStatus,
} from '@/shared/node/installSteps'

const { t } = useI18n()
const webSiteSettingStore = useWebsiteSettingStore()

const props = defineProps<{
  flag: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'success', value?: any): void
}>()

const btnLoading = ref(false)
const singleModeForm = ref<InstanceType<typeof SingleMode> | null>(null)
const multipleModeForm = ref<InstanceType<typeof MultipleMode> | null>(null)
const addMode = ref(webSiteSettingStore.viewMode.nodeAddMode)
const multipleAutoInstall = ref(false)

interface BatchInstallTaskRow {
  node_name: string
  node_uuid: string
  task_id: string
  status: string
  error?: string
}

// 多步向导状态（单节点自动安装 / 批量自动安装）
const wizardStep = ref<1 | 2>(1)
const installNodeUuid = ref('')
const installTaskId = ref('')
const installStatus = ref('pending')
const batchInstallTasks = ref<BatchInstallTaskRow[]>([])
const notifiedSuccess = ref(false)

let batchPollTimer: ReturnType<typeof setTimeout> | null = null
let batchPollGeneration = 0

const showInstallProgress = computed(() => wizardStep.value === 2 && Boolean(installTaskId.value))
const showBatchResults = computed(() => wizardStep.value === 2 && batchInstallTasks.value.length > 0 && !installTaskId.value)
const hasBatchList = computed(() => batchInstallTasks.value.length > 0)
const isInstallRunning = computed(() => isInstallRunningStatus(installStatus.value))
const isInstallSuccess = computed(() => normalizeInstallStatus(installStatus.value) === 'success')

function stopBatchPolling() {
  batchPollGeneration += 1
  if (batchPollTimer !== null) {
    clearTimeout(batchPollTimer)
    batchPollTimer = null
  }
}

function isBatchTaskActive(task: BatchInstallTaskRow): boolean {
  if (!task.node_uuid || !task.task_id || task.error) return false
  return isInstallRunningStatus(task.status)
}

async function pollBatchInstallTasks(generation: number) {
  if (generation !== batchPollGeneration || !props.flag) return
  const pending = batchInstallTasks.value.filter(isBatchTaskActive)
  if (pending.length === 0) {
    stopBatchPolling()
    return
  }

  await Promise.allSettled(
    pending.map(async (row) => {
      try {
        const res = await getNodeInstallTaskApi(row.node_uuid, row.task_id)
        if (generation !== batchPollGeneration) return
        const detail = res?.data
        if (!detail) return
        row.status = normalizeInstallStatus(detail.status)
        if (detail.error_message) {
          row.error = String(detail.error_message)
        }
      } catch {
        // 单条轮询偶发失败不中断整批，下轮继续刷新
      }
    }),
  )

  if (generation !== batchPollGeneration || !props.flag) return
  if (batchInstallTasks.value.some(isBatchTaskActive)) {
    batchPollTimer = setTimeout(() => {
      void pollBatchInstallTasks(generation)
    }, 3000)
  } else {
    stopBatchPolling()
  }
}

function startBatchPolling() {
  stopBatchPolling()
  if (!props.flag || !batchInstallTasks.value.some(isBatchTaskActive)) return
  const generation = batchPollGeneration
  batchPollTimer = setTimeout(() => {
    void pollBatchInstallTasks(generation)
  }, 1500)
}

function batchTaskStatusLabel(task: BatchInstallTaskRow): string {
  if (task.error && !task.task_id) return t('node.control.install.status.failed')
  const normalized = normalizeInstallStatus(task.status)
  return t(`node.control.install.status.${normalized}`)
}

function batchTaskChipColor(task: BatchInstallTaskRow): string {
  if (task.error && !task.task_id) return 'error'
  return installStatusColor(task.status)
}

function inspectBatchTask(task: BatchInstallTaskRow) {
  if (!task.node_uuid || !task.task_id) return
  installNodeUuid.value = task.node_uuid
  installTaskId.value = task.task_id
  installStatus.value = normalizeInstallStatus(task.status)
}

function backToBatchList() {
  installNodeUuid.value = ''
  installTaskId.value = ''
  installStatus.value = 'pending'
}

function resetWizardState() {
  stopBatchPolling()
  wizardStep.value = 1
  installNodeUuid.value = ''
  installTaskId.value = ''
  installStatus.value = 'pending'
  batchInstallTasks.value = []
  multipleAutoInstall.value = false
  notifiedSuccess.value = false
}

watch(
  () => props.flag,
  (open) => {
    if (!open) {
      stopBatchPolling()
    }
  },
)

onBeforeUnmount(() => {
  stopBatchPolling()
})

function close() {
  if ((showInstallProgress.value || showBatchResults.value) && !notifiedSuccess.value) {
    emit('success', { install_done: isInstallSuccess.value, node_uuid: installNodeUuid.value })
  }
  resetWizardState()
  emit('close')
}

async function submit() {
  btnLoading.value = true
  if (addMode.value === 'Single') {
    const started = await singleModeForm.value?.submit()
    if (started === false) btnLoading.value = false
  } else if (addMode.value === 'Multiple') {
    multipleModeForm.value?.submit()
  }
}

function onSuccess(args?: any) {
  btnLoading.value = false
  // 批量自动安装：切到第 2 步展示批量任务列表并轮询真实状态
  if (args?.batch_install && Array.isArray(args?.tasks) && args.tasks.length > 0) {
    batchInstallTasks.value = args.tasks.map((task: BatchInstallTaskRow) => ({
      ...task,
      status: task.error && !task.task_id ? 'failed' : normalizeInstallStatus(task.status),
    }))
    notifiedSuccess.value = false
    wizardStep.value = 2
    emit('success', args)
    notifiedSuccess.value = true
    startBatchPolling()
    return
  }
  // 单节点自动安装：切到第 2 步展示安装进度
  if (args?.install && args?.task_id && args?.node_uuid) {
    installNodeUuid.value = args.node_uuid
    installTaskId.value = args.task_id
    installStatus.value = 'pending'
    notifiedSuccess.value = false
    wizardStep.value = 2
    return
  }
  // 非自动安装：走原流程（父组件打开 NodeConfigGuide）
  emit('success', args)
  close()
}

function onCreatedRefresh(payload: { node_uuid?: string; node_name?: string }) {
  emit('success', { created_only: true, ...payload })
}

function onError() {
  btnLoading.value = false
}

function onInstallStatusChange(status: string) {
  installStatus.value = status
  if (installTaskId.value && batchInstallTasks.value.length > 0) {
    const matched = batchInstallTasks.value.find((row) => row.task_id === installTaskId.value)
    if (matched) {
      matched.status = normalizeInstallStatus(status)
    }
  }
  if (status === 'success' && !notifiedSuccess.value) {
    notifiedSuccess.value = true
    emit('success', { install_done: true, node_uuid: installNodeUuid.value })
  }
}

function onInstallTaskChange(newTaskId: string) {
  if (installTaskId.value && batchInstallTasks.value.length > 0) {
    const matched = batchInstallTasks.value.find((row) => row.task_id === installTaskId.value)
    if (matched) {
      matched.task_id = newTaskId
      matched.status = 'pending'
      matched.error = undefined
    }
  }
  installTaskId.value = newTaskId
  installStatus.value = 'pending'
  notifiedSuccess.value = false
}

function onInstallFinished() {
  if (!notifiedSuccess.value) {
    notifiedSuccess.value = true
    emit('success', { install_done: isInstallSuccess.value, node_uuid: installNodeUuid.value })
  }
  resetWizardState()
  emit('close')
}

function backToFill() {
  if (!notifiedSuccess.value) {
    emit('success', { install_done: isInstallSuccess.value, node_uuid: installNodeUuid.value })
  }
  resetWizardState()
}
</script>

<template>
  <v-dialog
    max-width="960px"
    width="min(960px, calc(100vw - 32px))"
    persistent
    :model-value="flag"
    scrollable
  >
    <v-card class="add-node-dialog">
      <v-card-title class="add-node-dialog__title">
        <div class="add-node-dialog__title-left">
          <span>{{ showInstallProgress ? t('node.control.install.wizard.steps.progress') : t('node.create.title') }}</span>
        </div>
        <v-btn icon="mdi-close" size="small" variant="text" rounded="lg" :aria-label="t('common.actions.close')" @click="close" />
      </v-card-title>

      <v-card-text v-if="showInstallProgress" class="add-node-dialog__body add-node-dialog__body--progress">
        <InstallProgressPanel
          :node-uuid="installNodeUuid"
          :task-id="installTaskId"
          @status-change="onInstallStatusChange"
          @task-change="onInstallTaskChange"
          @success="onInstallFinished"
        />
      </v-card-text>

      <v-card-text v-else-if="showBatchResults" class="add-node-dialog__body">
        <v-alert type="info" variant="tonal" density="compact" class="mb-3">
          {{ t('node.control.install.wizard.batchSubmittedSummary', { count: batchInstallTasks.length }) }}
        </v-alert>
        <v-table density="compact" class="border rounded">
          <thead>
            <tr>
              <th>{{ t('node.fields.name') }}</th>
              <th>{{ t('common.fields.status') }}</th>
              <th>{{ t('node.control.install.tasks.fields.result') }}</th>
              <th class="text-right">{{ t('node.list.table.actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="task in batchInstallTasks" :key="task.node_uuid || task.node_name">
              <td class="font-weight-medium">{{ task.node_name }}</td>
              <td>
                <v-chip size="x-small" variant="tonal" :color="batchTaskChipColor(task)">
                  {{ batchTaskStatusLabel(task) }}
                </v-chip>
              </td>
              <td class="text-caption text-medium-emphasis">{{ task.error || task.task_id || '--' }}</td>
              <td class="text-right">
                <v-btn
                  v-if="task.node_uuid && task.task_id"
                  data-testid="batch-task-inspect-btn"
                  size="x-small"
                  variant="text"
                  color="primary"
                  @click="inspectBatchTask(task)"
                >
                  {{ t('node.control.install.wizard.steps.progress') }}
                </v-btn>
              </td>
            </tr>
          </tbody>
        </v-table>
      </v-card-text>

      <template v-else>
        <v-tabs v-model="addMode" class="add-node-dialog__tabs" density="comfortable">
          <v-tab value="Single">{{ t('node.create.single') }}</v-tab>
          <v-tab value="Multiple">{{ t('node.create.multiple') }}</v-tab>
        </v-tabs>

        <v-card-text class="add-node-dialog__body">
          <v-tabs-window v-model="addMode">
            <v-tabs-window-item value="Single">
              <SingleMode
                ref="singleModeForm"
                @success="onSuccess"
                @created-refresh="onCreatedRefresh"
                @error="onError"
              />
            </v-tabs-window-item>

            <v-tabs-window-item value="Multiple">
              <MultipleMode
                ref="multipleModeForm"
                @success="onSuccess"
                @error="onError"
                @update:auto-install="(val) => { multipleAutoInstall = Boolean(val) }"
              />
            </v-tabs-window-item>
          </v-tabs-window>
        </v-card-text>
        <v-card-actions class="add-node-dialog__actions">
          <v-spacer />
          <v-btn variant="text" @click="close">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn
            data-testid="add-node-submit-btn"
            :loading="btnLoading"
            color="primary"
            variant="flat"
            rounded="lg"
            @click="submit"
          >
            {{ addMode === 'Multiple'
              ? (multipleAutoInstall ? t('node.control.install.wizard.batchStartInstall') : t('node.create.saveAndDownloadConfig'))
              : t('common.actions.confirm') }}
          </v-btn>
        </v-card-actions>
      </template>

      <v-card-actions v-if="showBatchResults" class="add-node-dialog__actions">
        <v-spacer />
        <v-btn color="primary" variant="flat" @click="close">{{ t('common.actions.close') }}</v-btn>
      </v-card-actions>

      <v-card-actions v-if="showInstallProgress" class="add-node-dialog__actions add-node-dialog__actions--progress">
        <div v-if="isInstallRunning" class="add-node-dialog__bg-hint">
          <v-icon icon="mdi-information-outline" size="15" />
          <span>{{ t('node.control.install.wizard.backgroundHint') }}</span>
        </div>
        <v-spacer />
        <div class="add-node-dialog__progress-btns">
          <v-btn
            v-if="hasBatchList"
            data-testid="back-to-batch-list-btn"
            variant="tonal"
            rounded="lg"
            prepend-icon="mdi-arrow-left"
            @click="backToBatchList"
          >
            {{ t('node.control.install.wizard.backToBatchList') }}
          </v-btn>
          <v-btn
            v-else
            variant="text"
            rounded="lg"
            prepend-icon="mdi-plus"
            @click="backToFill"
          >
            {{ t('node.control.install.wizard.continueAdd') }}
          </v-btn>
          <v-btn
            :color="isInstallSuccess ? 'primary' : undefined"
            :variant="isInstallSuccess ? 'flat' : 'tonal'"
            rounded="lg"
            @click="onInstallFinished"
          >
            {{ isInstallRunning ? t('node.control.install.wizard.runInBackground') : t('common.actions.close') }}
          </v-btn>
        </div>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.add-node-dialog {
  border-radius: 10px;
  overflow: hidden;
}

.add-node-dialog__title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 48px;
  padding: 11px 18px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
  font-size: 15.5px;
  font-weight: 650;
  line-height: 1.35;
}

.add-node-dialog__title-left {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  min-width: 0;
}

.add-node-dialog__tabs {
  padding: 0 18px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
}

.add-node-dialog__body {
  padding: 16px 18px 8px;
}

.add-node-dialog__body--progress {
  padding: 18px;
}

.add-node-dialog__actions {
  position: sticky;
  bottom: 0;
  z-index: 1;
  min-height: 48px;
  padding: 10px 18px;
  border-top: 1px solid rgba(var(--v-border-color), 0.12);
  background: rgb(var(--v-theme-surface));
}

.add-node-dialog__actions--progress {
  gap: 12px;
  flex-wrap: wrap;
}

.add-node-dialog__bg-hint {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.58);
}

.add-node-dialog__progress-btns {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

@media screen and (max-width: 640px) {
  .add-node-dialog__title,
  .add-node-dialog__tabs,
  .add-node-dialog__body,
  .add-node-dialog__body--progress,
  .add-node-dialog__actions {
    padding-left: 14px;
    padding-right: 14px;
  }

  .add-node-dialog__bg-hint {
    width: 100%;
  }

  .add-node-dialog__progress-btns {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>

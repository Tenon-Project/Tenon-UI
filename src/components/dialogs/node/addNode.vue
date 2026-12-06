<script setup lang="ts">
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWebsiteSettingStore } from '@/store/webSiteSetting'
import SingleMode from '@/components/dialogs/node/create/single_mode.vue'
import MultipleMode from '@/components/dialogs/node/create/multiple_mode.vue'
import InstallProgressPanel from '@/components/nodeControl/InstallProgressPanel.vue'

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

// 多步向导状态（单节点自动安装时）
const wizardStep = ref<1 | 2>(1)
const installNodeUuid = ref('')
const installTaskId = ref('')
const installNodeName = ref('')
const installStatus = ref('pending')
const notifiedSuccess = ref(false)

const showInstallProgress = computed(() => wizardStep.value === 2 && Boolean(installTaskId.value))
const isInstallRunning = computed(() => ['pending', 'running', 'waiting_online'].includes(installStatus.value))
const isInstallSuccess = computed(() => installStatus.value === 'success')

function resetWizardState() {
  wizardStep.value = 1
  installNodeUuid.value = ''
  installTaskId.value = ''
  installNodeName.value = ''
  installStatus.value = 'pending'
  notifiedSuccess.value = false
}

function close() {
  if (showInstallProgress.value && !notifiedSuccess.value) {
    emit('success', { install_done: isInstallSuccess.value, node_uuid: installNodeUuid.value })
  }
  resetWizardState()
  emit('close')
}

function submit() {
  if (addMode.value === 'Single') {
    singleModeForm.value?.submit()
  } else if (addMode.value === 'Multiple') {
    btnLoading.value = true
    multipleModeForm.value?.submit()
  }
}

function onSuccess(args?: any) {
  btnLoading.value = false
  // 单节点自动安装：切到第 2 步展示安装进度
  if (args?.install && args?.task_id && args?.node_uuid) {
    installNodeUuid.value = args.node_uuid
    installTaskId.value = args.task_id
    installNodeName.value = args.node_name || ''
    installStatus.value = 'pending'
    notifiedSuccess.value = false
    wizardStep.value = 2
    return
  }
  // 非自动安装：走原流程（父组件打开 NodeConfigGuide）
  emit('success', args)
  close()
}

function onError() {
  btnLoading.value = false
}

function onInstallStatusChange(status: string) {
  installStatus.value = status
  if (status === 'success' && !notifiedSuccess.value) {
    notifiedSuccess.value = true
    emit('success', { install_done: true, node_uuid: installNodeUuid.value })
  }
}

function onInstallTaskChange(newTaskId: string) {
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
          <div v-if="showInstallProgress" class="add-node-dialog__wizard-steps">
            <span class="add-node-dialog__wizard-step add-node-dialog__wizard-step--done">
              <v-icon icon="mdi-check-circle" size="14" />
              {{ t('node.control.install.wizard.steps.fill') }}
            </span>
            <v-icon icon="mdi-chevron-right" size="14" class="add-node-dialog__wizard-sep" />
            <span class="add-node-dialog__wizard-step add-node-dialog__wizard-step--active">
              <span class="add-node-dialog__wizard-num">2</span>
              {{ t('node.control.install.wizard.steps.progress') }}
            </span>
          </div>
        </div>
        <v-btn icon="mdi-close" size="small" variant="text" rounded="lg" :aria-label="t('common.actions.close')" @click="close" />
      </v-card-title>

      <v-card-text v-if="showInstallProgress" class="add-node-dialog__body add-node-dialog__body--progress">
        <InstallProgressPanel
          :node-uuid="installNodeUuid"
          :task-id="installTaskId"
          :node-name="installNodeName"
          @status-change="onInstallStatusChange"
          @task-change="onInstallTaskChange"
          @success="onInstallFinished"
        />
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
                @error="onError"
              />
            </v-tabs-window-item>

            <v-tabs-window-item value="Multiple">
              <MultipleMode
                ref="multipleModeForm"
                @success="onSuccess"
                @error="onError"
              />
            </v-tabs-window-item>
          </v-tabs-window>
        </v-card-text>
        <v-card-actions class="add-node-dialog__actions">
          <v-spacer />
          <v-btn variant="text" @click="close">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn :loading="btnLoading" color="primary" variant="flat" rounded="lg" @click="submit">
            {{ addMode === 'Multiple' ? t('node.create.saveAndDownloadConfig') : t('common.actions.confirm') }}
          </v-btn>
        </v-card-actions>
      </template>

      <v-card-actions v-if="showInstallProgress" class="add-node-dialog__actions add-node-dialog__actions--progress">
        <div v-if="isInstallRunning" class="add-node-dialog__bg-hint">
          <v-icon icon="mdi-information-outline" size="15" />
          <span>{{ t('node.control.install.wizard.backgroundHint') }}</span>
        </div>
        <v-spacer />
        <div class="add-node-dialog__progress-btns">
          <v-btn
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

.add-node-dialog__wizard-steps {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 500;
}

.add-node-dialog__wizard-step {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: rgba(var(--v-theme-on-surface), 0.56);
}

.add-node-dialog__wizard-step--done {
  color: rgb(var(--v-theme-success));
}

.add-node-dialog__wizard-step--active {
  color: rgb(var(--v-theme-primary));
  font-weight: 600;
}

.add-node-dialog__wizard-num {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10.5px;
  font-weight: 700;
  background: rgba(var(--v-theme-primary), 0.16);
  color: rgb(var(--v-theme-primary));
}

.add-node-dialog__wizard-sep {
  opacity: 0.4;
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

  .add-node-dialog__wizard-steps {
    display: none;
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

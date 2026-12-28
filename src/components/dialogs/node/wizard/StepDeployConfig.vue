<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SafeConfigSelector from '@/components/dialogs/node/wizard/SafeConfigSelector.vue'
import SshConnectionForm from '@/components/dialogs/node/wizard/SshConnectionForm.vue'
import type {
  BatchNodeDraft,
  DeployStrategy,
  ManualPlatformKey,
  SshConnectionDraft,
  WizardAddMode,
} from '@/components/dialogs/node/wizard/types'
import { normalizeSafeConfig, type NodeSafeConfig, type SafeConfigPresetKey } from '@/scripts/node/nodeConfig'

const props = withDefaults(defineProps<{
  mode: WizardAddMode
  strategy: DeployStrategy
  sshDraft: SshConnectionDraft
  safeConfig: NodeSafeConfig
  manualPlatform: ManualPlatformKey
  singleNodeName: string
  batchRows: BatchNodeDraft[]
  canRemoteInstall: boolean
}>(), {
  canRemoteInstall: true,
})

const emit = defineEmits<{
  (e: 'update:strategy', value: DeployStrategy): void
  (e: 'update:sshDraft', value: SshConnectionDraft): void
  (e: 'update:safeConfig', value: NodeSafeConfig): void
  (e: 'update:manualPlatform', value: ManualPlatformKey): void
  (e: 'apply-batch-hosts', pattern: string, startIp: number): void
}>()

const { t } = useI18n()

const sshFormRef = ref<InstanceType<typeof SshConnectionForm> | null>(null)
const batchHostPattern = ref('')
const batchHostStart = ref(10)
const batchHostError = ref('')

const strategyCards: Array<{ key: DeployStrategy; icon: string }> = [
  { key: 'ssh', icon: 'mdi-cloud-download-outline' },
  { key: 'manual', icon: 'mdi-file-code-outline' },
  { key: 'defer', icon: 'mdi-clock-outline' },
]

const platformOptions: Array<{ key: ManualPlatformKey; label: string; icon: string }> = [
  { key: 'linux:x86_64', label: 'Linux x86_64', icon: 'mdi-linux' },
  { key: 'linux:aarch64', label: 'Linux arm64', icon: 'mdi-linux' },
  { key: 'linux:loongarch64', label: 'Linux LoongArch', icon: 'mdi-linux' },
  { key: 'windows:x86_64', label: 'Windows x64', icon: 'mdi-microsoft-windows' },
]

const missingHostCount = computed(() => props.batchRows.filter((row) => !row.sshHost.trim()).length)

function selectStrategy(key: DeployStrategy) {
  if (key === 'ssh' && !props.canRemoteInstall) return
  emit('update:strategy', key)
}

function handlePresetChange(preset: SafeConfigPresetKey) {
  // 联动：选中 Docker 宿主机预设时自动同步开启 Docker 安装开关；切最小只读时关闭
  if (preset === 'docker_host' && !props.sshDraft.enableDocker) {
    emit('update:sshDraft', { ...props.sshDraft, enableDocker: true })
  } else if (preset === 'minimal' && props.sshDraft.enableDocker) {
    emit('update:sshDraft', { ...props.sshDraft, enableDocker: false })
  }
}

function handleSafeConfigUpdate(next: NodeSafeConfig) {
  emit('update:safeConfig', next)
  if (Boolean(next.docker_manager) !== props.sshDraft.enableDocker) {
    emit('update:sshDraft', { ...props.sshDraft, enableDocker: Boolean(next.docker_manager) })
  }
}

function handleSshDraftUpdate(next: SshConnectionDraft) {
  const prevDocker = props.sshDraft.enableDocker
  emit('update:sshDraft', next)
  // 反向联动：更多选项中切换「启用 Docker 模块」同步更新 safeConfig 中的 Docker 能力开关（与 docker_host 预设 5 键保持完全一致）
  if (next.enableDocker !== prevDocker) {
    const nextSafe = next.enableDocker
      ? normalizeSafeConfig({
          ...props.safeConfig,
          docker_manager: true,
          docker_image_manage: true,
          docker_container_manage: true,
          docker_network_manage: true,
          docker_volume_manage: true,
        })
      : normalizeSafeConfig({
          ...props.safeConfig,
          docker_manager: false,
        })
    emit('update:safeConfig', nextSafe)
  }
}

function applyPatternToRows() {
  if (!batchHostPattern.value.trim()) return
  batchHostError.value = ''
  emit('apply-batch-hosts', batchHostPattern.value.trim(), Number(batchHostStart.value) || 1)
}

function validate(): boolean {
  batchHostError.value = ''
  if (props.strategy !== 'ssh') return true
  const sshOk = sshFormRef.value ? sshFormRef.value.validate() : true
  if (!sshOk) return false
  if (props.mode === 'Multiple') {
    if (missingHostCount.value > 0) {
      batchHostError.value = t('node.control.install.validation.hostRequired')
      return false
    }
  }
  return true
}

defineExpose({ validate })
</script>

<template>
  <div class="step-deploy" data-testid="step-deploy-config">
    <!-- 顶部三选一策略卡片 -->
    <div class="step-deploy__strategies" role="radiogroup">
      <button
        v-for="item in strategyCards"
        :key="item.key"
        type="button"
        role="radio"
        class="step-deploy__card"
        :class="{
          'step-deploy__card--active': strategy === item.key,
          'step-deploy__card--disabled': item.key === 'ssh' && !canRemoteInstall,
        }"
        :disabled="item.key === 'ssh' && !canRemoteInstall"
        :aria-checked="strategy === item.key"
        :data-testid="`deploy-strategy-${item.key}`"
        @click="selectStrategy(item.key)"
      >
        <div class="step-deploy__card-head">
          <v-icon :icon="item.icon" size="18" />
          <span>{{ t(`node.control.install.wizard.strategies.${item.key}`) }}</span>
        </div>
        <span class="step-deploy__card-desc">
          {{ item.key === 'ssh' && !canRemoteInstall
            ? t('node.control.install.wizard.strategies.noEditPermission')
            : t(`node.control.install.wizard.strategies.${item.key}Desc`) }}
        </span>
      </button>
    </div>

    <!-- 策略 1：SSH 自动安装 -->
    <div v-if="strategy === 'ssh'" class="step-deploy__body" data-testid="deploy-ssh-section">
      <!-- 批量模式：主机分配与快捷模板 -->
      <div v-if="mode === 'Multiple'" class="step-deploy__batch-hosts">
        <div class="step-deploy__batch-pattern">
          <v-text-field
            v-model="batchHostPattern"
            data-testid="batch-ssh-host-pattern"
            density="compact"
            variant="outlined"
            hide-details
            :label="t('node.control.install.wizard.batch.hostPattern')"
            placeholder="10.0.0.{ip}"
          />
          <v-text-field
            v-model.number="batchHostStart"
            type="number"
            density="compact"
            variant="outlined"
            hide-details
            class="step-deploy__batch-start"
            :label="t('node.control.install.wizard.batchStartIp')"
          />
          <v-btn
            height="40"
            variant="tonal"
            color="primary"
            :disabled="!batchHostPattern.trim()"
            data-testid="batch-apply-hosts-btn"
            @click="applyPatternToRows"
          >
            {{ t('node.control.install.wizard.batch.applySshTemplate') }}
          </v-btn>
        </div>

        <div class="step-deploy__host-list">
          <div v-for="row in batchRows" :key="row.id" class="step-deploy__host-row">
            <span class="step-deploy__host-name">{{ row.nodeName }}</span>
            <v-text-field
              v-model="row.sshHost"
              density="compact"
              variant="outlined"
              hide-details
              placeholder="10.0.0.10"
              :error="Boolean(batchHostError && !row.sshHost.trim())"
              @update:model-value="batchHostError = ''"
            />
          </div>
        </div>
        <span v-if="batchHostError" class="step-deploy__err">{{ batchHostError }}</span>
      </div>

      <SshConnectionForm
        ref="sshFormRef"
        :model-value="sshDraft"
        :hide-host="mode === 'Multiple'"
        :show-probe="mode === 'Single'"
        :show-version="mode === 'Single'"
        @update:model-value="handleSshDraftUpdate"
      />

      <SafeConfigSelector
        :model-value="safeConfig"
        @update:model-value="handleSafeConfigUpdate"
        @preset-change="handlePresetChange"
      />
    </div>

    <!-- 策略 2：手动部署 -->
    <div v-else-if="strategy === 'manual'" class="step-deploy__body" data-testid="deploy-manual-section">
      <div v-if="mode === 'Single'" class="step-deploy__platform-row">
        <span class="step-deploy__sub-label">{{ t('node.control.install.wizard.manual.platform') }}</span>
        <div class="step-deploy__platforms">
          <button
            v-for="item in platformOptions"
            :key="item.key"
            type="button"
            class="step-deploy__plat-btn"
            :class="{ 'step-deploy__plat-btn--active': manualPlatform === item.key }"
            :data-testid="`step2-platform-${item.key}`"
            @click="emit('update:manualPlatform', item.key)"
          >
            <v-icon :icon="item.icon" size="15" />
            <span>{{ item.label }}</span>
          </button>
        </div>
      </div>

      <SafeConfigSelector
        :model-value="safeConfig"
        @update:model-value="handleSafeConfigUpdate"
      />
    </div>

    <!-- 策略 3：暂不安装 -->
    <div v-else class="step-deploy__defer" data-testid="deploy-defer-section">
      <v-icon icon="mdi-server-plus-outline" size="20" color="primary" />
      <span>
        {{ mode === 'Single'
          ? t('node.control.install.wizard.single.deferSummary', { name: singleNodeName })
          : t('node.control.install.wizard.batch.deferSummary', { count: batchRows.length }) }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.step-deploy {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.step-deploy__strategies {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.step-deploy__card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 11px 13px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 9px;
  background: rgba(var(--v-theme-on-surface), 0.02);
  color: rgb(var(--v-theme-on-surface));
  text-align: left;
  cursor: pointer;
  transition: opacity var(--tenon-motion-duration-short, 140ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.step-deploy__card:hover:not(:disabled) {
  border-color: rgba(var(--v-theme-primary), 0.42);
}

.step-deploy__card--active {
  border-color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.08);
}

.step-deploy__card--disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.step-deploy__card-head {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 13.5px;
  font-weight: 650;
}

.step-deploy__card--active .step-deploy__card-head {
  color: rgb(var(--v-theme-primary));
}

.step-deploy__card-desc {
  font-size: 11.5px;
  line-height: 1.4;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.step-deploy__body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.step-deploy__batch-hosts {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.step-deploy__batch-pattern {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.step-deploy__batch-pattern > :first-child {
  flex: 1 1 180px;
}

.step-deploy__batch-start {
  width: 96px;
  flex: 0 0 96px;
}

.step-deploy__host-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 12px;
  max-height: 148px;
  overflow-y: auto;
  padding: 8px 10px;
  border: 1px solid rgba(var(--v-border-color), 0.12);
  border-radius: 8px;
}

.step-deploy__host-row {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  align-items: center;
  gap: 8px;
}

.step-deploy__host-name {
  font-size: 12.5px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.step-deploy__err {
  font-size: 12px;
  color: rgb(var(--v-theme-error));
}

.step-deploy__platform-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.step-deploy__sub-label {
  font-size: 12.5px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.76);
}

.step-deploy__platforms {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.step-deploy__plat-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border: 1px solid rgba(var(--v-border-color), 0.18);
  border-radius: 7px;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.78);
  font-size: 12px;
  cursor: pointer;
}

.step-deploy__plat-btn--active {
  border-color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
  font-weight: 600;
}

.step-deploy__defer {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.02);
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.82);
}

@media (max-width: 680px) {
  .step-deploy__strategies,
  .step-deploy__host-list {
    grid-template-columns: 1fr;
  }
}
</style>

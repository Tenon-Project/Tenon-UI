<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { saveAs } from 'file-saver'
import SafeConfigSelector from '@/components/dialogs/node/wizard/SafeConfigSelector.vue'
import {
  splitManualPlatform,
  type ManualPlatformKey,
} from '@/components/dialogs/node/wizard/types'
import {
  createDefaultSafeConfig,
  type NodeSafeConfig,
} from '@/scripts/node/nodeConfig'
import {
  getNodeManualGuideApi,
  type NodeManualGuideResult,
} from '@/shared/api/node_install'
import nodeManager from '@/shared/api/node_manager'
import { PollingClient } from '@/shared/polling'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'
import message from '@/scripts/utils/message'

const props = withDefaults(defineProps<{
  nodeUuid: string
  nodeName?: string
  deployTicket?: string
  initialPlatform?: ManualPlatformKey
  initialSafeConfig?: NodeSafeConfig | null
  requireOtp?: boolean
  canViewCredentials?: boolean
}>(), {
  nodeName: '',
  deployTicket: '',
  initialPlatform: 'linux:x86_64',
  initialSafeConfig: null,
  requireOtp: false,
  canViewCredentials: true,
})

const emit = defineEmits<{
  (e: 'online', nodeUuid: string): void
  (e: 'open-control', nodeUuid: string): void
}>()

const { t } = useI18n()
const router = useRouter()

const platform = ref<ManualPlatformKey>(props.initialPlatform)
const safeConfig = ref<NodeSafeConfig>(
  props.initialSafeConfig ? { ...props.initialSafeConfig } : createDefaultSafeConfig(),
)
const activeTab = ref<'commands' | 'config'>('commands')
const showSafeEditor = ref(false)
const loading = ref(false)
const loadError = ref('')
const guide = ref<NodeManualGuideResult | null>(null)
const online = ref(false)
// OTP 首次鉴权成功后由后端签发短期非破坏性 deploy_ticket，禁止在前端缓存/重放一次性明文验证码
const sessionDeployTicket = ref('')
// 若外部传入的 props.deployTicket 过期或失效，标记失效以便自动回退至 OTP 鉴权续签
const propTicketInvalidated = ref(false)
let poller: PollingClient | null = null
let checkingOnline = false
let fetchSeq = 0
let safeConfigTimer: ReturnType<typeof setTimeout> | null = null
let lastCommittedSafeConfig: NodeSafeConfig = { ...safeConfig.value }

const activeDeployTicket = computed(() => (
  !propTicketInvalidated.value && props.deployTicket ? props.deployTicket : sessionDeployTicket.value
))

function isAuthOrTicketError(err: unknown): boolean {
  const resp = (err as { response?: { status?: number; data?: { code?: string } } })?.response
  if (!resp) return false
  if (resp.status === 401 || resp.status === 403) return true
  const code = String(resp.data?.code || '')
  return code === 'PERMISSION_DENIED' || code === 'OTP_VERIFY_FAILED' || code === 'UNAUTHORIZED'
}

function clearSafeConfigTimer() {
  if (safeConfigTimer) {
    clearTimeout(safeConfigTimer)
    safeConfigTimer = null
  }
}

const platformOptions: Array<{ key: ManualPlatformKey; label: string; icon: string }> = [
  { key: 'linux:x86_64', label: 'Linux x86_64', icon: 'mdi-linux' },
  { key: 'linux:aarch64', label: 'Linux arm64', icon: 'mdi-linux' },
  { key: 'linux:loongarch64', label: 'Linux LoongArch', icon: 'mdi-linux' },
  { key: 'windows:x86_64', label: 'Windows x64', icon: 'mdi-microsoft-windows' },
]

const availableTargetSet = computed(() => {
  const list = guide.value?.available_targets ?? []
  return new Set(
    list
      .filter((item) => (item as { available?: boolean }).available !== false)
      .map((item) => `${item.os}:${item.arch}`),
  )
})

const hasLoopbackWarning = computed(() => Boolean(guide.value?.warnings?.includes('panel_url_loopback')))

type FetchOutcome = 'ok' | 'error' | 'cancelled' | 'stale'

async function fetchGuide(explicitOtp?: string): Promise<FetchOutcome> {
  if (!props.nodeUuid) return 'cancelled'
  const ticket = activeDeployTicket.value
  if (!ticket && !props.canViewCredentials) {
    loadError.value = t('node.control.install.wizard.manual.noCredentialResetPermission')
    return 'error'
  }
  const seq = ++fetchSeq
  const needsOtp = props.requireOtp || propTicketInvalidated.value
  let code = explicitOtp ?? ''
  if (!ticket && needsOtp && explicitOtp === undefined) {
    const collected = await collectOperationTwoFactorCode()
    if (seq !== fetchSeq) return 'stale'
    if (collected === null) return 'cancelled'
    code = collected
  }

  loading.value = true
  loadError.value = ''
  const requestSafeConfig = { ...safeConfig.value }
  try {
    const { target_os, target_arch } = splitManualPlatform(platform.value)
    const res = await getNodeManualGuideApi(props.nodeUuid, {
      target_os,
      target_arch,
      safe_config: requestSafeConfig,
      enable_docker: Boolean(requestSafeConfig.docker_manager),
      ...(ticket ? { deploy_ticket: ticket } : { code }),
    })
    if (seq !== fetchSeq) return 'stale'
    const nextGuide = res.data as NodeManualGuideResult
    if ((!props.deployTicket || propTicketInvalidated.value) && nextGuide.deploy_ticket) {
      sessionDeployTicket.value = nextGuide.deploy_ticket
    }
    guide.value = nextGuide
    lastCommittedSafeConfig = { ...requestSafeConfig }
    if (!guide.value.artifacts_available && !guide.value.commands.install) {
      activeTab.value = 'config'
    }
    startOnlineWatch()
    return 'ok'
  } catch (err: unknown) {
    if (seq !== fetchSeq) return 'stale'
    // 仅在后端明确拒绝鉴权/票据（401/403/OTP_VERIFY_FAILED/PERMISSION_DENIED）时作废票据，
    // 避免瞬时 5xx、网络波动或参数校验失败（INVALID_PARAMS）误毁 10 分钟有效票据
    if (ticket && isAuthOrTicketError(err)) {
      if (ticket === props.deployTicket) {
        propTicketInvalidated.value = true
      } else {
        sessionDeployTicket.value = ''
      }
    }
    const respMsg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message
    loadError.value = respMsg || (err instanceof Error ? err.message : t('common.feedback.operationFailed'))
    return 'error'
  } finally {
    if (seq === fetchSeq) {
      loading.value = false
    }
  }
}

async function copyText(text: string) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    message.showSuccess(null, t('common.feedback.copySuccess'))
  } catch {
    message.showError(null, t('node.configGuide.messages.copyFailed'))
  }
}

function downloadConfig() {
  if (!guide.value?.config_toml) return
  const blob = new Blob([guide.value.config_toml], { type: 'text/plain;charset=utf-8' })
  saveAs(blob, 'config.toml')
}

function downloadPanelCa() {
  if (!guide.value?.panel_ca_pem) return
  const blob = new Blob([guide.value.panel_ca_pem], { type: 'application/x-pem-file;charset=utf-8' })
  saveAs(blob, 'panel-ca.pem')
}

async function checkNodeOnline() {
  if (checkingOnline || online.value || !props.nodeUuid) return
  checkingOnline = true
  try {
    const searchName = guide.value?.node_name || props.nodeName || ''
    const res = await nodeManager.getNodeListApi({ search: searchName, page: 1, pageSize: 20 })
    const list = Array.isArray(res.data?.list) ? res.data.list : []
    const matched = list.find((item: { uuid?: string }) => item.uuid === props.nodeUuid)
    if (matched?.baseData?.online) {
      online.value = true
      stopOnlineWatch()
      emit('online', props.nodeUuid)
    }
  } catch {
    // 静默等待下轮退避检测
  } finally {
    checkingOnline = false
  }
}

function startOnlineWatch() {
  if (online.value || poller) return
  void checkNodeOnline()
  poller = new PollingClient(
    async () => checkNodeOnline(),
    {
      interval: 3000,
      backoffMultiplier: 1.6,
      maxInterval: 20000,
      enabled: () => !online.value && document.visibilityState === 'visible',
    },
  )
  poller.start()
}

function stopOnlineWatch() {
  poller?.stop()
  poller = null
}

function openNodeControl() {
  emit('open-control', props.nodeUuid)
  void router.push({ name: 'nodeControl', hash: `#${props.nodeUuid}` })
}

async function handlePlatformChange(next: ManualPlatformKey) {
  if (platform.value === next && !loadError.value) return
  clearSafeConfigTimer()
  const prev = platform.value
  platform.value = next
  if (guide.value || activeDeployTicket.value) {
    const outcome = await fetchGuide()
    if ((outcome === 'error' || outcome === 'cancelled') && guide.value) {
      platform.value = prev
    }
  }
}

async function commitSafeConfigChange() {
  const baseline = { ...lastCommittedSafeConfig }
  const outcome = await fetchGuide()
  if ((outcome === 'error' || outcome === 'cancelled') && guide.value) {
    safeConfig.value = baseline
  }
}

function handleSafeConfigUpdate(next: NodeSafeConfig) {
  const isRootTextEdit = next.file_manager_root !== safeConfig.value.file_manager_root
  safeConfig.value = next
  clearSafeConfigTimer()
  if (!(guide.value || activeDeployTicket.value)) return
  if (isRootTextEdit) {
    safeConfigTimer = setTimeout(() => {
      safeConfigTimer = null
      void commitSafeConfigChange()
    }, 250)
  } else {
    void commitSafeConfigChange()
  }
}

onMounted(() => {
  if (props.deployTicket || !props.requireOtp) {
    void fetchGuide()
  }
})

watch(
  () => [props.nodeUuid, props.deployTicket] as const,
  () => {
    fetchSeq += 1
    clearSafeConfigTimer()
    stopOnlineWatch()
    online.value = false
    guide.value = null
    sessionDeployTicket.value = ''
    propTicketInvalidated.value = false
    loadError.value = ''
    lastCommittedSafeConfig = { ...safeConfig.value }
    if (props.deployTicket || !props.requireOtp) {
      void fetchGuide()
    }
  },
)

onBeforeUnmount(() => {
  fetchSeq += 1
  clearSafeConfigTimer()
  stopOnlineWatch()
})
</script>

<template>
  <div class="manual-guide" data-testid="manual-deploy-guide">
    <!-- 顶栏：平台切换 + 实时在线状态（无冗长 alert 条） -->
    <div class="manual-guide__topbar">
      <div class="manual-guide__platforms" role="radiogroup" :aria-label="t('node.control.install.wizard.manual.platform')">
        <button
          v-for="item in platformOptions"
          :key="item.key"
          type="button"
          class="manual-guide__plat-btn"
          :class="{ 'manual-guide__plat-btn--active': platform === item.key }"
          :data-testid="`manual-platform-${item.key}`"
          @click="handlePlatformChange(item.key)"
        >
          <v-icon :icon="item.icon" size="15" />
          <span>{{ item.label }}</span>
          <span
            v-if="availableTargetSet.has(item.key)"
            class="manual-guide__plat-dot"
          />
        </button>
      </div>

      <div class="manual-guide__status" data-testid="manual-online-status">
        <v-chip
          size="small"
          variant="tonal"
          :color="online ? 'success' : 'info'"
          :prepend-icon="online ? 'mdi-check-circle-outline' : undefined"
        >
          <v-progress-circular
            v-if="!online && guide"
            indeterminate
            size="12"
            width="2"
            class="mr-1"
          />
          {{ online ? t('node.configGuide.online.connected') : t('node.configGuide.online.waiting') }}
        </v-chip>
        <v-btn
          v-if="online"
          size="small"
          color="success"
          variant="flat"
          rounded="lg"
          prepend-icon="mdi-console"
          @click="openNodeControl"
        >
          {{ t('node.control.install.wizard.single.openControl') }}
        </v-btn>
      </div>
    </div>

    <!-- 无票据场景（已有节点续装或新建票据过期）：按需触发 OTP 加载 -->
    <div v-if="!guide && !loading && !activeDeployTicket && (requireOtp || propTicketInvalidated)" class="manual-guide__gate">
      <span v-if="!canViewCredentials" class="manual-guide__err">
        {{ t('node.control.install.wizard.manual.noCredentialResetPermission') }}
      </span>
      <v-btn
        v-else
        color="primary"
        variant="tonal"
        prepend-icon="mdi-key-chain-variant"
        data-testid="manual-load-otp-btn"
        @click="fetchGuide()"
      >
        {{ t('node.control.install.wizard.manual.loadWithOtp') }}
      </v-btn>
    </div>

    <v-progress-linear v-if="loading" indeterminate color="primary" rounded />

    <div v-if="loadError" class="manual-guide__err" data-testid="manual-guide-error">
      <v-icon icon="mdi-alert-circle-outline" size="15" />
      <span>{{ loadError }}</span>
      <v-btn
        v-if="!loading && (canViewCredentials || Boolean(activeDeployTicket))"
        size="x-small"
        variant="text"
        color="primary"
        data-testid="manual-retry-btn"
        @click="fetchGuide()"
      >
        {{ t('common.actions.retry') }}
      </v-btn>
    </div>

    <template v-if="guide">
      <!-- 紧凑内联状态行：节点元数据 + 能力预设折叠入口 -->
      <div class="manual-guide__meta">
        <span class="manual-guide__meta-item">
          <strong>{{ guide.node_name }}</strong>
        </span>
        <span class="manual-guide__meta-sep">·</span>
        <span class="manual-guide__meta-item manual-guide__mono">
          {{ guide.server_connection.server_host }}:{{ guide.server_connection.server_port }}
          ({{ guide.server_connection.enable_SSL ? 'HTTPS' : 'HTTP' }})
        </span>
        <span v-if="hasLoopbackWarning" class="manual-guide__warn-inline">
          <v-icon icon="mdi-alert-outline" size="14" />
          {{ t('node.control.install.wizard.manual.loopbackWarning') }}
        </span>
        <v-spacer />
        <button
          type="button"
          class="manual-guide__safe-toggle"
          @click="showSafeEditor = !showSafeEditor"
        >
          <v-icon icon="mdi-tune-variant" size="14" />
          <span>{{ t('node.control.install.wizard.presets.label') }}</span>
        </button>
      </div>

      <v-expand-transition>
        <div v-if="showSafeEditor" class="manual-guide__safe-box">
          <SafeConfigSelector
            :model-value="safeConfig"
            compact
            @update:model-value="handleSafeConfigUpdate"
          />
        </div>
      </v-expand-transition>

      <!-- 主内容区：安装命令 / config.toml 双 Tab -->
      <div class="manual-guide__panel">
        <div class="manual-guide__panel-bar">
          <v-tabs v-model="activeTab" density="compact" color="primary">
            <v-tab value="commands" data-testid="manual-tab-commands">
              {{ t('node.control.install.wizard.manual.tabCommands') }}
            </v-tab>
            <v-tab value="config" data-testid="manual-tab-config">
              {{ t('node.control.install.wizard.manual.tabConfig') }}
            </v-tab>
          </v-tabs>

          <div class="manual-guide__panel-actions">
            <v-btn
              v-if="guide.panel_ca_pem"
              size="x-small"
              variant="tonal"
              prepend-icon="mdi-certificate-outline"
              @click="downloadPanelCa"
            >
              {{ t('node.control.install.wizard.manual.downloadCa') }}
            </v-btn>
            <v-btn
              size="x-small"
              variant="tonal"
              prepend-icon="mdi-content-copy"
              data-testid="manual-copy-config-btn"
              @click="copyText(guide.config_toml)"
            >
              {{ t('common.actions.copy') }} config.toml
            </v-btn>
            <v-btn
              size="x-small"
              color="primary"
              variant="tonal"
              prepend-icon="mdi-download"
              data-testid="manual-download-config-btn"
              @click="downloadConfig"
            >
              {{ t('common.actions.download') }}
            </v-btn>
          </div>
        </div>

        <div v-if="activeTab === 'commands'" class="manual-guide__commands">
          <div class="manual-guide__cmd-step">
            <div class="manual-guide__cmd-head">
              <span>{{ t('node.control.install.wizard.manual.stepWriteConfig') }}</span>
              <v-btn
                size="x-small"
                variant="text"
                prepend-icon="mdi-content-copy"
                @click="copyText(guide.commands.write_config)"
              >
                {{ t('common.actions.copy') }}
              </v-btn>
            </div>
            <pre class="manual-guide__code">{{ guide.commands.write_config }}</pre>
          </div>

          <div class="manual-guide__cmd-step">
            <div class="manual-guide__cmd-head">
              <span>{{ t('node.control.install.wizard.manual.stepInstall') }}</span>
              <v-btn
                v-if="guide.commands.install"
                size="x-small"
                variant="text"
                prepend-icon="mdi-content-copy"
                data-testid="manual-copy-install-cmd-btn"
                @click="copyText(guide.commands.install)"
              >
                {{ t('common.actions.copy') }}
              </v-btn>
            </div>
            <pre v-if="guide.commands.install" class="manual-guide__code">{{ guide.commands.install }}</pre>
            <div v-else class="manual-guide__empty-cmd">
              {{ t('node.control.install.wizard.manual.noArtifacts') }}
            </div>
          </div>

          <div class="manual-guide__cmd-step">
            <div class="manual-guide__cmd-head">
              <span>{{ t('node.control.install.wizard.manual.stepVerify') }}</span>
              <v-btn
                size="x-small"
                variant="text"
                prepend-icon="mdi-content-copy"
                @click="copyText(guide.commands.verify)"
              >
                {{ t('common.actions.copy') }}
              </v-btn>
            </div>
            <pre class="manual-guide__code">{{ guide.commands.verify }}</pre>
          </div>
        </div>

        <pre v-else class="manual-guide__toml" data-testid="manual-config-toml">{{ guide.config_toml }}</pre>
      </div>
    </template>
  </div>
</template>

<style scoped>
.manual-guide {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.manual-guide__topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}

.manual-guide__platforms {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.manual-guide__plat-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border: 1px solid rgba(var(--v-border-color), 0.18);
  border-radius: 7px;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.76);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.manual-guide__plat-btn--active {
  border-color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
  font-weight: 600;
}

.manual-guide__plat-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgb(var(--v-theme-success));
}

.manual-guide__status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.manual-guide__gate {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 12px;
  border: 1px dashed rgba(var(--v-border-color), 0.22);
  border-radius: 8px;
}

.manual-guide__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.68);
}

.manual-guide__meta-sep {
  opacity: 0.4;
}

.manual-guide__mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.manual-guide__warn-inline {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: rgb(var(--v-theme-warning));
}

.manual-guide__err {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  color: rgb(var(--v-theme-error));
}

.manual-guide__safe-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: rgb(var(--v-theme-primary));
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.manual-guide__safe-box {
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.02);
}

.manual-guide__panel {
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 8px;
  overflow: hidden;
  background: rgba(var(--v-theme-on-surface), 0.02);
}

.manual-guide__panel-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 4px 12px 4px 4px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
}

.manual-guide__panel-actions {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.manual-guide__commands {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
}

.manual-guide__cmd-step {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.manual-guide__cmd-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.78);
}

.manual-guide__code,
.manual-guide__toml {
  margin: 0;
  padding: 10px 12px;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.045);
  color: rgba(var(--v-theme-on-surface), 0.9);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  overflow-x: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(var(--v-theme-on-surface), 0.28) transparent;
}

.manual-guide__code::-webkit-scrollbar,
.manual-guide__toml::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

.manual-guide__code::-webkit-scrollbar-thumb,
.manual-guide__toml::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.28);
}

.manual-guide__toml {
  max-height: 360px;
  overflow: auto;
  border-radius: 0;
  background: transparent;
  padding: 12px 14px;
}

.manual-guide__empty-cmd {
  padding: 10px 12px;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.62);
}
</style>

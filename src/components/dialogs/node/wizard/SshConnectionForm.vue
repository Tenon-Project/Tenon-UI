<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  probeNodeSshApi,
  type NodeSshPrivilegeStatus,
  type NodeSshProbeResult,
} from '@/shared/api/node_install'
import { listAgentReleasesApi } from '@/shared/api/node_manager'
import type { SshConnectionDraft } from '@/components/dialogs/node/wizard/types'

const props = withDefaults(defineProps<{
  modelValue: SshConnectionDraft
  hideHost?: boolean
  showProbe?: boolean
  showVersion?: boolean
  showDockerToggle?: boolean
}>(), {
  hideHost: false,
  showProbe: true,
  showVersion: true,
  showDockerToggle: true,
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: SshConnectionDraft): void
  (e: 'probed', result: NodeSshProbeResult): void
}>()

const { t } = useI18n()

const showPassword = ref(false)
const showPassphrase = ref(false)
const showSudoPassword = ref(false)
const moreOpen = ref(false)
const probing = ref(false)
const probeError = ref('')
const hostError = ref('')
const portError = ref('')
const usernameError = ref('')
const secretError = ref('')
const privateKeyFileInput = ref<HTMLInputElement | null>(null)
const versionOptions = ref<Array<{ title: string; value: string }>>([])

const draft = computed({
  get: () => props.modelValue,
  set: (next: SshConnectionDraft) => emit('update:modelValue', next),
})

function patch(partial: Partial<SshConnectionDraft>) {
  emit('update:modelValue', { ...props.modelValue, ...partial })
}

const isNonRoot = computed(() => {
  const user = String(draft.value.username || '').trim().toLowerCase()
  return Boolean(user) && user !== 'root'
})

const needsSudoInput = computed(() => (
  isNonRoot.value
  && draft.value.autoElevateRoot
))

const probeNeedsSudo = computed(() => draft.value.probeResult?.privilege_status === 'sudo_password_required')
const probeNotAdmin = computed(() => draft.value.probeResult?.privilege_status === 'not_admin')

const canProvisionKey = computed(() => (
  draft.value.authMethod === 'password' && draft.value.saveCredential
))

const compactLabel = (raw: string) => raw.replace(/[（(][^）)]*[）)]/g, '').trim()

const activeOptionsSummary = computed(() => {
  const parts: string[] = []
  if (draft.value.saveCredential) parts.push(compactLabel(t('node.control.install.form.saveCredential')))
  if (draft.value.autoElevateRoot) parts.push(compactLabel(t('node.control.install.form.autoElevateRoot')))
  if (draft.value.enableDocker) parts.push('Docker')
  if (draft.value.provisionSshKey && canProvisionKey.value) parts.push('SSH Key')
  if (draft.value.allowUnknownHost && !draft.value.hostKeySha256) parts.push(compactLabel(t('node.control.install.form.allowUnknownHost')))
  return parts.join(' · ')
})

const canProbe = computed(() => {
  if (probing.value) return false
  if (!String(draft.value.host || '').trim()) return false
  const port = Number(draft.value.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) return false
  if (!String(draft.value.username || '').trim()) return false
  if (draft.value.authMethod === 'password' && !draft.value.password) return false
  if (draft.value.authMethod === 'private_key' && !draft.value.privateKey.trim()) return false
  return true
})

// 联动 1：关闭保存凭据或切私钥登录时，自动关闭 provisionSshKey（避免后端 400 冲突）
watch(
  () => [draft.value.saveCredential, draft.value.authMethod] as const,
  ([saveCred, authMethod]) => {
    if ((!saveCred || authMethod !== 'password') && draft.value.provisionSshKey) {
      patch({ provisionSshKey: false })
    }
  },
)

// 联动 2：修改目标主机或端口时，清空旧主机指纹和探测结果（防跨主机误用）
watch(
  () => [draft.value.host, draft.value.port] as const,
  ([nextHost, nextPort], [prevHost, prevPort]) => {
    if (nextHost === prevHost && nextPort === prevPort) return
    if (draft.value.hostKeySha256 || draft.value.probeResult) {
      patch({ hostKeySha256: '', probeResult: null })
    }
    probeError.value = ''
  },
)

onMounted(async () => {
  if (!props.showVersion) return
  try {
    const res = await listAgentReleasesApi()
    const releases = Array.isArray(res?.data?.releases) ? res.data.releases : []
    versionOptions.value = [
      { title: t('node.control.install.wizard.latestVersion'), value: '' },
      ...releases.map((item: { version: string }) => ({
        title: item.version,
        value: item.version,
      })),
    ]
  } catch {
    versionOptions.value = [{ title: t('node.control.install.wizard.latestVersion'), value: '' }]
  }
})

function clearErrors() {
  hostError.value = ''
  portError.value = ''
  usernameError.value = ''
  secretError.value = ''
}

function validate(): boolean {
  clearErrors()
  let ok = true
  if (!props.hideHost && !String(draft.value.host || '').trim()) {
    hostError.value = t('node.control.install.validation.hostRequired')
    ok = false
  }
  const port = Number(draft.value.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    portError.value = t('node.control.install.validation.portInvalid')
    ok = false
  }
  if (!String(draft.value.username || '').trim()) {
    usernameError.value = t('node.control.install.validation.usernameRequired')
    ok = false
  }
  if (draft.value.authMethod === 'password' && !draft.value.password) {
    secretError.value = t('node.control.install.validation.passwordRequired')
    ok = false
  } else if (draft.value.authMethod === 'private_key' && !draft.value.privateKey.trim()) {
    secretError.value = t('node.control.install.validation.privateKeyRequired')
    ok = false
  }
  return ok
}

async function importPrivateKeyFile(event: Event) {
  const input = event.target as HTMLInputElement | null
  const file = input?.files?.[0]
  if (!file) return
  try {
    const content = await file.text()
    patch({ privateKey: content })
    secretError.value = ''
  } finally {
    if (input) input.value = ''
  }
}

function privilegeChipMeta(status: NodeSshPrivilegeStatus): { label: string; color: string } {
  switch (status) {
    case 'root':
      return { label: t('node.control.install.wizard.probe.privilegeRoot'), color: 'success' }
    case 'passwordless_sudo':
      return { label: t('node.control.install.wizard.probe.privilegePasswordlessSudo'), color: 'success' }
    case 'sudo_with_ssh_password':
      return { label: t('node.control.install.wizard.probe.privilegeSudoWithSsh'), color: 'success' }
    case 'sudo_password_verified':
      return { label: t('node.control.install.wizard.probe.privilegeSudoVerified'), color: 'success' }
    case 'sudo_password_required':
      return { label: t('node.control.install.wizard.probe.privilegeSudoRequired'), color: 'warning' }
    case 'admin':
      return { label: t('node.control.install.wizard.probe.privilegeAdmin'), color: 'success' }
    case 'not_admin':
      return { label: t('node.control.install.wizard.probe.privilegeNotAdmin'), color: 'error' }
    default:
      return { label: t('node.control.install.wizard.probe.privilegeNonRoot'), color: 'default' }
  }
}

async function runProbe() {
  if (!validate()) return
  probing.value = true
  probeError.value = ''
  try {
    const res = await probeNodeSshApi({
      allow_unknown_host: !draft.value.hostKeySha256,
      auto_elevate_root: draft.value.autoElevateRoot,
      ...(draft.value.sudoPassword ? { sudo_password: draft.value.sudoPassword } : {}),
      ssh: {
        host: draft.value.host.trim(),
        port: Number(draft.value.port) || 22,
        username: draft.value.username.trim(),
        auth_method: draft.value.authMethod,
        ...(draft.value.authMethod === 'password'
          ? { password: draft.value.password }
          : {
              private_key: draft.value.privateKey,
              passphrase: draft.value.passphrase || undefined,
            }),
        ...(draft.value.hostKeySha256 ? { host_key_sha256: draft.value.hostKeySha256 } : {}),
      },
    })
    const result = res.data as NodeSshProbeResult
    // 联动：探测通过自动固定主机指纹，无需放开 allowUnknownHost
    patch({
      hostKeySha256: result.host_key_sha256 || draft.value.hostKeySha256,
      allowUnknownHost: false,
      probeResult: result,
    })
    emit('probed', result)
  } catch (err: unknown) {
    const respMsg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message
    probeError.value = respMsg || (err instanceof Error ? err.message : t('node.control.install.credential.testFailed'))
    patch({ probeResult: null })
  } finally {
    probing.value = false
  }
}

function clearPinnedFingerprint() {
  patch({ hostKeySha256: '', probeResult: null })
}

type SshBooleanFlagKey =
  | 'allowUnknownHost'
  | 'saveCredential'
  | 'provisionSshKey'
  | 'autoElevateRoot'
  | 'enableDocker'

function updateBoolFlag(key: SshBooleanFlagKey, val: unknown) {
  patch({ [key]: Boolean(val) } as Partial<SshConnectionDraft>)
}

function updateTargetVersion(val: unknown) {
  patch({ targetVersion: String(val || '') })
}

defineExpose({ validate, runProbe })
</script>

<template>
  <div class="ssh-form" data-testid="ssh-connection-form">
    <!-- 第一行：主机 + 端口 + 用户名 -->
    <div class="ssh-form__endpoint" :class="{ 'ssh-form__endpoint--no-host': hideHost }">
      <v-text-field
        v-if="!hideHost"
        :model-value="draft.host"
        name="ssh_host"
        variant="outlined"
        density="compact"
        hide-details="auto"
        required
        autocomplete="off"
        :label="t('node.control.install.form.host')"
        :error-messages="hostError ? [hostError] : []"
        @update:model-value="(val) => { hostError = ''; patch({ host: val }) }"
      />
      <v-text-field
        :model-value="draft.port"
        name="ssh_port"
        type="number"
        variant="outlined"
        density="compact"
        hide-details="auto"
        required
        :label="t('node.control.install.form.port')"
        :error-messages="portError ? [portError] : []"
        @update:model-value="(val) => { portError = ''; patch({ port: val }) }"
      />
      <v-text-field
        :model-value="draft.username"
        name="ssh_username"
        variant="outlined"
        density="compact"
        hide-details="auto"
        required
        autocomplete="username"
        :label="t('node.control.install.form.username')"
        :error-messages="usernameError ? [usernameError] : []"
        @update:model-value="(val) => { usernameError = ''; patch({ username: val }) }"
      />
    </div>

    <!-- 第二行：认证方式 + 密钥/密码 -->
    <div class="ssh-form__auth">
      <v-btn-toggle
        :model-value="draft.authMethod"
        mandatory
        divided
        variant="outlined"
        density="compact"
        color="primary"
        class="ssh-form__auth-toggle"
        @update:model-value="(val) => { secretError = ''; patch({ authMethod: val }) }"
      >
        <v-btn value="password" size="small" data-testid="ssh-auth-password">
          {{ t('node.control.install.authMethods.password') }}
        </v-btn>
        <v-btn value="private_key" size="small" data-testid="ssh-auth-key">
          {{ t('node.control.install.authMethods.privateKey') }}
        </v-btn>
      </v-btn-toggle>

      <v-text-field
        v-if="draft.authMethod === 'password'"
        :model-value="draft.password"
        name="ssh_password"
        class="ssh-form__secret"
        :type="showPassword ? 'text' : 'password'"
        :append-inner-icon="showPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
        variant="outlined"
        density="compact"
        hide-details="auto"
        required
        autocomplete="current-password"
        :label="t('node.control.install.form.password')"
        :error-messages="secretError ? [secretError] : []"
        @click:append-inner="showPassword = !showPassword"
        @update:model-value="(val) => { secretError = ''; patch({ password: val }) }"
      />

      <v-text-field
        v-else
        :model-value="draft.passphrase"
        name="ssh_passphrase"
        class="ssh-form__secret"
        :type="showPassphrase ? 'text' : 'password'"
        :append-inner-icon="showPassphrase ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
        variant="outlined"
        density="compact"
        hide-details="auto"
        :label="t('node.control.install.form.passphrase')"
        @click:append-inner="showPassphrase = !showPassphrase"
        @update:model-value="(val) => patch({ passphrase: val })"
      />
    </div>

    <div v-if="draft.authMethod === 'private_key'" class="ssh-form__key-box">
      <div class="ssh-form__key-bar">
        <span class="ssh-form__key-label">{{ t('node.control.install.form.privateKey') }}</span>
        <v-btn
          size="x-small"
          variant="tonal"
          prepend-icon="mdi-file-key-outline"
          @click="privateKeyFileInput?.click()"
        >
          {{ t('node.control.install.actions.importPrivateKey') }}
        </v-btn>
        <input ref="privateKeyFileInput" type="file" class="d-none" @change="importPrivateKeyFile" />
      </div>
      <v-textarea
        :model-value="draft.privateKey"
        name="ssh_private_key"
        variant="outlined"
        density="compact"
        rows="3"
        hide-details="auto"
        required
        :error-messages="secretError ? [secretError] : []"
        @update:model-value="(val) => { secretError = ''; patch({ privateKey: val }) }"
      />
    </div>

    <!-- 非 root 且开启提权时：仅按需露出 sudo 密码输入 -->
    <v-text-field
      v-if="needsSudoInput"
      :model-value="draft.sudoPassword"
      data-testid="ssh-sudo-password-input"
      :type="showSudoPassword ? 'text' : 'password'"
      :append-inner-icon="showSudoPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
      variant="outlined"
      density="compact"
      hide-details="auto"
      autocomplete="off"
      :color="probeNeedsSudo ? 'warning' : undefined"
      :label="t('node.control.install.form.sudoPasswordOptional')"
      @click:append-inner="showSudoPassword = !showSudoPassword"
      @update:model-value="(val) => patch({ sudoPassword: val })"
    />

    <!-- 内联探测与指纹状态条（不用 v-alert，紧凑单行） -->
    <div v-if="showProbe && !hideHost" class="ssh-form__probe-bar" data-testid="ssh-probe-bar">
      <v-btn
        data-testid="ssh-probe-btn"
        size="small"
        variant="tonal"
        color="primary"
        prepend-icon="mdi-lan-connect"
        :loading="probing"
        :disabled="!canProbe"
        @click="runProbe"
      >
        {{ probing ? t('node.control.install.wizard.probe.testing') : t('node.control.install.wizard.probe.button') }}
      </v-btn>

      <div v-if="draft.probeResult" class="ssh-form__probe-chips" data-testid="ssh-probe-result">
        <v-chip size="x-small" color="success" variant="tonal" prepend-icon="mdi-check">
          {{ draft.probeResult.os }}/{{ draft.probeResult.arch }} · {{ draft.probeResult.latency_ms }}ms
        </v-chip>
        <v-chip
          v-if="draft.hostKeySha256"
          size="x-small"
          color="primary"
          variant="tonal"
          closable
          :title="draft.hostKeySha256"
          @click:close="clearPinnedFingerprint"
        >
          {{ t('node.control.install.wizard.probe.pinnedFingerprint') }}
        </v-chip>
        <v-chip
          size="x-small"
          variant="tonal"
          :color="privilegeChipMeta(draft.probeResult.privilege_status).color"
        >
          {{ privilegeChipMeta(draft.probeResult.privilege_status).label }}
        </v-chip>
        <v-chip
          v-if="!draft.probeResult.artifact_available"
          size="x-small"
          color="warning"
          variant="tonal"
          prepend-icon="mdi-package-variant-remove"
        >
          {{ t('node.control.install.wizard.probe.artifactMissing') }}
        </v-chip>
      </div>

      <span v-else-if="probeError" class="ssh-form__probe-error" data-testid="ssh-probe-error">
        <v-icon icon="mdi-close-circle-outline" size="14" />
        <span>{{ probeError }}</span>
      </span>

      <div v-else-if="!draft.hostKeySha256" class="ssh-form__trust-inline">
        <v-switch
          :model-value="draft.allowUnknownHost"
          data-testid="ssh-allow-unknown-host-inline"
          density="compact"
          hide-details
          inset
          color="primary"
          :label="t('node.control.install.form.allowUnknownHost')"
          @update:model-value="updateBoolFlag('allowUnknownHost', $event)"
        />
      </div>
    </div>

    <!-- 批量模式无单机探测时，主区直接暴露首次信任未知主机开关，避免默认必败 -->
    <div v-else-if="hideHost" class="ssh-form__probe-bar" data-testid="ssh-batch-trust-bar">
      <v-switch
        :model-value="draft.allowUnknownHost"
        data-testid="ssh-allow-unknown-host-inline"
        density="compact"
        hide-details
        inset
        color="primary"
        :label="t('node.control.install.form.allowUnknownHost')"
        @update:model-value="updateBoolFlag('allowUnknownHost', $event)"
      />
    </div>

    <div v-if="probeNotAdmin" class="ssh-form__probe-error">
      <v-icon icon="mdi-alert-circle-outline" size="14" />
      <span>{{ t('node.control.install.wizard.probe.privilegeNotAdmin') }}</span>
    </div>

    <!-- 低频高级选项默认折叠，仅留一行摘要 -->
    <div class="ssh-form__more">
      <button
        type="button"
        class="ssh-form__more-trigger"
        data-testid="ssh-more-options-toggle"
        @click="moreOpen = !moreOpen"
      >
        <v-icon :icon="moreOpen ? 'mdi-chevron-down' : 'mdi-chevron-right'" size="16" />
        <span>{{ t('node.control.install.wizard.moreOptions') }}</span>
        <span v-if="!moreOpen && activeOptionsSummary" class="ssh-form__more-summary">
          {{ activeOptionsSummary }}
        </span>
      </button>

      <v-expand-transition>
        <div v-if="moreOpen" class="ssh-form__more-body" data-testid="ssh-more-options-body">
          <div class="ssh-form__switches">
            <v-switch
              :model-value="draft.saveCredential"
              color="primary"
              density="compact"
              hide-details
              inset
              :label="t('node.control.install.form.saveCredential')"
              @update:model-value="updateBoolFlag('saveCredential', $event)"
            />
            <v-switch
              v-if="draft.authMethod === 'password'"
              :model-value="draft.provisionSshKey"
              :disabled="!draft.saveCredential"
              color="primary"
              density="compact"
              hide-details
              inset
              :label="t('node.control.install.form.provisionSshKey')"
              @update:model-value="updateBoolFlag('provisionSshKey', $event)"
            />
            <v-switch
              :model-value="draft.autoElevateRoot"
              color="primary"
              density="compact"
              hide-details
              inset
              :label="t('node.control.install.form.autoElevateRoot')"
              @update:model-value="updateBoolFlag('autoElevateRoot', $event)"
            />
            <v-switch
              v-if="showDockerToggle"
              :model-value="draft.enableDocker"
              color="primary"
              density="compact"
              hide-details
              inset
              :label="t('node.control.install.wizard.enableDocker')"
              @update:model-value="updateBoolFlag('enableDocker', $event)"
            />
            <v-switch
              v-if="!hideHost && draft.hostKeySha256"
              :model-value="draft.allowUnknownHost"
              :disabled="Boolean(draft.hostKeySha256)"
              density="compact"
              hide-details
              inset
              :label="t('node.control.install.form.allowUnknownHost')"
              @update:model-value="updateBoolFlag('allowUnknownHost', $event)"
            />
          </div>

          <v-select
            v-if="showVersion && versionOptions.length > 1"
            :model-value="draft.targetVersion"
            :items="versionOptions"
            density="compact"
            variant="outlined"
            hide-details
            class="ssh-form__version"
            :label="t('node.control.install.wizard.targetVersion')"
            @update:model-value="updateTargetVersion"
          />
        </div>
      </v-expand-transition>
    </div>
  </div>
</template>

<style scoped>
.ssh-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ssh-form__endpoint {
  display: grid;
  grid-template-columns: minmax(0, 2fr) 92px minmax(0, 1.2fr);
  gap: 10px;
  align-items: start;
}

.ssh-form__endpoint--no-host {
  grid-template-columns: 110px minmax(0, 1fr);
}

.ssh-form__auth {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 10px;
  align-items: start;
}

.ssh-form__auth-toggle {
  height: 40px;
}

.ssh-form__key-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ssh-form__key-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.ssh-form__key-label {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.64);
}

.ssh-form__probe-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  min-height: 32px;
}

.ssh-form__probe-chips {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.ssh-form__probe-error {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: rgb(var(--v-theme-error));
}

.ssh-form__trust-inline {
  display: inline-flex;
  align-items: center;
}

.ssh-form__more {
  border-top: 1px solid rgba(var(--v-border-color), 0.1);
  padding-top: 8px;
}

.ssh-form__more-trigger {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-width: 0;
  padding: 2px 0;
  border: 0;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
}

.ssh-form__more-trigger > span:first-of-type {
  flex-shrink: 0;
  white-space: nowrap;
}

.ssh-form__more-summary {
  min-width: 0;
  margin-left: 6px;
  font-size: 11.5px;
  font-weight: 400;
  color: rgba(var(--v-theme-on-surface), 0.5);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ssh-form__more-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 8px;
}

.ssh-form__switches {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 14px;
}

.ssh-form__version {
  max-width: 240px;
}

@media (max-width: 680px) {
  .ssh-form__endpoint,
  .ssh-form__endpoint--no-host,
  .ssh-form__auth,
  .ssh-form__switches {
    grid-template-columns: 1fr;
  }
}
</style>

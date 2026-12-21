<script setup lang="ts">
import { ref, computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import InputTag from '@/components/input/inputTag.vue'
import SelectNodeGroup from '@/components/input/selectNodeGroup.vue'
import SelectAuthRestrictionsMethod from '@/components/input/selectAuthRestrictionsMethod.vue'
import validate from '@/scripts/utils/validate'
import message from '@/scripts/utils/message'
import node_manager from '@/shared/api/node_manager'
import { startNodeInstallApi, type NodeInstallAuthMethod } from '@/shared/api/node_install'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'

const { t } = useI18n()

const emit = defineEmits<{
  (e: 'success', value: any): void
  (e: 'created-refresh', value: { node_uuid?: string; node_name?: string }): void
  (e: 'error'): void
}>()

const nodeName = ref('')
const description = ref('')
const tags = ref<string[]>([])
const group = ref<string | null>(null)
const nameErrors = ref<string[]>([])
const authMethodErrors = ref<string[]>([])
const authValueErrors = ref<string[]>([])
const authRestrictions = ref({
  enable: false,
  method: 1,
  value: null as string | null
})

const autoInstall = ref(false)
const submitting = ref(false)
const showSshPassword = ref(false)
const privateKeyFileInput = ref<HTMLInputElement | null>(null)
const installForm = reactive({
  sshHost: '',
  sshPort: 22 as number | string,
  sshUsername: 'root',
  sshAuthMethod: 'password' as NodeInstallAuthMethod,
  sshPassword: '',
  sshPrivateKey: '',
  sshPassphrase: '',
  allowUnknownHost: false,
  saveCredential: true,
  enableDocker: false,
  provisionSshKey: true,
  autoElevate: true,
})
const installErrors = ref<string[]>([])

const authValueLabel = computed(() => {
  switch (authRestrictions.value.method) {
    case 1: return t('node.security.allowedSubnet')
    case 2: return t('node.security.allowedIp')
    case 3: return t('node.security.allowedMac')
    default: return ''
  }
})

// 节点 IP 联动：表单里「允许的IP地址」与 SSH「目标主机」是同一台机器的两个入口，
// 任一处填入有效 IP 时另一处自动带出；两处已有不同值时视为手动修改，不再互写。
// host→auth 方向在 sshHost 的 watch 中处理（含开关切换后的空值回填）；
// auth→host 方向由 value 的 watch 持续处理，本函数仅补齐启用/切换方式时的空值回填。
// 极端序列（先清空 host 再切换开关）不做反向回填，由提交时 host 必填校验兜底。
function fillAuthValueFromHost() {
  const auth = authRestrictions.value
  if (!auth.enable || auth.method !== 2) return
  const host = (installForm.sshHost || '').trim()
  const value = (auth.value ?? '').trim()
  if (host && !value && validate.validateIpAddress(host)) {
    auth.value = host
  }
}

watch(
  () => installForm.sshHost,
  (host, oldHost) => {
    const current = (host || '').trim()
    if (!current || !validate.validateIpAddress(current)) return
    const auth = authRestrictions.value
    if (!auth.enable || auth.method !== 2) return
    const value = (auth.value ?? '').trim()
    if (!value || value === (oldHost ?? '').trim()) {
      auth.value = current
    }
  }
)

watch(
  () => authRestrictions.value.value,
  (value, oldValue) => {
    const current = (value ?? '').trim()
    if (!current || !validate.validateIpAddress(current)) return
    const host = (installForm.sshHost ?? '').trim()
    if (!host || host === (oldValue ?? '').trim()) {
      installForm.sshHost = current
    }
  }
)

watch(
  () => [authRestrictions.value.enable, authRestrictions.value.method],
  () => fillAuthValueFromHost()
)

function clearAuthErrors() {
  authMethodErrors.value = []
  authValueErrors.value = []
}

function validateAuthValue(): boolean {
  clearAuthErrors()
  const auth = authRestrictions.value
  if (!auth.enable) return true
  if (!auth.method) {
    authMethodErrors.value = [t('node.validation.authMethodRequired')]
    return false
  }
  if (!auth.value) {
    authValueErrors.value = [t('node.validation.authValueRequired')]
    return false
  }
  switch (auth.method) {
    case 1:
      if (!validate.validateSubnetMask(auth.value)) {
        authValueErrors.value = [t('node.validation.subnetInvalid')]
        return false
      }
      break
    case 2:
      if (!validate.validateIpAddress(auth.value)) {
        authValueErrors.value = [t('node.validation.ipInvalid')]
        return false
      }
      break
    case 3:
      if (!validate.validate_MAC(auth.value)) {
        authValueErrors.value = [t('node.validation.macInvalid')]
        return false
      }
      break
    default:
      authValueErrors.value = [t('node.validation.validateFailed')]
      return false
  }
  return true
}

function validateInstallForm(): boolean {
  installErrors.value = []
  if (!installForm.sshHost) {
    installErrors.value = [t('node.control.install.validation.hostRequired')]
    return false
  }
  const port = Number(installForm.sshPort)
  if (!port || port < 1 || port > 65535) {
    installErrors.value = [t('node.control.install.validation.portInvalid')]
    return false
  }
  if (!installForm.sshUsername) {
    installErrors.value = [t('node.control.install.validation.usernameRequired')]
    return false
  }
  if (installForm.sshAuthMethod === 'password' && !installForm.sshPassword) {
    installErrors.value = [t('node.control.install.validation.passwordRequired')]
    return false
  }
  if (installForm.sshAuthMethod === 'private_key' && !installForm.sshPrivateKey) {
    installErrors.value = [t('node.control.install.validation.privateKeyRequired')]
    return false
  }
  return true
}

async function importPrivateKeyFile(event: Event) {
  const input = event.target as HTMLInputElement | null
  const file = input?.files?.[0]
  if (!file) return
  try {
    installForm.sshPrivateKey = await file.text()
  } finally {
    if (input) input.value = ''
  }
}

async function submit(): Promise<boolean> {
  if (submitting.value) return false
  nameErrors.value = []
  if (!nodeName.value) {
    nameErrors.value = [t('node.validation.nameRequired')]
    return false
  }
  if (!validateAuthValue()) return false
  if (autoInstall.value && !validateInstallForm()) return false

  let code = ''
  if (autoInstall.value) {
    const twoFactorCode = await collectOperationTwoFactorCode()
    if (twoFactorCode === null) return false
    code = twoFactorCode
  }

  submitting.value = true
  try {
    let res: any
    try {
      res = await node_manager.add_node(
        nodeName.value,
        description.value,
        tags.value,
        group.value,
        authRestrictions.value
      )
    } catch {
      emit('error')
      return false
    }

    const nodeUuid = res.data?.node_uuid
    const nodeToken = res.data?.token
    const serverHost = res.data?.server_host || window.location.origin
    const createdNodeName = res.data?.node_name || nodeName.value

    if (!autoInstall.value || !nodeUuid) {
      emit('success', {
        node_uuid: nodeUuid,
        node_name: createdNodeName,
        token: nodeToken,
        server_host: serverHost,
      })
      return true
    }

    try {
      const installRes = await startNodeInstallApi(nodeUuid, {
        action: 'install',
        code,
        allow_unknown_host: installForm.allowUnknownHost,
        save_credential: installForm.saveCredential,
        enable_docker: installForm.enableDocker,
        ...(installForm.provisionSshKey && (installForm.sshAuthMethod === 'password') ? { provision_ssh_key: true } : {}),
        auto_elevate_root: installForm.autoElevate,
        use_saved_credential: false,
        ssh: {
          host: installForm.sshHost,
          port: Number(installForm.sshPort) || 22,
          username: installForm.sshUsername,
          auth_method: installForm.sshAuthMethod,
          password: installForm.sshPassword || undefined,
          private_key: installForm.sshPrivateKey || undefined,
          passphrase: installForm.sshPassphrase || undefined,
        },
      })
      const taskId = installRes.data?.task_id
      emit('success', {
        node_uuid: nodeUuid,
        node_name: createdNodeName,
        token: nodeToken,
        server_host: serverHost,
        install: true,
        task_id: taskId,
      })
      return true
    } catch {
      const warnText = t('node.control.install.wizard.createdButInstallFailed', { name: createdNodeName })
      if (typeof message?.showWarning === 'function') {
        message.showWarning(null, warnText)
      } else if (typeof message?.showError === 'function') {
        message.showError(null, warnText)
      }
      emit('created-refresh', { node_uuid: nodeUuid, node_name: createdNodeName })
      emit('error')
      return false
    }
  } finally {
    submitting.value = false
  }
}

defineExpose({ submit })
</script>

<template>
  <div class="single-node-form">
    <section class="single-node-section">
      <div class="single-node-section__title">
        <v-icon icon="mdi-server-outline" size="16" />
        <span>{{ $t('node.create.basicInfo') }}</span>
      </div>
      <div class="single-node-basic-grid">
        <v-text-field
          v-model="nodeName"
          variant="outlined"
          density="comfortable"
          hide-details="auto"
          required
          type="text"
          :label="$t('node.fields.name')"
          :error-messages="nameErrors"
          :validate-on="'blur'"
          @update:model-value="nameErrors = []"
        />
        <SelectNodeGroup
          v-model="group"
          density="comfortable"
          variant="outlined"
          hide-details="auto"
          add_group
        />
        <InputTag
          class="single-node-basic-grid__full"
          :label="$t('node.fields.tags')"
          density="comfortable"
          variant="outlined"
          hide-details="auto"
          @update="value => tags = value"
        />
        <v-textarea
          v-model="description"
          class="single-node-basic-grid__full"
          variant="outlined"
          density="comfortable"
          hide-details="auto"
          rows="2"
          auto-grow
          :label="$t('node.fields.description')"
        />
      </div>
    </section>

    <section
      class="single-node-toggle-card"
      :class="{ 'single-node-toggle-card--active': authRestrictions.enable }"
    >
      <div class="single-node-option-row">
        <div class="single-node-option-copy">
          <div class="single-node-section__title">
            <v-icon icon="mdi-shield-account-outline" size="16" />
            <span>{{ $t('node.security.title') }}</span>
          </div>
          <p class="single-node-section__subtitle">{{ $t('node.security.enableRestriction') }}</p>
        </div>
        <v-switch
          v-model="authRestrictions.enable"
          color="primary"
          hide-details
          density="compact"
          inset
        />
      </div>
      <div v-if="authRestrictions.enable" class="single-node-security-grid">
        <SelectAuthRestrictionsMethod
          :value="authRestrictions.method"
          :error-messages="authMethodErrors"
          required
          @update="args => { authRestrictions.method = args; clearAuthErrors() }"
        />
        <v-text-field
          v-model="authRestrictions.value"
          variant="outlined"
          density="comfortable"
          hide-details="auto"
          required
          :label="authValueLabel"
          :error-messages="authValueErrors"
          :hint="$t('node.security.allowedIpSyncHint')"
          persistent-hint
          @update:model-value="authValueErrors = []"
        />
      </div>
    </section>

    <section
      class="single-node-toggle-card single-node-install"
      :class="{ 'single-node-toggle-card--active': autoInstall }"
    >
      <div class="single-node-option-row">
        <div class="single-node-option-copy">
          <div class="single-node-section__title">
            <v-icon icon="mdi-cloud-download-outline" size="16" />
            <span>{{ $t('node.control.install.wizard.autoInstall') }}</span>
          </div>
          <p class="single-node-section__subtitle">{{ $t('node.control.install.wizard.autoInstallHint') }}</p>
        </div>
        <v-switch
          v-model="autoInstall"
          color="primary"
          hide-details
          density="compact"
          inset
        />
      </div>

    <div v-if="autoInstall" class="single-node-install__body" data-testid="single-node-install-shell">
      <div class="single-node-install__linear-group single-node-install__linear-group--ssh" data-testid="single-node-install-ssh-group">
        <div class="single-node-install__group-title">
          <v-icon icon="mdi-lan-connect" size="15" />
          <span>{{ $t('node.control.install.sections.ssh') }}</span>
        </div>
        <div class="single-node-install__ssh-grid">
          <v-text-field
            v-model="installForm.sshHost"
            class="single-node-install__host"
            density="comfortable"
            variant="outlined"
            required
            :label="$t('node.control.install.form.host')"
            hide-details="auto"
          />
          <v-text-field
            v-model="installForm.sshPort"
            class="single-node-install__port"
            density="comfortable"
            variant="outlined"
            type="number"
            required
            :label="$t('node.control.install.form.port')"
            hide-details="auto"
          />
          <v-text-field
            v-model="installForm.sshUsername"
            class="single-node-install__username"
            density="comfortable"
            variant="outlined"
            required
            :label="$t('node.control.install.form.username')"
            hide-details="auto"
          />
          <v-select
            v-model="installForm.sshAuthMethod"
            class="single-node-install__auth-method"
            density="comfortable"
            variant="outlined"
            required
            :items="[
              { title: $t('node.control.install.authMethods.password'), value: 'password' },
              { title: $t('node.control.install.authMethods.privateKey'), value: 'private_key' },
            ]"
            :label="$t('node.control.install.form.authMethod')"
            hide-details="auto"
          />
          <v-text-field
            v-if="installForm.sshAuthMethod === 'password'"
            v-model="installForm.sshPassword"
            class="single-node-install__secret"
            :type="showSshPassword ? 'text' : 'password'"
            :append-inner-icon="showSshPassword ? 'mdi-eye-off' : 'mdi-eye'"
            density="comfortable"
            variant="outlined"
            required
            :label="$t('node.control.install.form.password')"
            hide-details="auto"
            @click:append-inner="showSshPassword = !showSshPassword"
          />
          <div v-else class="single-node-install__private-key d-flex flex-column ga-2">
            <div class="d-flex justify-end">
              <v-btn size="x-small" variant="tonal" prepend-icon="mdi-file-key-outline" @click="privateKeyFileInput?.click()">
                {{ $t('node.control.install.actions.importPrivateKey') }}
              </v-btn>
              <input ref="privateKeyFileInput" type="file" class="d-none" @change="importPrivateKeyFile" />
            </div>
            <v-textarea
              v-model="installForm.sshPrivateKey"
              density="comfortable"
              variant="outlined"
              rows="3"
              required
              :label="$t('node.control.install.form.privateKey')"
              hide-details="auto"
            />
          </div>
          <v-text-field
            v-if="installForm.sshAuthMethod === 'private_key'"
            v-model="installForm.sshPassphrase"
            class="single-node-install__passphrase"
            type="password"
            density="comfortable"
            variant="outlined"
            :label="$t('node.control.install.form.passphrase')"
            hide-details="auto"
          />
        </div>
      </div>

      <div class="single-node-install__linear-group single-node-install__linear-group--advanced" data-testid="single-node-install-advanced-group">
        <div class="single-node-install__group-title">
          <v-icon icon="mdi-tune-vertical" size="15" />
          <span>{{ $t('node.control.install.sections.advanced') }}</span>
        </div>
        <v-switch
          v-model="installForm.saveCredential"
          color="primary"
          density="compact"
          hide-details
          inset
          :label="$t('node.control.install.form.saveCredential')"
        />
        <v-switch
          v-model="installForm.allowUnknownHost"
          density="compact"
          hide-details
          inset
          :label="$t('node.control.install.form.allowUnknownHost')"
        />
        <v-switch
          v-model="installForm.enableDocker"
          density="compact"
          hide-details
          inset
          :label="$t('node.control.install.wizard.enableDocker')"
        />
        <v-switch v-if="installForm.sshAuthMethod === 'password'" v-model="installForm.provisionSshKey"
          color="primary" density="compact" hide-details inset
          :label="$t('node.control.install.form.provisionSshKey')" />
        <v-switch v-model="installForm.autoElevate"
          density="compact"
          hide-details
          inset
          :label="$t('node.control.install.form.autoElevateRoot')"
          :hint="$t('node.control.install.form.autoElevateRootHint')"
          persistent-hint
        />
      </div>
      <v-alert v-if="installErrors.length" type="error" variant="tonal" density="compact" class="single-node-install__alert">
        {{ installErrors[0] }}
      </v-alert>
    </div>
  </section>

  <!-- 提交 loading 由父组件 addNode 通过 btnLoading 控制，这里 submit 是 async -->
  <v-progress-linear v-if="submitting" indeterminate color="primary" class="mt-2" rounded />
  </div>
</template>

<style scoped>
.single-node-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-bottom: 6px;
}

.single-node-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.single-node-section__title {
  display: flex;
  align-items: center;
  gap: 8px;
  color: rgba(var(--v-theme-on-surface), 0.88);
  font-size: 13.5px;
  font-weight: 650;
  line-height: 1.35;
}

.single-node-section__subtitle {
  margin: 3px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 12px;
  line-height: 1.45;
}

.single-node-basic-grid,
.single-node-security-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
}

.single-node-basic-grid__full {
  grid-column: 1 / -1;
}

.single-node-toggle-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 13px 15px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.02);
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.single-node-toggle-card--active {
  border-color: rgba(var(--v-theme-primary), 0.34);
  background: rgba(var(--v-theme-primary), 0.03);
}

.single-node-option-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.single-node-option-copy {
  min-width: 0;
  flex: 1;
}

.single-node-install__body {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(220px, 0.7fr);
  gap: 14px 22px;
  margin-top: 6px;
}

.single-node-install__linear-group {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.single-node-install__linear-group--ssh {
  grid-row: span 2;
  padding-right: 22px;
  border-right: 1px solid rgba(var(--v-border-color), 0.12);
}

.single-node-install__linear-group--advanced {
  grid-column: 2;
  padding-top: 14px;
  border-top: 1px solid rgba(var(--v-border-color), 0.1);
}

.single-node-install__group-title {
  display: flex;
  align-items: center;
  gap: 8px;
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-size: 12px;
  font-weight: 800;
  line-height: 1.35;
}

.single-node-install__ssh-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.single-node-install__host,
.single-node-install__private-key,
.single-node-install__passphrase,
.single-node-install__alert {
  grid-column: 1 / -1;
}

.single-node-section :deep(.v-field),
.single-node-install :deep(.v-field) {
  border-radius: 8px;
}

.single-node-section :deep(.v-text-field),
.single-node-section :deep(.v-textarea),
.single-node-section :deep(.v-select),
.single-node-install :deep(.v-text-field),
.single-node-install :deep(.v-textarea),
.single-node-install :deep(.v-select) {
  min-width: 0;
}

@media screen and (max-width: 860px) {
  .single-node-basic-grid,
  .single-node-security-grid,
  .single-node-install__body,
  .single-node-install__ssh-grid {
    grid-template-columns: 1fr;
  }

  .single-node-install__linear-group--ssh {
    padding-right: 0;
    border-right: 0;
  }

  .single-node-install__linear-group--advanced {
    grid-column: auto;
  }
}

@media screen and (max-width: 560px) {
  .single-node-option-row {
    flex-direction: column;
    gap: 8px;
  }
}
</style>

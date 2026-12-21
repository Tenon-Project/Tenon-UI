<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'
import {
  saveNodeInstallCredentialApi,
  testNodeInstallCredentialApi,
  type NodeInstallAuthMethod,
  type NodeInstallCredentialSnapshot,
} from '@/shared/api/node_install'

const props = withDefaults(defineProps<{
  modelValue: boolean
  nodeUuid: string
  initialCredential?: NodeInstallCredentialSnapshot | null
}>(), {
  modelValue: false,
  initialCredential: null,
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'saved', snapshot: NodeInstallCredentialSnapshot): void
}>()

const { t } = useI18n()

const dialogOpen = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const saving = ref(false)
const testing = ref(false)
const testResult = ref<{ ok: boolean; message: string } | null>(null)
const showPassword = ref(false)
const showPassphrase = ref(false)
const privateKeyFileInput = ref<HTMLInputElement | null>(null)

const form = reactive({
  host: '',
  port: 22,
  username: 'root',
  auth_method: 'password' as NodeInstallAuthMethod,
  password: '',
  private_key: '',
  passphrase: '',
  allow_unknown_host: false,
  verify_before_save: false,
})

const canSubmit = computed(() => {
  if (!form.host.trim() || !form.username.trim()) return false
  const port = Number(form.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) return false
  if (form.auth_method === 'password' && !form.password) return false
  if (form.auth_method === 'private_key' && !form.private_key.trim()) return false
  return true
})

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    testResult.value = null
    showPassword.value = false
    showPassphrase.value = false
    form.host = props.initialCredential?.host || ''
    form.port = props.initialCredential?.port || 22
    form.username = props.initialCredential?.username || 'root'
    form.auth_method = props.initialCredential?.auth_method === 2 ? 'private_key' : 'password'
    form.password = ''
    form.private_key = ''
    form.passphrase = ''
    form.allow_unknown_host = false
    form.verify_before_save = false
  },
  { immediate: true },
)

async function importPrivateKeyFile(event: Event) {
  const input = event.target as HTMLInputElement | null
  const file = input?.files?.[0]
  if (!file) return
  try {
    form.private_key = await file.text()
    message.showSuccess(null, t('node.control.install.messages.privateKeyLoaded', { name: file.name }))
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    if (input) input.value = ''
  }
}

function buildSshPayload() {
  return {
    host: form.host.trim(),
    port: Number(form.port) || 22,
    username: form.username.trim(),
    auth_method: form.auth_method,
    ...(form.auth_method === 'password'
      ? { password: form.password }
      : { private_key: form.private_key, passphrase: form.passphrase }),
  }
}

async function testConnection() {
  if (!canSubmit.value || testing.value) return
  testing.value = true
  testResult.value = null
  try {
    const res = await testNodeInstallCredentialApi(props.nodeUuid, {
      use_saved_credential: false,
      allow_unknown_host: form.allow_unknown_host,
      ssh: buildSshPayload(),
    })
    const msg = (res as { message?: string })?.message || t('node.control.install.credential.testSuccess')
    testResult.value = { ok: true, message: msg }
  } catch (err: unknown) {
    const fallback = t('node.control.install.credential.testFailed')
    const errMsg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message
      || (err instanceof Error ? err.message : fallback)
    testResult.value = { ok: false, message: errMsg }
  } finally {
    testing.value = false
  }
}

async function saveCredential() {
  if (!canSubmit.value || saving.value) return
  const code = await collectOperationTwoFactorCode()
  if (code === null) return

  saving.value = true
  try {
    const res = await saveNodeInstallCredentialApi(props.nodeUuid, {
      code,
      allow_unknown_host: form.allow_unknown_host,
      verify_before_save: form.verify_before_save,
      ssh: buildSshPayload(),
    })
    const snapshot = ((res?.data ?? res) as NodeInstallCredentialSnapshot) || { exists: true }
    message.showSuccess(null, t('node.control.install.credential.saveSuccess'))
    emit('saved', snapshot)
    dialogOpen.value = false
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-dialog v-model="dialogOpen" max-width="560" persistent>
    <v-card data-testid="ssh-credential-dialog">
      <v-card-title class="d-flex align-center ga-2 pt-4 px-5">
        <v-icon icon="mdi-key-chain-variant" color="primary" />
        <span>{{ $t('node.control.install.credential.editTitle') }}</span>
      </v-card-title>

      <v-card-text class="px-5 pb-2 d-flex flex-column ga-3">
        <div class="cred-grid">
          <v-text-field
            v-model="form.host"
            density="compact"
            variant="outlined"
            hide-details
            :label="$t('node.control.install.form.host')"
          />
          <v-text-field
            v-model.number="form.port"
            type="number"
            density="compact"
            variant="outlined"
            hide-details
            :label="$t('node.control.install.form.port')"
          />
          <v-text-field
            v-model="form.username"
            density="compact"
            variant="outlined"
            hide-details
            :label="$t('node.control.install.form.username')"
          />
        </div>

        <v-btn-toggle
          v-model="form.auth_method"
          mandatory
          density="compact"
          variant="outlined"
          divided
          color="primary"
        >
          <v-btn value="password" size="small">{{ $t('node.control.install.authMethods.password') }}</v-btn>
          <v-btn value="private_key" size="small">{{ $t('node.control.install.authMethods.privateKey') }}</v-btn>
        </v-btn-toggle>

        <v-text-field
          v-if="form.auth_method === 'password'"
          v-model="form.password"
          :type="showPassword ? 'text' : 'password'"
          :append-inner-icon="showPassword ? 'mdi-eye-off' : 'mdi-eye'"
          density="compact"
          variant="outlined"
          hide-details
          :label="$t('node.control.install.form.password')"
          @click:append-inner="showPassword = !showPassword"
        />

        <template v-else>
          <div class="d-flex align-center justify-space-between">
            <span class="text-caption text-medium-emphasis">{{ $t('node.control.install.form.privateKey') }}</span>
            <v-btn size="x-small" variant="tonal" prepend-icon="mdi-file-key-outline" @click="privateKeyFileInput?.click()">
              {{ $t('node.control.install.actions.importPrivateKey') }}
            </v-btn>
            <input ref="privateKeyFileInput" type="file" class="d-none" @change="importPrivateKeyFile" />
          </div>
          <v-textarea
            v-model="form.private_key"
            rows="4"
            density="compact"
            variant="outlined"
            hide-details
            :label="$t('node.control.install.form.privateKey')"
          />
          <v-text-field
            v-model="form.passphrase"
            :type="showPassphrase ? 'text' : 'password'"
            :append-inner-icon="showPassphrase ? 'mdi-eye-off' : 'mdi-eye'"
            density="compact"
            variant="outlined"
            hide-details
            :label="$t('node.control.install.form.passphrase')"
            @click:append-inner="showPassphrase = !showPassphrase"
          />
        </template>

        <v-checkbox
          v-model="form.allow_unknown_host"
          density="compact"
          hide-details
          :label="$t('node.control.install.form.allowUnknownHost')"
        />

        <v-checkbox
          v-model="form.verify_before_save"
          data-testid="ssh-credential-verify-before-save"
          density="compact"
          hide-details
          :label="$t('node.control.install.credential.verifyBeforeSave')"
        />

        <v-alert
          v-if="testResult"
          :type="testResult.ok ? 'success' : 'error'"
          variant="tonal"
          density="compact"
        >
          {{ testResult.message }}
        </v-alert>
      </v-card-text>

      <v-card-actions class="px-5 pb-4 pt-2 flex-wrap ga-2">
        <v-btn
          variant="tonal"
          color="secondary"
          prepend-icon="mdi-lan-connect"
          :loading="testing"
          :disabled="!canSubmit || saving"
          @click="testConnection"
        >
          {{ $t('node.control.install.credential.testButton') }}
        </v-btn>
        <v-spacer />
        <v-btn variant="text" :disabled="saving" @click="dialogOpen = false">
          {{ $t('common.actions.cancel') }}
        </v-btn>
        <v-btn
          color="primary"
          variant="flat"
          :loading="saving"
          :disabled="!canSubmit || testing"
          @click="saveCredential"
        >
          {{ $t('common.actions.save') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.cred-grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) 90px minmax(0, 1.2fr);
  gap: 8px;
}

@media (max-width: 520px) {
  .cred-grid {
    grid-template-columns: 1fr;
  }
}
</style>

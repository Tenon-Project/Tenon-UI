<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import containerImagesApi from '@/shared/api/container_images'
import nodeManagerApi from '@/shared/api/node_manager'
import message from '@/scripts/utils/message'
import { showRequestError, getApiErrorMessage } from '@/scripts/utils/apiError'
import type { RegistryAccount, RegistryAccountCreatePayload, RegistryAccountUpdatePayload } from '@/shared/container-images/types'

export interface RegistryAccountForm {
  name: string
  registry_url: string
  protocol: 'https' | 'http'
  auth_enabled: boolean
  username: string
  password: string
  scope: 'global' | 'node'
  node_uuid: string
  is_insecure: boolean
}

const props = defineProps<{
  modelValue: boolean
  editAccount?: RegistryAccount | null
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'saved'): void
}>()

const { t } = useI18n()

const form = ref<RegistryAccountForm>({
  name: '',
  registry_url: '',
  protocol: 'https',
  auth_enabled: false,
  username: '',
  password: '',
  scope: 'global',
  node_uuid: '',
  is_insecure: false,
})

const submitting = ref(false)
const errorMessage = ref('')
const httpInsecureConfirmed = ref(false)
const showPassword = ref(false)
const nodeItems = ref<Array<{ title: string; value: string }>>([])
const nodeLoading = ref(false)
const verifying = ref(false)
const proxyUrl = ref('')
const proxyUsername = ref('')
const proxySecret = ref('')
const clearProxyCredentials = ref(false)
const normalizedProxyUrl = computed(() => String(proxyUrl.value || '').trim())

const isEdit = computed(() => Boolean(props.editAccount?.id))
const isDefault = computed(() => Boolean(props.editAccount?.is_default))
const dialogTitle = computed(() =>
  isEdit.value ? t('containerImages.registryAccount.editAccount') : t('containerImages.registryAccount.addAccount'),
)

const scopeItems = computed(() => [
  { title: t('containerImages.registryAccount.scopeGlobal'), value: 'global' },
  { title: t('containerImages.registryAccount.scopeNode'), value: 'node' },
])

const protocolItems = computed(() => [
  { title: 'HTTPS', value: 'https' },
  { title: 'HTTP', value: 'http' },
])

const showHttpWarning = computed(() =>
  form.value.protocol === 'http' || form.value.is_insecure,
)

const isFormValid = computed(() => {
  if (!form.value.name.trim()) return false
  if (!form.value.registry_url.trim()) return false
  if (form.value.auth_enabled && (!form.value.username.trim() || (!isEdit.value && !form.value.password.trim()))) return false
  if (form.value.scope === 'node' && !form.value.node_uuid) return false
  if (showHttpWarning.value && !httpInsecureConfirmed.value) return false
  if (isDefault.value) {
    if (form.value.auth_enabled && !form.value.password && (!props.editAccount?.password || form.value.username !== props.editAccount.username)) return false
    if (normalizedProxyUrl.value && !/^(https?|socks5h?):\/\/[^\s]+$/i.test(normalizedProxyUrl.value)) return false
    if (!clearProxyCredentials.value && Boolean(proxyUsername.value) !== Boolean(proxySecret.value)) return false
    if (!normalizedProxyUrl.value && (proxyUsername.value || proxySecret.value)) return false
  }
  return true
})

watch(() => props.modelValue, (open) => {
  proxyUsername.value = ''
  proxySecret.value = ''
  clearProxyCredentials.value = false
  if (open) {
    proxyUrl.value = props.editAccount?.proxy_url || ''
    errorMessage.value = ''
    httpInsecureConfirmed.value = false
    if (props.editAccount) {
      form.value = {
        name: props.editAccount.name || '',
        registry_url: props.editAccount.registry_url || '',
        protocol: props.editAccount.protocol || 'https',
        auth_enabled: props.editAccount.auth_enabled || false,
        username: props.editAccount.username || '',
        password: '',
        scope: props.editAccount.scope || 'global',
        node_uuid: props.editAccount.node_uuid || '',
        is_insecure: props.editAccount.is_insecure || false,
      }
      if (props.editAccount.scope === 'node') loadNodes()
    } else {
      form.value = {
        name: '',
        registry_url: '',
        protocol: 'https',
        auth_enabled: false,
        username: '',
        password: '',
        scope: 'global',
        node_uuid: '',
        is_insecure: false,
      }
    }
  }
})

watch(() => form.value.protocol, (val) => {
  form.value.is_insecure = val === 'http'
  httpInsecureConfirmed.value = false
})

watch(() => form.value.scope, (val) => {
  if (val === 'node') loadNodes()
})

function loadNodes(search = '') {
  nodeLoading.value = true
  nodeManagerApi.get_base_node_list(search).then((res: { data?: { list?: Array<{ uuid?: string; node_name?: string }> } }) => {
    const list = res.data?.list || []
    nodeItems.value = list.map((node) => ({
      title: node.node_name || node.uuid || '',
      value: node.uuid || '',
    }))
  }).catch(() => {
    nodeItems.value = []
  }).finally(() => {
    nodeLoading.value = false
  })
}

async function submit() {
  if (!isFormValid.value) return
  submitting.value = true
  errorMessage.value = ''
  try {
    if (isDefault.value && props.editAccount?.id) {
      const payload: RegistryAccountUpdatePayload = {
        auth_enabled: form.value.auth_enabled,
        proxy_url: normalizedProxyUrl.value,
      }
      if (form.value.auth_enabled) {
        payload.username = form.value.username
        if (form.value.password) payload.password = form.value.password
      }
      if (clearProxyCredentials.value) {
        payload.proxy_username = ''
        payload.proxy_secret = ''
      } else if (proxyUsername.value && proxySecret.value) {
        payload.proxy_username = proxyUsername.value
        payload.proxy_secret = proxySecret.value
      }
      await containerImagesApi.updateRegistryAccount(props.editAccount.id, payload as Record<string, unknown>)
      message.showSuccess(null, t('containerImages.registryAccount.updateSuccess'))
    } else if (isEdit.value && props.editAccount?.id) {
      const payload: RegistryAccountUpdatePayload = {
        name: form.value.name,
        registry_url: form.value.registry_url,
        protocol: form.value.protocol,
        auth_enabled: form.value.auth_enabled,
        scope: form.value.scope,
        is_insecure: form.value.is_insecure,
      }
      if (form.value.auth_enabled) {
        payload.username = form.value.username
        if (form.value.password) payload.password = form.value.password
      }
      if (form.value.scope === 'node') payload.node_uuid = form.value.node_uuid || null
      await containerImagesApi.updateRegistryAccount(props.editAccount.id, payload as Record<string, unknown>)
      message.showSuccess(null, t('containerImages.registryAccount.updateSuccess'))
    } else {
      const payload: RegistryAccountCreatePayload = {
        name: form.value.name,
        registry_url: form.value.registry_url,
        protocol: form.value.protocol,
        auth_enabled: form.value.auth_enabled,
        scope: form.value.scope,
        is_insecure: form.value.is_insecure,
      }
      if (form.value.auth_enabled) {
        payload.username = form.value.username
        payload.password = form.value.password
      }
      if (form.value.scope === 'node') payload.node_uuid = form.value.node_uuid || null
      await containerImagesApi.createRegistryAccount(payload as unknown as Record<string, unknown>)
      message.showSuccess(null, t('containerImages.registryAccount.createSuccess'))
    }
    emit('saved')
    emit('update:modelValue', false)
  } catch (err: unknown) {
    errorMessage.value = getApiErrorMessage(err, t('common.feedback.operationFailed'))
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    submitting.value = false
  }
}

async function verify() {
  if (!props.editAccount?.id) return
  verifying.value = true
  try {
    const res = await containerImagesApi.verifyRegistryAccount(props.editAccount.id)
    const data = (res as { data?: { success?: boolean; message?: string } }).data
    if (data?.success) {
      message.showSuccess(null, t('containerImages.registryAccount.verifySuccess'))
    } else {
      message.showError(null, data?.message || t('containerImages.registryAccount.verifyFailed'))
    }
    emit('saved')
  } catch (err: unknown) {
    showRequestError(message, null, err, t('containerImages.registryAccount.verifyFailed'))
  } finally {
    verifying.value = false
  }
}
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    max-width="640px"
    scrollable
    @update:model-value="emit('update:modelValue', $event)"
  >
    <v-card rounded="lg">
      <v-card-title class="d-flex align-center">
        <v-icon class="mr-2" color="primary">mdi-key-variant</v-icon>
        {{ dialogTitle }}
      </v-card-title>
      <v-card-text class="registry-account-dialog__body">
        <v-alert v-if="errorMessage" type="error" variant="tonal" density="comfortable" class="mb-4">
          {{ errorMessage }}
        </v-alert>

        <div v-if="isDefault" class="registry-account-dialog__identity mb-4">
          <div class="d-flex align-center ga-3">
            <v-avatar color="primary" variant="tonal" rounded="lg"><v-icon icon="mdi-docker"/></v-avatar>
            <div class="flex-grow-1">
              <div class="font-weight-bold">Docker Hub <v-chip size="x-small" color="primary" variant="tonal">{{ t('containerImages.registryAccount.isDefault') }}</v-chip></div>
              <div class="text-caption text-medium-emphasis">docker.io · HTTPS · {{ t('containerImages.registryAccount.scopeGlobal') }}</div>
            </div>
          </div>
          <div class="text-caption text-medium-emphasis mt-3">{{ t('containerImages.registryAccount.defaultConfigNote') }}</div>
        </div>

        <v-form @submit.prevent="submit">
          <v-row>
            <template v-if="!isDefault">
            <v-col cols="12" class="registry-account-dialog__heading">{{ t('containerImages.registryAccount.registryInfoTitle') }}</v-col>
            <v-col cols="12">
              <v-text-field
                v-model="form.name"
                :label="t('containerImages.registryAccount.name')"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                required
              />
            </v-col>
            <v-col cols="12">
              <v-text-field
                v-model="form.registry_url"
                :label="t('containerImages.registryAccount.registryUrl')"
                placeholder="registry.example.com:5000"
                :hint="t('containerImages.registryAccount.registryUrlHint')"
                persistent-hint spellcheck="false" autocapitalize="none"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                required
              />
            </v-col>

            <v-col cols="12" md="6">
              <v-select
                v-model="form.protocol"
                :items="protocolItems"
                :label="t('containerImages.registryAccount.protocol')"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
            </v-col>
            <v-col cols="12" md="6">
              <v-select
                v-model="form.scope"
                :items="scopeItems"
                :label="t('containerImages.registryAccount.scope')"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
            </v-col>

            <v-col v-if="form.scope === 'node'" cols="12">
              <v-autocomplete
                v-model="form.node_uuid"
                :items="nodeItems"
                :loading="nodeLoading"
                :label="t('containerImages.registryAccount.node')"
                item-title="title"
                item-value="value"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                required
                clearable
                @focus="loadNodes()"
                @update:search="(v) => loadNodes(String(v || ''))"
              />
            </v-col>
            </template>

            <v-col cols="12" class="registry-account-dialog__heading registry-account-dialog__section-heading d-flex align-center justify-space-between ga-2">
              <span>{{ t('containerImages.registryAccount.authTitle') }}</span>
              <v-switch
                v-model="form.auth_enabled"
                :label="t('containerImages.registryAccount.authEnabled')"
                density="comfortable"
                hide-details="auto"
                color="primary"
                class="flex-grow-0"
              />
            </v-col>

            <template v-if="form.auth_enabled">
              <v-col cols="12" md="6">
                <v-text-field
                  v-model="form.username"
                  :label="t('containerImages.registryAccount.username')"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                  required
                />
              </v-col>
              <v-col cols="12" md="6">
                <v-text-field
                  v-model="form.password"
                  :label="t(isDefault ? 'containerImages.registryAccount.tokenLabel' : 'containerImages.registryAccount.password')"
                  :hint="isEdit && editAccount?.password ? t('containerImages.registryAccount.keepSecretHint') : ''"
                  :persistent-hint="isEdit && Boolean(editAccount?.password)"
                  :type="showPassword ? 'text' : 'password'"
                  autocomplete="new-password"
                  :append-inner-icon="showPassword ? 'mdi-eye-off' : 'mdi-eye'"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                  :required="!isEdit"
                  @click:append-inner="showPassword = !showPassword"
                />
              </v-col>
            </template>

            <template v-if="isDefault">
              <v-col cols="12" class="registry-account-dialog__heading registry-account-dialog__section-heading">{{ t('containerImages.registryAccount.proxyTitle') }}</v-col>
              <v-col cols="12">
                <v-text-field v-model="proxyUrl" :label="t('containerImages.registryAccount.proxyUrl')"
                  placeholder="socks5://192.168.1.1:1080" :hint="t('containerImages.registryAccount.proxyHint')"
                  persistent-hint variant="outlined" density="comfortable" name="proxy_url" autocomplete="off" spellcheck="false" autocapitalize="none" clearable data-test="hub-proxy-url"/>
              </v-col>
              <template v-if="normalizedProxyUrl">
                <v-col v-if="editAccount?.has_proxy_credentials" cols="12">
                  <v-switch v-model="clearProxyCredentials" :label="t('containerImages.registryAccount.proxyClear')" density="compact" hide-details/>
                </v-col>
                <v-col cols="12" md="6">
                  <v-text-field v-model="proxyUsername" :disabled="clearProxyCredentials" :label="t('containerImages.registryAccount.proxyUsername')"
                    name="proxy_username" autocomplete="off" spellcheck="false" autocapitalize="none" variant="outlined" density="comfortable" hide-details="auto" data-test="hub-proxy-username"/>
                </v-col>
                <v-col cols="12" md="6">
                  <v-text-field v-model="proxySecret" :disabled="clearProxyCredentials" :label="t('containerImages.registryAccount.proxySecret')"
                    name="proxy_secret" type="password" autocomplete="new-password" variant="outlined" density="comfortable" hide-details="auto" data-test="hub-proxy-secret"/>
                </v-col>
              </template>
            </template>

            <v-col v-if="showHttpWarning" cols="12">
              <v-alert type="warning" variant="tonal" density="comfortable" class="mb-0">
                {{ t('containerImages.registryAccount.httpInsecureWarning') }}
                <v-checkbox
                  v-model="httpInsecureConfirmed"
                  :label="t('containerImages.registryAccount.httpInsecureConfirm')"
                  density="compact"
                  hide-details="auto"
                  color="warning"
                  class="mt-2"
                />
              </v-alert>
            </v-col>
          </v-row>
        </v-form>
      </v-card-text>
      <v-card-actions>
        <v-btn
          v-if="isEdit"
          variant="text"
          color="info"
          prepend-icon="mdi-connection"
          :loading="verifying"
          @click="verify"
        >
          {{ t('containerImages.registryAccount.verify') }}
        </v-btn>
        <v-spacer />
        <v-btn variant="text" @click="emit('update:modelValue', false)">
          {{ t('common.actions.cancel') }}
        </v-btn>
        <v-btn
          color="primary"
          :loading="submitting"
          :disabled="!isFormValid"
          data-test="registry-account-save"
          @click="submit"
        >
          {{ isEdit ? t('common.actions.save') : t('common.actions.create') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.registry-account-dialog__body {
  padding-top: 20px;
}
.registry-account-dialog__identity {
  padding: 16px;
  border: 1px solid rgba(var(--v-theme-on-surface), .12);
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), .025);
}
.registry-account-dialog__heading {
  font-size: .875rem;
  font-weight: 600;
  padding-bottom: 2px;
}
.registry-account-dialog__section-heading {
  border-block-start: 1px solid rgba(var(--v-theme-on-surface), .12);
  margin-block-start: 8px;
  padding-block-start: 16px;
}
</style>

<script lang="ts">
export default { name: 'RegistryAccountDialog' }
</script>

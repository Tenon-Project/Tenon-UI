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

const isEdit = computed(() => Boolean(props.editAccount?.id))
const isDefault = computed(() => Boolean(props.editAccount?.is_default))
const dialogTitle = computed(() =>
  isEdit.value ? t('containerImages.registryAccount.editAccount') : t('containerImages.registryAccount.addAccount'),
)

const presetItems = computed(() => [
  { title: t('containerImages.registryAccount.presetDockerHub'), value: 'docker_hub' },
  { title: t('containerImages.registryAccount.presetCustom'), value: 'custom' },
])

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
  return true
})

watch(() => props.modelValue, (open) => {
  if (open) {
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
  if (val === 'http') {
    form.value.is_insecure = true
  }
})

watch(() => form.value.scope, (val) => {
  if (val === 'node') loadNodes()
})

function applyPreset(preset: string) {
  if (preset === 'docker_hub') {
    form.value.registry_url = 'docker.io'
    form.value.protocol = 'https'
    form.value.is_insecure = false
  } else {
    form.value.registry_url = ''
  }
}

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
    if (isEdit.value && props.editAccount?.id) {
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
      <v-card-text>
        <v-alert v-if="errorMessage" type="error" variant="tonal" density="comfortable" class="mb-4">
          {{ errorMessage }}
        </v-alert>

        <v-alert v-if="isDefault" type="info" variant="tonal" density="comfortable" class="mb-4">
          {{ t('containerImages.registryAccount.cannotEditDefault') }}
        </v-alert>

        <v-form @submit.prevent="submit">
          <v-row dense>
            <v-col cols="12" md="6">
              <v-text-field
                v-model="form.name"
                :label="t('containerImages.registryAccount.name')"
                :disabled="isDefault"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                required
              />
            </v-col>
            <v-col cols="12" md="6">
              <v-select
                v-model="form.scope"
                :items="scopeItems"
                :label="t('containerImages.registryAccount.scope')"
                :disabled="isDefault"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
            </v-col>

            <v-col v-if="!isEdit && !isDefault" cols="12" md="6">
              <v-select
                :model-value="form.registry_url === 'docker.io' ? 'docker_hub' : 'custom'"
                :items="presetItems"
                :label="t('containerImages.registryAccount.presetDockerHub')"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                @update:model-value="applyPreset($event)"
              />
            </v-col>
            <v-col cols="12" :md="isEdit || isDefault ? 12 : 6">
              <v-text-field
                v-model="form.registry_url"
                :label="t('containerImages.registryAccount.registryUrl')"
                :disabled="isDefault"
                placeholder="docker.io / registry.example.com"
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
                :disabled="isDefault"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
            </v-col>
            <v-col cols="12" md="6">
              <v-switch
                v-model="form.is_insecure"
                :label="t('containerImages.registryAccount.isInsecure')"
                :disabled="isDefault"
                color="warning"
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

            <v-col cols="12">
              <v-switch
                v-model="form.auth_enabled"
                :label="t('containerImages.registryAccount.authEnabled')"
                :disabled="isDefault"
                density="comfortable"
                hide-details="auto"
                color="primary"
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
                  :label="t('containerImages.registryAccount.password')"
                  :placeholder="isEdit ? $t('containerImages.registryAccount.password') : ''"
                  :type="showPassword ? 'text' : 'password'"
                  :append-inner-icon="showPassword ? 'mdi-eye-off' : 'mdi-eye'"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                  :required="!isEdit"
                  @click:append-inner="showPassword = !showPassword"
                />
              </v-col>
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
          v-if="isEdit && !isDefault"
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
          :disabled="!isFormValid || isDefault"
          @click="submit"
        >
          {{ isEdit ? t('common.actions.save') : t('common.actions.create') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script lang="ts">
export default { name: 'RegistryAccountDialog' }
</script>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import InputTag from '@/components/input/inputTag.vue'
import SelectNodeGroup from '@/components/input/selectNodeGroup.vue'
import SelectAuthRestrictionsMethod from '@/components/input/selectAuthRestrictionsMethod.vue'
import message from '@/scripts/utils/message'
import validate from '@/scripts/utils/validate'
import node_manager from '@/shared/api/node_manager'
import { showRequestError } from '@/scripts/utils/apiError'

const { t } = useI18n()

const props = defineProps<{
  uuid: string
  flag: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'success'): void
}>()

const name = ref('')
const desc = ref('')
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

const authValueLabel = computed(() => {
  switch (authRestrictions.value.method) {
    case 1: return t('node.security.allowedSubnet')
    case 2: return t('node.security.allowedIp')
    case 3: return t('node.security.allowedMac')
    default: return ''
  }
})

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

function loadNodeInfo() {
  node_manager.get_node_info(props.uuid).then(res => {
    const data = res.data
    if (!data) return
    name.value = data.node_name
    desc.value = data.node_desc
    tags.value = data.node_tags
    group.value = data.node_group?.group_id == null ? null : String(data.node_group.group_id)
    authRestrictions.value = data.auth_restrictions
  }).catch((err: any) => showRequestError(message, null, err, t('common.feedback.operationFailed')))
}

function resetForm() {
  name.value = ''
  desc.value = ''
  tags.value = []
  group.value = null
  authRestrictions.value = { enable: false, method: 1, value: null }
  nameErrors.value = []
  clearAuthErrors()
}

function close() {
  emit('close')
}

function submit() {
  nameErrors.value = []
  if (!name.value) {
    nameErrors.value = [t('node.validation.nameRequired')]
    return
  }
  if (!validateAuthValue()) return
  node_manager.edit_node(
    props.uuid,
    name.value,
    desc.value,
    tags.value,
    group.value,
    authRestrictions.value
  ).then(() => {
    message.showSuccess(null, t('node.edit.saved'))
    emit('success')
    close()
  }).catch((err: any) => showRequestError(message, null, err, t('common.feedback.operationFailed')))
}

watch(() => props.flag, (val) => {
  if (val) {
    loadNodeInfo()
  } else {
    resetForm()
  }
})
</script>

<template>
  <v-dialog
    max-width="680px"
    width="min(680px, calc(100vw - 32px))"
    persistent
    :model-value="flag"
  >
    <v-card class="edit-node-dialog">
      <v-card-title class="edit-node-dialog__title">
        <span>{{ t('node.edit.title') }}</span>
        <v-btn icon="mdi-close" size="small" variant="text" rounded="lg" :aria-label="t('common.actions.close')" @click="close" />
      </v-card-title>
      <v-card-text class="edit-node-dialog__body">
        <v-text-field variant="outlined" density="comfortable" class="mb-3" hide-details="auto"
          type="text"
          required
          :label="$t('node.fields.name')"
          v-model="name"
          :error-messages="nameErrors"
          :validate-on="'blur'"
          @update:model-value="nameErrors = []"
        />
        <InputTag
          :label="$t('node.fields.tags')"
          :value="tags"
          @update="value => tags = value"
        />
        <SelectNodeGroup
          v-model="group"
          add_group
        />
        <v-textarea variant="outlined" density="comfortable" class="mb-3" hide-details="auto" v-model="desc" :label="$t('node.fields.description')" />
        <v-divider />
        <p class="text-subtitle-2 mt-2 mb-1">{{ $t('node.security.title') }}</p>
        <v-switch
          :label="$t('node.security.enableRestriction')"
          v-model="authRestrictions.enable"
          color="primary"
          hide-details
        />
        <div v-if="authRestrictions.enable">
          <SelectAuthRestrictionsMethod
            required
            :value="authRestrictions.method"
            :error-messages="authMethodErrors"
            @update="args => { authRestrictions.method = args; clearAuthErrors() }"
          />
          <v-text-field variant="outlined" density="comfortable" class="mb-3" hide-details="auto"
            required
            v-model="authRestrictions.value"
            :label="authValueLabel"
            :error-messages="authValueErrors"
            @update:model-value="authValueErrors = []"
          />
        </div>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="close">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" rounded="lg" @click="submit">{{ t('common.actions.confirm') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.edit-node-dialog {
  overflow: hidden;
  border-radius: var(--sm-radius);
}

.edit-node-dialog__title {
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

.edit-node-dialog__body {
  max-height: min(66vh, 640px);
  padding: 16px 18px 8px;
  overflow-y: auto;
}

@media screen and (max-width: 640px) {
  .edit-node-dialog__title {
    padding: 10px 14px;
  }

  .edit-node-dialog__body {
    padding: 14px 14px 8px;
  }
}
</style>

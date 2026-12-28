<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import InputTag from '@/components/input/inputTag.vue'
import SelectNodeGroup from '@/components/input/selectNodeGroup.vue'
import SelectAuthRestrictionsMethod from '@/components/input/selectAuthRestrictionsMethod.vue'
import validate from '@/scripts/utils/validate'
import type { WizardAuthRestrictions } from '@/components/dialogs/node/wizard/types'

export interface SingleNodeDraft {
  name: string
  description: string
  tags: string[]
  group: string | number | null
  authRestrictions: WizardAuthRestrictions
}

const props = withDefaults(defineProps<{
  modelValue: SingleNodeDraft
  nameError?: string
}>(), {
  nameError: '',
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: SingleNodeDraft): void
  (e: 'clear-name-error'): void
}>()

const { t } = useI18n()

const localNameError = ref('')
const authMethodError = ref('')
const authValueError = ref('')

const draft = computed(() => props.modelValue)
const displayNameErrors = computed(() => {
  const err = props.nameError || localNameError.value
  return err ? [err] : []
})

const authValueLabel = computed(() => {
  switch (draft.value.authRestrictions.method) {
    case 1:
      return t('node.security.allowedSubnet')
    case 2:
      return t('node.security.allowedIp')
    case 3:
      return t('node.security.allowedMac')
    default:
      return t('node.security.value')
  }
})

function patch(partial: Partial<SingleNodeDraft>) {
  emit('update:modelValue', { ...props.modelValue, ...partial })
}

function patchAuth(partial: Partial<WizardAuthRestrictions>) {
  emit('update:modelValue', {
    ...props.modelValue,
    authRestrictions: { ...props.modelValue.authRestrictions, ...partial },
  })
}

function handleTagsUpdate(val: string[]) {
  patch({ tags: val })
}

function handleAuthEnable(val: unknown) {
  patchAuth({ enable: Boolean(val) })
}

function handleAuthMethodUpdate(val: number) {
  authMethodError.value = ''
  patchAuth({ method: val })
}

function validateForm(): boolean {
  localNameError.value = ''
  authMethodError.value = ''
  authValueError.value = ''

  if (!draft.value.name.trim()) {
    localNameError.value = t('node.validation.nameRequired')
    return false
  }
  const auth = draft.value.authRestrictions
  if (!auth.enable) return true
  if (!auth.method) {
    authMethodError.value = t('node.validation.authMethodRequired')
    return false
  }
  if (!auth.value || !String(auth.value).trim()) {
    authValueError.value = t('node.validation.authValueRequired')
    return false
  }
  const val = String(auth.value).trim()
  if (auth.method === 1 && !validate.validateSubnetMask(val)) {
    authValueError.value = t('node.validation.subnetInvalid')
    return false
  }
  if (auth.method === 2 && !validate.validateIpAddress(val)) {
    authValueError.value = t('node.validation.ipInvalid')
    return false
  }
  if (auth.method === 3 && !validate.validate_MAC(val)) {
    authValueError.value = t('node.validation.macInvalid')
    return false
  }
  return true
}

defineExpose({ validate: validateForm })
</script>

<template>
  <div class="step-single" data-testid="step-node-info-single">
    <div class="step-single__grid">
      <v-text-field
        :model-value="draft.name"
        name="node_name"
        data-testid="single-node-name-input"
        variant="outlined"
        density="comfortable"
        hide-details="auto"
        required
        autofocus
        :label="t('node.fields.name')"
        :error-messages="displayNameErrors"
        @update:model-value="(val) => { localNameError = ''; emit('clear-name-error'); patch({ name: val }) }"
      />
      <SelectNodeGroup
        :model-value="draft.group"
        density="comfortable"
        variant="outlined"
        hide-details="auto"
        add_group
        @update:model-value="(val) => patch({ group: val })"
      />
      <InputTag
        class="step-single__full"
        :label="t('node.fields.tags')"
        :value="draft.tags"
        density="comfortable"
        variant="outlined"
        hide-details="auto"
        @update="handleTagsUpdate"
      />
      <v-textarea
        :model-value="draft.description"
        class="step-single__full"
        variant="outlined"
        density="comfortable"
        hide-details="auto"
        rows="1"
        auto-grow
        :label="t('node.fields.description')"
        @update:model-value="(val) => patch({ description: val })"
      />
    </div>

    <!-- 登录安全限制：紧凑单行折叠开关，不额外堆卡片 -->
    <div class="step-single__security" data-testid="single-node-security">
      <div class="step-single__security-row">
        <div class="step-single__security-label">
          <v-icon icon="mdi-shield-account-outline" size="16" />
          <span>{{ t('node.security.title') }}</span>
        </div>
        <v-switch
          :model-value="draft.authRestrictions.enable"
          data-testid="single-node-auth-switch"
          color="primary"
          density="compact"
          hide-details
          inset
          @update:model-value="handleAuthEnable"
        />
      </div>

      <v-expand-transition>
        <div v-if="draft.authRestrictions.enable" class="step-single__security-fields">
          <SelectAuthRestrictionsMethod
            :value="draft.authRestrictions.method"
            :error-messages="authMethodError ? [authMethodError] : []"
            required
            @update="handleAuthMethodUpdate"
          />
          <v-text-field
            :model-value="draft.authRestrictions.value"
            data-testid="single-node-auth-value"
            variant="outlined"
            density="comfortable"
            hide-details="auto"
            required
            :label="authValueLabel"
            :error-messages="authValueError ? [authValueError] : []"
            :hint="draft.authRestrictions.method === 2 ? t('node.security.allowedIpSyncHint') : undefined"
            :persistent-hint="draft.authRestrictions.method === 2"
            @update:model-value="(val) => { authValueError = ''; patchAuth({ value: val }) }"
          />
        </div>
      </v-expand-transition>
    </div>
  </div>
</template>

<style scoped>
.step-single {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.step-single__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
}

.step-single__full {
  grid-column: 1 / -1;
}

.step-single__security {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 10px;
  border-top: 1px solid rgba(var(--v-border-color), 0.12);
}

.step-single__security-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.step-single__security-label {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.82);
}

.step-single__security-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
}

@media (max-width: 680px) {
  .step-single__grid,
  .step-single__security-fields {
    grid-template-columns: 1fr;
  }
}
</style>

<script setup lang="ts">
import { computed } from 'vue'
import type { TwoFactorMethod, TwoFactorVerifierStyle } from '../model'
import { inputLengthForStyle } from '../model'

const props = withDefaults(defineProps<{
  modelValue: string
  method?: TwoFactorMethod | null
  style?: TwoFactorVerifierStyle | null
  scope?: string
  error?: boolean
  errorMessage?: string
  disabled?: boolean
  loading?: boolean
  challengeLoading?: boolean
}>(), {
  modelValue: '',
  method: null,
  style: null,
  scope: 'operation',
  error: false,
  errorMessage: '',
  disabled: false,
  loading: false,
  challengeLoading: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
  complete: [value: string]
  submit: []
  challenge: []
}>()

const inputLength = computed(() => inputLengthForStyle(props.style, Number(props.method?.client_config?.code_length) || 6))
const inputMode = computed(() => String(props.style?.input?.mode || props.method?.client_config?.input_mode || 'numeric'))
const useOtpInput = computed(() => inputLength.value <= 10 && inputMode.value !== 'text')
const inputType = computed(() => inputMode.value === 'numeric' ? 'password' : 'text')
const autocomplete = computed(() => String(props.style?.input?.autocomplete || 'one-time-code'))
const challengeRequired = computed(() => Boolean(props.style?.challenge?.required))
const challengeLabel = computed(() => String(props.style?.challenge?.action_label || '发送验证码'))

function update(value: string) {
  const next = String(value || '')
  emit('update:modelValue', next)
  if (next.length >= inputLength.value) emit('complete', next)
}
</script>

<template>
  <div class="two-factor-code-input">
    <div v-if="challengeRequired" class="two-factor-code-input__challenge">
      <v-btn
        size="small"
        variant="outlined"
        prepend-icon="mdi-email-arrow-right-outline"
        :loading="challengeLoading"
        :disabled="disabled || loading || challengeLoading"
        @click="$emit('challenge')"
      >
        {{ challengeLabel }}
      </v-btn>
    </div>
    <v-otp-input
      v-if="useOtpInput"
      :model-value="modelValue"
      :length="inputLength"
      :type="inputType"
      :disabled="disabled || loading"
      :error="error"
      divider="•"
      variant="outlined"
      @update:model-value="update"
      @keydown.enter.prevent="$emit('submit')"
    />
    <v-text-field
      v-else
      :model-value="modelValue"
      :counter="inputLength"
      :maxlength="inputLength"
      :disabled="disabled || loading"
      :error="error"
      :autocomplete="autocomplete"
      density="comfortable"
      type="password"
      variant="outlined"
      hide-details
      @update:model-value="update"
      @keydown.enter.prevent="$emit('submit')"
    />
    <div v-if="errorMessage" class="text-error text-caption mt-2">
      {{ errorMessage }}
    </div>
  </div>
</template>

<style scoped>
.two-factor-code-input {
  width: 100%;
}

.two-factor-code-input :deep(.v-otp-input) {
  padding: 0;
}

.two-factor-code-input :deep(.v-otp-input__content) {
  justify-content: center;
  gap: 8px;
  width: 100%;
}

.two-factor-code-input :deep(.v-otp-input__field) {
  flex: 1 1 40px;
  min-width: 0;
  max-width: 48px;
}

.two-factor-code-input :deep(.v-field) {
  border-radius: 8px;
}

.two-factor-code-input__challenge {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 8px;
}

@media (max-width: 640px) {
  .two-factor-code-input :deep(.v-otp-input__content) {
    gap: 6px;
  }
}
</style>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { TwoFactorMethod, TwoFactorScope } from './model'
import { selectTwoFactorStyle } from './model'
import { resolveTwoFactorComponent } from './runtime'

const props = withDefaults(defineProps<{
  modelValue: string
  method?: TwoFactorMethod | null
  scope?: TwoFactorScope
  styleId?: string
  context?: Record<string, any>
  error?: boolean
  errorMessage?: string
  disabled?: boolean
  loading?: boolean
}>(), {
  modelValue: '',
  method: null,
  scope: 'operation',
  styleId: '',
  context: () => ({}),
  error: false,
  errorMessage: '',
  disabled: false,
  loading: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
  complete: [value: string]
  submit: []
  challengeSent: [payload: Record<string, any>]
  challengeError: [error: unknown]
}>()

const selectedStyle = computed(() => selectTwoFactorStyle(props.method, props.scope, props.styleId))
const selectedComponent = computed(() => resolveTwoFactorComponent(selectedStyle.value))
const challengeLoading = ref(false)

async function sendChallenge() {
  const methodId = String(props.method?.id || '').trim()
  if (!methodId || challengeLoading.value) return
  challengeLoading.value = true
  try {
    const [{ default: twoFactorApi }, { default: message }] = await Promise.all([
      import('@/shared/api/two_factor'),
      import('@/scripts/utils/message'),
    ])
    const res: any = await twoFactorApi.challenge(methodId, props.scope)
    message.showApiSuccess(null, res, 'api.twoFactor.emailSent')
    emit('challengeSent', res?.data || {})
  } catch (error) {
    const { default: message } = await import('@/scripts/utils/message')
    message.showApiErrorMsg(null, error as any)
    emit('challengeError', error)
  } finally {
    challengeLoading.value = false
  }
}
</script>

<template>
  <component
    :is="selectedComponent"
    :model-value="modelValue"
    :method="method"
    :style="selectedStyle"
    :scope="scope"
    :context="context"
    :error="error"
    :error-message="errorMessage"
    :disabled="disabled"
    :loading="loading"
    :challenge-loading="challengeLoading"
    @update:model-value="$emit('update:modelValue', $event)"
    @complete="$emit('complete', $event)"
    @submit="$emit('submit')"
    @challenge="sendChallenge"
  />
</template>

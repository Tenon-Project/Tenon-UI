<template>
  <v-dialog
    :model-value="modelValue"
    max-width="640"
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <v-card class="gc-confirm-dialog-card">
      <GuardCardShell
        ref="shellRef"
        :kind-id="preflight.kind_id"
        :kind-label="kindLabel"
        :summary="summary"
        :risk="preflight.risk"
        :preview="preflight.preview"
        :plugin-card-ui="preflight.plugin_card_ui ?? null"
        :confirm-strength="preflight.confirm_strength"
        :confirm-phrase="preflight.confirm_phrase"
        :step-up-required="effectiveStepUp"
        :confirm-blocked="challengeUnavailable || loadingStepUpPolicy || (effectiveStepUp && !stepUpReady)"
        :cooldown-remaining="cooldownRemaining"
        :submitting="submitting"
        :error="error"
        density="full"
        @confirm="confirm"
        @cancel="cancel"
      >
        <template #confirm="{ mode }">
          <ConfirmZone
            v-model:phrase="phrase"
            v-model:step-up-code="stepUpCode"
            v-model:step-up-method="stepUpMethod"
            v-model:step-up-password="stepUpPassword"
            :step-up-methods="stepUpPolicy.step_up_methods"
            :step-up-enrollment-required="stepUpPolicy.step_up_enrollment_required || stepUpEnrollmentError"
            :step-up-password-token="stepUpPolicy.step_up_password_token"
            @update:step-up-ready="stepUpReady = $event"
            :mode="mode"
            :confirm-strength="preflight.confirm_strength"
            :confirm-phrase="preflight.confirm_phrase"
            :step-up-required="effectiveStepUp"
            :cooldown-remaining="cooldownRemaining"
            :disabled="submitting || loadingStepUpPolicy"
            @submit="confirm"
          />
        </template>
      </GuardCardShell>
      <div v-if="stepUpTokenInvalid" class="d-flex justify-end pa-2">
        <v-btn variant="text" color="primary" size="small" :loading="loadingStepUpPolicy" data-test="dialog-reload-step-up" @click="refreshStepUpPolicy">
          {{ t('guard.confirmDialog.stepUpRetry') }}
        </v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { guardConfirm, guardConfirmStepUpInfo, type GuardPreflightResult, type GuardReceipt, type GuardStepUpInfo } from '@/shared/api/guard'
import GuardCardShell from '../core/GuardCardShell.vue'
import { prepareGuardStepUp } from '../core/stepUp'
import ConfirmZone from '../core/ConfirmZone.vue'

const props = defineProps<{
  modelValue: boolean
  preflight: GuardPreflightResult
  kindLabel?: string
  summary?: string
  needsStepUp?: boolean
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'confirmed', receipt: GuardReceipt): void
  (event: 'cancelled'): void
}>()

const { t } = useI18n()
const refreshedStepUpPolicy = ref<GuardStepUpInfo | null>(null)
const loadingStepUpPolicy = ref(false)
const stepUpTokenInvalid = ref(false)
const stepUpPolicy = computed(() => refreshedStepUpPolicy.value ?? props.preflight)
let policyFetchEpoch = 0

const phrase = ref('')
const stepUpCode = ref('')
const stepUpMethod = ref('')
const stepUpPassword = ref('')
const stepUpReady = ref(false)
const stepUpEnrollmentError = ref(false)
const challengeUnavailable = ref(false)
const shellRef = ref<InstanceType<typeof GuardCardShell> | null>(null)
const error = ref('')
const submitting = ref(false)
const cooldownRemaining = ref(0)
const pendingReceipt = ref<GuardReceipt | null>(null)
let timer: number | undefined

const effectiveStepUp = computed(
  () => props.needsStepUp === true || props.preflight.step_up_required || props.preflight.confirm_strength === 'step_up',
)

function clearCooldownTimer() {
  if (timer) window.clearInterval(timer)
  timer = undefined
}

watch(
  () => [props.modelValue, props.preflight.challenge_id] as const,
  ([open]) => {
    policyFetchEpoch += 1
    loadingStepUpPolicy.value = false
    refreshedStepUpPolicy.value = null
    stepUpPassword.value = ''
    stepUpCode.value = ''
    stepUpReady.value = false
    stepUpEnrollmentError.value = false
    stepUpTokenInvalid.value = false
    challengeUnavailable.value = false
    if (!open) return
    error.value = ''
    phrase.value = ''
    pendingReceipt.value = null
    cooldownRemaining.value = 0
    clearCooldownTimer()
    if (effectiveStepUp.value && props.preflight.step_up_methods === undefined) {
      void refreshStepUpPolicy()
    }
  },
  { immediate: true },
)

async function refreshStepUpPolicy() {
  if (loadingStepUpPolicy.value) return
  const epoch = ++policyFetchEpoch
  const challengeId = props.preflight.challenge_id
  loadingStepUpPolicy.value = true
  stepUpCode.value = ''
  stepUpPassword.value = ''
  try {
    const policy = await guardConfirmStepUpInfo(challengeId)
    if (epoch !== policyFetchEpoch || !props.modelValue || challengeId !== props.preflight.challenge_id) return
    refreshedStepUpPolicy.value = policy
    stepUpTokenInvalid.value = false
    stepUpEnrollmentError.value = false
    challengeUnavailable.value = false
    error.value = ''
  } catch (err) {
    if (epoch !== policyFetchEpoch || !props.modelValue) return
    const response = (err as { response?: { data?: { detail?: string } } })?.response
    // Older servers do not support GET; they still verify explicitly bound MFA.
    // No metadata means password cannot be inferred by the client.
    error.value = response?.data?.detail || t('guard.confirmDialog.stepUpLoadFailed')
  } finally {
    if (epoch === policyFetchEpoch) loadingStepUpPolicy.value = false
  }
}

function finishCooldown() {
  const receipt = pendingReceipt.value
  pendingReceipt.value = null
  cooldownRemaining.value = 0
  clearCooldownTimer()
  if (!receipt) return
  emit('confirmed', receipt)
  emit('update:modelValue', false)
}

function startCooldown(seconds: number) {
  cooldownRemaining.value = Math.max(0, seconds)
  if (cooldownRemaining.value === 0) {
    finishCooldown()
    return
  }
  timer = window.setInterval(() => {
    cooldownRemaining.value = Math.max(0, cooldownRemaining.value - 1)
    if (cooldownRemaining.value === 0) finishCooldown()
  }, 1000)
}

onBeforeUnmount(() => {
  policyFetchEpoch += 1
  clearCooldownTimer()
  stepUpPassword.value = ''
  stepUpCode.value = ''
})

async function confirm() {
  if (submitting.value || cooldownRemaining.value > 0 || !shellRef.value?.isConfirmReady || (effectiveStepUp.value && !stepUpReady.value)) return
  submitting.value = true
  error.value = ''
  try {
    const receipt = await guardConfirm(props.preflight.challenge_id, {
      phrase: phrase.value || undefined,
      ...await prepareGuardStepUp(stepUpPolicy.value, effectiveStepUp.value, stepUpMethod.value, stepUpCode.value, stepUpPassword.value),
    })
    pendingReceipt.value = receipt
    startCooldown(props.preflight.cooldown_seconds)
  } catch (err) {
    const response = (err as { response?: { status?: number; data?: { detail?: string; code?: string } } })?.response
    error.value = response?.data?.detail || (err instanceof Error ? err.message : String(err))
    stepUpEnrollmentError.value = response?.data?.code === 'GUARD_STEP_UP_ENROLLMENT_REQUIRED'
    stepUpTokenInvalid.value = response?.data?.code === 'GUARD_STEP_UP_TOKEN_INVALID'
    challengeUnavailable.value = stepUpTokenInvalid.value
      || response?.status === 410
      || /确认挑战已过期|确认链接已失效|确认链接已过期或已使用/.test(error.value)
  } finally {
    stepUpPassword.value = ''
    stepUpCode.value = ''
    submitting.value = false
  }
}

function cancel() {
  stepUpPassword.value = ''
  stepUpCode.value = ''
  clearCooldownTimer()
  pendingReceipt.value = null
  emit('cancelled')
  emit('update:modelValue', false)
}
</script>

<style scoped>
.gc-confirm-dialog-card {
  overflow: hidden;
}
</style>

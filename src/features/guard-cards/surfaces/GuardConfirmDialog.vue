<template>
  <v-dialog
    :model-value="modelValue"
    max-width="640"
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <v-card class="gc-confirm-dialog-card">
      <GuardCardShell
        :kind-id="preflight.kind_id"
        :kind-label="kindLabel"
        :summary="summary"
        :risk="preflight.risk"
        :preview="preflight.preview"
        :plugin-card-ui="preflight.plugin_card_ui ?? null"
        :confirm-strength="preflight.confirm_strength"
        :confirm-phrase="preflight.confirm_phrase"
        :step-up-required="effectiveStepUp"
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
            :mode="mode"
            :confirm-strength="preflight.confirm_strength"
            :confirm-phrase="preflight.confirm_phrase"
            :step-up-required="effectiveStepUp"
            :cooldown-remaining="cooldownRemaining"
            :disabled="submitting"
            @submit="confirm"
          />
        </template>
      </GuardCardShell>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { guardConfirm, type GuardPreflightResult, type GuardReceipt } from '@/shared/api/guard'
import GuardCardShell from '../core/GuardCardShell.vue'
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

const phrase = ref('')
const stepUpCode = ref('')
const stepUpMethod = ref('totp')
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
  () => props.modelValue,
  (open) => {
    if (!open) return
    error.value = ''
    phrase.value = ''
    stepUpCode.value = ''
    pendingReceipt.value = null
    cooldownRemaining.value = 0
    clearCooldownTimer()
  },
)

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
  clearCooldownTimer()
})

async function confirm() {
  if (submitting.value || cooldownRemaining.value > 0) return
  submitting.value = true
  error.value = ''
  try {
    const receipt = await guardConfirm(props.preflight.challenge_id, {
      phrase: phrase.value || undefined,
      step_up_code: stepUpCode.value || undefined,
      step_up_method: stepUpCode.value ? stepUpMethod.value : undefined,
    })
    pendingReceipt.value = receipt
    startCooldown(props.preflight.cooldown_seconds)
  } catch (err) {
    const response = (err as { response?: { data?: { detail?: string } } })?.response
    error.value = response?.data?.detail || (err instanceof Error ? err.message : String(err))
  } finally {
    submitting.value = false
  }
}

function cancel() {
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

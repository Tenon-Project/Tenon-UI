<template>
  <v-dialog :model-value="modelValue" max-width="560" persistent @update:model-value="emit('update:modelValue', $event)">
    <v-card>
      <v-card-title class="d-flex align-center ga-2">
        <v-icon :color="riskColor">mdi-alert-decagram-outline</v-icon>
        {{ t('guard.confirmDialog.title') }}
      </v-card-title>
      <v-card-text>
        <v-alert v-if="error" type="error" variant="tonal" class="mb-3">{{ error }}</v-alert>

        <div class="text-body-1 mb-2">{{ summary }}</div>
        <div class="d-flex flex-wrap ga-2 mb-4">
          <v-chip size="small" :color="riskColor" variant="tonal">{{ t(`guard.risk.${preflight.risk}`) }}</v-chip>
          <v-chip size="small" variant="tonal">{{ kindLabel || preflight.challenge_id }}</v-chip>
        </div>

        <v-expansion-panels v-if="preflight.preview?.blocks?.length" variant="accordion" class="mb-4">
          <v-expansion-panel :title="t('guard.confirmDialog.preview')">
            <v-expansion-panel-text>
              <pre class="preview-block">{{ JSON.stringify(preflight.preview.blocks, null, 2) }}</pre>
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>

        <v-text-field
          v-if="preflight.confirm_strength === 'type_phrase' || preflight.confirm_strength === 'step_up'"
          v-model="phrase"
          :label="t('guard.confirmDialog.phrase')"
          variant="outlined"
          class="mb-3"
        />
        <template v-if="needsStepUp">
          <v-text-field
            v-model="stepUpCode"
            :label="t('guard.vote.stepUpCode')"
            variant="outlined"
            autocomplete="one-time-code"
            class="mb-3"
          />
          <v-select v-model="stepUpMethod" :items="stepUpMethods" :label="t('guard.vote.stepUpMethod')" variant="outlined" class="mb-3" />
        </template>

        <v-alert v-if="cooldownRemaining > 0" type="warning" variant="tonal">
          {{ t('guard.confirmDialog.cooldown', { seconds: cooldownRemaining }) }}
        </v-alert>
      </v-card-text>
      <v-card-actions>
        <v-btn variant="text" color="error" @click="cancel">{{ t('guard.confirmDialog.cancel') }}</v-btn>
        <v-spacer />
        <v-btn color="primary" :disabled="cooldownRemaining > 0" :loading="submitting" @click="confirm">
          {{ t('common.actions.confirm') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { guardConfirm, type GuardPreflightResult, type GuardReceipt } from '@/shared/api/guard'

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
const phrase = ref('')
const stepUpCode = ref('')
const stepUpMethod = ref('totp')
const error = ref('')
const submitting = ref(false)
const cooldownRemaining = ref(0)
const pendingReceipt = ref<GuardReceipt | null>(null)
let timer: number | undefined

const stepUpMethods = [
  { title: t('guard.vote.method.totp'), value: 'totp' },
  { title: t('guard.vote.method.email'), value: 'email' },
]

const riskColor = computed(() => ['success', 'info', 'warning', 'deep-orange', 'error'][props.preflight.risk] ?? 'grey')
const needsStepUp = computed(
  () => props.needsStepUp === true || props.preflight.step_up_required || props.preflight.confirm_strength === 'step_up',
)

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    error.value = ''
    phrase.value = ''
    stepUpCode.value = ''
    pendingReceipt.value = null
    cooldownRemaining.value = 0
    if (timer) window.clearInterval(timer)
    timer = undefined
  },
)

function finishCooldown() {
  const receipt = pendingReceipt.value
  pendingReceipt.value = null
  cooldownRemaining.value = 0
  if (timer) window.clearInterval(timer)
  timer = undefined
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
  if (timer) window.clearInterval(timer)
})

async function confirm() {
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
  emit('cancelled')
  emit('update:modelValue', false)
}
</script>

<style scoped>
.preview-block {
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 12px;
}
</style>

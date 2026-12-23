<template>
  <v-container class="offline-confirm" :class="embedded ? 'pa-0' : 'py-8'" max-width="680">
    <v-card variant="flat" :class="embedded ? 'pa-3 pa-sm-5' : 'pa-5'">
      <div v-if="!embedded" class="d-flex align-center ga-3 mb-4">
        <v-icon size="32" color="primary">mdi-shield-check-outline</v-icon>
        <div>
          <div class="text-h6">{{ t('guard.offline.title') }}</div>
          <div class="text-caption text-medium-emphasis">{{ t('guard.offline.subtitle') }}</div>
        </div>
      </div>

      <v-alert v-if="error && !info" type="error" variant="tonal" class="mb-4" data-test="offline-error">
        <div class="d-flex align-center justify-space-between flex-wrap ga-2">
          <span>{{ error }}</span>
          <v-btn v-if="embedded" variant="text" size="small" color="error" :loading="submitting" @click="cancel">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn v-else variant="text" size="small" color="error" to="/guard?tab=confirmations">
            {{ t('guard.backToCenter') }}
          </v-btn>
        </div>
      </v-alert>
      <v-skeleton-loader v-if="loading" type="article" data-test="offline-loading" />
      <div v-if="embedded && (loading || error)" class="d-flex justify-end">
        <v-btn variant="text" size="small" :disabled="submitting" @click="emit('deferred')">{{ t('common.actions.close') }}</v-btn>
      </div>

      <div v-if="!loading && info && !done" @keydown.enter="handleEnterKey">
        <GuardCardShell
          ref="shellRef"
          :kind-id="info.kind_id"
          :summary="info.summary"
          :risk="info.risk"
          :preview="info.preview"
          :plugin-card-ui="info.plugin_card_ui ?? null"
          :confirm-strength="info.strength"
          :confirm-phrase="info.confirmation_phrase ?? null"
          :step-up-required="effectiveStepUp"
          :confirm-blocked="challengeUnavailable || !phraseReady || (effectiveStepUp && !stepUpReady)"
          :cooldown-remaining="cooldownRemaining"
          :submitting="submitting"
          :error="error"
          density="full"
          @confirm="submit"
          @cancel="cancel"
        >
          <template #confirm="{ mode }">
            <ConfirmZone
              v-model:phrase="phrase"
              v-model:step-up-code="stepUpCode"
              v-model:step-up-method="stepUpMethod"
              v-model:step-up-password="stepUpPassword"
              :step-up-methods="info.step_up_methods"
              :step-up-enrollment-required="info.step_up_enrollment_required || stepUpEnrollmentError"
              :step-up-password-token="info.step_up_password_token"
              @update:step-up-ready="stepUpReady = $event"
              :mode="mode"
              :confirm-strength="info.strength"
              :confirm-phrase="info.confirmation_phrase ?? null"
              :step-up-required="effectiveStepUp"
              :cooldown-remaining="cooldownRemaining"
              :disabled="submitting"
              @submit="submit"
            />
          </template>
        </GuardCardShell>
        <div v-if="error" class="d-flex justify-end mt-2" data-test="offline-error-center-link">
          <v-btn v-if="stepUpTokenInvalid" variant="text" size="small" color="primary" data-test="offline-reload-step-up" @click="loadInfo">
            {{ t('guard.confirmDialog.stepUpRetry') }}
          </v-btn>
          <v-btn v-if="!embedded" variant="text" size="small" color="primary" to="/guard?tab=confirmations">
            {{ t('guard.backToCenter') }}
          </v-btn>
        </div>
      </div>

      <v-alert v-if="done" type="success" variant="tonal" class="mt-4" data-test="offline-done">
        {{ t('guard.offline.done') }}
      </v-alert>
    </v-card>
  </v-container>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { guardActConfirm, guardActInfo, guardCancelConfirmation } from '@/shared/api/guard'
import GuardCardShell from '@/features/guard-cards/core/GuardCardShell.vue'
import { prepareGuardStepUp } from '@/features/guard-cards/core/stepUp'
import ConfirmZone from '@/features/guard-cards/core/ConfirmZone.vue'

const props = defineProps<{ embedded?: boolean; ticket?: string; confirmationId?: string }>()
const emit = defineEmits<{ confirmed: []; cancelled: []; deferred: [] }>()
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const ticket = computed(() => props.embedded ? String(props.ticket || '') : String(route.params.ticket || ''))

const loading = ref(true)
const submitting = ref(false)
const error = ref('')
const done = ref(false)
const info = ref<Awaited<ReturnType<typeof guardActInfo>> | null>(null)
const phrase = ref('')
const stepUpCode = ref('')
const stepUpMethod = ref('')
const stepUpPassword = ref('')
const stepUpReady = ref(false)
const stepUpTokenInvalid = ref(false)
const challengeUnavailable = ref(false)
const stepUpEnrollmentError = ref(false)
const cooldownRemaining = ref(0)
const shellRef = ref<InstanceType<typeof GuardCardShell> | null>(null)
let cooldownTimer: number | undefined

const effectiveStepUp = computed(() =>
  Boolean(info.value?.step_up_required || info.value?.strength === 'step_up'),
)
const phraseReady = computed(() => {
  const expected = info.value?.confirmation_phrase
  if (info.value?.strength !== 'type_phrase' && !expected) return true
  return Boolean(expected && phrase.value.trim() === expected)
})

function clearCooldownTimer() {
  if (cooldownTimer !== undefined) {
    window.clearInterval(cooldownTimer)
    cooldownTimer = undefined
  }
}

function startCooldown(seconds: number) {
  clearCooldownTimer()
  cooldownRemaining.value = Math.max(0, Math.ceil(seconds))
  if (cooldownRemaining.value === 0) {
    done.value = true
    return
  }
  cooldownTimer = window.setInterval(() => {
    cooldownRemaining.value = Math.max(0, cooldownRemaining.value - 1)
    if (cooldownRemaining.value === 0) {
      clearCooldownTimer()
      done.value = true
    }
  }, 1000)
}

async function loadInfo() {
  loading.value = true
  info.value = null
  error.value = ''
  phrase.value = ''
  stepUpPassword.value = ''
  stepUpCode.value = ''
  stepUpReady.value = false
  stepUpTokenInvalid.value = false
  stepUpEnrollmentError.value = false
  challengeUnavailable.value = false
  try {
    const loaded = await guardActInfo(ticket.value)
    if (props.embedded && loaded.id !== props.confirmationId) throw new Error(t('guard.reissueFailed'))
    info.value = loaded
  } catch (err) {
    error.value = errorMessage(err)
  } finally {
    loading.value = false
  }
}

onMounted(loadInfo)
watch(done, value => { if (value && props.embedded) emit('confirmed') })

onBeforeUnmount(() => {
  clearCooldownTimer()
  stepUpPassword.value = ''
  stepUpCode.value = ''
})

async function submit() {
  if (submitting.value || !info.value || done.value || cooldownRemaining.value > 0 || !phraseReady.value || !shellRef.value?.isConfirmReady || (effectiveStepUp.value && !stepUpReady.value)) return
  submitting.value = true
  error.value = ''
  try {
    await guardActConfirm(ticket.value, {
      phrase: phrase.value || undefined,
      ...await prepareGuardStepUp(info.value, effectiveStepUp.value, stepUpMethod.value, stepUpCode.value, stepUpPassword.value),
    })
    if (info.value.cooldown_seconds && info.value.cooldown_seconds > 0) {
      startCooldown(info.value.cooldown_seconds)
    } else {
      done.value = true
    }
  } catch (err) {
    error.value = errorMessage(err)
    const response = (err as { response?: { status?: number; data?: { code?: string } } })?.response
    const code = response?.data?.code
    stepUpEnrollmentError.value = code === 'GUARD_STEP_UP_ENROLLMENT_REQUIRED'
    stepUpTokenInvalid.value = code === 'GUARD_STEP_UP_TOKEN_INVALID'
    challengeUnavailable.value = stepUpTokenInvalid.value
      || response?.status === 410
      || /确认挑战已过期|确认链接已失效|确认链接已过期或已使用/.test(error.value)
  } finally {
    stepUpPassword.value = ''
    stepUpCode.value = ''
    submitting.value = false
  }
}

function handleEnterKey(event: KeyboardEvent) {
  if (event.defaultPrevented || submitting.value || !info.value || done.value || cooldownRemaining.value > 0) return
  if (!shellRef.value?.isConfirmReady) return
  const target = event.target as HTMLElement | null
  if (target?.closest('button, a, textarea, select')) return
  event.preventDefault()
  void submit()
}

async function cancel() {
  if (submitting.value) return
  stepUpPassword.value = ''
  stepUpCode.value = ''
  if (!props.embedded) {
    clearCooldownTimer()
    router.back()
    return
  }
  if (!props.confirmationId) return
  submitting.value = true
  try {
    await guardCancelConfirmation(props.confirmationId)
    clearCooldownTimer()
    emit('cancelled')
  } catch (err) {
    error.value = errorMessage(err)
  } finally {
    submitting.value = false
  }
}

function errorMessage(err: unknown) {
  const response = (err as { response?: { data?: { detail?: string } } })?.response
  return response?.data?.detail || (err instanceof Error ? err.message : String(err))
}
</script>

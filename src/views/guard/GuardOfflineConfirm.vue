<template>
  <v-container class="offline-confirm py-8" max-width="680">
    <v-card variant="flat" class="pa-5">
      <div class="d-flex align-center ga-3 mb-4">
        <v-icon size="32" color="primary">mdi-shield-check-outline</v-icon>
        <div>
          <div class="text-h6">{{ t('guard.offline.title') }}</div>
          <div class="text-caption text-medium-emphasis">{{ t('guard.offline.subtitle') }}</div>
        </div>
      </div>

      <v-alert v-if="error && !info" type="error" variant="tonal" class="mb-4" data-test="offline-error">
        <div class="d-flex align-center justify-space-between flex-wrap ga-2">
          <span>{{ error }}</span>
          <v-btn variant="text" size="small" color="error" to="/guard?tab=confirmations">
            {{ t('guard.backToCenter') }}
          </v-btn>
        </div>
      </v-alert>
      <v-skeleton-loader v-if="loading" type="article" data-test="offline-loading" />

      <div v-else-if="info && !done" @keydown.enter="handleEnterKey">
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
          <v-btn variant="text" size="small" color="primary" to="/guard?tab=confirmations">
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
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { guardActConfirm, guardActInfo } from '@/shared/api/guard'
import GuardCardShell from '@/features/guard-cards/core/GuardCardShell.vue'
import ConfirmZone from '@/features/guard-cards/core/ConfirmZone.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const ticket = computed(() => String(route.params.ticket || ''))

const loading = ref(true)
const submitting = ref(false)
const error = ref('')
const done = ref(false)
const info = ref<Awaited<ReturnType<typeof guardActInfo>> | null>(null)
const phrase = ref('')
const stepUpCode = ref('')
const stepUpMethod = ref('totp')
const cooldownRemaining = ref(0)
const shellRef = ref<InstanceType<typeof GuardCardShell> | null>(null)
let cooldownTimer: number | undefined

const effectiveStepUp = computed(() =>
  Boolean(info.value?.step_up_required || info.value?.strength === 'step_up'),
)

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

onMounted(async () => {
  try {
    info.value = await guardActInfo(ticket.value)
  } catch (err) {
    error.value = errorMessage(err)
  } finally {
    loading.value = false
  }
})

onBeforeUnmount(() => {
  clearCooldownTimer()
})

async function submit() {
  if (submitting.value || !info.value || done.value || cooldownRemaining.value > 0) return
  submitting.value = true
  error.value = ''
  try {
    await guardActConfirm(ticket.value, {
      phrase: phrase.value || undefined,
      step_up_code: stepUpCode.value || undefined,
      step_up_method: stepUpCode.value ? stepUpMethod.value : undefined,
    })
    if (info.value.cooldown_seconds && info.value.cooldown_seconds > 0) {
      startCooldown(info.value.cooldown_seconds)
    } else {
      done.value = true
    }
  } catch (err) {
    error.value = errorMessage(err)
  } finally {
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

function cancel() {
  clearCooldownTimer()
  router.back()
}

function errorMessage(err: unknown) {
  const response = (err as { response?: { data?: { detail?: string } } })?.response
  return response?.data?.detail || (err instanceof Error ? err.message : String(err))
}
</script>

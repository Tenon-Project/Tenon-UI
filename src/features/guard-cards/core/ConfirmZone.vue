<template>
  <div class="gc-confirm-zone" data-test="confirm-zone">
    <div v-if="showPhrase" class="gc-confirm-zone__phrase" data-test="confirm-phrase-box">
      <div class="gc-confirm-zone__phrase-header">
        <div v-if="confirmPhrase" class="gc-confirm-zone__prompt" data-test="confirm-phrase-prompt">
          <span>{{ t('guard.confirmDialog.phrasePrompt', { phrase: confirmPhrase }) }}</span>
          <code class="gc-confirm-zone__phrase-code" data-test="confirm-phrase-value">{{ confirmPhrase }}</code>
        </div>
        <button
          v-if="confirmPhrase"
          type="button"
          class="gc-confirm-zone__copy"
          data-test="copy-confirm-phrase"
          @click="copyPhrase"
        >
          <v-icon :icon="copied ? 'mdi-check' : 'mdi-content-copy'" size="14" />
          <span>{{ copied ? t('guard.confirmDialog.phraseCopied') : t('guard.confirmDialog.copyPhrase') }}</span>
        </button>
      </div>

      <v-text-field
        :model-value="phrase"
        :placeholder="confirmPhrase || t('guard.confirmDialog.phrasePlaceholder')"
        :aria-label="t('guard.confirmDialog.phrase')"
        :disabled="disabled"
        variant="outlined"
        density="comfortable"
        hide-details="auto"
        data-test="confirm-phrase-input"
        @update:model-value="emit('update:phrase', String($event ?? ''))"
        @keydown.enter.prevent="emit('submit')"
      />
    </div>

    <div v-if="showStepUp" class="gc-confirm-zone__step-up" data-test="confirm-step-up-box">
      <v-alert v-if="stepUpEnrollmentRequired" type="warning" variant="tonal" data-test="step-up-enrollment-required">
        {{ t('guard.confirmDialog.stepUpEnrollmentRequired') }}
        <div class="mt-2">
          <v-btn to="/userInfo" variant="text" size="small" color="primary">
            {{ t('guard.confirmDialog.stepUpEnroll') }}
          </v-btn>
        </div>
      </v-alert>
      <v-skeleton-loader v-else-if="loadingTwoFactor && !methods.length" type="text" data-test="step-up-loading" />
      <v-alert v-else-if="!methods.length" type="warning" variant="tonal" data-test="step-up-no-method">
        {{ t(methodLoadFailed ? 'guard.confirmDialog.stepUpLoadFailed' : 'guard.confirmDialog.stepUpUnavailable') }}
        <div class="mt-2">
          <v-btn variant="text" size="small" color="primary" :disabled="disabled" @click="loadTwoFactorState">
            {{ t('guard.confirmDialog.stepUpRetry') }}
          </v-btn>
          <v-btn to="/userInfo" variant="text" size="small" color="primary">
            {{ t('guard.confirmDialog.stepUpEnroll') }}
          </v-btn>
        </div>
      </v-alert>
      <template v-else>
        <div class="gc-confirm-zone__step-up-hint" data-test="step-up-prompt">
          <v-icon icon="mdi-shield-key-outline" size="16" />
          <span>{{ t(activeMethodId === 'password' ? 'guard.confirmDialog.stepUpPasswordPrompt' : 'guard.confirmDialog.stepUpPrompt') }}</span>
        </div>
        <v-select
          v-if="methods.length > 1"
          :model-value="activeMethodId"
          :items="methods"
          item-title="name"
          item-value="id"
          :label="t('guard.vote.stepUpMethod')"
          :disabled="disabled"
          variant="outlined"
          density="comfortable"
          hide-details="auto"
          data-test="step-up-method-select"
          @update:model-value="selectMethod"
        />
        <v-text-field
          v-if="activeMethodId === 'password'"
          :model-value="stepUpPassword"
          :label="t('guard.confirmDialog.stepUpPassword')"
          :disabled="disabled"
          type="password"
          autocomplete="current-password"
          variant="outlined"
          density="comfortable"
          hide-details="auto"
          data-test="step-up-password-input"
          @update:model-value="emit('update:stepUpPassword', String($event ?? ''))"
          @keydown.enter.prevent="emit('submit')"
        />
        <TwoFactorVerifier
          v-else-if="currentMethod"
          :key="activeMethodId"
          :model-value="stepUpCode"
          scope="operation"
          :method="currentMethod"
          :disabled="disabled"
          :loading="disabled"
          @update:model-value="emit('update:stepUpCode', $event)"
          @complete="emit('update:stepUpCode', $event)"
          @submit="emit('submit')"
        />
      </template>
    </div>

    <v-alert
      v-if="cooldownRemaining > 0"
      type="warning"
      variant="tonal"
      density="comfortable"
      data-test="cooldown-alert"
    >
      {{ t('guard.confirmDialog.cooldown', { seconds: cooldownRemaining }) }}
    </v-alert>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GuardConfirmStrength } from '@/shared/api/guard'
import TwoFactorVerifier from '@/shared/two-factor/TwoFactorVerifier.vue'
import { normalizeTwoFactorMethod, type TwoFactorMethod } from '@/shared/two-factor/model'

const props = withDefaults(defineProps<{
  confirmStrength?: GuardConfirmStrength | null
  confirmPhrase?: string | null
  stepUpRequired?: boolean
  cooldownRemaining?: number
  mode?: 'all' | 'phrase' | 'step_up'
  phrase?: string
  stepUpCode?: string
  stepUpMethod?: string
  stepUpPassword?: string
  stepUpMethods?: string[]
  stepUpEnrollmentRequired?: boolean
  stepUpPasswordToken?: string | null
  twoFactorState?: Record<string, any> | null
  disabled?: boolean
}>(), {
  confirmStrength: null,
  confirmPhrase: null,
  stepUpRequired: false,
  cooldownRemaining: 0,
  mode: 'all',
  phrase: '',
  stepUpCode: '',
  stepUpMethod: '',
  stepUpPassword: '',
  stepUpEnrollmentRequired: false,
  stepUpPasswordToken: null,
  twoFactorState: null,
  disabled: false,
})

const emit = defineEmits<{
  'update:phrase': [value: string]
  'update:stepUpCode': [value: string]
  'update:stepUpMethod': [value: string]
  'update:stepUpPassword': [value: string]
  'update:stepUpReady': [value: boolean]
  submit: []
}>()

const { t } = useI18n()
const copied = ref(false)
const loadedTwoFactorState = ref<Record<string, any>>({})
const loadingTwoFactor = ref(false)
const methodLoadFailed = ref(false)
let copyTimer: number | undefined

const showPhrase = computed(() =>
  props.mode !== 'step_up'
  && (props.confirmStrength === 'type_phrase' || Boolean(props.confirmPhrase)),
)

const showStepUp = computed(() =>
  props.mode !== 'phrase'
  && Boolean(props.stepUpRequired || props.confirmStrength === 'step_up'),
)

const effectiveTwoFactorState = computed(() => props.twoFactorState ?? loadedTwoFactorState.value)
const methods = computed<TwoFactorMethod[]>(() => {
  if (props.stepUpEnrollmentRequired) return []
  // /2fa/state.available_methods describes enrollment providers, not usable factors.
  const boundMethods = effectiveTwoFactorState.value.methods
  const eligible = (Array.isArray(boundMethods) ? boundMethods : [])
    .map(normalizeTwoFactorMethod)
    .filter((m): m is TwoFactorMethod => m !== null && m.id !== 'password')
    .filter((m) => props.stepUpMethods === undefined || props.stepUpMethods.includes(m.id))
  if (props.stepUpMethods?.includes('password') && props.stepUpPasswordToken) {
    eligible.push({ id: 'password', name: t('guard.confirmDialog.stepUpPassword') })
  }
  return eligible
})

const activeMethodId = computed(() =>
  methods.value.find((m) => m.id === props.stepUpMethod)?.id || methods.value[0]?.id || '',
)
const currentMethod = computed<TwoFactorMethod | null>(() =>
  methods.value.find((m) => m.id === activeMethodId.value) || null,
)
const ready = computed(() => showStepUp.value
  && Boolean(currentMethod.value)
  && activeMethodId.value === props.stepUpMethod
  && (activeMethodId.value === 'password' ? Boolean(props.stepUpPassword) : Boolean(props.stepUpCode)))

watch(ready, (value) => emit('update:stepUpReady', value), { immediate: true })
watch(activeMethodId, (value) => {
  if (value !== props.stepUpMethod) selectMethod(value)
}, { immediate: true })

function selectMethod(methodId: unknown) {
  const id = String(methodId || '')
  if (id !== props.stepUpMethod) {
    emit('update:stepUpCode', '')
    emit('update:stepUpPassword', '')
  }
  emit('update:stepUpMethod', id)
}

async function loadTwoFactorState() {
  if (loadingTwoFactor.value || props.twoFactorState || props.stepUpEnrollmentRequired) return
  // A password-only challenge requires no enrollment API fetch.
  if (props.stepUpMethods?.length === 1 && props.stepUpMethods[0] === 'password') return
  loadingTwoFactor.value = true
  methodLoadFailed.value = false
  try {
    const { default: twoFactorApi } = await import('@/shared/api/two_factor')
    const res: any = await twoFactorApi.state()
    loadedTwoFactorState.value = res?.data || {}
  } catch {
    loadedTwoFactorState.value = {}
    methodLoadFailed.value = true
  } finally {
    loadingTwoFactor.value = false
  }
}

watch(showStepUp, (needed) => {
  if (needed && !props.twoFactorState) {
    void loadTwoFactorState()
  }
}, { immediate: true })

async function copyPhrase() {
  const value = props.confirmPhrase || ''
  if (!value) return
  let ok = false
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
      ok = true
    }
  } catch {
    ok = false
  }
  if (!ok && typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea')
      textarea.value = value
      textarea.setAttribute('readonly', '')
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false
      document.body.removeChild(textarea)
    } catch {
      ok = false
    }
  }
  if (ok) {
    copied.value = true
    if (copyTimer) window.clearTimeout(copyTimer)
    copyTimer = window.setTimeout(() => {
      copied.value = false
    }, 1800)
  }
}

onBeforeUnmount(() => {
  if (copyTimer) window.clearTimeout(copyTimer)
})
</script>

<style scoped>
.gc-confirm-zone {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.gc-confirm-zone > * {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.gc-confirm-zone__phrase {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.gc-confirm-zone__phrase > * {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.gc-confirm-zone__phrase-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-theme-warning, 237 108 2), 0.28);
  border-radius: 8px;
  background: rgba(var(--v-theme-warning, 237 108 2), 0.08);
  font-size: 13px;
}

.gc-confirm-zone__prompt {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.gc-confirm-zone__phrase-code {
  max-width: 100%;
  box-sizing: border-box;
  overflow-wrap: anywhere;
  word-break: break-word;
  padding: 2px 7px;
  border-radius: 4px;
  background: rgba(var(--v-theme-on-surface, 24 24 27), 0.1);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-weight: 700;
}

.gc-confirm-zone__copy {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  box-sizing: border-box;
  padding: 4px 10px;
  border: 1px solid rgba(var(--v-border-color, 24 24 27), 0.18);
  border-radius: 6px;
  background: rgba(var(--v-theme-surface, 255 255 255), 0.85);
  color: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

:global(.v-theme--dark .gc-confirm-zone__copy) {
  background: rgba(255, 255, 255, 0.08);
}

.gc-confirm-zone__step-up {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.gc-confirm-zone__step-up-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface, 24 24 27), 0.72);
}

.gc-confirm-zone__step-up > * {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.gc-confirm-zone :deep(.v-input),
.gc-confirm-zone :deep(.v-input__control),
.gc-confirm-zone :deep(.v-field),
.gc-confirm-zone :deep(.v-field__field),
.gc-confirm-zone :deep(.v-field__input) {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

@media (max-width: 600px) {
  .gc-confirm-zone {
    gap: 10px;
  }

  .gc-confirm-zone__phrase-header {
    padding: 8px 10px;
  }
}
</style>

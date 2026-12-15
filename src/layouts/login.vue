<template>
  <AuthWorkbenchShell
    page-class="login-page"
    shell-class="login-shell"
    card-class="login-card"
    brand-class="login-brand"
    :title="cardTitle"
    :description="cardDescription"
    :icon="cardIcon"
  >
    <v-alert
      v-if="formAlert"
      ref="loginAlertRef"
      class="auth-feedback-alert login-alert"
      :type="formAlert.type"
      :icon="formAlert.type === 'warning' ? 'mdi-alert-outline' : 'mdi-alert-circle-outline'"
      variant="tonal"
      density="compact"
      closable
      data-test="login-alert"
      @click:close="formAlert = null"
    >
      {{ formAlert.text }}
    </v-alert>

    <v-form novalidate @submit.prevent="submit">
      <template v-if="!oauth2TwoFactorTicket && !twoFactorRequired">
        <div class="auth-field-group">
          <label class="login-field-label auth-field-label" for="login-account">
            {{ $t('login.account') }}
          </label>
          <v-text-field
            id="login-account"
            v-model.trim="username"
            class="login-field auth-field"
            density="comfortable"
            :placeholder="$t('login.accountPlaceholder')"
            prepend-inner-icon="mdi-account-outline"
            variant="outlined"
            autocomplete="username"
            hide-details="auto"
            :error-messages="usernameError ? [usernameError] : []"
            @update:model-value="clearFieldError('username')"
          />
        </div>

        <div class="auth-field-group">
          <label class="login-field-label auth-field-label" for="login-password">
            {{ $t('login.password') }}
          </label>
          <v-text-field
            id="login-password"
            v-model="password"
            class="login-field auth-field"
            :append-inner-icon="visible ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
            :type="visible ? 'text' : 'password'"
            density="comfortable"
            :placeholder="$t('login.passwordPlaceholder')"
            prepend-inner-icon="mdi-lock-outline"
            variant="outlined"
            autocomplete="current-password"
            hide-details="auto"
            :error-messages="passwordError ? [passwordError] : []"
            @click:append-inner="visible = !visible"
            @update:model-value="clearFieldError('password')"
          />
        </div>

        <div class="login-options">
          <v-checkbox
            v-model="rememberLogin"
            class="login-remember"
            color="primary"
            density="compact"
            hide-details
            :label="$t('login.keepSignedIn')"
          />
          <RouterLink class="login-forgot-link" to="/forgot-password">
            {{ $t('passwordReset.title') }}
          </RouterLink>
        </div>
      </template>

      <div v-if="twoFactorRequired" class="two-factor-panel">
        <div class="two-factor-panel__head">
          <div class="two-factor-panel__title-row">
            <label class="two-factor-panel__title" for="login-two-factor">
              <v-icon icon="mdi-shield-lock-outline" size="16" />
              <span>{{ useRecoveryCode ? $t('twoFactor.recoveryCodes.inputLabel') : $t('twoFactor.check.methodLabel') }}</span>
            </label>
            <span v-if="!oauth2TwoFactorTicket && username" class="two-factor-panel__account" data-test="two-factor-account">
              {{ username }}
            </span>
          </div>
        </div>

        <template v-if="!useRecoveryCode">
          <v-select
            v-if="twoFactorMethodOptions.length > 1"
            v-model="twoFactorMethod"
            class="login-field auth-field"
            density="comfortable"
            item-title="name"
            item-value="id"
            :items="twoFactorMethodOptions"
            :label="$t('twoFactor.check.methodLabel')"
            variant="outlined"
            hide-details="auto"
          />
          <TwoFactorVerifier
            id="login-two-factor"
            v-model="twoFactorCode"
            class="two-factor-input"
            scope="login"
            :method="selectedTwoFactorMethod"
            :error="Boolean(twoFactorError)"
            :error-message="twoFactorError"
            @update:model-value="clearFieldError('twoFactor')"
          />
        </template>
        <v-text-field
          v-else
          id="login-two-factor"
          v-model.trim="recoveryCode"
          class="login-field auth-field"
          density="comfortable"
          :placeholder="$t('twoFactor.recoveryCodes.inputLabel')"
          prepend-inner-icon="mdi-shield-key-outline"
          variant="outlined"
          autocomplete="one-time-code"
          hide-details="auto"
          :error-messages="twoFactorError ? [twoFactorError] : []"
          @update:model-value="clearFieldError('twoFactor')"
        />

        <div class="two-factor-panel__actions">
          <v-btn
            class="two-factor-recovery-toggle"
            type="button"
            rounded="lg"
            variant="text"
            size="small"
            @click="setTwoFactorRecoveryMode(!useRecoveryCode)"
          >
            <v-icon :icon="useRecoveryCode ? 'mdi-key-change' : 'mdi-lifebuoy'" size="16" start />
            {{ useRecoveryCode ? $t('twoFactor.recoveryCodes.useVerifier') : $t('twoFactor.recoveryCodes.useRecoveryCode') }}
          </v-btn>

          <v-btn
            class="two-factor-back-button"
            type="button"
            rounded="lg"
            variant="text"
            size="small"
            data-test="two-factor-back"
            @click="resetTwoFactorStep"
          >
            <v-icon icon="mdi-arrow-left" size="16" start />
            {{ $t('login.switchAccount') }}
          </v-btn>
        </div>
      </div>

      <div v-if="captcha.required" class="captcha-panel">
        <div v-if="!captchaUsesImageChallenge" class="captcha-panel__header">
          <v-icon :icon="captchaIcon" size="17" />
          <span>{{ captchaTitle }}</span>
          <v-btn
            v-if="captchaCanRefresh"
            icon="mdi-refresh"
            rounded="lg"
            size="small"
            variant="text"
            :title="$t('common.actions.refresh')"
            :aria-label="$t('common.actions.refresh')"
            @click="refreshCaptcha"
          />
        </div>

        <div v-if="captchaUsesImageChallenge" class="captcha-image-challenge">
          <button
            class="captcha-image-button"
            type="button"
            :title="$t('common.actions.refresh')"
            :aria-label="$t('common.actions.refresh')"
            @click="refreshCaptcha"
          >
            <img :src="captcha.image" alt="" loading="lazy">
          </button>
          <v-text-field
            v-model.trim="captchaAnswer"
            class="login-field auth-field captcha-answer"
            density="comfortable"
            :placeholder="$t('passwordReset.captcha.placeholder')"
            prepend-inner-icon="mdi-shield-check-outline"
            variant="outlined"
            autocomplete="off"
            hide-details="auto"
            :error-messages="captchaError ? [captchaError] : []"
            @update:model-value="clearFieldError('captcha')"
          />
        </div>

        <div v-else>
          <div :id="captchaContainerId" class="captcha-widget"></div>
          <p v-if="captchaError" class="captcha-error-text">{{ captchaError }}</p>
        </div>
      </div>

      <v-btn
        block
        rounded="lg"
        class="login-submit auth-submit"
        color="primary"
        size="large"
        type="submit"
        :loading="loginLoading"
        :disabled="loginLoading"
      >
        <v-icon :icon="twoFactorRequired ? 'mdi-check-decagram-outline' : 'mdi-login'" size="19" start />
        {{ twoFactorRequired ? $t('twoFactor.actions.verify') : $t('login.submit') }}
      </v-btn>
    </v-form>

    <div v-if="!twoFactorRequired && hasLoginMethods" class="login-methods">
      <div class="login-methods__divider">
        <span>{{ $t('login.loginMethods.divider') }}</span>
      </div>

      <div class="login-methods__buttons">
        <v-btn
          v-for="method in loginMethods"
          :key="method.id"
          rounded="lg"
          class="login-method-button"
          variant="outlined"
          :aria-label="$t('login.loginMethods.button', { name: method.name })"
          :title="loginMethodTitle(method)"
          @click="startLoginMethod(method)"
        >
          <v-icon :icon="method.icon" size="18" start />
          <span>{{ $t('login.loginMethods.button', { name: method.name }) }}</span>
        </v-btn>
      </div>
    </div>
  </AuthWorkbenchShell>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { shakeElement } from '@/shared/motion/animePresets'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AuthWorkbenchShell from '@/components/auth/AuthWorkbenchShell.vue'
import message from '@/scripts/utils/message'
import { getApiErrorMessage } from '@/scripts/utils/apiError'
import { useUserStore } from '@/store/userInfo'
import { useLoginMethods } from '@/scripts/hooks/useLoginMethods'
import type { LoginMethod } from '@/scripts/hooks/useLoginMethods'
import {
  exchangeOAuth2LoginTicketApi,
  getLoginCaptchaChallengeApi,
  getOAuth2TwoFactorStateApi,
  verifyOAuth2TwoFactorApi,
} from '@/shared/api/auth'
import { tokenStorage } from '@/shared/auth/tokenStorage'
import { restoreInternalRedirect } from '@/shared/utils/safeNavigation'
import { loginCurrentUser, refreshCurrentUser } from '@/shared/session/user'
import {
  getCaptchaRenderer,
  renderCaptchaChallenge,
  type CaptchaRenderHandle,
} from '@/shared/captcha/renderer'
import TwoFactorVerifier from '@/shared/two-factor/TwoFactorVerifier.vue'
import {
  getTwoFactorMethodsFromState,
  selectTwoFactorMethod,
  type TwoFactorMethod,
} from '@/shared/two-factor/model'

const CAPTCHA_CONTAINER_ID = 'login-captcha-widget'

type UnknownRecord = Record<string, unknown>
type CaptchaClientConfig = UnknownRecord & {
  payload_required_fields?: string[]
}

interface CaptchaData {
  required: boolean
  id: string
  provider?: string
  type: string
  name: string
  icon: string
  site_key: string
  client_config: CaptchaClientConfig
  challenge_id: string
  image: string
}

type CaptchaPatch = Partial<CaptchaData> & UnknownRecord
type TwoFactorState = UnknownRecord & {
  preferred_method?: string
  method?: string
}

interface FormAlertState {
  type: 'error' | 'warning' | 'info'
  text: string
}

interface ApiErrorLike {
  response?: {
    status?: number
    data?: UnknownRecord
  }
  data?: UnknownRecord
  require2FA?: boolean
  requireCaptcha?: boolean
  captcha?: CaptchaPatch
  twoFactor?: TwoFactorState
}

function asRecord(value: unknown): UnknownRecord {
  return value && typeof value === 'object' ? value as UnknownRecord : {}
}

function getErrorData(err: unknown): UnknownRecord {
  const error = err as ApiErrorLike | null | undefined
  return asRecord(error?.response?.data || error?.data || {})
}

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const userStore = useUserStore()
const loginMethodsData = useLoginMethods({ route, router, userStore })
const loginMethods = loginMethodsData.methods
const hasLoginMethods = loginMethodsData.hasLoginMethods
const startLoginMethod = loginMethodsData.startLoginMethod

const visible = ref<boolean>(false)
const username = ref<string>('')
const password = ref<string>('')
const rememberLogin = ref<boolean>(false)
const twoFactorRequired = ref<boolean>(false)
const twoFactorCode = ref<string>('')
const recoveryCode = ref<string>('')
const useRecoveryCode = ref<boolean>(false)
const twoFactorMethod = ref<string>('')
const twoFactorState = ref<TwoFactorState>({})
const oauth2TwoFactorTicket = ref<string>('')
const captcha = ref<CaptchaData>({
  required: false, id: '', type: '', name: '', icon: '', site_key: '',
  client_config: {}, challenge_id: '', image: '',
})
const captchaAnswer = ref<string>('')
const captchaToken = ref<string>('')
const captchaExtra = ref<Record<string, string>>({})
const captchaHandle = ref<CaptchaRenderHandle | null>(null)
const captchaContainerId = ref<string>(CAPTCHA_CONTAINER_ID)

const usernameError = ref<string>('')
const passwordError = ref<string>('')
const twoFactorError = ref<string>('')
const captchaError = ref<string>('')
const formAlert = ref<FormAlertState | null>(null)
const loginAlertRef = ref<{ $el?: HTMLElement } | HTMLElement | null>(null)

watch(formAlert, (nextAlert) => {
  if (nextAlert?.type !== 'error') return
  void nextTick(() => {
    const raw = loginAlertRef.value
    const el = raw instanceof HTMLElement ? raw : raw?.$el
    if (el instanceof HTMLElement) {
      shakeElement(el)
    }
  })
})

const cardTitle = computed<string>(() => (
  oauth2TwoFactorTicket.value || twoFactorRequired.value ? t('twoFactor.check.title') : t('login.title')
))
const cardDescription = computed<string>(() => (
  oauth2TwoFactorTicket.value || twoFactorRequired.value ? t('login.twoFactorHint') : ''
))
const cardIcon = computed<string>(() => (
  oauth2TwoFactorTicket.value || twoFactorRequired.value ? 'mdi-two-factor-authentication' : 'mdi-shield-key-outline'
))
const captchaTitle = computed<string>(() => captcha.value.name || t('passwordReset.captcha.title'))
const captchaIcon = computed<string>(() => captcha.value.icon || 'mdi-shield-check-outline')
const captchaUsesImageChallenge = computed<boolean>(() => Boolean(captcha.value.image && captcha.value.challenge_id))
const captchaCanRefresh = computed<boolean>(() => getCaptchaRenderer(captcha.value)?.mode !== 'popup')
const twoFactorMethodOptions = computed<TwoFactorMethod[]>(() => {
  return getTwoFactorMethodsFromState(twoFactorState.value)
})
const selectedTwoFactorMethod = computed<TwoFactorMethod | null>(() => {
  return twoFactorMethodOptions.value.find((method) => method.id === twoFactorMethod.value)
    || twoFactorMethodOptions.value[0]
    || null
})
const twoFactorCredential = computed<string>(() => {
  return useRecoveryCode.value ? recoveryCode.value.trim() : twoFactorCode.value
})
const twoFactorSubmitMethod = computed<string>(() => {
  return useRecoveryCode.value ? 'recovery' : twoFactorMethod.value
})

function clearFieldError(field: 'username' | 'password' | 'twoFactor' | 'captcha') {
  if (field === 'username') usernameError.value = ''
  else if (field === 'password') passwordError.value = ''
  else if (field === 'twoFactor') twoFactorError.value = ''
  else if (field === 'captcha') captchaError.value = ''
}

function clearAllErrors() {
  usernameError.value = ''
  passwordError.value = ''
  twoFactorError.value = ''
  captchaError.value = ''
  formAlert.value = null
}

function getSafeRedirect(): string | null {
  return restoreInternalRedirect(route.query.redirect, route.hash)
}

function loginMethodTitle(method: LoginMethod): string {
  if (!method) return ''
  if (!method.available) return t('login.loginMethods.unavailable', { name: method.name })
  return method.description || t('login.loginMethods.button', { name: method.name })
}

const loginLoading = ref<boolean>(false)

function getLockoutMinutes(err: unknown): number | null {
  const data = getErrorData(err)
  const nested = asRecord(data.data)
  const minutes = nested.lockout_minutes ?? nested.minutes ?? data.lockout_minutes ?? data.minutes
  if (typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0) return Math.ceil(minutes)
  const detail = nested.detail || data.detail
  if (typeof detail === 'string') {
    const match = detail.match(/(\d+)\s*分钟/)
    if (match) return Number(match[1])
  }
  return null
}

function isLoginLockoutError(err: unknown): boolean {
  const data = getErrorData(err)
  const lockoutCodes = new Set(['ACCOUNT_LOCKED', 'IP_LOCKED', 'api.auth.accountLocked', 'api.auth.ipLocked'])
  const code = data?.code
  const messageKey = data?.messageKey || data?.msgKey
  return lockoutCodes.has(String(code || '')) || lockoutCodes.has(String(messageKey || ''))
}

function isCaptchaValidationError(err: unknown): boolean {
  const data = getErrorData(err)
  const code = data?.code
  const msgObj = data?.message && typeof data.message === 'object' ? data.message : {}
  const messageKey = (msgObj as UnknownRecord).key || data?.messageKey || data?.msgKey
  return code === 'INVALID_CAPTCHA'
    || code === 'CAPTCHA_REQUIRED'
    || messageKey === 'api.auth.invalidCaptcha'
    || messageKey === 'api.auth.captchaRequired'
}

function showCaptchaValidationMessage(err: unknown): void {
  const text = getApiErrorMessage(err, t('login.validation.captchaRequired'))
  captchaError.value = text
  message.showWarning(null, text)
}

function isCaptchaProviderError(captchaData: CaptchaPatch | null | undefined, err: unknown = null): boolean {
  const data = getErrorData(err)
  return Boolean(
    captchaData?.provider_error
    || captchaData?.error === 'provider_error'
    || captchaData?.code === 'CAPTCHA_PROVIDER_ERROR'
    || data?.code === 'CAPTCHA_PROVIDER_ERROR'
    || data?.messageKey === 'api.auth.captchaProviderError'
    || data?.msgKey === 'api.auth.captchaProviderError',
  )
}

function resetCaptchaState(): void {
  resetCaptchaWidget()
  captcha.value = {
    required: false, id: '', type: '', name: '', icon: '', site_key: '',
    client_config: {}, challenge_id: '', image: '',
  }
  captchaAnswer.value = ''
  captchaToken.value = ''
  captchaExtra.value = {}
  captchaError.value = ''
}

function showLoginLockoutMessage(err: unknown): void {
  const data = getErrorData(err)
  const code = data?.code
  const messageKey = data?.messageKey || data?.msgKey
  const minutes = getLockoutMinutes(err)
  const params = minutes != null ? { minutes } : {}
  const text = (code === 'IP_LOCKED' || messageKey === 'api.auth.ipLocked')
    ? t('login.messages.ipLocked', params)
    : t('login.messages.accountLocked', params)
  formAlert.value = { type: 'warning', text }
  message.showWarning(null, text)
}

async function submit() {
  formAlert.value = null
  if (!oauth2TwoFactorTicket.value && !twoFactorRequired.value) {
    if (!username.value) {
      usernameError.value = t('login.validation.usernameRequired')
      return message.showWarning(null, usernameError.value)
    }
    if (!password.value) {
      passwordError.value = t('login.validation.passwordRequired')
      return message.showWarning(null, passwordError.value)
    }
  }
  if (twoFactorRequired.value && !twoFactorCredential.value) {
    twoFactorError.value = t('common.feedback.twoFactorRequired')
    return message.showWarning(null, twoFactorError.value)
  }
  if (captcha.value.required && !hasCaptchaInput()) {
    captchaError.value = t('login.validation.captchaRequired')
    return message.showWarning(null, captchaError.value)
  }
  loginLoading.value = true
  try {
    if (oauth2TwoFactorTicket.value) {
      await completeOAuth2TwoFactor()
      return
    }
    await loginCurrentUser(
      username.value,
      password.value,
      twoFactorCredential.value || null,
      buildCaptchaPayload(),
      twoFactorSubmitMethod.value,
      rememberLogin.value,
    )
    await refreshCurrentUser()
    router.replace(getSafeRedirect() || { name: 'dashboard' })
  } catch (err: unknown) {
    const loginError = err as ApiErrorLike
    if (loginError.require2FA) {
      twoFactorRequired.value = true
      twoFactorCode.value = ''
      recoveryCode.value = ''
      twoFactorError.value = ''
      useRecoveryCode.value = false
      applyTwoFactorState((loginError.twoFactor || loginError.response?.data?.twoFactor || {}) as TwoFactorState)
      message.showWarning(null, t('common.feedback.twoFactorRequired'))
      return
    }
    if (loginError.requireCaptcha) {
      if (isCaptchaProviderError(loginError.captcha, err)) {
        resetCaptchaState()
        const errText = getApiErrorMessage(err)
        formAlert.value = { type: 'error', text: String(errText || t('login.messages.failed')) }
        message.showApiErrorMsg(null, errText)
        return
      }
      setCaptcha(loginError.captcha)
      if (isCaptchaValidationError(err)) {
        showCaptchaValidationMessage(err)
      } else {
        const errText = getApiErrorMessage(err)
        formAlert.value = { type: 'error', text: String(errText || t('login.messages.failed')) }
        message.showApiErrorMsg(null, errText)
      }
      return
    }
    if (isLoginLockoutError(err)) {
      showLoginLockoutMessage(err)
      return
    }
    const errText = getApiErrorMessage(err)
    formAlert.value = { type: 'error', text: String(errText || t('login.messages.failed')) }
    message.showApiErrorMsg(null, errText)
  } finally {
    loginLoading.value = false
  }
}

function applyTwoFactorState(state: TwoFactorState) {
  twoFactorState.value = state || {}
  const preferred = state?.preferred_method || state?.method || ''
  const options = twoFactorMethodOptions.value
  twoFactorMethod.value = selectTwoFactorMethod(options, preferred)?.id || ''
}

function setTwoFactorRecoveryMode(value: boolean) {
  useRecoveryCode.value = value
  twoFactorCode.value = ''
  recoveryCode.value = ''
  twoFactorError.value = ''
}

function clearOAuth2TicketQuery() {
  if (!Object.prototype.hasOwnProperty.call(route.query, 'oauth2_2fa_ticket')) return
  const query = { ...route.query }
  delete query.oauth2_2fa_ticket
  void Promise.resolve(router.replace({ query })).catch(() => undefined)
}

function resetTwoFactorStep() {
  const hadOAuthTicket = Boolean(oauth2TwoFactorTicket.value)
  oauth2TwoFactorTicket.value = ''
  twoFactorRequired.value = false
  twoFactorCode.value = ''
  recoveryCode.value = ''
  useRecoveryCode.value = false
  twoFactorState.value = {}
  clearAllErrors()
  if (hadOAuthTicket) clearOAuth2TicketQuery()
}

function getResponsePayload(res: unknown): UnknownRecord {
  const raw = asRecord(res)
  const payload = asRecord(raw.data || raw)
  if (
    payload
    && typeof payload === 'object'
    && 'data' in payload
    && !('access' in payload)
    && !('refresh' in payload)
    && !('login_ticket' in payload)
  ) {
    return asRecord(payload.data)
  }
  return payload
}

async function completeOAuth2TwoFactor() {
  const res = await verifyOAuth2TwoFactorApi(
    oauth2TwoFactorTicket.value,
    twoFactorCredential.value,
    twoFactorSubmitMethod.value,
  )
  let data = getResponsePayload(res)
  if (typeof data.login_ticket === 'string') {
    data = getResponsePayload(await exchangeOAuth2LoginTicketApi(data.login_ticket))
  }
  if (typeof data.access === 'string') {
    tokenStorage.setTokens(data.access, typeof data.refresh === 'string' ? data.refresh : '', rememberLogin.value)
    tokenStorage.setLoginStatus('true')
    await refreshCurrentUser()
    router.replace(getSafeRedirect() || { name: 'dashboard' })
  }
}

function hasCaptchaInput(): boolean {
  if (!captcha.value.required) return true
  if (captchaUsesImageChallenge.value) return Boolean(captchaAnswer.value)
  const requiredExtraFields = captcha.value.client_config?.payload_required_fields || []
  return Boolean(captchaToken.value) && requiredExtraFields.every((field: string) => Boolean(captchaExtra.value[field]))
}

function buildCaptchaPayload(): UnknownRecord | null {
  if (!captcha.value.required) return null
  const payload: UnknownRecord = { provider: captcha.value.id, token: captchaToken.value }
  if (captchaUsesImageChallenge.value) {
    payload.challenge_id = captcha.value.challenge_id
    payload.answer = captchaAnswer.value
  }
  Object.assign(payload, captchaExtra.value)
  return payload
}

async function refreshCaptcha() {
  if (!captcha.value.required) return
  try {
    const res = await getLoginCaptchaChallengeApi(username.value)
    setCaptcha(res.data)
  } catch (err) {
    const errText = getApiErrorMessage(err)
    formAlert.value = { type: 'error', text: String(errText || t('login.messages.failed')) }
    message.showApiErrorMsg(null, errText)
  }
}

function setCaptcha(captchaData: CaptchaPatch | null | undefined) {
  if (!captchaData) return
  if (isCaptchaProviderError(captchaData)) {
    resetCaptchaState()
    return
  }
  if (captchaData.requireCaptcha === false) {
    resetCaptchaState()
    return
  }
  const previousType = captcha.value.type
  if (previousType && previousType !== captchaData.type) resetCaptchaWidget(previousType)
  captcha.value = { ...captcha.value, ...captchaData, required: true, id: captchaData.id || captchaData.provider || captcha.value.id }
  captchaAnswer.value = ''
  captchaToken.value = ''
  captchaExtra.value = {}
  captchaError.value = ''
  nextTick(() => renderCaptchaWidget())
}

function resetCaptchaWidget(type = captcha.value.type) {
  void type
  try { captchaHandle.value?.reset() } catch (_) {}
  captchaHandle.value = null
}

async function renderCaptchaWidget() {
  resetCaptchaWidget()
  if (!captcha.value.required || captchaUsesImageChallenge.value) return
  const el = document.getElementById(captchaContainerId.value)
  if (!el) return
  el.innerHTML = ''
  captchaHandle.value = await renderCaptchaChallenge({
    captcha: captcha.value,
    containerId: captchaContainerId.value,
    onToken: (token: string) => {
      captchaToken.value = token
      captchaError.value = ''
    },
    onExtra: (extra: Record<string, string>) => { captchaExtra.value = extra },
  }).catch((err: unknown) => {
    captcha.value.required = false
    const errText = getApiErrorMessage(err)
    formAlert.value = { type: 'error', text: String(errText || t('login.messages.failed')) }
    message.showApiErrorMsg(null, errText)
    return null
  })
}

onMounted(async () => {
  try {
    if (await loginMethodsData.completeTokenLogin()) return
  } catch (err) {
    const errText = getApiErrorMessage(err)
    formAlert.value = { type: 'error', text: String(errText || t('login.messages.failed')) }
    message.showApiErrorMsg(null, errText)
  }
  if (typeof route.query.oauth2_2fa_ticket === 'string') {
    oauth2TwoFactorTicket.value = route.query.oauth2_2fa_ticket
    twoFactorRequired.value = true
    try {
      const res = await getOAuth2TwoFactorStateApi(oauth2TwoFactorTicket.value)
      const payload = getResponsePayload(res)
      applyTwoFactorState((payload.twoFactor || payload || {}) as TwoFactorState)
    } catch (err) {
      const errText = getApiErrorMessage(err)
      formAlert.value = { type: 'error', text: String(errText || t('login.messages.failed')) }
      message.showApiErrorMsg(null, errText)
    }
  }
  await loginMethodsData.loadLoginMethods()
})

onBeforeUnmount(() => {
  resetCaptchaWidget()
})
</script>

<style lang="scss" scoped>
.login-options {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  min-height: 34px;
  margin: 4px 0 18px;
}

.login-remember {
  flex: 0 1 auto;
  min-width: 0;
  margin-inline-start: -6px;
  color: rgba(var(--v-theme-on-surface), 0.76);
}

.login-remember :deep(.v-selection-control) {
  min-height: 30px;
}

.login-remember :deep(.v-selection-control__wrapper) {
  width: 26px;
  height: 26px;
  margin-inline-end: 4px;
}

.login-remember :deep(.v-label) {
  color: inherit;
  font-size: 0.88rem;
  line-height: 1.25;
  opacity: 1;
}

.login-forgot-link {
  flex: 0 0 auto;
  border-radius: 4px;
  color: rgb(var(--v-theme-primary));
  font-size: 0.88rem;
  font-weight: 600;
  line-height: 1.25;
  text-decoration: none;
}

.login-forgot-link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.login-forgot-link:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}

.two-factor-panel {
  display: grid;
  gap: 12px;
  margin: 0 0 18px;
}

.two-factor-panel__head {
  display: grid;
  gap: 4px;
}

.two-factor-panel__title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}

.two-factor-panel__title {
  align-items: center;
  color: rgba(var(--v-theme-on-surface), 0.88);
  display: inline-flex;
  font-size: 0.85rem;
  font-weight: 600;
  gap: 6px;
}

.two-factor-panel__account {
  padding: 2px 8px;
  border: 1px solid var(--auth-panel-border);
  border-radius: 999px;
  background: var(--auth-panel-soft);
  color: rgba(var(--v-theme-on-surface), 0.78);
  font-size: 0.76rem;
  font-weight: 600;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.two-factor-panel__actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
  margin-inline: -6px;
}

.two-factor-recovery-toggle,
.two-factor-back-button {
  min-height: 30px;
  padding-inline: 6px;
  text-transform: none;
}

.captcha-panel {
  display: grid;
  gap: 8px;
  margin: 0 0 16px;
}

.captcha-panel__header {
  align-items: center;
  color: rgba(var(--v-theme-on-surface), 0.84);
  display: flex;
  gap: 8px;
  min-height: 28px;
}

.captcha-panel__header span {
  flex: 1;
  min-width: 0;
  font-size: 0.84rem;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.captcha-image-challenge {
  align-items: start;
  display: grid;
  gap: 10px;
  grid-template-columns: minmax(128px, 148px) minmax(0, 1fr);
}

.captcha-image-button {
  align-items: center;
  background: transparent;
  border: 1px solid var(--auth-panel-border);
  border-radius: var(--sm-radius, 8px);
  cursor: pointer;
  display: flex;
  height: 48px;
  justify-content: center;
  overflow: hidden;
  padding: 0;
  width: 100%;
}

.captcha-image-button:hover,
.captcha-image-button:focus-visible {
  border-color: rgb(var(--v-theme-primary));
  outline: 0;
}

.captcha-image-button img {
  display: block;
  height: 100%;
  object-fit: cover;
  width: 100%;
}

:global(.v-application.v-theme--dark .captcha-image-button img) {
  filter: brightness(0.86) contrast(1.06);
}

.captcha-widget {
  min-height: 52px;
}

.captcha-error-text {
  margin: 6px 0 0;
  color: rgb(var(--v-theme-error));
  font-size: 0.75rem;
  line-height: 1.4;
}

.login-methods {
  display: grid;
  gap: 12px;
  margin-top: 20px;
}

.login-methods__divider {
  align-items: center;
  color: rgba(var(--v-theme-on-surface), 0.52);
  display: grid;
  font-size: 0.76rem;
  font-weight: 500;
  gap: 12px;
  grid-template-columns: 1fr auto 1fr;
}

.login-methods__divider::before,
.login-methods__divider::after {
  background: rgba(var(--v-border-color), 0.16);
  content: "";
  height: 1px;
}

.login-methods__buttons {
  display: grid;
  gap: 8px;
  grid-template-columns: 1fr;
}

.login-method-button {
  border-color: rgba(var(--v-border-color), 0.24);
  border-radius: var(--sm-radius, 8px) !important;
  color: rgb(var(--v-theme-on-surface));
  justify-content: center;
  min-height: 42px;
  text-transform: none;
  width: 100%;
}

.login-method-button:hover {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border-color: rgba(var(--v-border-color), 0.4);
}

.login-method-button :deep(.v-btn__content) {
  min-width: 0;
  white-space: normal;
}

.login-method-button span {
  font-size: 0.85rem;
  font-weight: 500;
  line-height: 1.25;
  overflow-wrap: anywhere;
  text-align: center;
}

@media (max-width: 480px) {
  .captcha-image-challenge {
    grid-template-columns: 1fr;
  }
}
</style>

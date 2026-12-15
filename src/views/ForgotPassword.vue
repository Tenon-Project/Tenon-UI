<template>
  <AuthWorkbenchShell
    page-class="forgot-password"
    shell-class="forgot-password__shell"
    card-class="forgot-password__card"
    brand-class="forgot-password__brand"
    :title="formTitle"
    :description="formDescription"
    icon="mdi-lock-reset"
  >
    <v-alert
      v-if="formAlert"
      class="auth-feedback-alert forgot-password__alert"
      :type="formAlert.type"
      :icon="formAlert.type === 'success' ? 'mdi-check-circle-outline' : formAlert.type === 'warning' ? 'mdi-alert-outline' : 'mdi-alert-circle-outline'"
      variant="tonal"
      density="compact"
      closable
      data-test="forgot-password-alert"
      @click:close="formAlert = null"
    >
      {{ formAlert.text }}
    </v-alert>

    <div ref="stepContainerRef" class="forgot-password__step-viewport">
      <Transition
        name="auth-panel-swap"
        @before-leave="onStepBeforeLeave"
        @enter="onStepEnter"
        @after-enter="onStepAfterEnter"
      >
        <v-form :key="mode" novalidate @submit.prevent="submit">
          <template v-if="mode === 'request'">
            <div class="auth-field-group">
              <label class="forgot-password__field-label auth-field-label" for="forgot-real-name">
                {{ $t('passwordReset.realName') }}
              </label>
              <v-text-field
                id="forgot-real-name"
                v-model.trim="realName"
                class="forgot-password__field auth-field"
                density="comfortable"
                :placeholder="$t('passwordReset.placeholders.realName')"
                prepend-inner-icon="mdi-account-badge-outline"
                variant="outlined"
                autocomplete="name"
                hide-details="auto"
                :error-messages="fieldErrors.realName ? [fieldErrors.realName] : []"
                @update:model-value="fieldErrors.realName = ''"
              />
            </div>

            <div class="auth-field-group">
              <label class="forgot-password__field-label auth-field-label" for="forgot-email">
                {{ $t('common.fields.email') }}
              </label>
              <v-text-field
                id="forgot-email"
                v-model.trim="email"
                class="forgot-password__field auth-field"
                density="comfortable"
                :placeholder="$t('userManagement.placeholders.email')"
                prepend-inner-icon="mdi-email-outline"
                variant="outlined"
                type="email"
                autocomplete="email"
                hide-details="auto"
                :error-messages="fieldErrors.email ? [fieldErrors.email] : []"
                @update:model-value="fieldErrors.email = ''"
              />
            </div>

            <div v-if="captcha.required" class="forgot-password__captcha-panel">
              <div v-if="!captchaUsesImageChallenge" class="forgot-password__captcha-header">
                <v-icon :icon="captchaIcon" size="17" />
                <span>{{ captchaTitle }}</span>
                <v-btn
                  v-if="captchaCanRefresh"
                  icon="mdi-refresh"
                  rounded="lg"
                  variant="text"
                  size="small"
                  :aria-label="$t('common.actions.refresh')"
                  @click="refreshCaptcha"
                />
              </div>
              <div v-if="captchaUsesImageChallenge" class="forgot-password__captcha-image">
                <button
                  type="button"
                  class="forgot-password__captcha-image-button"
                  :title="$t('common.actions.refresh')"
                  :aria-label="$t('common.actions.refresh')"
                  @click="refreshCaptcha"
                >
                  <img :src="captcha.image" :alt="captchaTitle" loading="lazy">
                </button>
                <v-text-field
                  v-model.trim="captchaAnswer"
                  class="forgot-password__field auth-field"
                  density="comfortable"
                  variant="outlined"
                  :placeholder="$t('passwordReset.captcha.placeholder')"
                  prepend-inner-icon="mdi-shield-check-outline"
                  hide-details="auto"
                  :error-messages="fieldErrors.captcha ? [fieldErrors.captcha] : []"
                  @update:model-value="fieldErrors.captcha = ''"
                />
              </div>
              <div v-else>
                <div :id="captchaContainerId" class="forgot-password__captcha-widget"></div>
                <p v-if="fieldErrors.captcha" class="forgot-password__captcha-error">{{ fieldErrors.captcha }}</p>
              </div>
            </div>
          </template>

          <template v-else>
            <div class="auth-field-group">
              <label class="forgot-password__field-label auth-field-label" for="forgot-username">
                {{ $t('passwordReset.reset.username') }}
              </label>
              <v-text-field
                id="forgot-username"
                v-model.trim="username"
                class="forgot-password__field auth-field"
                density="comfortable"
                :placeholder="$t('passwordReset.reset.placeholders.username')"
                prepend-inner-icon="mdi-account-outline"
                variant="outlined"
                autocomplete="username"
                hide-details="auto"
                :error-messages="fieldErrors.username ? [fieldErrors.username] : []"
                @update:model-value="fieldErrors.username = ''"
              />
            </div>

            <div class="auth-field-group">
              <label class="forgot-password__field-label auth-field-label" for="forgot-code">
                {{ $t('passwordReset.reset.code') }}
              </label>
              <v-text-field
                id="forgot-code"
                v-model.trim="code"
                class="forgot-password__field auth-field"
                density="comfortable"
                :placeholder="$t('passwordReset.reset.placeholders.code')"
                prepend-inner-icon="mdi-email-check-outline"
                variant="outlined"
                inputmode="numeric"
                autocomplete="one-time-code"
                hide-details="auto"
                :error-messages="fieldErrors.code ? [fieldErrors.code] : []"
                @update:model-value="fieldErrors.code = ''"
              />
            </div>

            <div class="auth-field-group">
              <label class="forgot-password__field-label auth-field-label" for="forgot-new-password">
                {{ $t('passwordReset.reset.newPassword') }}
              </label>
              <v-text-field
                id="forgot-new-password"
                v-model="newPassword"
                class="forgot-password__field auth-field"
                density="comfortable"
                :placeholder="$t('passwordReset.reset.placeholders.newPassword')"
                prepend-inner-icon="mdi-lock-outline"
                :append-inner-icon="showNewPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
                :type="showNewPassword ? 'text' : 'password'"
                variant="outlined"
                autocomplete="new-password"
                hide-details="auto"
                :error-messages="fieldErrors.newPassword ? [fieldErrors.newPassword] : []"
                @click:append-inner="showNewPassword = !showNewPassword"
                @update:model-value="fieldErrors.newPassword = ''"
              />
            </div>

            <div class="auth-field-group">
              <label class="forgot-password__field-label auth-field-label" for="forgot-confirm-password">
                {{ $t('passwordReset.reset.confirmPassword') }}
              </label>
              <v-text-field
                id="forgot-confirm-password"
                v-model="confirmPassword"
                class="forgot-password__field auth-field"
                density="comfortable"
                :placeholder="$t('passwordReset.reset.placeholders.confirmPassword')"
                prepend-inner-icon="mdi-lock-check-outline"
                :append-inner-icon="showConfirmPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
                :type="showConfirmPassword ? 'text' : 'password'"
                variant="outlined"
                autocomplete="new-password"
                hide-details="auto"
                :error-messages="fieldErrors.confirmPassword ? [fieldErrors.confirmPassword] : []"
                @click:append-inner="showConfirmPassword = !showConfirmPassword"
                @update:model-value="fieldErrors.confirmPassword = ''"
              />
            </div>
          </template>

          <v-btn
            block
            rounded="lg"
            class="forgot-password__submit auth-submit"
            color="primary"
            size="large"
            type="submit"
            :loading="loading"
            :disabled="loading"
          >
            {{ submitText }}
          </v-btn>

          <div class="forgot-password__secondary-row">
            <button
              type="button"
              class="forgot-password__mode-link"
              :disabled="loading"
              :data-test="mode === 'request' ? 'forgot-mode-reset' : 'forgot-mode-request'"
              @click="toggleMode"
            >
              {{ modeSwitchText }}
            </button>
          </div>
        </v-form>
      </Transition>
    </div>

    <template #footer>
      <div class="auth-footer-bar">
        <v-btn
          class="forgot-password__back"
          rounded="lg"
          variant="text"
          size="small"
          color="primary"
          prepend-icon="mdi-arrow-left"
          :to="{ name: 'login' }"
        >
          {{ $t('passwordReset.backToLogin') }}
        </v-btn>
      </div>
    </template>
  </AuthWorkbenchShell>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, reactive, ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AuthWorkbenchShell from '@/components/auth/AuthWorkbenchShell.vue'
import message from '@/scripts/utils/message'
import { getLoginCaptchaChallengeApi, requestPasswordResetApi, resetForgotPasswordApi } from '@/shared/api/auth'
import { renderCaptchaChallenge, getCaptchaRenderer, type CaptchaRenderHandle } from '@/shared/captcha/renderer'
import { getApiErrorMessage } from '@/scripts/utils/apiError'

const router = useRouter()
const route = useRoute()
const { t } = useI18n()

const CAPTCHA_CONTAINER_ID = 'forgot-password-captcha'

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
type ForgotPasswordMode = 'request' | 'reset'

interface FormAlertState {
  type: 'error' | 'warning' | 'success' | 'info'
  text: string
}

const realName = ref<string>('')
const email = ref<string>('')
const username = ref<string>('')
const code = ref<string>('')
const newPassword = ref<string>('')
const confirmPassword = ref<string>('')
const showNewPassword = ref<boolean>(false)
const showConfirmPassword = ref<boolean>(false)
const mode = ref<ForgotPasswordMode>(route.query.mode === 'reset' ? 'reset' : 'request')
const loading = ref<boolean>(false)
const stepContainerRef = ref<HTMLElement | null>(null)
const formAlert = ref<FormAlertState | null>(null)
const fieldErrors = reactive({
  realName: '',
  email: '',
  captcha: '',
  username: '',
  code: '',
  newPassword: '',
  confirmPassword: '',
})
const captcha = ref<CaptchaData>({
  required: false, id: '', type: '', name: '', icon: '', site_key: '',
  client_config: {}, challenge_id: '', image: '',
})
const captchaAnswer = ref<string>('')
const captchaToken = ref<string>('')
const captchaExtra = ref<Record<string, string>>({})
const captchaHandle = ref<CaptchaRenderHandle | null>(null)
const captchaContainerId = ref<string>(CAPTCHA_CONTAINER_ID)
let redirectTimer: number | null = null

const captchaTitle = computed<string>(() => captcha.value.name || t('passwordReset.captcha.title'))
const captchaIcon = computed<string>(() => captcha.value.icon || 'mdi-shield-check-outline')
const captchaUsesImageChallenge = computed<boolean>(() => Boolean(captcha.value.image && captcha.value.challenge_id))
const captchaCanRefresh = computed<boolean>(() => getCaptchaRenderer(captcha.value)?.mode !== 'popup')
const formTitle = computed<string>(() => mode.value === 'request' ? t('passwordReset.request.title') : t('passwordReset.reset.title'))
const formDescription = computed<string>(() => mode.value === 'request' ? t('passwordReset.request.description') : t('passwordReset.reset.description'))
const submitText = computed<string>(() => mode.value === 'request' ? t('passwordReset.submit') : t('passwordReset.reset.submit'))
const modeSwitchText = computed<string>(() => (
  mode.value === 'request' ? t('passwordReset.reset.switchToReset') : t('passwordReset.reset.switchToRequest')
))

function onStepBeforeLeave(el: Element) {
  const container = stepContainerRef.value
  if (!container) return
  container.style.height = `${(el as HTMLElement).offsetHeight}px`
}

function onStepEnter(el: Element) {
  const container = stepContainerRef.value
  if (!container) return
  const nextHeight = (el as HTMLElement).offsetHeight
  requestAnimationFrame(() => {
    if (stepContainerRef.value) {
      stepContainerRef.value.style.height = `${nextHeight}px`
    }
  })
}

function onStepAfterEnter() {
  if (stepContainerRef.value) {
    stepContainerRef.value.style.height = ''
  }
}

function clearFieldErrors() {
  fieldErrors.realName = ''
  fieldErrors.email = ''
  fieldErrors.captcha = ''
  fieldErrors.username = ''
  fieldErrors.code = ''
  fieldErrors.newPassword = ''
  fieldErrors.confirmPassword = ''
}

async function submit() {
  formAlert.value = null
  if (mode.value === 'reset') return submitReset()
  return submitRequest()
}

async function submitRequest() {
  if (!realName.value) {
    fieldErrors.realName = t('passwordReset.validation.realNameRequired')
    return message.showWarning(null, fieldErrors.realName)
  }
  if (!email.value) {
    fieldErrors.email = t('common.validation.required')
    return message.showWarning(null, fieldErrors.email)
  }
  if (!hasCaptchaInput()) {
    fieldErrors.captcha = t('login.validation.captchaRequired')
    return message.showWarning(null, fieldErrors.captcha)
  }
  loading.value = true
  try {
    await requestPasswordResetApi(realName.value, email.value, buildCaptchaPayload())
    const submittedText = t('passwordReset.submitted')
    message.showSuccess(null, submittedText)
    setMode('reset')
    formAlert.value = { type: 'success', text: submittedText }
  } catch (err: unknown) {
    const error = err as { response?: { data?: { requireCaptcha?: boolean; captcha?: CaptchaPatch } } }
    if (error?.response?.data?.requireCaptcha) {
      if (isCaptchaProviderError(error.response.data.captcha, err)) {
        resetCaptchaState()
      } else {
        setCaptcha(error.response.data.captcha)
      }
    }
    const errText = getApiErrorMessage(err)
    formAlert.value = { type: 'error', text: String(errText || t('common.feedback.operationFailed')) }
    message.showApiErrorMsg(null, errText)
  } finally {
    loading.value = false
  }
}

async function submitReset() {
  if (!username.value) {
    fieldErrors.username = t('passwordReset.validation.usernameRequired')
    return message.showWarning(null, fieldErrors.username)
  }
  if (!code.value) {
    fieldErrors.code = t('passwordReset.validation.codeRequired')
    return message.showWarning(null, fieldErrors.code)
  }
  if (!newPassword.value) {
    fieldErrors.newPassword = t('passwordReset.validation.newPasswordRequired')
    return message.showWarning(null, fieldErrors.newPassword)
  }
  if (!confirmPassword.value) {
    fieldErrors.confirmPassword = t('passwordReset.validation.confirmPasswordRequired')
    return message.showWarning(null, fieldErrors.confirmPassword)
  }
  if (newPassword.value !== confirmPassword.value) {
    fieldErrors.confirmPassword = t('passwordReset.validation.passwordMismatch')
    return message.showWarning(null, fieldErrors.confirmPassword)
  }

  loading.value = true
  try {
    await resetForgotPasswordApi(username.value, code.value, newPassword.value)
    const successText = t('passwordReset.reset.success')
    formAlert.value = { type: 'success', text: successText }
    message.showSuccess(null, successText)
    if (redirectTimer !== null) window.clearTimeout(redirectTimer)
    redirectTimer = window.setTimeout(() => {
      redirectTimer = null
      router.replace({ name: 'login' })
    }, 1200)
  } catch (err: unknown) {
    const errText = getApiErrorMessage(err)
    formAlert.value = { type: 'error', text: String(errText || t('common.feedback.operationFailed')) }
    message.showApiErrorMsg(null, errText)
  } finally {
    loading.value = false
  }
}

function toggleMode() {
  setMode(mode.value === 'request' ? 'reset' : 'request')
}

function setMode(nextMode: ForgotPasswordMode) {
  if (mode.value === nextMode) return
  mode.value = nextMode
  clearFieldErrors()
  formAlert.value = null
  if (nextMode === 'request') refreshCaptcha()
  else resetCaptchaWidget()
}

function hasCaptchaInput(): boolean {
  if (!captcha.value.required) return true
  if (captchaUsesImageChallenge.value) return Boolean(captchaAnswer.value)
  const requiredExtraFields = captcha.value.client_config?.payload_required_fields || []
  return Boolean(captchaToken.value) && requiredExtraFields.every((field: string) => Boolean(captchaExtra.value[field]))
}

function buildCaptchaPayload(): Record<string, unknown> {
  if (!captcha.value.required) return {}
  const payload: Record<string, unknown> = {
    provider: captcha.value.id,
    token: captchaToken.value,
  }
  if (captchaUsesImageChallenge.value) {
    payload.challenge_id = captcha.value.challenge_id
    payload.answer = captchaAnswer.value
  }
  Object.assign(payload, captchaExtra.value)
  return payload
}

function isCaptchaProviderError(captchaData: CaptchaPatch | null | undefined, err: unknown = null): boolean {
  const raw = err && typeof err === 'object' ? err as { response?: { data?: UnknownRecord }; data?: UnknownRecord } : {}
  const data = (raw.response?.data || raw.data || {}) as UnknownRecord
  return Boolean(
    captchaData?.provider_error
    || captchaData?.error === 'provider_error'
    || captchaData?.code === 'CAPTCHA_PROVIDER_ERROR'
    || data?.code === 'CAPTCHA_PROVIDER_ERROR'
    || data?.messageKey === 'api.auth.captchaProviderError'
    || data?.msgKey === 'api.auth.captchaProviderError',
  )
}

function resetCaptchaState() {
  resetCaptchaWidget()
  captcha.value = {
    required: false, id: '', type: '', name: '', icon: '', site_key: '',
    client_config: {}, challenge_id: '', image: '',
  }
  captchaAnswer.value = ''
  captchaToken.value = ''
  captchaExtra.value = {}
  fieldErrors.captcha = ''
}

async function refreshCaptcha() {
  try {
    const res = await getLoginCaptchaChallengeApi()
    setCaptcha(res.data)
  } catch (err) {
    resetCaptchaState()
    const errText = getApiErrorMessage(err)
    formAlert.value = { type: 'error', text: String(errText || t('common.feedback.operationFailed')) }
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
  if (previousType && previousType !== captchaData.type) resetCaptchaWidget()
  const required = captchaData.required !== false
  captcha.value = {
    ...captcha.value,
    ...captchaData,
    required,
    id: captchaData.id || captchaData.provider || captcha.value.id,
  }
  captchaAnswer.value = ''
  captchaToken.value = ''
  captchaExtra.value = {}
  fieldErrors.captcha = ''
  nextTick(() => renderCaptchaWidget())
}

function resetCaptchaWidget() {
  try {
    captchaHandle.value?.reset()
  } catch (_) {}
  captchaHandle.value = null
}

function removeSensitiveResetQuery() {
  if (!Object.prototype.hasOwnProperty.call(route.query, 'username') && !Object.prototype.hasOwnProperty.call(route.query, 'code')) {
    return
  }
  const query = { ...route.query }
  delete query.username
  delete query.code
  void Promise.resolve(router.replace({ query })).catch(() => undefined)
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
      fieldErrors.captcha = ''
    },
    onExtra: (extra: Record<string, string>) => { captchaExtra.value = extra },
  }).catch((err: unknown) => {
    resetCaptchaState()
    const errText = getApiErrorMessage(err)
    formAlert.value = { type: 'error', text: String(errText || t('common.feedback.operationFailed')) }
    message.showApiErrorMsg(null, errText)
    return null
  })
}

onMounted(() => {
  removeSensitiveResetQuery()
  if (mode.value === 'request') refreshCaptcha()
})

onBeforeUnmount(() => {
  if (redirectTimer !== null) {
    window.clearTimeout(redirectTimer)
    redirectTimer = null
  }
  resetCaptchaWidget()
})
</script>

<style lang="scss" scoped>
.forgot-password__step-viewport {
  position: relative;
  transition: opacity var(--tenon-motion-duration-enter, 260ms) var(--tenon-motion-ease-enter, cubic-bezier(0.22, 1, 0.36, 1));
}

.forgot-password__captcha-panel {
  display: grid;
  gap: 8px;
  margin: 0 0 16px;
}

.forgot-password__captcha-header {
  min-height: 28px;
  display: flex;
  align-items: center;
  gap: 8px;
  color: rgba(var(--v-theme-on-surface), 0.84);
}

.forgot-password__captcha-header span {
  flex: 1;
  min-width: 0;
  font-size: 0.84rem;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.forgot-password__captcha-image {
  display: grid;
  grid-template-columns: minmax(128px, 148px) minmax(0, 1fr);
  align-items: start;
  gap: 10px;
}

.forgot-password__captcha-image-button {
  width: 100%;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid var(--auth-panel-border);
  border-radius: var(--sm-radius, 8px);
  background: transparent;
  cursor: pointer;
  overflow: hidden;
}

.forgot-password__captcha-image-button:hover,
.forgot-password__captcha-image-button:focus-visible {
  border-color: rgb(var(--v-theme-primary));
  outline: 0;
}

.forgot-password__captcha-image-button img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

:global(.v-application.v-theme--dark .forgot-password__captcha-image-button img) {
  filter: brightness(0.86) contrast(1.06);
}

.forgot-password__captcha-widget {
  min-height: 46px;
  display: grid;
  align-items: center;
}

.forgot-password__captcha-error {
  margin: 6px 0 0;
  color: rgb(var(--v-theme-error));
  font-size: 0.75rem;
  line-height: 1.4;
}

.forgot-password__submit {
  margin-top: 4px;
}

.forgot-password__secondary-row {
  margin-top: 14px;
  display: flex;
  justify-content: center;
}

.forgot-password__mode-link {
  padding: 4px 8px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.64);
  font-size: 0.82rem;
  font-weight: 500;
  line-height: 1.35;
  cursor: pointer;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.forgot-password__mode-link:hover:not(:disabled) {
  color: rgb(var(--v-theme-primary));
  text-decoration: underline;
  text-underline-offset: 3px;
}

.forgot-password__mode-link:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}

.forgot-password__back {
  min-height: 36px;
  border-radius: var(--sm-radius, 8px) !important;
  font-weight: 500;
  text-transform: none;
}

@media screen and (max-width: 480px) {
  .forgot-password__captcha-image {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .forgot-password__step-viewport,
  .forgot-password__mode-link {
    transition: none;
  }
}
</style>

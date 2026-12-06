<template>
  <section class="timeline-approval-card" :class="`risk-${event.riskLevel}`" data-test="agent-approval-card">
    <header class="timeline-approval-card__header">
      <v-icon class="timeline-approval-card__icon" icon="mdi-shield-key-outline" size="34" />
      <div class="timeline-approval-card__heading">
        <strong>{{ displayTitle }}</strong>
        <span>{{ riskLabel }} · {{ expiresLabel }} · {{ event.toolName }}</span>
      </div>
    </header>

    <p v-if="event.warning" class="timeline-approval-card__warning">
      <v-icon icon="mdi-alert-circle-outline" size="20" />
      <span>{{ event.warning }}</span>
    </p>

    <dl v-if="displayTarget || displayDetail" class="timeline-approval-card__summary">
      <div v-if="displayTarget">
        <dt>{{ t('agent.workspace.approval.target') }}</dt>
        <dd>{{ displayTarget }}</dd>
      </div>
      <div v-if="displayDetail">
        <dt>{{ t('agent.workspace.approval.detail') }}</dt>
        <dd>{{ displayDetail }}</dd>
      </div>
    </dl>
    <details v-if="hasArgs" class="timeline-approval-card__args">
      <summary>
        <v-icon icon="mdi-chevron-down" size="18" />
        <span>{{ t('agent.workspace.approval.viewArgs') }}</span>
      </summary>
      <pre class="agent-code-block"><code>{{ argsPreview }}</code></pre>
    </details>

    <div
      v-if="event.needsOtp"
      class="timeline-approval-card__two-factor"
      data-test="agent-approval-embedded-two-factor"
    >
      <v-icon icon="mdi-lock-outline" />
      <div class="timeline-approval-card__two-factor-body">
        <strong>{{ t('agent.workspace.approval.needsTwoFactor') }}</strong>
        <v-select
          v-if="methods.length > 1"
          v-model="selectedMethod"
          class="timeline-approval-card__method"
          density="comfortable"
          item-title="name"
          item-value="id"
          :items="methods"
          :label="t('agent.workspace.approval.twoFactorMethod')"
          variant="outlined"
          hide-details
          :disabled="verifying"
        />
        <TwoFactorVerifier
          v-if="currentMethod"
          v-model="twoFactorCode"
          class="timeline-approval-card__verifier"
          scope="operation"
          :method="currentMethod"
          :loading="verifying"
          :disabled="verifying"
          :error="Boolean(twoFactorError)"
          :error-message="twoFactorError"
          @complete="twoFactorCode = $event"
          @submit="approveOnce"
        />
        <small v-else>{{ twoFactorLoading ? t('agent.workspace.approval.twoFactorLoading') : t('agent.workspace.approval.twoFactorUnavailable') }}</small>
        <!-- 免重复验证窗口：通过后在这段时间内不必再输码。默认 1 小时，
             上限由后端按安全设置收敛（0 = 全部收敛为"仅本次"）。 -->
        <v-select
          v-model="trustSeconds"
          class="timeline-approval-card__trust"
          density="comfortable"
          :items="trustOptions"
          :label="t('agent.workspace.approval.trustWindow')"
          variant="outlined"
          hide-details
          :disabled="verifying"
        />
      </div>
    </div>

    <v-alert
      v-if="twoFactorError && !currentMethod"
      color="error"
      density="comfortable"
      icon="mdi-alert-circle-outline"
      variant="tonal"
    >
      {{ twoFactorError }}
    </v-alert>

    <footer class="timeline-approval-card__actions">
      <v-tooltip :disabled="canAllowSession" :text="t('agent.workspace.approval.allowSessionDisabled')">
        <template #activator="{ props: tooltipProps }">
          <span v-bind="tooltipProps">
            <v-btn
              variant="tonal"
              color="primary"
              size="small"
              prepend-icon="mdi-check-decagram-outline"
              :disabled="!canAllowSession || verifying || verificationUnavailable"
              :loading="verifyingAction === 'allow-session'"
              @click="allowSession"
            >
              {{ t('agent.workspace.approval.allowSession') }}
            </v-btn>
          </span>
        </template>
      </v-tooltip>
      <v-btn
        variant="flat"
        color="success"
        size="small"
        prepend-icon="mdi-check"
        :disabled="verifying || verificationUnavailable"
        :loading="verifyingAction === 'approve'"
        @click="approveOnce"
      >
        {{ t('agent.workspace.approval.allowOnce') }}
      </v-btn>
      <v-btn variant="text" color="error" size="small" prepend-icon="mdi-close" :disabled="verifying" @click="$emit('reject', event)">
        {{ t('agent.workspace.approval.reject') }}
      </v-btn>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ApprovalRequestEvent } from '../../../types/events.ts'
import TwoFactorVerifier from '@/shared/two-factor/TwoFactorVerifier.vue'
import { getTwoFactorMethodsFromState, type TwoFactorMethod } from '@/shared/two-factor/model'

const props = defineProps<{
  event: ApprovalRequestEvent
  verifyTwoFactor?: () => Promise<string>
  twoFactorState?: Record<string, any> | null
  verifyTwoFactorCode?: (code: string, method: string) => Promise<unknown>
}>()

const emit = defineEmits<{
  approve: [payload: { event: ApprovalRequestEvent; otpCode: string; trustSeconds?: number }]
  reject: [event: ApprovalRequestEvent]
  'allow-session': [payload: { event: ApprovalRequestEvent; otpCode: string; trustSeconds?: number; remember: boolean }]
}>()

const { t } = useI18n()
const verifyingAction = ref<'approve' | 'allow-session' | ''>('')
const twoFactorLoading = ref(false)
const twoFactorError = ref('')
const twoFactorCode = ref('')
const twoFactorState = ref<Record<string, any>>({})
const selectedMethod = ref('')

//: 免重复验证窗口（秒）。0 = 仅本次；1024 系列与后端档位一致
//: （10 分钟 / 1 小时 / 4 小时），后端还会按安全设置上限二次收敛。
const TRUST_CHOICES = [
  { value: 0, labelKey: 'trustOnce' },
  { value: 600, labelKey: 'trust10m' },
  { value: 3600, labelKey: 'trust1h' },
  { value: 14400, labelKey: 'trust4h' },
] as const
const trustSeconds = ref<number>(3600)
const trustOptions = computed(() => TRUST_CHOICES.map((item) => ({
  value: item.value,
  title: t(`agent.workspace.approval.${item.labelKey}`),
})))
const argsPreview = computed(() => JSON.stringify(props.event.args || {}, null, 2))
const hasArgs = computed(() => Object.keys(props.event.args || {}).length > 0)
const display = computed(() => props.event.display || {})
const displayTitle = computed(() => String(display.value.title || t('agent.workspace.approval.title')))
const displayTarget = computed(() => String(display.value.target || ''))
const displayDetail = computed(() => String(display.value.detail || ''))
const canAllowSession = computed(() => !['danger', 'system'].includes(props.event.riskLevel))
const verifying = computed(() => Boolean(verifyingAction.value))
const methods = computed(() => getTwoFactorMethodsFromState(twoFactorState.value))
const currentMethod = computed<TwoFactorMethod | null>(() => {
  return methods.value.find((item) => item.id === selectedMethod.value) || methods.value[0] || null
})
const verificationUnavailable = computed(() => {
  return Boolean(props.event.needsOtp && !twoFactorLoading.value && !currentMethod.value && !props.verifyTwoFactor)
})
const riskLabel = computed(() => {
  const keys: Record<string, string> = {
    read: 'riskRead',
    write: 'riskWrite',
    danger: 'riskDanger',
    system: 'riskSystem',
  }
  const key = keys[props.event.riskLevel]
  return key ? t(`agent.workspace.approval.${key}`) : props.event.riskLevel
})
const expiresLabel = computed(() => {
  if (!props.event.expiresAt) return t('agent.workspace.approval.waitingConfirm')
  const date = new Date(props.event.expiresAt)
  if (Number.isNaN(date.getTime())) return t('agent.workspace.approval.waitingConfirm')
  return t('agent.workspace.approval.expiresAt', { time: date.toLocaleTimeString() })
})

watch(() => props.twoFactorState, (state) => {
  if (state) {
    applyTwoFactorState(state)
  } else if (props.event.needsOtp) {
    void loadTwoFactorState()
  }
}, { immediate: true, deep: true })

watch(selectedMethod, () => {
  twoFactorCode.value = ''
  twoFactorError.value = ''
})

function applyTwoFactorState(state: Record<string, any>) {
  twoFactorState.value = state || {}
  const available = getTwoFactorMethodsFromState(twoFactorState.value)
  const preferred = String(twoFactorState.value.preferred_method || twoFactorState.value.method || '')
  const preferredMethod = available.find((item) => item.id === preferred)
  selectedMethod.value = preferredMethod?.id || available[0]?.id || ''
}

async function loadTwoFactorState() {
  if (twoFactorLoading.value) return
  twoFactorLoading.value = true
  twoFactorError.value = ''
  try {
    const { default: twoFactorApi } = await import('@/shared/api/two_factor')
    const res: any = await twoFactorApi.state()
    applyTwoFactorState(res?.data || {})
  } catch (error) {
    twoFactorError.value = t('agent.workspace.approval.twoFactorLoadFailed')
  } finally {
    twoFactorLoading.value = false
  }
}

async function approveOnce() {
  const otpCode = resolveOtpCode()
  if (otpCode === null) return
  emit('approve', { event: props.event, otpCode, trustSeconds: trustSeconds.value })
}

async function allowSession() {
  if (!canAllowSession.value) return
  const otpCode = resolveOtpCode()
  if (otpCode === null) return
  // "本会话内允许"同时登记会话记忆：后续同工具同参数的调用不再弹框。
  emit('allow-session', { event: props.event, otpCode, trustSeconds: trustSeconds.value, remember: true })
}

/**
 * 收集本次要提交的验证码（**不在这里校验**）。
 *
 * 此前这里是"先调 REST 验一次、再把 OtpVerified 布尔值发给后端"，后端
 * 直接采信——一个伪造的 WebSocket 帧就能让系统级操作在未验证的情况下
 * 通过。现在验证码原样交给服务端，由 `handle_confirm` 按"信任窗 → OTP
 * 实核"的顺序自行判定；前端只做"有没有填"的本地检查。
 *
 * @returns 验证码；`null` 表示缺必填项（已就地提示错误）。
 */
function resolveOtpCode(): string | null {
  if (!props.event.needsOtp) return ''
  twoFactorError.value = ''
  if (currentMethod.value) {
    const code = twoFactorCode.value.trim()
    if (!code) {
      twoFactorError.value = t('agent.workspace.approval.twoFactorRequired')
      return null
    }
    return code
  }
  if (props.verifyTwoFactor) {
    // 自定义验证器（宿主插件注入）仍自行完成交互；它的成功结果由服务端
    // 的信任窗承接，这里不把它当作"已验证"的凭据。
    return twoFactorCode.value.trim()
  }
  twoFactorError.value = t('agent.workspace.approval.twoFactorUnavailable')
  return null
}
</script>

<style scoped>
.timeline-approval-card {
  display: grid;
  gap: 16px;
  width: min(860px, 100%);
  max-width: 860px;
  overflow: hidden;
  padding: 24px 24px 20px;
  border: 1px solid color-mix(in srgb, var(--agent-accent) 34%, transparent);
  border-radius: 8px;
  background: color-mix(in srgb, var(--agent-bg-raised) 94%, var(--agent-accent) 6%);
  box-shadow: 0 16px 36px rgba(24, 24, 27, 0.1);
}

.timeline-approval-card.risk-danger,
.timeline-approval-card.risk-system {
  border-color: color-mix(in srgb, var(--agent-warning) 72%, transparent);
  background: color-mix(in srgb, var(--agent-bg-raised) 91%, var(--agent-warning) 9%);
}

.timeline-approval-card__header {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

.timeline-approval-card__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  margin-top: 2px;
  color: var(--agent-accent);
}

.timeline-approval-card.risk-danger .timeline-approval-card__icon,
.timeline-approval-card.risk-system .timeline-approval-card__icon {
  color: var(--agent-warning);
}

.timeline-approval-card__heading {
  display: grid;
  min-width: 0;
  gap: 8px;
}

.timeline-approval-card__heading strong,
.timeline-approval-card__heading span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.timeline-approval-card__heading strong {
  color: var(--agent-text);
  font-size: 20px;
  line-height: 1.35;
}

.timeline-approval-card__heading span,
.timeline-approval-card__warning {
  color: var(--agent-muted);
  font-size: 14px;
}

.timeline-approval-card__warning {
  display: inline-flex;
  gap: 10px;
  align-items: center;
  margin: 0;
  color: var(--agent-warning);
  font-weight: 700;
  overflow-wrap: anywhere;
}

.timeline-approval-card__summary {
  display: grid;
  margin: 0;
  border: 1px solid var(--agent-border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--agent-panel) 68%, transparent);
}

.timeline-approval-card__summary div {
  display: grid;
  grid-template-columns: 112px minmax(0, 1fr);
  gap: 16px;
  align-items: baseline;
  padding: 12px 16px;
}

.timeline-approval-card__summary div + div {
  border-top: 1px solid var(--agent-border);
}

.timeline-approval-card__summary dt {
  color: var(--agent-muted);
  font-size: 14px;
  font-weight: 700;
}

.timeline-approval-card__summary dd {
  min-width: 0;
  margin: 0;
  color: var(--agent-text);
  font-size: 15px;
  overflow-wrap: anywhere;
}

.timeline-approval-card__args summary {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  width: fit-content;
  cursor: pointer;
  color: var(--agent-muted);
  font-size: 14px;
}

.timeline-approval-card__two-factor {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  padding: 14px;
  border: 1px solid rgba(var(--v-theme-info), 0.22);
  border-radius: 8px;
  background: rgba(var(--v-theme-info), 0.08);
}

.timeline-approval-card__two-factor > :deep(.v-icon) {
  margin-top: 2px;
  color: rgb(var(--v-theme-info));
  font-size: 24px;
}

.timeline-approval-card__two-factor-body {
  display: grid;
  min-width: 0;
  gap: 10px;
}

.timeline-approval-card__two-factor-body strong {
  color: var(--agent-text);
  font-size: 14px;
  font-weight: 800;
}

.timeline-approval-card__two-factor-body span,
.timeline-approval-card__two-factor-body small {
  color: var(--agent-muted);
  font-size: 13px;
  line-height: 1.5;
}

.timeline-approval-card__method,
.timeline-approval-card__verifier {
  max-width: 360px;
}

.agent-code-block {
  overflow: auto;
  max-height: 220px;
  margin: 8px 0 0;
  padding: 10px;
  border: 1px solid var(--agent-border);
  border-radius: 8px;
  background: var(--agent-pre-bg);
  color: var(--agent-text);
  font-size: 12px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.timeline-approval-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  justify-content: flex-end;
  margin: 4px -24px -20px;
  padding: 18px 24px 20px;
  border-top: 1px solid var(--agent-border);
  background: color-mix(in srgb, var(--agent-bg-raised) 64%, transparent);
}

@media (max-width: 640px) {
  .timeline-approval-card {
    padding: 18px 16px 16px;
  }

  .timeline-approval-card__header {
    grid-template-columns: 36px minmax(0, 1fr);
  }

  .timeline-approval-card__heading strong {
    font-size: 18px;
  }

  .timeline-approval-card__summary div {
    grid-template-columns: 64px minmax(0, 1fr);
    padding: 10px 12px;
  }

  .timeline-approval-card__actions {
    margin: 2px -16px -16px;
    padding: 14px 16px 16px;
  }
}
</style>

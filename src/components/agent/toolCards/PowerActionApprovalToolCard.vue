<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-reboot-card" :class="`is-${model.mode}`" data-test="agent-ops-power-approval-card">
      <template v-if="model.mode === 'sent'">
        <div class="agent-reboot-card__rows">
          <div>
            <v-icon icon="mdi-server-network" />
            <span>节点</span>
            <strong>{{ model.node }}</strong>
          </div>
          <div>
            <v-icon icon="mdi-web" />
            <span>地址</span>
            <strong>{{ model.address }}</strong>
          </div>
          <div>
            <v-icon icon="mdi-console-line" />
            <span>操作</span>
            <strong>{{ model.operationLabel }}</strong>
          </div>
          <div>
            <v-icon icon="mdi-shield-check-outline" />
            <span>审计</span>
            <strong class="agent-reboot-card__audit">{{ model.auditLabel }}</strong>
          </div>
        </div>

        <div class="agent-reboot-card__notice">
          <v-icon icon="mdi-check-circle-outline" />
          <span>{{ model.noticeText }}</span>
        </div>
      </template>

      <template v-else>
        <div class="agent-reboot-card__rows">
          <div>
            <v-icon icon="mdi-server-network" />
            <span>目标节点</span>
            <strong>{{ model.node }}</strong>
          </div>
          <div>
            <v-icon icon="mdi-web" />
            <span>地址</span>
            <strong>{{ model.address }}</strong>
          </div>
        </div>

        <div class="agent-reboot-card__danger">
          <v-icon icon="mdi-alert-outline" />
          <span>{{ model.warningText }}</span>
        </div>

        <div class="agent-reboot-card__verify">
          <v-icon icon="mdi-lock-outline" />
          <div class="agent-reboot-card__verify-body">
            <strong>{{ model.verifyTitle }}</strong>
            <span>{{ model.verifyHint }}</span>
            <v-select
              v-if="methods.length > 1"
              v-model="selectedMethod"
              class="agent-reboot-card__method"
              density="comfortable"
              item-title="name"
              item-value="id"
              :items="methods"
              label="验证方式"
              variant="outlined"
              hide-details
              :disabled="verifying"
            />
            <TwoFactorVerifier
              v-if="currentMethod"
              v-model="twoFactorCode"
              class="agent-reboot-card__embedded-verifier"
              scope="operation"
              :method="currentMethod"
              :loading="verifying"
              :disabled="verifying"
              :error="Boolean(twoFactorError)"
              :error-message="twoFactorError"
              @complete="twoFactorCode = $event"
              @submit="submitTwoFactor()"
            />
            <small v-else>{{ twoFactorLoading ? '正在加载验证方式...' : '当前账号暂无可用的二次验证方式' }}</small>
          </div>
        </div>

        <div v-if="twoFactorError && !currentMethod" class="agent-reboot-card__verify-error" role="alert">
          <v-icon icon="mdi-alert-circle-outline" />
          <span>{{ twoFactorError }}</span>
        </div>
      </template>
    </div>

    <template v-if="model.mode === 'approval'" #footer>
      <div class="agent-reboot-card__footer">
        <span class="agent-reboot-card__deadline">
          <strong>{{ model.deadlineLabel.split(' ')[0] }}</strong>
          {{ model.deadlineLabel.split(' ').slice(1).join(' ') }}
        </span>
        <span class="agent-reboot-card__actions">
          <button class="agent-reboot-card__cancel" type="button" :disabled="verifying" @click="rejectAction">{{ model.cancelLabel }}</button>
          <button class="agent-reboot-card__approve" type="button" :disabled="verifying || !currentMethod" @click="submitTwoFactor()">
            {{ verifying ? '验证中...' : model.approveLabel }}
          </button>
        </span>
      </div>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildRebootApprovalCardModel } from './rebootApprovalCard.ts'
import { toolCardAction } from './toolCardActions.ts'
import TwoFactorVerifier from '@/shared/two-factor/TwoFactorVerifier.vue'
import { getTwoFactorMethodsFromState, type TwoFactorMethod } from '@/shared/two-factor/model'
import twoFactorApi from '@/shared/api/two_factor'

type ToolCardData = Record<string, any>
const props = defineProps<{
  tool: ToolCardData
  twoFactorState?: Record<string, any> | null
  verifyTwoFactorCode?: (code: string, method: string) => Promise<unknown>
}>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const model = computed(() => buildRebootApprovalCardModel(props.tool))
const verifying = ref(false)
const twoFactorLoading = ref(false)
const twoFactorError = ref('')
const twoFactorCode = ref('')
const twoFactorState = ref<Record<string, any>>({})
const selectedMethod = ref('')
const methods = computed(() => getTwoFactorMethodsFromState(twoFactorState.value))
const currentMethod = computed<TwoFactorMethod | null>(() => {
  return methods.value.find((item) => item.id === selectedMethod.value) || methods.value[0] || null
})

watch(() => props.twoFactorState, (state) => {
  if (state) {
    applyTwoFactorState(state)
  } else {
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
    const res: any = await twoFactorApi.state()
    applyTwoFactorState(res?.data || {})
  } catch (error) {
    twoFactorError.value = '二次验证暂不可用，请稍后重试'
  } finally {
    twoFactorLoading.value = false
  }
}

async function submitTwoFactor(completedCode = '') {
  if (verifying.value) return
  if (!currentMethod.value) {
    twoFactorError.value = '当前账号暂无可用的二次验证方式'
    return
  }
  const code = String(completedCode || twoFactorCode.value).trim()
  if (!code) {
    twoFactorError.value = '请先完成二次验证'
    return
  }

  verifying.value = true
  twoFactorError.value = ''
  try {
    if (props.verifyTwoFactorCode) {
      await props.verifyTwoFactorCode(code, currentMethod.value.id)
    } else {
      // 只调用统一验证服务确认结果，输入样式和交互由嵌入式验证器决定。
      await new twoFactorApi.verify().verifyCode(code, currentMethod.value.id)
    }
    emitAction('approve', model.value.approveLabel, { otpCode: code, twoFactorMethod: currentMethod.value.id })
    twoFactorCode.value = ''
  } catch (error) {
    twoFactorCode.value = ''
    twoFactorError.value = '验证未通过，请重新输入'
  } finally {
    verifying.value = false
  }
}

function rejectAction() {
  emitAction('reject', model.value.cancelLabel)
}

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-reboot-card {
  display: grid;
  gap: 10px;
  padding: 0 14px 14px;
}

.agent-reboot-card.is-sent {
  gap: 12px;
}

.agent-reboot-card__rows {
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-reboot-card__rows div {
  display: grid;
  grid-template-columns: 24px 92px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 40px;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-reboot-card__rows div:last-child {
  border-bottom: 0;
}

.agent-reboot-card__rows span {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
}

.agent-reboot-card__rows strong {
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-reboot-card__rows :deep(.v-icon) {
  color: var(--agent-error, #ef4444);
  font-size: 17px;
}

.agent-reboot-card.is-sent .agent-reboot-card__rows :deep(.v-icon) {
  color: #22c55e;
}

.agent-reboot-card__audit {
  color: #22c55e !important;
}

.agent-reboot-card__danger,
.agent-reboot-card__verify,
.agent-reboot-card__notice {
  display: flex;
  gap: 10px;
  align-items: center;
  border-radius: 8px;
}

.agent-reboot-card__notice {
  min-height: 40px;
  padding: 8px 12px;
  border: 1px solid rgba(34, 197, 94, 0.3);
  color: #22c55e;
  background: rgba(34, 197, 94, 0.08);
  font-size: 12px;
  font-weight: 500;
}

.agent-reboot-card__notice :deep(.v-icon) {
  font-size: 17px;
}

.agent-reboot-card__danger {
  min-height: 40px;
  padding: 8px 12px;
  border: 1px solid rgba(239, 68, 68, 0.4);
  color: var(--agent-error, #ef4444);
  background: rgba(239, 68, 68, 0.08);
  font-size: 12px;
  font-weight: 500;
}

.agent-reboot-card__danger :deep(.v-icon) {
  font-size: 17px;
}

.agent-reboot-card__verify {
  align-items: flex-start;
  padding: 12px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-reboot-card__verify > .v-icon {
  margin-top: 2px;
  color: var(--agent-error, #ef4444);
  font-size: 17px;
}

.agent-reboot-card__verify-body {
  display: grid;
  min-width: 0;
  gap: 6px;
}

.agent-reboot-card__verify-body strong {
  color: rgb(var(--v-theme-on-surface));
  font-size: 12px;
  font-weight: 600;
}

.agent-reboot-card__verify-body > span {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 400;
}

.agent-reboot-card__verify-body small {
  color: rgba(var(--v-theme-on-surface), 0.5);
  font-size: 11px;
  font-weight: 400;
}

.agent-reboot-card__method {
  max-width: 260px;
}

.agent-reboot-card__embedded-verifier {
  width: min(520px, 100%);
  margin-top: 4px;
}

.agent-reboot-card__verify-error {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid rgba(239, 68, 68, 0.36);
  border-radius: 8px;
  color: var(--agent-error, #ef4444);
  background: rgba(239, 68, 68, 0.08);
  font-size: 12px;
  font-weight: 500;
}

.agent-reboot-card__footer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  width: 100%;
  min-width: 0;
}

.agent-reboot-card__deadline {
  overflow: hidden;
  min-width: 0;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-reboot-card__deadline strong {
  color: var(--agent-error, #ef4444);
  font-size: 13px;
}

.agent-reboot-card__actions {
  display: inline-flex;
  gap: 8px;
}

.agent-reboot-card__actions button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 32px;
  min-width: 92px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 500;
  cursor: default;
}

.agent-reboot-card__actions button:disabled {
  cursor: default;
  opacity: 0.62;
}

.agent-reboot-card__cancel {
  border: 1px solid rgba(239, 68, 68, 0.44);
  color: var(--agent-error, #ef4444);
  background: transparent;
}

.agent-reboot-card__approve {
  border: 1px solid transparent;
  color: #fff;
  background: rgb(var(--v-theme-error));
}

@container (max-width: 520px) {
  .agent-reboot-card {
    padding: 0 12px 12px;
  }

  .agent-reboot-card__rows div {
    grid-template-columns: 20px minmax(0, 1fr);
    padding-block: 8px;
  }

  .agent-reboot-card__rows strong {
    grid-column: 2;
    white-space: normal;
    overflow-wrap: anywhere;
    line-height: 1.4;
  }

  .agent-reboot-card__rows span,
  .agent-reboot-card__danger,
  .agent-reboot-card__notice,
  .agent-reboot-card__verify-body > span {
    font-size: 11px;
  }

  .agent-reboot-card__rows strong,
  .agent-reboot-card__verify-body strong {
    font-size: 12px;
  }

  .agent-reboot-card__verify {
    padding: 10px;
  }

  .agent-reboot-card__embedded-verifier {
    width: 100%;
  }

  .agent-reboot-card__footer {
    grid-template-columns: 1fr;
    gap: 8px;
  }

  .agent-reboot-card__actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .agent-reboot-card__actions button {
    min-width: 0;
    min-height: 30px;
    font-size: 12px;
  }
}
</style>

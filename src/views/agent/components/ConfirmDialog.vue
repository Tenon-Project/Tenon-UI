<template>
  <v-dialog v-model="show" max-width="720" persistent scrollable z-index="3600">
    <v-card class="agent-confirm-dialog" rounded="lg">
      <v-card-title class="agent-confirm-dialog__header">
        <v-avatar color="warning" variant="tonal" size="30" rounded="lg">
          <v-icon icon="mdi-alert" size="18" />
        </v-avatar>
        <span class="agent-confirm-dialog__title">{{ t('agent.chat.confirmTitle') }}</span>
      </v-card-title>

      <v-card-text class="agent-confirm-dialog__body">
        <section class="agent-confirm-dialog__section">
          <div class="agent-confirm-dialog__label">
            {{ t('agent.confirmDetail.toolName') }}
          </div>
          <h2 class="agent-confirm-dialog__tool">
            {{ confirmation.tool_name }}
          </h2>
        </section>

        <v-alert
          v-if="warningText"
          class="agent-confirm-dialog__warning"
          color="warning"
          density="comfortable"
          icon="mdi-alert"
          variant="tonal"
        >
          {{ warningText }}
        </v-alert>

        <section class="agent-confirm-dialog__section">
          <div class="agent-confirm-dialog__section-title">
            <v-icon icon="mdi-code-json" size="18" />
            <span>{{ t('agent.confirmDetail.arguments') }}</span>
          </div>
          <pre class="agent-confirm-dialog__code"><code>{{ argumentsPreview }}</code></pre>
        </section>

        <div class="agent-confirm-dialog__meta">
          <v-chip :color="riskColor" size="small" variant="tonal">
            {{ t('agent.chat.riskLevel') }}: {{ confirmation.risk_level }}
          </v-chip>
        </div>

        <v-alert
          v-if="confirmation.require_otp"
          class="agent-confirm-dialog__two-factor"
          color="info"
          density="comfortable"
          icon="mdi-shield-key-outline"
          variant="tonal"
        >
          {{ t('agent.confirmDetail.twoFactorRequired') }}
        </v-alert>

        <v-alert
          v-if="twoFactorError"
          color="error"
          density="comfortable"
          icon="mdi-alert-circle-outline"
          variant="tonal"
        >
          {{ twoFactorError }}
        </v-alert>
      </v-card-text>

      <v-card-actions class="agent-confirm-dialog__actions">
        <v-spacer />
        <v-btn color="error" variant="text" @click="$emit('reject')">
          {{ t('agent.chat.reject') }}
        </v-btn>
        <v-btn
          :disabled="approving"
          :loading="approving"
          color="success"
          variant="flat"
          rounded="lg"
          @click="approve"
        >
          {{ t('agent.chat.approve') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()

interface Props {
  confirmation: {
    id: string
    call_id?: string
    tool_name: string
    arguments: Record<string, any>
    warning?: string
    risk_level: 'read' | 'write' | 'danger' | 'system'
    require_otp?: boolean
  }
  verifyTwoFactor?: () => Promise<string>
}

const props = defineProps<Props>()

const emit = defineEmits<{
  reject: []
  approve: [payload: { otp?: string }]
}>()

const show = ref(true)
const approving = ref(false)
const twoFactorError = ref('')

const riskColor = computed(() => {
  const map: Record<string, string> = {
    read: 'info', write: 'warning', danger: 'error', system: 'error',
  }
  return map[props.confirmation.risk_level] || 'grey'
})

const riskWarning = computed(() => {
  const map: Record<string, string> = {
    danger: t('agent.confirmDetail.highRisk'),
    system: t('agent.confirmDetail.highRisk'),
  }
  return map[props.confirmation.risk_level] || ''
})

const warningText = computed(() => props.confirmation.warning || riskWarning.value)
const argumentsPreview = computed(() => JSON.stringify(props.confirmation.arguments || {}, null, 2))

async function approve() {
  if (approving.value) return
  twoFactorError.value = ''

  if (!props.confirmation.require_otp) {
    emit('approve', {})
    return
  }

  approving.value = true
  try {
    const otp = await resolveTwoFactorCode()
    emit('approve', { otp })
  } catch (error) {
    if (error !== 'close') {
      twoFactorError.value = t('agent.confirmDetail.twoFactorFailed')
    }
  } finally {
    approving.value = false
  }
}

async function resolveTwoFactorCode() {
  if (props.verifyTwoFactor) return props.verifyTwoFactor()

  // 二次验证输入、样式和校验由统一验证服务接管。
  const dialogs = await import('@/scripts/utils/dialogs')
  return dialogs.default.showVerifyTwoFactorDialog()
}
</script>

<style scoped>
.agent-confirm-dialog {
  overflow: hidden;
}

.agent-confirm-dialog__header {
  padding: 11px 18px;
}

.agent-confirm-dialog__title {
  font-size: 15.5px;
  font-weight: 650;
  line-height: 1.35;
}

.agent-confirm-dialog__subtitle {
  margin-top: 4px;
  opacity: 0.78;
}

.agent-confirm-dialog__body {
  display: grid;
  gap: 14px;
  padding: 16px 18px;
}

.agent-confirm-dialog__section {
  display: grid;
  gap: 8px;
}

.agent-confirm-dialog__label,
.agent-confirm-dialog__section-title {
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 0.8125rem;
  font-weight: 600;
}

.agent-confirm-dialog__section-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.agent-confirm-dialog__tool {
  margin: 0;
  color: rgb(var(--v-theme-on-surface));
  font-size: 1.125rem;
  font-weight: 700;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.agent-confirm-dialog__warning {
  margin: 0;
}

.agent-confirm-dialog__code {
  overflow: auto;
  max-height: 240px;
  margin: 0;
  padding: 16px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.42);
  color: rgb(var(--v-theme-on-surface));
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 0.875rem;
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.agent-confirm-dialog__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.agent-confirm-dialog__actions {
  gap: 8px;
  padding: 10px 18px;
}

@media (max-width: 600px) {
  .agent-confirm-dialog__header,
  .agent-confirm-dialog__actions {
    padding: 10px 14px;
  }

  .agent-confirm-dialog__body {
    padding: 14px;
  }

  .agent-confirm-dialog__actions {
    align-items: stretch;
    flex-direction: column-reverse;
  }

  .agent-confirm-dialog__actions :deep(.v-btn) {
    width: 100%;
  }

  .agent-confirm-dialog__tool {
    font-size: 1.0625rem;
  }
}
</style>

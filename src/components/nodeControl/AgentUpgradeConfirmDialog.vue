<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'
import { triggerNodeAgentUpgradeApi } from '@/shared/api/node_manager'
import { formatAgentVersion, stripAgentVersionPrefix } from '@/shared/utils/agentVersion'

export interface UpgradeConfirmNodeTarget {
  uuid: string
  name?: string
  agent_version?: string
  latest_agent_version?: string
  online?: boolean
  os_type?: string
  platform?: string
  safe_flags?: Record<string, unknown> | null
  has_saved_credential?: boolean
}

const props = withDefaults(defineProps<{
  modelValue: boolean
  node: UpgradeConfirmNodeTarget | null
}>(), {
  modelValue: false,
  node: null,
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'upgraded', payload: { nodeUuid: string; channel?: string; taskId?: string }): void
}>()

const { t } = useI18n()
const submitting = ref(false)

const dialogOpen = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const currentVersionLabel = computed(() => formatAgentVersion(props.node?.agent_version))
const targetVersion = computed(() => stripAgentVersionPrefix(props.node?.latest_agent_version))
const targetVersionLabel = computed(() => formatAgentVersion(props.node?.latest_agent_version))

const isLinux = computed(() => {
  const os = String(props.node?.os_type || props.node?.platform || '').toLowerCase()
  return os.startsWith('linux') || os.includes('ubuntu') || os.includes('debian') || os.includes('centos') || os.includes('rocky') || os.includes('alpine')
})

const resolvedChannel = computed<'grpc' | 'ssh'>(() => {
  const safeFlag = props.node?.safe_flags?.node_upgrade
  if (props.node?.online && (safeFlag === true || (safeFlag === undefined && isLinux.value))) {
    return 'grpc'
  }
  return 'ssh'
})

function newIdempotencyKey(): string {
  return `upgrade-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

async function confirmUpgrade() {
  if (!props.node?.uuid || submitting.value) return
  const code = await collectOperationTwoFactorCode()
  if (code === null) return

  submitting.value = true
  try {
    const res = await triggerNodeAgentUpgradeApi(props.node.uuid, {
      channel: 'auto',
      target_version: targetVersion.value || undefined,
      idempotency_key: newIdempotencyKey(),
      code,
    })
    const data = (res?.data ?? res) as { channel?: string; task_id?: string }
    if (data?.channel === 'ssh') {
      message.showSuccess(null, t('node.control.install.agentUpgrade.sshStarted'))
    } else {
      message.showSuccess(null, t('node.control.install.agentUpgrade.grpcStarted'))
    }
    emit('upgraded', {
      nodeUuid: props.node.uuid,
      channel: data?.channel,
      taskId: data?.task_id ? String(data.task_id) : undefined,
    })
    dialogOpen.value = false
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <v-dialog v-model="dialogOpen" max-width="460">
    <v-card v-if="node" data-testid="agent-upgrade-confirm-dialog">
      <v-card-title class="d-flex align-center ga-2 pt-4 px-5">
        <v-icon icon="mdi-rocket-launch-outline" color="warning" />
        <span>{{ $t('node.control.install.agentUpgrade.confirmTitle') }}</span>
      </v-card-title>

      <v-card-text class="px-5 pb-2 d-flex flex-column ga-3">
        <div class="d-flex align-center justify-space-between">
          <span class="text-caption text-medium-emphasis">{{ $t('node.list.table.nodeName') }}</span>
          <strong class="text-body-2">{{ node.name || node.uuid }}</strong>
        </div>

        <div class="d-flex align-center justify-space-between">
          <span class="text-caption text-medium-emphasis">{{ $t('node.control.install.agentUpgrade.versionTransition') }}</span>
          <div class="d-flex align-center ga-2">
            <v-chip size="x-small" variant="outlined">{{ currentVersionLabel || '--' }}</v-chip>
            <v-icon icon="mdi-arrow-right" size="14" />
            <v-chip size="x-small" color="warning" variant="tonal">
              {{ targetVersionLabel || $t('node.list.version.upgradeBadge') }}
            </v-chip>
          </div>
        </div>

        <div class="d-flex align-center justify-space-between">
          <span class="text-caption text-medium-emphasis">{{ $t('node.control.install.agentUpgrade.channelLabel') }}</span>
          <v-chip
            size="x-small"
            variant="tonal"
            :color="resolvedChannel === 'grpc' ? 'primary' : 'secondary'"
            data-testid="agent-upgrade-channel-chip"
          >
            {{
              resolvedChannel === 'grpc'
                ? $t('node.control.install.agentUpgrade.channelGrpcBadge')
                : $t('node.control.install.agentUpgrade.channelSshBadge')
            }}
          </v-chip>
        </div>

        <p class="text-caption text-medium-emphasis mb-0">
          {{
            resolvedChannel === 'grpc'
              ? $t('node.control.install.agentUpgrade.channelGrpc')
              : $t('node.control.install.agentUpgrade.channelSsh')
          }}
        </p>
      </v-card-text>

      <v-card-actions class="px-5 pb-4 pt-2">
        <v-spacer />
        <v-btn variant="text" :disabled="submitting" @click="dialogOpen = false">
          {{ $t('common.actions.cancel') }}
        </v-btn>
        <v-btn
          color="warning"
          variant="flat"
          data-testid="agent-upgrade-confirm-submit"
          prepend-icon="mdi-rocket-launch-outline"
          :loading="submitting"
          @click="confirmUpgrade"
        >
          {{ $t('node.control.install.agentUpgrade.confirmButton') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

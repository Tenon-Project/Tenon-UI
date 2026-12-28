<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ManualDeployGuide from '@/components/dialogs/node/wizard/ManualDeployGuide.vue'
import { hasPermission } from '@/shared/session/user'

const props = withDefaults(defineProps<{
  flag: boolean
  node?: {
    node_uuid?: string
    node_name?: string
    token?: string
    server_host?: string
    deploy_ticket?: string
  } | null
  mode?: 'create' | 'reset'
}>(), {
  node: null,
  mode: 'create',
})

const emit = defineEmits<{
  (e: 'close'): void
}>()

const { t } = useI18n()

const nodeUuid = computed(() => String(props.node?.node_uuid || ''))
const nodeName = computed(() => String(props.node?.node_name || ''))
const deployTicket = computed(() => String(props.node?.deploy_ticket || ''))
const canViewCredentials = computed(() => hasPermission('node.credential.reset'))

function close() {
  emit('close')
}
</script>

<template>
  <v-dialog
    :model-value="flag"
    max-width="920px"
    width="min(920px, calc(100vw - 24px))"
    persistent
    scrollable
  >
    <v-card class="node-config-guide">
      <v-card-title class="node-config-guide__title">
        <span>{{ t('node.configGuide.title') }}</span>
        <v-btn
          icon="mdi-close"
          size="small"
          variant="text"
          rounded="lg"
          :aria-label="t('common.actions.close')"
          @click="close"
        />
      </v-card-title>

      <v-card-text class="node-config-guide__body">
        <ManualDeployGuide
          v-if="flag && nodeUuid"
          :node-uuid="nodeUuid"
          :node-name="nodeName"
          :deploy-ticket="deployTicket"
          :require-otp="!deployTicket"
          :can-view-credentials="canViewCredentials"
          @open-control="close"
        />
      </v-card-text>

      <v-card-actions class="node-config-guide__actions">
        <v-spacer />
        <v-btn color="primary" variant="flat" rounded="lg" @click="close">
          {{ t('common.actions.complete') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.node-config-guide {
  border-radius: 10px;
  overflow: hidden;
}

.node-config-guide__title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 48px;
  padding: 11px 18px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
  font-size: 15.5px;
  font-weight: 650;
}

.node-config-guide__body {
  padding: 16px 18px;
}

.node-config-guide__actions {
  min-height: 48px;
  padding: 10px 18px;
  border-top: 1px solid rgba(var(--v-border-color), 0.12);
}
</style>

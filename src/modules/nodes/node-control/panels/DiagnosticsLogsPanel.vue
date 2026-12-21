<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { hasPermission } from '@/shared/session/user'
import NodeOfflineBanner from '@/components/nodeControl/NodeOfflineBanner.vue'
import NodeSystemLogs from '@/components/nodeControl/NodeSystemLogs.vue'
import NodeNetworkDiagnostics from '@/components/nodeControl/NodeNetworkDiagnostics.vue'
import NodeDiagnosticPackage from '@/components/nodeControl/NodeDiagnosticPackage.vue'
import { usePanelRefresh } from '../composables/usePanelRefresh'
import type { NodeControlBaseInfo } from '../protocol'

defineOptions({ name: 'DiagnosticsLogsPanel' })

const props = withDefaults(defineProps<{
  baseInfo?: NodeControlBaseInfo | null
  nodeUuid?: string
  online?: boolean
}>(), {
  baseInfo: null,
  nodeUuid: '',
  online: false,
})

const activeNodeUuid = computed(() => props.baseInfo?.node_uuid || props.nodeUuid)
const canViewLogs = computed(() => hasPermission('node.logs.read'))
const canViewDiagnostics = computed(() => hasPermission('node.diagnostics.read'))

const activeTab = ref<'logs' | 'network' | 'packages'>('logs')
const logsRef = ref<{ pause?: () => void } | null>(null)
const networkRef = ref<{ refresh?: () => Promise<void> | void } | null>(null)
const packageRef = ref<{ refresh?: () => Promise<void> | void } | null>(null)

usePanelRefresh(
  () => {
    if (activeTab.value === 'network') void networkRef.value?.refresh?.()
    else if (activeTab.value === 'packages') void packageRef.value?.refresh?.()
  },
  {
    pause: () => {
      logsRef.value?.pause?.()
    },
  },
)

watch(
  () => [canViewLogs.value, canViewDiagnostics.value] as const,
  ([logs, diag]) => {
    if (activeTab.value === 'logs' && !logs && diag) {
      activeTab.value = 'network'
    } else if (activeTab.value !== 'logs' && !diag && logs) {
      activeTab.value = 'logs'
    }
  },
  { immediate: true },
)
</script>

<template>
  <section class="diagnostics-logs-panel" data-testid="diagnostics-logs-panel">
    <NodeOfflineBanner :online="online" />

    <v-tabs v-model="activeTab" density="compact" color="primary" class="mb-3 border-b">
      <v-tab v-if="canViewLogs" value="logs" prepend-icon="mdi-text-box-search-outline">
        {{ $t('node.control.systemMaintenance.sections.systemLogs') }}
      </v-tab>
      <v-tab v-if="canViewDiagnostics" value="network" prepend-icon="mdi-lan-check">
        {{ $t('node.control.systemMaintenance.sections.networkDiagnostics') }}
      </v-tab>
      <v-tab v-if="canViewDiagnostics" value="packages" prepend-icon="mdi-package-variant-closed">
        {{ $t('node.control.systemMaintenance.sections.diagnosticPackage') }}
      </v-tab>
    </v-tabs>

    <v-window v-model="activeTab">
      <v-window-item v-if="canViewLogs" value="logs">
        <NodeSystemLogs ref="logsRef" :node-uuid="activeNodeUuid" :online="online" />
      </v-window-item>
      <v-window-item v-if="canViewDiagnostics" value="network">
        <NodeNetworkDiagnostics ref="networkRef" :node-uuid="activeNodeUuid" :online="online" />
      </v-window-item>
      <v-window-item v-if="canViewDiagnostics" value="packages">
        <NodeDiagnosticPackage ref="packageRef" :node-uuid="activeNodeUuid" :online="online" />
      </v-window-item>
    </v-window>
  </section>
</template>

<style scoped>
.diagnostics-logs-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
</style>

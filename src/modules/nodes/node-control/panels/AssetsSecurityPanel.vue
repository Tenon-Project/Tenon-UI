<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { hasPermission } from '@/shared/session/user'
import NodeOfflineBanner from '@/components/nodeControl/NodeOfflineBanner.vue'
import NodeInventoryPanel from '@/components/nodeControl/NodeInventoryPanel.vue'
import NodePackageInventoryPanel from '@/components/nodeControl/NodePackageInventoryPanel.vue'
import NodePatchAssessmentPanel from '@/components/nodeControl/NodePatchAssessmentPanel.vue'
import NodeSbomPanel from '@/components/nodeControl/NodeSbomPanel.vue'
import NodeVulnerabilityPanel from '@/components/nodeControl/NodeVulnerabilityPanel.vue'
import { usePanelRefresh } from '../composables/usePanelRefresh'
import type { NodeControlBaseInfo } from '../protocol'

defineOptions({ name: 'AssetsSecurityPanel' })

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
const canViewInventory = computed(() => hasPermission('node.inventory.read'))
const canViewPatch = computed(() => hasPermission('node.patch.read'))
const canViewVuln = computed(() => hasPermission('node.vulnerability.read'))

const activeTab = ref<'hardware' | 'packages' | 'patch' | 'security'>('hardware')
const inventoryRef = ref<{ refresh?: () => Promise<void> | void } | null>(null)
const packageRef = ref<{ refresh?: () => Promise<void> | void } | null>(null)
const patchRef = ref<{ refresh?: () => Promise<void> | void } | null>(null)
const sbomRef = ref<{ refresh?: () => Promise<void> | void } | null>(null)
const vulnRef = ref<{ refresh?: () => Promise<void> | void } | null>(null)

usePanelRefresh(() => {
  if (activeTab.value === 'hardware') void inventoryRef.value?.refresh?.()
  else if (activeTab.value === 'packages') void packageRef.value?.refresh?.()
  else if (activeTab.value === 'patch') void patchRef.value?.refresh?.()
  else if (activeTab.value === 'security') {
    void sbomRef.value?.refresh?.()
    void vulnRef.value?.refresh?.()
  }
})

watch(
  () => [canViewInventory.value, canViewPatch.value, canViewVuln.value] as const,
  ([inv, patch, vuln]) => {
    if ((activeTab.value === 'hardware' || activeTab.value === 'packages') && !inv) {
      activeTab.value = patch ? 'patch' : (vuln ? 'security' : 'hardware')
    } else if (activeTab.value === 'patch' && !patch) {
      activeTab.value = inv ? 'hardware' : (vuln ? 'security' : 'patch')
    } else if (activeTab.value === 'security' && !inv && !vuln) {
      activeTab.value = patch ? 'patch' : 'hardware'
    }
  },
  { immediate: true },
)
</script>

<template>
  <section class="assets-security-panel" data-testid="assets-security-panel">
    <NodeOfflineBanner :online="online" />

    <v-tabs v-model="activeTab" density="compact" color="primary" class="mb-3 border-b">
      <v-tab v-if="canViewInventory" value="hardware" prepend-icon="mdi-memory">
        {{ $t('node.control.systemMaintenance.sections.hardwareInventory') }}
      </v-tab>
      <v-tab v-if="canViewInventory" value="packages" prepend-icon="mdi-package-variant">
        {{ $t('node.control.systemMaintenance.sections.packageInventory') }}
      </v-tab>
      <v-tab v-if="canViewPatch" value="patch" prepend-icon="mdi-shield-check-outline">
        {{ $t('node.control.systemMaintenance.sections.patchCompliance') }}
      </v-tab>
      <v-tab v-if="canViewInventory || canViewVuln" value="security" prepend-icon="mdi-bug-check-outline">
        {{ $t('node.control.systemMaintenance.sections.sbomAndVulnerabilities') }}
      </v-tab>
    </v-tabs>

    <v-window v-model="activeTab">
      <v-window-item v-if="canViewInventory" value="hardware">
        <NodeInventoryPanel ref="inventoryRef" :node-uuid="activeNodeUuid" :online="online" />
      </v-window-item>
      <v-window-item v-if="canViewInventory" value="packages">
        <NodePackageInventoryPanel ref="packageRef" :node-uuid="activeNodeUuid" :online="online" />
      </v-window-item>
      <v-window-item v-if="canViewPatch" value="patch">
        <NodePatchAssessmentPanel ref="patchRef" :node-uuid="activeNodeUuid" node-only />
      </v-window-item>
      <v-window-item v-if="canViewInventory || canViewVuln" value="security">
        <div class="d-flex flex-column ga-4">
          <NodeSbomPanel v-if="canViewInventory" ref="sbomRef" :node-uuid="activeNodeUuid" />
          <NodeVulnerabilityPanel v-if="canViewVuln" ref="vulnRef" :node-uuid="activeNodeUuid" node-only />
        </div>
      </v-window-item>
    </v-window>
  </section>
</template>

<style scoped>
.assets-security-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
</style>

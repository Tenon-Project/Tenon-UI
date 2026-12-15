<script setup lang="ts">
import { onMounted, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceRuntimeInventory } from '@/composables/useWorkspaceRuntimeInventory'
import type { RuntimeEnrollmentDocument, RuntimeHost, RuntimeHostWrite, RuntimePool, RuntimePoolWrite } from '@/shared/api/workspace_runtime'
import dialogs from '@/scripts/utils/dialogs'
import RuntimeHostForm from './RuntimeHostForm.vue'
import RuntimeHostTable from './RuntimeHostTable.vue'
import RuntimePoolForm from './RuntimePoolForm.vue'
import RuntimePoolTable from './RuntimePoolTable.vue'
import AppErrorState from '@/components/common/AppErrorState.vue'

const { t } = useI18n()
const inventory = useWorkspaceRuntimeInventory()
const activeTab = shallowRef<'hosts' | 'pools'>('hosts')
const hostFormOpen = shallowRef(false)
const poolFormOpen = shallowRef(false)
const selectedHost = shallowRef<RuntimeHost | null>(null)
const selectedPool = shallowRef<RuntimePool | null>(null)
const enrollmentDocument = shallowRef<RuntimeEnrollmentDocument | null>(null)

function openHost(host: RuntimeHost | null = null) { selectedHost.value = host; hostFormOpen.value = true }
function openPool(pool: RuntimePool | null = null) { selectedPool.value = pool; poolFormOpen.value = true }
async function saveHost(payload: RuntimeHostWrite) { await inventory.saveHost(payload, selectedHost.value?.id); hostFormOpen.value = false }
async function savePool(payload: RuntimePoolWrite) { await inventory.savePool(payload, selectedPool.value?.id); poolFormOpen.value = false }
async function issueEnrollment(host: RuntimeHost) { enrollmentDocument.value = await inventory.issueEnrollment(host) }
async function revokeHost(host: RuntimeHost) {
  try {
    await dialogs.confirm(
      t('workspaceRuntime.actions.revoke'),
      t('workspaceRuntime.messages.confirmRevoke'),
      'error',
    )
  } catch {
    return
  }
  await inventory.revokeHost(host)
}
function enrollmentJson() { return enrollmentDocument.value ? JSON.stringify(enrollmentDocument.value, null, 2) : '' }

onMounted(inventory.refresh)
</script>

<template>
  <div class="runtime-manager">
    <div class="runtime-manager__toolbar">
      <v-btn-toggle v-model="activeTab" mandatory density="compact" color="primary" variant="outlined">
        <v-btn value="hosts" prepend-icon="mdi-server-network">{{ t('workspaceRuntime.tabs.hosts') }}</v-btn>
        <v-btn value="pools" prepend-icon="mdi-server-network-outline">{{ t('workspaceRuntime.tabs.pools') }}</v-btn>
      </v-btn-toggle>
      <div class="runtime-manager__commands">
        <v-btn icon="mdi-refresh" variant="text" :loading="inventory.loading.value" :aria-label="t('common.actions.refresh')" @click="inventory.refresh" />
        <v-btn v-if="activeTab === 'hosts'" color="primary" prepend-icon="mdi-plus" @click="openHost()">{{ t('workspaceRuntime.actions.addHost') }}</v-btn>
        <v-btn v-else color="primary" prepend-icon="mdi-plus" @click="openPool()">{{ t('workspaceRuntime.actions.addPool') }}</v-btn>
      </div>
    </div>
    <AppErrorState
      v-if="inventory.errorMessage.value && !inventory.loading.value && inventory.hosts.value.length === 0 && inventory.pools.value.length === 0"
      :description="inventory.errorMessage.value"
      compact
      @retry="inventory.refresh"
    />
    <v-alert v-else-if="inventory.errorMessage.value" type="error" density="compact" variant="tonal">{{ inventory.errorMessage.value }}</v-alert>
    <Transition name="tenon-fade-slide" mode="out-in">
      <RuntimeHostTable v-if="activeTab === 'hosts'" key="hosts" :hosts="inventory.hosts.value" :loading="inventory.loading.value" @edit="openHost" @drain="inventory.setHostDrain" @enroll="issueEnrollment" @revoke="revokeHost" />
      <RuntimePoolTable v-else key="pools" :pools="inventory.pools.value" :loading="inventory.loading.value" @edit="openPool" @drain="inventory.setPoolDrain" />
    </Transition>

    <RuntimeHostForm v-model="hostFormOpen" :host="selectedHost" :targets="inventory.targets.value" :submitting="inventory.submitting.value" @submit="saveHost" />
    <RuntimePoolForm v-model="poolFormOpen" :pool="selectedPool" :hosts="inventory.hosts.value" :pools="inventory.pools.value" :targets="inventory.targets.value" :ready-images="inventory.readyImages.value" :submitting="inventory.submitting.value" @submit="savePool" />

    <v-dialog :model-value="Boolean(enrollmentDocument)" max-width="720" @update:model-value="!$event && (enrollmentDocument = null)">
      <v-card><v-card-title>{{ t('workspaceRuntime.actions.enroll') }}</v-card-title><v-card-text><pre class="runtime-manager__enrollment">{{ enrollmentJson() }}</pre></v-card-text><v-card-actions><v-spacer /><v-btn color="primary" @click="enrollmentDocument = null">{{ t('common.actions.close') }}</v-btn></v-card-actions></v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.runtime-manager { display: grid; gap: 14px; min-width: 0; }
.runtime-manager :deep(.runtime-table) { width: 100%; }
.runtime-manager__toolbar { align-items: center; display: flex; gap: 12px; justify-content: space-between; flex-wrap: wrap; }
.runtime-manager__commands { align-items: center; display: flex; gap: 8px; }
.runtime-manager__enrollment { background: rgba(var(--v-theme-on-surface), 0.055); border: 1px solid rgba(var(--v-theme-on-surface), 0.1); border-radius: 6px; font-size: 12px; line-height: 1.55; margin: 0; max-height: 420px; overflow: auto; padding: 14px; white-space: pre-wrap; word-break: break-all; }
@media (max-width: 700px) { .runtime-manager__toolbar { align-items: stretch; flex-direction: column; } .runtime-manager__commands { justify-content: flex-end; } }
</style>

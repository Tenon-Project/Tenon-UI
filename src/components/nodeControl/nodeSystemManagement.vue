<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import NodeOfflineOverlay from '@/components/nodeControl/nodeOfflineOverlay.vue'
import {
  confirmNodeSystemManagementRollbackApi,
  createNodeSystemManagementOperationApi,
  getNodeSystemManagementCapabilitiesApi,
  listNodeSystemManagementOperationsApi,
  refreshNodeSystemManagementCapabilitiesApi,
  type NodeFirewallRuleDraft,
  type NodeSystemManagementRequest,
} from '@/shared/api/node_manager'

const props = defineProps<{ nodeUuid: string; online: boolean; operationEvent?: Record<string, any> | null }>()
const { t } = useI18n()
const capability = ref<Record<string, any> | null>(null)
const operations = ref<Record<string, any>[]>([])
const loading = ref(false)
const active = ref<'service' | 'firewall'>('service')
const serviceName = ref('')
const serviceAction = ref('list')
const firewallAction = ref<'status' | 'list' | 'preview' | 'create'>('status')
const rule = ref<NodeFirewallRuleDraft>({ name: '', direction: 'in', action: 'allow', protocol: 'tcp', destination_ports: [], address_family: 'any', persistent: true })
const preview = ref<Record<string, any> | null>(null)

function responseData(response: any) {
  // 全局 Axios 拦截器会解开 HTTP 响应；同时兼容测试注入的原始 AxiosResponse。
  return response?.data?.data ?? response?.data ?? response ?? null
}

const serviceSupported = computed(() => Boolean(capability.value?.service_backend) && Array.isArray(capability.value?.service_operations))
const firewallSupported = computed(() => Boolean(capability.value?.firewall_backend) && Array.isArray(capability.value?.firewall_capabilities))
const unsupportedReason = computed(() => (capability.value?.reasons || []).join('；'))
const serviceOptions = computed(() => (capability.value?.service_operations || []).filter((value: string) => ['list', 'detail', 'start', 'stop', 'restart', 'reload', 'enable', 'disable', 'logs'].includes(value)))
const firewallOptions = computed(() => (capability.value?.firewall_capabilities || []).filter((value: string) => ['status', 'list', 'preview', 'create'].includes(value)))
/** 防火墙动作的中文标签；用 computed 以便跟随语言切换。 */
const firewallActionLabels = computed<Record<'status' | 'list' | 'preview' | 'create', string>>(() => ({
  status: t('node.control.systemManagement.firewallActions.status'),
  list: t('node.control.systemManagement.firewallActions.list'),
  preview: t('node.control.systemManagement.firewallActions.preview'),
  create: t('node.control.systemManagement.firewallActions.create'),
}))

function firewallActionLabel(value: string): string {
  return firewallActionLabels.value[value as keyof typeof firewallActionLabels.value] || value
}

function key() { return crypto.randomUUID() }
function splitValues(value: string) { return value.split(/[\s,]+/).map(item => item.trim()).filter(Boolean) }
function firewallDraft(): NodeFirewallRuleDraft {
  return {
    ...rule.value,
    source_addresses: splitValues(String((rule.value.source_addresses || []).join(','))),
    destination_addresses: splitValues(String((rule.value.destination_addresses || []).join(','))),
    source_ports: splitValues(String((rule.value.source_ports || []).join(','))),
    destination_ports: splitValues(String((rule.value.destination_ports || []).join(','))),
  }
}

async function refresh(requestProbe = false) {
  if (!props.nodeUuid) return
  loading.value = true
  try {
    if (requestProbe) await refreshNodeSystemManagementCapabilitiesApi(props.nodeUuid)
    const [capabilityResponse, operationsResponse] = await Promise.all([
      getNodeSystemManagementCapabilitiesApi(props.nodeUuid),
      listNodeSystemManagementOperationsApi(props.nodeUuid),
    ])
    capability.value = responseData(capabilityResponse)
    operations.value = responseData(operationsResponse) || []
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemManagement.messages.loadFailed'))
  } finally { loading.value = false }
}

async function submitService() {
  const request: NodeSystemManagementRequest = {
    domain: 'service', operation: serviceAction.value as any,
    service_ids: serviceAction.value === 'list' ? [] : [serviceName.value.trim()], idempotency_key: key(),
  }
  await submit(request)
}

async function submitFirewall() {
  const write = firewallAction.value === 'create'
  const request: NodeSystemManagementRequest = {
    domain: 'firewall', operation: firewallAction.value,
    ...(write || firewallAction.value === 'preview' ? { rule: firewallDraft(), preview_operation: 'create' } : {}),
    idempotency_key: key(),
  }
  await submit(request)
}

async function submit(request: NodeSystemManagementRequest) {
  if (!props.online) return
  loading.value = true
  try {
    const response = await createNodeSystemManagementOperationApi(props.nodeUuid, request)
    const created = responseData(response) || {}
    preview.value = created.preview || null
    message.showSuccess(null, created.status === 'waiting_approval' ? t('node.control.systemManagement.messages.submittedForApproval') : t('node.control.systemManagement.messages.submitted'))
    await refresh()
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemManagement.messages.submitFailed'))
  } finally { loading.value = false }
}

async function confirmRollback(item: Record<string, any>) {
  const token = item?.result?.changes?.rollback_confirmation_token
  if (!token) return
  try {
    await confirmNodeSystemManagementRollbackApi(props.nodeUuid, item.operation_id, token)
    message.showSuccess(null, t('node.control.systemManagement.messages.rollbackConfirmed'))
    await refresh()
  } catch (error: any) { message.showError(null, error?.response?.data?.message || t('node.control.systemManagement.messages.rollbackFailed')) }
}

onMounted(() => {
  if (props.online) void refresh()
})
watch(() => props.online, (online) => {
  if (online) void refresh()
})
watch(() => props.operationEvent, (event) => {
  if (!event?.operation_id) return
  const index = operations.value.findIndex(item => item.operation_id === event.operation_id)
  if (index >= 0) operations.value.splice(index, 1, event)
  else operations.value.unshift(event)
})
</script>

<template>
  <div class="node-system-management">
    <!-- 离线时整块内容都拿不到，必须给出状态而不是留空白。 -->
    <node-offline-overlay v-if="!online" :flag="true" />
    <template v-else>
    <header class="node-operation-toolbar">
      <div class="node-operation-toolbar__title">
        <v-icon icon="mdi-security-network" size="18" />
        <span>{{ $t('node.control.tabs.systemManagement') }}</span>
      </div>
      <v-btn size="small" variant="tonal" prepend-icon="mdi-radar" :loading="loading" @click="refresh(true)">{{ $t('node.control.systemManagement.actions.refreshCapabilities') }}</v-btn>
    </header>
    <v-alert v-if="!serviceSupported && !firewallSupported" type="info" density="compact" variant="tonal">{{ $t('node.control.systemManagement.messages.noBackend') }}{{ unsupportedReason }}</v-alert>
    <template v-if="serviceSupported || firewallSupported">
      <v-tabs v-model="active" density="compact"><v-tab value="service" :disabled="!serviceSupported">{{ $t('node.control.systemManagement.tabs.service') }}</v-tab><v-tab value="firewall" :disabled="!firewallSupported">{{ $t('node.control.systemManagement.tabs.firewall') }}</v-tab></v-tabs>
      <v-window v-model="active">
        <v-window-item value="service">
          <v-card v-if="serviceSupported"><v-card-text class="management-stack">
            <div class="management-meta">{{ $t('node.control.systemManagement.fields.backend') }}<strong>{{ capability?.service_backend }}</strong></div>
            <v-select v-model="serviceAction" hide-details="auto" :label="$t('node.control.systemManagement.fields.serviceAction')" :items="serviceOptions" />
            <v-text-field v-if="serviceAction !== 'list'" v-model="serviceName" :label="$t('node.control.systemManagement.fields.serviceName')" :hint="$t('node.control.systemManagement.hints.serviceName')" persistent-hint />
            <v-alert v-if="['stop','disable','restart'].includes(serviceAction)" type="warning" density="compact" variant="tonal">{{ $t('node.control.systemManagement.hints.approvalRequired') }}</v-alert>
            <div class="management-actions"><v-btn color="primary" :disabled="!online || (serviceAction !== 'list' && !serviceName)" @click="submitService">{{ $t('node.control.systemManagement.actions.submitService') }}</v-btn></div>
          </v-card-text></v-card>
        </v-window-item>
        <v-window-item value="firewall">
          <v-card v-if="firewallSupported"><v-card-text class="management-stack">
            <div class="management-meta">{{ $t('node.control.systemManagement.fields.effectiveBackend') }}<strong>{{ capability?.firewall_backend }}</strong></div>
            <div class="d-flex ga-2 flex-wrap"><v-btn-toggle v-model="firewallAction" mandatory divided><v-btn v-for="value in firewallOptions" :key="value" :value="value">{{ firewallActionLabel(value) }}</v-btn></v-btn-toggle></div>
            <template v-if="['preview','create'].includes(firewallAction)">
              <v-text-field v-model="rule.name" hide-details="auto" :label="$t('node.control.systemManagement.fields.ruleName')" />
              <div class="form-grid"><v-select v-model="rule.direction" hide-details="auto" :label="$t('node.control.systemManagement.fields.direction')" :items="[{title:$t('node.control.systemManagement.options.inbound'),value:'in'},{title:$t('node.control.systemManagement.options.outbound'),value:'out'}]" /><v-select v-model="rule.action" hide-details="auto" :label="$t('node.control.systemManagement.fields.action')" :items="[{title:$t('node.control.systemManagement.options.allow'),value:'allow'},{title:$t('node.control.systemManagement.options.deny'),value:'deny'},{title:$t('node.control.systemManagement.options.reject'),value:'reject'}]" /><v-select v-model="rule.protocol" hide-details="auto" :label="$t('node.control.systemManagement.fields.protocol')" :items="['tcp','udp','icmp','any']" /><v-select v-model="rule.address_family" hide-details="auto" :label="$t('node.control.systemManagement.fields.addressFamily')" :items="['any','ipv4','ipv6']" /></div>
              <v-text-field :model-value="(rule.destination_ports || []).join(',')" :label="$t('node.control.systemManagement.fields.destinationPorts')" :hint="$t('node.control.systemManagement.hints.destinationPorts')" persistent-hint @update:model-value="rule.destination_ports = splitValues(String($event))" />
              <v-text-field :model-value="(rule.source_addresses || []).join(',')" hide-details="auto" :label="$t('node.control.systemManagement.fields.sourceAddresses')" @update:model-value="rule.source_addresses = splitValues(String($event))" />
              <v-alert type="warning" density="compact" variant="tonal">{{ $t('node.control.systemManagement.hints.previewFirst') }}</v-alert>
            </template>
            <div class="management-actions"><v-btn color="primary" :disabled="!online || (['preview','create'].includes(firewallAction) && !rule.name)" @click="submitFirewall">{{ firewallAction === 'preview' ? $t('node.control.systemManagement.actions.generatePreview') : $t('node.control.systemManagement.actions.submitFirewall') }}</v-btn></div>
          </v-card-text></v-card>
        </v-window-item>
      </v-window>
    </template>
    <v-alert v-if="preview" type="info" density="compact" variant="tonal">{{ $t('node.control.systemManagement.fields.previewLabel') }}{{ preview }}</v-alert>
    <v-card>
      <v-card-title class="text-subtitle-1">{{ $t('node.control.systemManagement.sections.recentOperations') }}</v-card-title>
      <v-card-text>
        <div v-if="!operations.length" class="management-empty">
          <v-icon icon="mdi-information-outline" size="18" />
          <span>{{ $t('node.control.systemManagement.messages.noOperations') }}</span>
        </div>
        <v-list v-else density="compact">
          <v-list-item v-for="item in operations" :key="item.operation_id" :title="`${item.domain} · ${item.operation}`" :subtitle="`${item.status}${item.error_message ? `：${item.error_message}` : ''}`">
            <template #append>
              <v-btn v-if="item.result?.changes?.rollback_confirmation_token && !item.result?.rollback_confirmed" size="x-small" color="warning" :disabled="item.result?.rollback_confirmation_requested" @click="confirmRollback(item)">{{ item.result?.rollback_confirmation_requested ? $t('node.control.systemManagement.actions.waitingNodeConfirm') : $t('node.control.systemManagement.actions.confirmConnectivity') }}</v-btn>
            </template>
          </v-list-item>
        </v-list>
      </v-card-text>
    </v-card>
    </template>
  </div>
</template>

<style scoped>
.node-system-management { display: grid; gap: 16px; }
.node-operation-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}
.node-operation-toolbar__title {
  display: flex;
  align-items: center;
  gap: 8px;
  color: rgba(var(--v-theme-on-surface), 0.86);
  font-size: 14px;
  font-weight: 800;
  line-height: 1.35;
}
.management-stack { display: grid; gap: 16px; }
.management-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.management-meta { color: rgba(var(--v-theme-on-surface), 0.72); font-size: 13px; }
.management-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 13px;
  line-height: 1.45;
}
.form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 16px 12px; }

@media (max-width: 560px) {
  .node-operation-toolbar { align-items: flex-start; flex-direction: column; }
}
</style>

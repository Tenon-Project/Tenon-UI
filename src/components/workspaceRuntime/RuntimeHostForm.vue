<script setup lang="ts">
import { reactive, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RuntimeHost, RuntimeHostWrite } from '@/shared/api/workspace_runtime'

type PlacementTargetsView = { readonly nodes: readonly { readonly id: string; readonly name: string }[]; readonly node_groups: readonly { readonly id: number; readonly name: string }[] }
const props = defineProps<{ modelValue: boolean; host: RuntimeHost | null; targets: PlacementTargetsView; submitting: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean]; submit: [payload: RuntimeHostWrite] }>()
const { t } = useI18n()
const error = shallowRef('')
const form = reactive({
  display_name: '', host_kind: 'dedicated' as RuntimeHostWrite['host_kind'], node_id: null as string | null,
  architecture: 'x86_64', storage_modes: ['node_local'] as RuntimeHostWrite['storage_modes'],
  cpu_cores: 8, memory_gib: 16, disk_gib: 200, max_running: 8, max_starting: 2,
})
const labels = shallowRef<Array<{ key: string; value: string }>>([])
const hostKinds = [{ title: '面板本机', value: 'panel_local' }, { title: '专用主机', value: 'dedicated' }, { title: '受管节点', value: 'node' }]
const storageModes = [{ title: '本机持久卷', value: 'node_local' }, { title: '共享存储', value: 'shared' }]
const architectures = [{ title: 'x86_64（Intel/AMD 64 位）', value: 'x86_64' }, { title: 'arm64（ARM 64 位）', value: 'arm64' }, { title: 'loongarch64（龙芯 64 位）', value: 'loongarch64' }]

watch(() => [props.modelValue, props.host] as const, () => {
  if (!props.modelValue) return
  const host = props.host
  form.display_name = host?.display_name || ''
  form.host_kind = host?.host_kind || 'dedicated'
  form.node_id = host?.node_id || null
  form.architecture = host?.architecture || 'x86_64'
  labels.value = Object.entries(host?.labels || {}).map(([key, value]) => ({ key, value }))
  form.storage_modes = host?.storage_modes ? [...host.storage_modes] : ['node_local']
  form.cpu_cores = (host?.cpu_capacity_millicores || 8000) / 1000
  form.memory_gib = host ? host.memory_capacity_bytes / 1024 ** 3 : 16
  form.disk_gib = host ? host.disk_capacity_bytes / 1024 ** 3 : 200
  form.max_running = host?.max_running || 8
  form.max_starting = host?.max_starting || 2
  error.value = ''
}, { immediate: true })

function submit() {
  try {
    const labelValues = Object.fromEntries(labels.value.filter(item => item.key.trim()).map(item => [item.key.trim(), item.value.trim()]))
    if (!form.display_name.trim()) throw new Error()
    emit('submit', {
      display_name: form.display_name.trim(), host_kind: form.host_kind,
      node_id: form.host_kind === 'node' ? form.node_id : null,
      architecture: form.architecture, labels: labelValues, storage_modes: [...form.storage_modes],
      cpu_capacity_millicores: Math.round(Number(form.cpu_cores) * 1000),
      memory_capacity_bytes: Math.round(Number(form.memory_gib) * 1024 ** 3),
      disk_capacity_bytes: Math.round(Number(form.disk_gib) * 1024 ** 3),
      max_running: Number(form.max_running), max_starting: Number(form.max_starting),
    })
  } catch {
    error.value = t('workspaceRuntime.messages.invalidForm')
  }
}
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="820" @update:model-value="emit('update:modelValue', $event)">
    <v-card>
      <v-card-title>{{ host ? t('workspaceRuntime.actions.editHost') : t('workspaceRuntime.actions.addHost') }}</v-card-title>
      <v-card-text>
        <v-alert v-if="error" type="error" density="compact" variant="tonal" class="mb-3">{{ error }}</v-alert>
        <div class="runtime-form-grid">
          <v-text-field v-model="form.display_name" required hide-details="auto" :label="t('workspaceRuntime.fields.name')" maxlength="100" />
          <v-select v-model="form.host_kind" hide-details="auto" :label="t('workspaceRuntime.fields.kind')" :items="hostKinds" :disabled="Boolean(host)" />
          <v-select v-if="form.host_kind === 'node'" v-model="form.node_id" required hide-details="auto" :label="t('workspaceRuntime.fields.node')" :items="targets.nodes" item-title="name" item-value="id" />
          <v-select v-model="form.architecture" hide-details="auto" :label="t('workspaceRuntime.fields.architecture')" :items="architectures" />
          <v-select v-model="form.storage_modes" hide-details="auto" :label="t('workspaceRuntime.fields.storage')" :items="storageModes" multiple chips />
          <v-text-field v-model.number="form.cpu_cores" hide-details="auto" label="CPU（核）" type="number" min="1" step="0.1" />
          <v-text-field v-model.number="form.memory_gib" hide-details="auto" :label="t('workspaceRuntime.fields.memoryGiB')" type="number" min="1" />
          <v-text-field v-model.number="form.disk_gib" hide-details="auto" :label="t('workspaceRuntime.fields.diskGiB')" type="number" min="1" />
          <v-text-field v-model.number="form.max_running" hide-details="auto" :label="t('workspaceRuntime.fields.maxRunning')" type="number" min="1" />
          <v-text-field v-model.number="form.max_starting" hide-details="auto" :label="t('workspaceRuntime.fields.maxStarting')" type="number" min="1" />
          <div class="runtime-form-grid__wide"><div class="text-body-2 mb-2">主机标签</div><div v-for="(item, index) in labels" :key="index" class="d-flex ga-2 mb-2"><v-text-field v-model="item.key" label="名称" density="compact" /><v-text-field v-model="item.value" label="值" density="compact" /><v-btn icon="mdi-close" variant="text" @click="labels.splice(index, 1)" /></div><v-btn size="small" variant="text" prepend-icon="mdi-plus" @click="labels.push({ key: '', value: '' })">添加标签</v-btn></div>
        </div>
      </v-card-text>
      <v-card-actions><v-spacer /><v-btn variant="text" @click="emit('update:modelValue', false)">{{ t('common.actions.cancel') }}</v-btn><v-btn color="primary" :loading="submitting" @click="submit">{{ t('common.actions.save') }}</v-btn></v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.runtime-form-grid { display: grid; gap: 12px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.runtime-form-grid__wide { grid-column: 1 / -1; }
@media (max-width: 700px) { .runtime-form-grid { grid-template-columns: minmax(0, 1fr); } .runtime-form-grid__wide { grid-column: auto; } }
</style>

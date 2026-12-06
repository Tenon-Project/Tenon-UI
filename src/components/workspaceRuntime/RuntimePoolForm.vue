<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RuntimeHost, RuntimePool, RuntimePoolWrite } from '@/shared/api/workspace_runtime'

type PlacementTargetsView = { readonly nodes: readonly { readonly id: string; readonly name: string }[]; readonly node_groups: readonly { readonly id: number; readonly name: string }[] }
type ReadyImage = { readonly digest: string; readonly label: string }
type SelectorRow = { key: string; value: string }
const props = defineProps<{ modelValue: boolean; pool: RuntimePool | null; hosts: readonly RuntimeHost[]; pools: readonly RuntimePool[]; targets: PlacementTargetsView; readyImages: readonly ReadyImage[]; submitting: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean]; submit: [payload: RuntimePoolWrite] }>()
const { t } = useI18n()
const error = shallowRef('')
const form = reactive({
  name: '', enabled: true, priority: 100, target_kind: 'dedicated_hosts' as RuntimePoolWrite['target_kind'],
  node_group_id: null as number | null, fixed_node_id: null as string | null,
  architectures: ['x86_64'], label_selector: {} as Record<string, string>, security_mode: 'hostile_multi_tenant' as RuntimePoolWrite['security_mode'], storage_mode: 'node_local' as RuntimePoolWrite['storage_mode'], allowed_image_digests: [] as string[], pre_pull_images: true,
  cpu_cores: 8, memory_gib: 16, disk_gib: 200, max_running: 8, max_starting: 2, network_policy: {} as Record<string, unknown>, allow_fallback: false, fallback_pool_id: null as string | null, dedicated_host_ids: [] as string[],
})
const securityModes = [{ title: '隔离多租户', value: 'hostile_multi_tenant' }, { title: '受信单租户', value: 'trusted_single_tenant' }]
const storageModes = [{ title: '本机持久卷', value: 'node_local' }, { title: '共享存储', value: 'shared' }]
const targetKinds = [{ title: '面板本机', value: 'panel_local' }, { title: '专用主机', value: 'dedicated_hosts' }, { title: '节点组', value: 'node_group' }, { title: '指定节点', value: 'fixed_node' }]
const architectures = [{ title: 'x86_64（Intel/AMD 64 位）', value: 'x86_64' }, { title: 'arm64（ARM 64 位）', value: 'arm64' }, { title: 'loongarch64（龙芯 64 位）', value: 'loongarch64' }]
const selectorRows = shallowRef<SelectorRow[]>([])
const imageOptions = computed(() => {
  const known = new Map(props.readyImages.map(item => [item.digest, item.label]))
  form.allowed_image_digests.forEach((digest) => {
    if (!known.has(digest)) known.set(digest, `${digest}（历史已选镜像）`)
  })
  return Array.from(known, ([value, title]) => ({ value, title }))
})

watch(() => [props.modelValue, props.pool] as const, () => {
  if (!props.modelValue) return
  const pool = props.pool
  form.name = pool?.name || ''; form.enabled = pool?.enabled ?? true; form.priority = pool?.priority ?? 100
  form.target_kind = pool?.target_kind || 'dedicated_hosts'; form.node_group_id = pool?.node_group_id || null; form.fixed_node_id = pool?.fixed_node_id || null
  form.architectures = pool?.architectures ? [...pool.architectures] : ['x86_64']; form.label_selector = { ...(pool?.label_selector || {}) }; selectorRows.value = Object.entries(pool?.label_selector || {}).map(([key, value]) => ({ key, value }))
  form.security_mode = pool?.security_mode || 'hostile_multi_tenant'; form.storage_mode = pool?.storage_mode || 'node_local'
  form.allowed_image_digests = pool?.allowed_image_digests ? [...pool.allowed_image_digests] : []; form.pre_pull_images = pool?.pre_pull_images ?? true
  form.cpu_cores = (pool?.cpu_capacity_millicores || 8000) / 1000; form.memory_gib = pool ? pool.memory_capacity_bytes / 1024 ** 3 : 16; form.disk_gib = pool ? pool.disk_capacity_bytes / 1024 ** 3 : 200
  form.max_running = pool?.max_running || 8; form.max_starting = pool?.max_starting || 2; form.network_policy = { ...(pool?.network_policy || {}) }
  form.allow_fallback = pool?.allow_fallback || false; form.fallback_pool_id = pool?.fallback_pool_id || null; form.dedicated_host_ids = pool?.dedicated_host_ids ? [...pool.dedicated_host_ids] : []
  error.value = ''
}, { immediate: true })

function submit() {
  try {
    if (!form.name.trim() || !form.allowed_image_digests.length) throw new Error()
    if (form.target_kind === 'node_group' && form.node_group_id == null) throw new Error()
    if (form.target_kind === 'fixed_node' && !form.fixed_node_id) throw new Error()
    const selector = Object.fromEntries(selectorRows.value.filter(item => item.key.trim() && item.value.trim()).map(item => [item.key.trim(), item.value.trim()]))
    emit('submit', {
      name: form.name.trim(), enabled: form.enabled, priority: Number(form.priority), target_kind: form.target_kind,
      node_group_id: form.target_kind === 'node_group' ? form.node_group_id : null,
      fixed_node_id: form.target_kind === 'fixed_node' ? form.fixed_node_id : null,
      architectures: [...form.architectures], label_selector: selector, security_mode: form.security_mode,
      storage_mode: form.storage_mode, allowed_image_digests: [...form.allowed_image_digests], pre_pull_images: form.pre_pull_images,
      cpu_capacity_millicores: Math.round(Number(form.cpu_cores) * 1000), memory_capacity_bytes: Math.round(Number(form.memory_gib) * 1024 ** 3), disk_capacity_bytes: Math.round(Number(form.disk_gib) * 1024 ** 3),
      max_running: Number(form.max_running), max_starting: Number(form.max_starting), network_policy: { ...form.network_policy },
      allow_fallback: form.allow_fallback, fallback_pool_id: form.allow_fallback ? form.fallback_pool_id : null,
      dedicated_host_ids: form.target_kind === 'dedicated_hosts' ? [...form.dedicated_host_ids] : [],
    })
  } catch { error.value = t('workspaceRuntime.messages.invalidForm') }
}
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="900" @update:model-value="emit('update:modelValue', $event)">
    <v-card><v-card-title>{{ pool ? t('workspaceRuntime.actions.editPool') : t('workspaceRuntime.actions.addPool') }}</v-card-title><v-card-text>
      <v-alert v-if="error" type="error" density="compact" variant="tonal" class="mb-3">{{ error }}</v-alert>
      <div class="runtime-form-grid">
        <v-text-field v-model="form.name" required hide-details="auto" :label="t('workspaceRuntime.fields.name')" maxlength="100" /><v-text-field v-model.number="form.priority" hide-details="auto" :label="t('workspaceRuntime.fields.priority')" type="number" />
        <v-select v-model="form.target_kind" hide-details="auto" :label="t('workspaceRuntime.fields.target')" :items="targetKinds" />
        <v-select v-if="form.target_kind === 'node_group'" v-model="form.node_group_id" required hide-details="auto" :label="t('workspaceRuntime.fields.nodeGroup')" :items="targets.node_groups" item-title="name" item-value="id" />
        <v-select v-if="form.target_kind === 'fixed_node'" v-model="form.fixed_node_id" required hide-details="auto" :label="t('workspaceRuntime.fields.node')" :items="targets.nodes" item-title="name" item-value="id" />
        <v-select v-if="form.target_kind === 'dedicated_hosts'" v-model="form.dedicated_host_ids" hide-details="auto" :label="t('workspaceRuntime.fields.hosts')" :items="hosts.filter(item => item.host_kind === 'dedicated')" item-title="display_name" item-value="id" multiple chips />
        <v-select v-model="form.security_mode" hide-details="auto" :label="t('workspaceRuntime.fields.security')" :items="securityModes" /><v-select v-model="form.storage_mode" hide-details="auto" :label="t('workspaceRuntime.fields.storage')" :items="storageModes" />
        <v-select v-model="form.architectures" hide-details="auto" :label="t('workspaceRuntime.fields.architecture')" :items="architectures" multiple chips />
        <v-text-field v-model.number="form.cpu_cores" hide-details="auto" label="CPU（核）" type="number" min="1" step="0.1" /><v-text-field v-model.number="form.memory_gib" hide-details="auto" :label="t('workspaceRuntime.fields.memoryGiB')" type="number" min="1" /><v-text-field v-model.number="form.disk_gib" hide-details="auto" :label="t('workspaceRuntime.fields.diskGiB')" type="number" min="1" />
        <v-text-field v-model.number="form.max_running" hide-details="auto" :label="t('workspaceRuntime.fields.maxRunning')" type="number" min="1" /><v-text-field v-model.number="form.max_starting" hide-details="auto" :label="t('workspaceRuntime.fields.maxStarting')" type="number" min="1" />
        <v-select v-model="form.allowed_image_digests" required hide-details="auto" :label="t('workspaceRuntime.fields.imageDigests')" :items="imageOptions" item-title="title" item-value="value" multiple chips closable-chips class="runtime-form-grid__wide" no-data-text="暂无已就绪镜像，请先在容器镜像管理中发布镜像" />
        <div class="runtime-form-grid__wide"><div class="text-body-2 mb-2">主机匹配标签</div><div v-for="(item, index) in selectorRows" :key="index" class="d-flex ga-2 mb-2"><v-text-field v-model="item.key" label="名称" density="compact" /><v-text-field v-model="item.value" label="值" density="compact" /><v-btn icon="mdi-close" variant="text" :aria-label="`删除标签 ${index + 1}`" @click="selectorRows.splice(index, 1)" /></div><v-btn size="small" variant="text" prepend-icon="mdi-plus" @click="selectorRows.push({ key: '', value: '' })">添加匹配标签</v-btn></div>
        <v-alert v-if="Object.keys(form.network_policy).length" type="info" density="compact" variant="tonal" class="runtime-form-grid__wide">此资源池已配置网络策略，保存资源池时将原样保留。</v-alert>
        <v-switch v-model="form.enabled" :label="t('workspaceRuntime.fields.enabled')" color="primary" /><v-switch v-model="form.pre_pull_images" :label="t('workspaceRuntime.fields.prePull')" color="primary" /><v-switch v-model="form.allow_fallback" :label="t('workspaceRuntime.fields.allowFallback')" color="primary" />
        <v-select v-if="form.allow_fallback" v-model="form.fallback_pool_id" :label="t('workspaceRuntime.fields.fallbackPool')" :items="pools.filter(item => item.id !== pool?.id)" item-title="name" item-value="id" />
      </div>
    </v-card-text><v-card-actions><v-spacer /><v-btn variant="text" @click="emit('update:modelValue', false)">{{ t('common.actions.cancel') }}</v-btn><v-btn color="primary" :loading="submitting" @click="submit">{{ t('common.actions.save') }}</v-btn></v-card-actions></v-card>
  </v-dialog>
</template>

<style scoped>
.runtime-form-grid { display: grid; gap: 12px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.runtime-form-grid__wide { grid-column: 1 / -1; }
@media (max-width: 700px) { .runtime-form-grid { grid-template-columns: minmax(0, 1fr); } .runtime-form-grid__wide { grid-column: auto; } }
</style>

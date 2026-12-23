<script setup lang="ts">
import { computed, reactive, ref, shallowRef, watch } from 'vue'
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
const options = (group: string, values: readonly string[]) => computed(() => values.map(value => ({ title: t(`workspaceRuntime.options.${group}.${value}`), value })))
const securityModes = options('security', ['hostile_multi_tenant', 'trusted_single_tenant'])
const storageModes = options('storage', ['node_local', 'shared'])
const targetKinds = options('target', ['panel_local', 'dedicated_hosts', 'node_group', 'fixed_node'])
const architectures = options('architecture', ['x86_64', 'arm64', 'loongarch64'])
const selectorRows = ref<SelectorRow[]>([])
const imageSearch = ref('')
const copyStatus = ref('')
const shortDigest = (digest: string) => digest.length > 27 ? `${digest.slice(0, 19)}…${digest.slice(-6)}` : digest
const shortImageName = (label: string) => label.slice(label.lastIndexOf('/') + 1)
const imageOptions = computed(() => {
  const known = new Map(props.readyImages.map(item => [item.digest, item.label.replace(/\(多架构\)$/, `(${t('workspaceRuntime.messages.multiArchitecture')})`)]))
  form.allowed_image_digests.forEach((digest) => {
    if (!known.has(digest)) known.set(digest, t('workspaceRuntime.messages.historicalImage'))
  })
  return Array.from(known, ([value, title]) => ({ value, title, name: shortImageName(title), short: shortDigest(value) }))
})
const selectedImages = computed(() => form.allowed_image_digests.map(digest => imageOptions.value.find(image => image.value === digest)!))
const imageFilter = (_value: string, query: string, item?: { raw?: { title?: string; value?: string } }) => {
  const search = query.toLowerCase()
  return `${item?.raw?.title ?? _value} ${item?.raw?.value ?? ''}`.toLowerCase().includes(search)
}
function removeImage(digest: string) {
  form.allowed_image_digests = form.allowed_image_digests.filter(value => value !== digest)
}
async function copyDigest(digest: string) {
  try {
    await navigator.clipboard.writeText(digest)
    copyStatus.value = t('workspaceRuntime.messages.digestCopied')
  } catch {
    copyStatus.value = t('workspaceRuntime.messages.digestCopyFailed')
  }
}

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
  imageSearch.value = ''
  copyStatus.value = ''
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
  <v-dialog :model-value="modelValue" class="runtime-pool-dialog" aria-labelledby="runtime-pool-dialog-title" width="calc(100vw - 32px)" max-width="1080" scrollable @update:model-value="emit('update:modelValue', $event)">
    <v-card class="runtime-pool-card" rounded="lg">
      <v-card-title class="runtime-pool-title">
        <v-icon icon="mdi-server-network-outline" color="primary" size="22" />
        <h2 id="runtime-pool-dialog-title">{{ pool ? t('workspaceRuntime.actions.editPool') : t('workspaceRuntime.actions.addPool') }}</h2>
        <v-spacer />
        <v-btn icon="mdi-close" size="small" variant="text" :aria-label="t('common.actions.close')" @click="emit('update:modelValue', false)" />
      </v-card-title>
      <v-card-text class="runtime-pool-body">
        <div class="runtime-pool-columns">
          <div class="runtime-pool-column">
            <section class="runtime-pool-section">
              <h3>{{ t('workspaceRuntime.sections.basic') }}</h3>
              <div class="runtime-pool-field-grid">
                <v-text-field v-model="form.name" required hide-details="auto" :label="t('workspaceRuntime.fields.name')" maxlength="100" />
                <v-text-field v-model.number="form.priority" hide-details="auto" :label="t('workspaceRuntime.fields.priority')" type="number" />
              </div>
            </section>
            <section class="runtime-pool-section">
              <h3>{{ t('workspaceRuntime.sections.placement') }}</h3>
              <div class="runtime-pool-field-grid">
                <v-select v-model="form.target_kind" hide-details="auto" :label="t('workspaceRuntime.fields.target')" :items="targetKinds" class="runtime-pool-wide" />
                <v-select v-if="form.target_kind === 'node_group'" v-model="form.node_group_id" required hide-details="auto" :label="t('workspaceRuntime.fields.nodeGroup')" :items="targets.node_groups" item-title="name" item-value="id" class="runtime-pool-wide" />
                <v-select v-if="form.target_kind === 'fixed_node'" v-model="form.fixed_node_id" required hide-details="auto" :label="t('workspaceRuntime.fields.node')" :items="targets.nodes" item-title="name" item-value="id" class="runtime-pool-wide" />
                <v-select v-if="form.target_kind === 'dedicated_hosts'" v-model="form.dedicated_host_ids" hide-details="auto" :label="t('workspaceRuntime.fields.hosts')" :items="hosts.filter(item => item.host_kind === 'dedicated')" item-title="display_name" item-value="id" multiple chips class="runtime-pool-wide" />
                <v-select v-model="form.security_mode" hide-details="auto" :label="t('workspaceRuntime.fields.security')" :items="securityModes" />
                <v-select v-model="form.storage_mode" hide-details="auto" :label="t('workspaceRuntime.fields.storage')" :items="storageModes" />
                <v-select v-model="form.architectures" hide-details="auto" :label="t('workspaceRuntime.fields.architecture')" :items="architectures" multiple chips class="runtime-pool-wide" />
              </div>
            </section>
            <section class="runtime-pool-section">
              <h3>{{ t('workspaceRuntime.sections.resources') }}</h3>
              <div class="runtime-pool-field-grid runtime-pool-capacity-grid">
                <v-text-field v-model.number="form.cpu_cores" hide-details="auto" :label="t('workspaceRuntime.fields.cpuCores')" type="number" min="1" step="0.1" />
                <v-text-field v-model.number="form.memory_gib" hide-details="auto" :label="t('workspaceRuntime.fields.memoryGiB')" type="number" min="1" />
                <v-text-field v-model.number="form.disk_gib" hide-details="auto" :label="t('workspaceRuntime.fields.diskGiB')" type="number" min="1" />
                <v-text-field v-model.number="form.max_running" hide-details="auto" :label="t('workspaceRuntime.fields.maxRunning')" type="number" min="1" />
                <v-text-field v-model.number="form.max_starting" hide-details="auto" :label="t('workspaceRuntime.fields.maxStarting')" type="number" min="1" />
              </div>
            </section>
          </div>
          <div class="runtime-pool-column">
            <section class="runtime-pool-section">
              <div class="runtime-pool-section-heading">
                <h3>{{ t('workspaceRuntime.sections.images') }}</h3>
                <span class="runtime-pool-count">{{ t('workspaceRuntime.messages.imageCount', { count: selectedImages.length }) }}</span>
              </div>
              <p class="runtime-pool-hint">{{ t('workspaceRuntime.messages.imagesHint') }}</p>
              <v-autocomplete v-model="form.allowed_image_digests" v-model:search="imageSearch" required hide-details="auto" :label="t('workspaceRuntime.fields.imageDigests')" :items="imageOptions" :custom-filter="imageFilter" item-title="title" item-value="value" multiple hide-selected class="runtime-pool-image-picker" :no-data-text="t('workspaceRuntime.messages.noReadyImages')">
                <template #selection="{ index }"><span v-if="index === 0" class="runtime-pool-selection">{{ t('workspaceRuntime.messages.imageCount', { count: selectedImages.length }) }}</span></template>
                <template #item="{ props: itemProps, item }"><v-list-item v-bind="itemProps" :title="item.raw.name" :subtitle="item.raw.short" /></template>
              </v-autocomplete>
              <div v-if="selectedImages.length" class="runtime-pool-image-list" tabindex="0" :aria-label="t('workspaceRuntime.sections.images')">
                <div v-for="item in selectedImages" :key="item.value" class="runtime-pool-image-row">
                  <v-icon icon="mdi-cube-outline" size="18" class="text-medium-emphasis" />
                  <div class="runtime-pool-image-info">
                    <div class="runtime-pool-image-name" :title="item.title">{{ item.name }}</div>
                    <code class="runtime-pool-image-digest" :title="item.value">{{ item.short }}</code>
                  </div>
                  <v-btn icon="mdi-content-copy" size="x-small" variant="text" :title="t('workspaceRuntime.actions.copyDigest')" :aria-label="t('workspaceRuntime.actions.copyDigest')" @click="copyDigest(item.value)" />
                  <v-btn icon="mdi-close" size="x-small" variant="text" :title="t('workspaceRuntime.actions.removeImage', { digest: item.short })" :aria-label="t('workspaceRuntime.actions.removeImage', { digest: item.short })" @click="removeImage(item.value)" />
                </div>
              </div>
              <div v-if="copyStatus" class="runtime-pool-hint mt-2" role="status" aria-live="polite">{{ copyStatus }}</div>
            </section>
            <section class="runtime-pool-section">
              <h3>{{ t('workspaceRuntime.sections.labels') }}</h3>
              <p class="runtime-pool-hint">{{ t('workspaceRuntime.messages.labelsHint') }}</p>
              <div v-for="(item, index) in selectorRows" :key="index" class="runtime-pool-label-row">
                <v-text-field v-model="item.key" :label="t('workspaceRuntime.fields.labelName')" density="compact" hide-details="auto" />
                <v-text-field v-model="item.value" :label="t('workspaceRuntime.fields.labelValue')" density="compact" hide-details="auto" />
                <v-btn icon="mdi-close" size="small" variant="text" :aria-label="t('workspaceRuntime.actions.removeLabel', { index: index + 1 })" @click="selectorRows.splice(index, 1)" />
              </div>
              <v-btn size="small" variant="text" color="primary" prepend-icon="mdi-plus" @click="selectorRows.push({ key: '', value: '' })">{{ t('workspaceRuntime.actions.addLabel') }}</v-btn>
            </section>
            <section class="runtime-pool-section">
              <h3>{{ t('workspaceRuntime.sections.scheduling') }}</h3>
              <div class="runtime-pool-toggle">
                <div><div class="runtime-pool-toggle-label">{{ t('workspaceRuntime.fields.enabled') }}</div><p class="runtime-pool-hint">{{ t('workspaceRuntime.messages.enabledHint') }}</p></div>
                <v-switch v-model="form.enabled" :aria-label="t('workspaceRuntime.fields.enabled')" hide-details density="compact" color="primary" />
              </div>
              <div class="runtime-pool-toggle">
                <div><div class="runtime-pool-toggle-label">{{ t('workspaceRuntime.fields.prePull') }}</div><p class="runtime-pool-hint">{{ t('workspaceRuntime.messages.prePullHint') }}</p></div>
                <v-switch v-model="form.pre_pull_images" :aria-label="t('workspaceRuntime.fields.prePull')" hide-details density="compact" color="primary" />
              </div>
              <div class="runtime-pool-toggle">
                <div><div class="runtime-pool-toggle-label">{{ t('workspaceRuntime.fields.allowFallback') }}</div><p class="runtime-pool-hint">{{ t('workspaceRuntime.messages.fallbackHint') }}</p></div>
                <v-switch v-model="form.allow_fallback" :aria-label="t('workspaceRuntime.fields.allowFallback')" hide-details density="compact" color="primary" />
              </div>
              <v-select v-if="form.allow_fallback" v-model="form.fallback_pool_id" :label="t('workspaceRuntime.fields.fallbackPool')" :items="pools.filter(item => item.id !== pool?.id)" item-title="name" item-value="id" hide-details="auto" :no-data-text="t('workspaceRuntime.messages.fallbackUnavailable')" class="mt-2" />
              <v-alert v-if="Object.keys(form.network_policy).length" type="info" density="compact" variant="tonal" class="mt-3">{{ t('workspaceRuntime.messages.preserveNetworkPolicy') }}</v-alert>
            </section>
          </div>
        </div>
      </v-card-text>
      <v-card-actions class="runtime-pool-footer">
        <v-alert v-if="error" type="error" density="compact" variant="tonal" class="runtime-pool-error">{{ error }}</v-alert>
        <v-spacer /><v-btn variant="text" @click="emit('update:modelValue', false)">{{ t('common.actions.cancel') }}</v-btn><v-btn color="primary" variant="flat" :loading="submitting" @click="submit">{{ t('common.actions.save') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.runtime-pool-card { min-width: 0; }
.runtime-pool-title { display: flex; align-items: center; gap: 10px; padding: 14px 22px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .12); }
.runtime-pool-title h2 { font-size: 1.125rem; font-weight: 600; line-height: 1.5; }
.runtime-pool-body { padding: 20px 22px; overflow-y: auto; }
.runtime-pool-columns { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: start; }
.runtime-pool-column { display: grid; min-width: 0; gap: 14px; }
.runtime-pool-section { min-width: 0; border: 1px solid rgba(var(--v-theme-on-surface), .12); border-radius: 10px; padding: 15px; }
.runtime-pool-section h3 { font-size: .9375rem; font-weight: 600; line-height: 1.4; margin: 0 0 12px; }
.runtime-pool-section-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px; }
.runtime-pool-section-heading h3 { margin-bottom: 0; }
.runtime-pool-count { color: rgb(var(--v-theme-primary)); font-size: .75rem; font-weight: 600; }
.runtime-pool-hint { color: rgba(var(--v-theme-on-surface), .67); font-size: .8rem; line-height: 1.5; margin: 0 0 10px; }
.runtime-pool-field-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.runtime-pool-wide { grid-column: 1 / -1; }
.runtime-pool-capacity-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.runtime-pool-image-picker { margin-top: 8px; }
.runtime-pool-selection { font-size: .875rem; }
.runtime-pool-image-list { max-height: 188px; overflow: auto; margin-top: 10px; border: 1px solid rgba(var(--v-theme-on-surface), .12); border-radius: 8px; }
.runtime-pool-image-row { display: flex; align-items: center; gap: 7px; min-width: 0; padding: 7px 9px; }
.runtime-pool-image-row + .runtime-pool-image-row { border-top: 1px solid rgba(var(--v-theme-on-surface), .09); }
.runtime-pool-image-info { flex: 1; min-width: 0; }
.runtime-pool-image-name { font-size: .8125rem; font-weight: 500; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.runtime-pool-image-digest { display: block; overflow: hidden; color: rgba(var(--v-theme-on-surface), .67); white-space: nowrap; text-overflow: ellipsis; font-size: .6875rem; }
.runtime-pool-label-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto; align-items: center; gap: 8px; margin-bottom: 8px; }
.runtime-pool-toggle { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 8px 0; }
.runtime-pool-toggle + .runtime-pool-toggle { border-top: 1px solid rgba(var(--v-theme-on-surface), .09); }
.runtime-pool-toggle-label { font-size: .875rem; font-weight: 500; margin-bottom: 3px; }
.runtime-pool-toggle .runtime-pool-hint { margin: 0; }
.runtime-pool-footer { padding: 12px 22px; border-top: 1px solid rgba(var(--v-theme-on-surface), .12); flex-wrap: wrap; }
.runtime-pool-error { flex-basis: 100%; }
@media (max-width: 760px) {
  .runtime-pool-title, .runtime-pool-footer { padding-inline: 14px; }
  .runtime-pool-body { padding: 14px; }
  .runtime-pool-columns { grid-template-columns: minmax(0, 1fr); }
  .runtime-pool-section { padding: 12px; }
}
@media (max-width: 420px) {
  .runtime-pool-field-grid { grid-template-columns: minmax(0, 1fr); }
  .runtime-pool-capacity-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>

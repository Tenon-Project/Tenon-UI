<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'
import { hasPermission } from '@/shared/session/user'
import { unwrapApiResponse } from '@/shared/api/response'
import * as api from '@/shared/api/logStorage'

const { t } = useI18n()
const busy = ref(false)
const error = ref('')
const config = ref<api.LogStorageConfig>()
const health = ref<api.LogStorageHealth>()
const job = ref<api.LogMigrationJob>()
const drivers = computed(() => [
  { title: t('businessLogs.primary'), value: 'django' },
  { title: 'ClickHouse', value: 'clickhouse' },
  { title: 'VictoriaLogs', value: 'victorialogs' },
])
const driver = ref('django')
const endpoint = ref('')
const database = ref('')
const tenant = ref('')
const credential = ref('')
const code = ref('')
const source = ref('django')
const sourceRef = ref('')
const canManage = computed(() => hasPermission('setting.log_storage.manage') && hasPermission('setting.log_storage.probe'))
const canMigrate = computed(() => hasPermission('setting.log_storage.migrate'))
const external = computed(() => ['clickhouse','victorialogs'].includes(source.value))
const candidate = ref<{profile_id:string; profile_revision:string; probe_id:string}>()
const verified = ref(false)
const id = () => crypto.randomUUID()
async function run(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await fn() }
  catch (err) {
    const key = (err as { response?: { data?: { messageKey?: string } } })?.response?.data?.messageKey
    error.value = key?.startsWith('businessLogs.') ? key : 'businessLogs.failure'
  }
  finally { busy.value = false; code.value = '' }
}
async function loadJob(jobId: string) {
  job.value = unwrapApiResponse<api.LogMigrationJob>(await api.getLogMigration(jobId))
}
async function refresh() {
  config.value = unwrapApiResponse<api.LogStorageConfig>(await api.getLogStorageConfig())
  health.value = unwrapApiResponse<api.LogStorageHealth>(await api.getLogStorageHealth())
  const jobId = config.value?.active_migration_id || job.value?.id
  if (jobId && canMigrate.value) await loadJob(jobId)
  if (candidate.value) {
    const result = unwrapApiResponse<{state:string; read:boolean; write:boolean}>(await api.getLogProbe(candidate.value.probe_id))
    verified.value = !!(result?.read && result.write && result.state === 'completed')
    if (!verified.value && result?.state !== 'queued') error.value = 'businessLogs.connection'
  }
}
async function probe() {
  candidate.value = undefined
  verified.value = false
  const profile = unwrapApiResponse<api.LogStorageConfig>(await api.createLogProfile({
    driver:driver.value, expected_revision:'0', code:code.value,
    endpoint:driver.value === 'django' ? null : endpoint.value,
    database_name:driver.value === 'clickhouse' ? database.value : null,
    tenant_ref:driver.value === 'victorialogs' ? tenant.value : null,
    credential_ref:driver.value === 'django' ? null : credential.value,
  }, id()))
  if (!profile) { error.value = 'businessLogs.saveError'; return }
  const check = unwrapApiResponse<{probe_id:string}>(await api.submitLogProbe(profile.profile_id, profile.profile_revision, id()))
  if (!check) { error.value = 'businessLogs.probeError'; return }
  candidate.value = { profile_id:profile.profile_id, profile_revision:profile.profile_revision, probe_id:check.probe_id }
}
async function activate() {
  if (!candidate.value || !verified.value || !config.value) return
  await api.switchLogBackend({...candidate.value, expected_epoch:config.value.epoch, code:code.value}, id())
  candidate.value = undefined
  verified.value = false
  await refresh()
}
async function migrate(dry:boolean) {
  const result = unwrapApiResponse<{id:string}>(await api.createLogMigration({
    source_ref: external.value ? sourceRef.value : source.value, source_kind: source.value,
    expected_epoch:config.value?.epoch, dry_run:dry, code:code.value,
  }, id()))
  if (result) await loadJob(result.id)
  await refresh()
}
async function transition(action:'pause'|'resume'|'retry'|'cancel') {
  if (!job.value) return
  await api.transitionLogMigration(job.value.id,action,job.value.version,id(),code.value)
  await refresh()
}
onMounted(() => { void run(refresh) })
onBeforeUnmount(() => { code.value = '' })
defineExpose({ canLeaveSection: async () => !busy.value })
</script>
<template>
  <div class="log-storage-settings" :aria-busy="busy">
    <v-progress-linear v-if="busy" indeterminate color="primary" class="mb-4" />
    <div>
        <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t(error) }}</v-alert>
        <template v-if="config">
          <p>{{ t('businessLogs.summary', { driver: drivers.find(d => d.value === config?.driver)?.title, count: health?.pending_count }) }}</p>
          <p class="text-caption mb-3">{{ t('businessLogs.profile') }} {{ config.profile_id }}</p>
          <v-text-field v-if="canManage || canMigrate" v-model="code" :label="t('businessLogs.otp')" autocomplete="one-time-code" density="compact" />
          <fieldset v-if="canManage" class="border-0" :disabled="busy" @input="candidate = undefined; verified = false">
            <v-select v-model="driver" :items="drivers" :label="t('businessLogs.target')" @update:model-value="candidate = undefined; verified = false" />
            <template v-if="driver !== 'django'">
              <v-text-field v-model.trim="endpoint" :label="t('businessLogs.endpoint')" />
              <v-text-field v-if="driver === 'clickhouse'" v-model.trim="database" :label="t('businessLogs.database')" />
              <v-text-field v-else v-model.trim="tenant" :label="t('businessLogs.tenant')" />
              <v-text-field v-model.trim="credential" :label="t('businessLogs.credential')" placeholder="secret:log-writer" />
            </template>
            <v-btn variant="tonal" @click="run(probe)">{{ t('businessLogs.probe') }}</v-btn>
            <v-btn class="ml-2" color="primary" :disabled="!candidate || !verified || !!config.active_migration_id || busy" @click="run(activate)">{{ t('businessLogs.activate') }}</v-btn>
            <p v-if="candidate" class="mt-2">{{ verified ? t('businessLogs.passed') : t('businessLogs.pending') }}</p>
          </fieldset>
          <template v-if="canMigrate">
            <v-divider class="my-4" />
            <h3 class="mb-3">{{ t('businessLogs.history') }}</h3>
            <v-select v-model="source" :label="t('businessLogs.source')" :items="[...drivers,{title:t('businessLogs.audit'),value:'legacy_audit'},{title:t('businessLogs.output'),value:'legacy_output'}]" />
            <v-text-field v-if="external" v-model.trim="sourceRef" :label="t('businessLogs.sourceId')" />
            <v-btn :disabled="busy || !!config.active_migration_id" @click="run(() => migrate(true))">{{ t('businessLogs.preview') }}</v-btn>
            <v-btn class="ml-2" :disabled="busy || !!config.active_migration_id" @click="run(() => migrate(false))">{{ t('businessLogs.copy') }}</v-btn>
            <div v-if="job" class="mt-3">
              <p>{{ t('businessLogs.progress', { action: t(job.dry_run ? 'businessLogs.preview' : 'businessLogs.migration'), state: t(`businessLogs.${job.state}`), copied: job.copied, failed: job.failed }) }}</p>
              <v-btn v-if="['running','queued'].includes(job.state)" @click="run(() => transition('pause'))">{{ t('businessLogs.pause') }}</v-btn>
              <v-btn v-if="job.state === 'paused'" @click="run(() => transition('resume'))">{{ t('businessLogs.resume') }}</v-btn>
              <v-btn v-if="job.state === 'failed'" @click="run(() => transition('retry'))">{{ t('businessLogs.retry') }}</v-btn>
              <v-btn v-if="['queued','running','paused','failed'].includes(job.state)" @click="run(() => transition('cancel'))">{{ t('businessLogs.cancel') }}</v-btn>
            </div>
          </template>
        </template>
    </div>
    <div class="d-flex justify-end mt-4">
      <v-btn :disabled="busy" variant="text" @click="run(refresh)">{{ t('businessLogs.refresh') }}</v-btn>
    </div>
  </div>
</template>
<style scoped>
.log-storage-settings { min-width: 0; }
.log-storage-settings fieldset { min-inline-size: 0; }
.log-storage-settings :deep(.v-btn) { margin-block: 4px; max-inline-size: 100%; }
</style>

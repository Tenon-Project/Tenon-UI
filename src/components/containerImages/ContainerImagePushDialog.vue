<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import { buildRegistryLoginCommand } from '@/shared/container-images/credentialCommands'
import type { PushSession } from '@/shared/container-images/types'

defineOptions({ name: 'ContainerImagePushDialog' })

const props = defineProps<{
  modelValue: boolean
  pushSession?: PushSession | null
  sessionLoading?: boolean
  revokingSessionId?: string | number
  errorMessage?: string
}>()
const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'issue-session'): void
  (event: 'copy-command', value: string): void
  (event: 'revoke-session', value: PushSession): void
}>()

const { t } = useI18n()
const headingId = useId()
const dialogValue = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})
const sessionActive = computed(() => props.pushSession?.status === 'active')
const loginPreview = computed(() => {
  const session = props.pushSession
  return session?.registry_host && session.username
    ? `docker login ${session.registry_host} -u ${session.username} --password-stdin` : ''
})
const pushPreview = computed(() => {
  const session = props.pushSession
  if (!session?.registry_host) return ''
  const ref = session.repository
    ? `${session.repository}:${session.tag || '<tag>'}`
    : '<repository>:<tag>'
  return `docker push ${session.registry_host}/${ref}`
})
const published = computed(() => Object.entries(props.pushSession?.published_pushes || {}))
const login = computed(() => sessionActive.value && props.pushSession ? buildRegistryLoginCommand(props.pushSession) : '')
</script>

<template>
  <v-dialog v-model="dialogValue" max-width="640" :aria-labelledby="headingId" scrollable>
    <v-card class="push-dialog" rounded="lg" data-test="container-image-push-dialog">
      <header class="push-dialog__header">
        <v-icon color="primary" icon="mdi-cloud-upload-outline" />
        <h2 :id="headingId">{{ t('containerImages.dialogs.push') }}</h2>
        <v-btn icon="mdi-close" variant="text" size="small" :aria-label="t('common.actions.close')" @click="dialogValue = false" />
      </header>
      <v-card-text class="push-dialog__body">
        <v-alert v-if="errorMessage" type="error" variant="tonal" density="compact">{{ errorMessage }}</v-alert>
        <div v-if="sessionLoading" class="push-dialog__loading" role="status" aria-live="polite">
          <v-progress-circular indeterminate color="primary" size="24" />
          {{ t('containerImages.autoPush.issuing') }}
        </div>
        <template v-else-if="pushSession">
          <div class="push-dialog__status" role="status" aria-live="polite">
            <v-icon :color="published.length ? 'success' : sessionActive ? 'primary' : 'warning'" :icon="published.length ? 'mdi-check-circle-outline' : 'mdi-clock-outline'" />
            <div>
              <strong>{{ published.length ? t('containerImages.autoPush.synced') : sessionActive ? t('containerImages.autoPush.waiting') : t('containerImages.autoPush.inactive') }}</strong>
              <small v-if="pushSession.expires_at">{{ t('containerImages.fields.expiresAt') }}: {{ displayBrowserDateTime(pushSession.expires_at) }}</small>
            </div>
          </div>
          <template v-if="sessionActive">
            <div class="push-dialog__command">
              <code>{{ loginPreview }}</code>
              <v-btn :disabled="!login" variant="tonal" color="primary" size="small" prepend-icon="mdi-content-copy"
                data-test="container-image-push-copy" @click="login && emit('copy-command', login)">
                {{ t('containerImages.actions.copyCommand') }}
              </v-btn>
            </div>
            <div class="push-dialog__command"><code>{{ pushPreview }}</code></div>
            <p v-if="!pushSession.repository" class="push-dialog__scope">{{ t('containerImages.autoPush.scope') }}</p>
          </template>
          <div v-if="published.length" class="push-dialog__published" data-test="container-image-push-published">
            <div v-for="[tag, image] in published" :key="tag">
              <strong>{{ pushSession.repository }}:{{ tag }}</strong>
              <code>{{ image.digest }}</code>
            </div>
          </div>
        </template>
      </v-card-text>
      <v-card-actions class="push-dialog__actions">
        <v-btn v-if="sessionActive && pushSession" color="error" variant="text" size="small" :loading="revokingSessionId === pushSession.id"
          @click="emit('revoke-session', pushSession)">{{ t('containerImages.actions.revokeSession') }}</v-btn>
        <v-spacer />
        <v-btn v-if="!sessionLoading && !sessionActive" variant="tonal" color="primary" data-test="container-image-push-issue-session"
          @click="emit('issue-session')">{{ t('containerImages.actions.issuePushCredentials') }}</v-btn>
        <v-btn variant="text" autofocus @click="dialogValue = false">{{ t('common.actions.close') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.push-dialog__header { display:flex;align-items:center;gap:10px;padding:12px 18px;border-bottom:1px solid rgba(var(--v-border-color),var(--v-border-opacity)); }
.push-dialog__header h2 { flex:1;margin:0;font-size:1rem;font-weight:650; }
.push-dialog__body { display:grid;gap:12px;min-width:0; }
.push-dialog__status,.push-dialog__loading { display:flex;align-items:center;gap:10px; }
.push-dialog__status strong,.push-dialog__status small { display:block; }
.push-dialog__status small,.push-dialog__scope { color:rgba(var(--v-theme-on-surface),.66);font-size:.8rem; }
.push-dialog__command { display:flex;align-items:center;flex-wrap:wrap;gap:8px;background:rgba(var(--v-theme-on-surface),.045);border-radius:6px;padding:10px; }
.push-dialog__command code { flex:1 1 230px;min-width:0;overflow-wrap:anywhere;font-size:.82rem;line-height:1.6; }
.push-dialog__published { display:grid;gap:6px; }
.push-dialog__published > div { padding:8px 10px;background:rgba(var(--v-theme-success),.08);border-radius:6px; }
.push-dialog__published strong,.push-dialog__published code { display:block;overflow-wrap:anywhere; }
.push-dialog__published code { font-size:.75rem; }
.push-dialog__actions { border-top:1px solid rgba(var(--v-border-color),var(--v-border-opacity)); }
</style>

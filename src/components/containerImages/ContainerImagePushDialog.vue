<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import { buildRegistryLoginCommand } from '@/shared/container-images/credentialCommands'

defineOptions({
  name: 'ContainerImagePushDialog',
})

export interface ContainerImagePushForm {
  repository: string
  tag: string
  architecture: string
  expires: number
  digest: string
  media_type: string
  description: string
}

export interface ContainerImagePushSelectItem {
  title: string
  value: string
}

export interface ContainerImagePushRegistryInfo {
  registry_url?: string
  registry_host?: string
  auth_configured?: boolean
  commandKeys?: string[]
  commands?: string[]
  noteKey?: string
}

export interface ContainerImagePushSession {
  id?: string | number
  repository?: string
  tag?: string
  architecture?: string
  status?: string
  username?: string
  password?: string
  expires_at?: string
  created_at?: string
  last_used_at?: string
  registry_url?: string
  registry_host?: string
  commandKeys?: string[]
  commands?: string[]
}

type PushFormField = keyof ContainerImagePushForm
type VuetifyFormRef = {
  validate: () => Promise<{ valid: boolean }>
  resetValidation: () => void
}

const props = withDefaults(defineProps<{
  modelValue: boolean
  form: ContainerImagePushForm
  architectureItems: ContainerImagePushSelectItem[]
  registryInfo?: ContainerImagePushRegistryInfo | null
  pushSession?: ContainerImagePushSession | null
  pushSessions?: ContainerImagePushSession[]
  credentialsConfigured?: boolean
  sessionLoading?: boolean
  sessionsLoading?: boolean
  revokingSessionId?: string | number
  syncLoading?: boolean
  readonly?: boolean
  errorMessage?: string
}>(), {
  registryInfo: null,
  pushSession: null,
  pushSessions: () => [],
  credentialsConfigured: true,
  sessionLoading: false,
  sessionsLoading: false,
  revokingSessionId: '',
  syncLoading: false,
  readonly: false,
  errorMessage: '',
})

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'update:form', value: ContainerImagePushForm): void
  (event: 'issue-session'): void
  (event: 'copy-command', value: string): void
  (event: 'sync'): void
  (event: 'refresh-sessions'): void
  (event: 'revoke-session', value: ContainerImagePushSession): void
}>()

const { t } = useI18n()
const formRef = ref<VuetifyFormRef | null>(null)

const dialogValue = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const requiredRules = computed(() => [
  (value: unknown) => Boolean(String(value ?? '').trim()) || t('common.validation.required'),
])

const expiresRules = computed(() => [
  (value: unknown) => value !== null && value !== undefined && String(value) !== '' || t('common.validation.required'),
  (value: unknown) => Number(value) >= 0 || t('containerImages.validation.expiresNonNegative'),
])

const commandSource = computed<ContainerImagePushRegistryInfo | ContainerImagePushSession>(
  () => props.pushSession || props.registryInfo || {},
)

const registryAddress = computed(() => {
  return props.registryInfo?.registry_url || props.pushSession?.registry_url || '-'
})

const commandLines = computed(() => {
  const source = commandSource.value
  const keyedLines = (source.commandKeys || []).map((key: string) => t(key))
  const lines = [...keyedLines, ...(source.commands || [])]
  if (lines.length) return lines

  const host = props.pushSession?.registry_host || props.registryInfo?.registry_host || ''
  const imageRef = [props.form.repository, props.form.tag].filter(Boolean).join(':')
  if (!imageRef) return [t('containerImages.registry.issuePushSessionFirst')]
  return [`docker push ${host ? `${host}/` : ''}${imageRef}`]
})

const copyableCommands = computed(() => {
  const session = props.pushSession
  if (!session || session.status === 'revoked' || session.status === 'expired') return ''
  const login = buildRegistryLoginCommand(session)
  if (!login) return ''
  // 屏幕上的 commandLines 永远不包含明文密码，只有用户主动复制才生成登录命令。
  return [login, ...commandLines.value.filter(line => !/^docker login\b/.test(line))].join('\n')
})

const canSubmit = computed(() => {
  return Boolean(
    props.form.repository.trim()
    && props.form.tag.trim()
    && props.form.architecture
    && props.form.expires !== null
    && props.form.expires !== undefined
    && Number(props.form.expires) >= 0,
  )
})

function updateField(field: PushFormField, value: unknown) {
  emit('update:form', {
    ...props.form,
    [field]: field === 'expires' ? Number(value ?? 0) : String(value ?? ''),
  })
}

async function validateForm() {
  const result = await formRef.value?.validate()
  return canSubmit.value && result?.valid !== false
}

async function issueSession() {
  if (props.readonly || props.sessionLoading || !(await validateForm())) return
  emit('issue-session')
}

async function syncMetadata() {
  if (props.readonly || props.syncLoading || !(await validateForm())) return
  emit('sync')
}

function copyCommand() {
  if (!copyableCommands.value) return
  emit('copy-command', copyableCommands.value)
}

watch(() => props.modelValue, async (visible) => {
  if (!visible) return
  await nextTick()
  formRef.value?.resetValidation()
})
</script>

<template>
  <v-dialog
    v-model="dialogValue"
    max-width="980"
    scrollable
  >
    <v-card
      class="container-image-push-dialog"
      rounded="lg"
      data-test="container-image-push-dialog"
    >
      <header class="container-image-push-dialog__header">
        <span class="container-image-push-dialog__icon" aria-hidden="true">
          <v-icon icon="mdi-cloud-upload-outline" size="18" />
        </span>
        <h2>{{ t('containerImages.dialogs.push') }}</h2>
        <v-btn
          icon="mdi-close"
          variant="text"
          size="small"
          rounded="lg"
          :disabled="sessionLoading || syncLoading"
          :aria-label="t('common.actions.close')"
          data-test="container-image-push-header-close"
          @click="dialogValue = false"
        />
      </header>

      <v-card-text class="container-image-push-dialog__content">
        <v-alert
          v-if="!credentialsConfigured"
          type="warning"
          variant="tonal"
          density="comfortable"
          data-test="container-image-push-registry-warning"
        >
          {{ t('containerImages.messages.registryConfigMissing') }}
        </v-alert>

        <v-alert
          v-if="errorMessage"
          type="error"
          variant="tonal"
          density="comfortable"
          data-test="container-image-push-error"
        >
          {{ errorMessage }}
        </v-alert>

        <v-form
          ref="formRef"
          class="container-image-push-dialog__form"
          validate-on="submit lazy"
          @submit.prevent="syncMetadata"
        >
          <label class="container-image-push-dialog__field">
            <span>{{ t('containerImages.fields.repository') }} <em>*</em></span>
            <v-text-field
              :model-value="form.repository"
              :aria-label="t('containerImages.fields.repository')"
              :rules="requiredRules"
              :readonly="readonly"
              :disabled="sessionLoading || syncLoading"
              placeholder="library/nginx"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              required
              data-test="container-image-push-repository"
              @update:model-value="updateField('repository', $event)"
            />
            <small>{{ t('containerImages.help.pushRepository') }}</small>
          </label>

          <label class="container-image-push-dialog__field">
            <span>{{ t('containerImages.fields.tag') }} <em>*</em></span>
            <v-text-field
              :model-value="form.tag"
              :aria-label="t('containerImages.fields.tag')"
              :rules="requiredRules"
              :readonly="readonly"
              :disabled="sessionLoading || syncLoading"
              placeholder="latest"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              required
              data-test="container-image-push-tag"
              @update:model-value="updateField('tag', $event)"
            />
            <small>{{ t('containerImages.help.pushTag') }}</small>
          </label>

          <label class="container-image-push-dialog__field">
            <span>{{ t('containerImages.filters.architecture') }} <em>*</em></span>
            <v-select
              :model-value="form.architecture"
              :items="architectureItems"
              :aria-label="t('containerImages.filters.architecture')"
              :rules="requiredRules"
              :readonly="readonly"
              :disabled="sessionLoading || syncLoading"
              item-title="title"
              item-value="value"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              required
              data-test="container-image-push-architecture"
              @update:model-value="updateField('architecture', $event)"
            />
            <small>{{ t('containerImages.help.pushArchitecture') }}</small>
          </label>

          <label class="container-image-push-dialog__field">
            <span>{{ t('containerImages.fields.expires') }} <em>*</em></span>
            <v-text-field
              :model-value="form.expires"
              :aria-label="t('containerImages.fields.expires')"
              :rules="expiresRules"
              :readonly="readonly"
              :disabled="sessionLoading || syncLoading"
              type="number"
              min="0"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              required
              data-test="container-image-push-expires"
              @update:model-value="updateField('expires', $event)"
            />
            <small>{{ t('containerImages.help.pushExpires') }}</small>
          </label>

          <label class="container-image-push-dialog__field">
            <span>{{ t('containerImages.fields.manifestDigest') }}</span>
            <v-text-field
              :model-value="form.digest"
              :aria-label="t('containerImages.fields.manifestDigest')"
              :readonly="readonly"
              :disabled="sessionLoading || syncLoading"
              placeholder="sha256:..."
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              data-test="container-image-push-digest"
              @update:model-value="updateField('digest', $event)"
            />
            <small>{{ t('containerImages.help.pushDigest') }}</small>
          </label>

          <label class="container-image-push-dialog__field">
            <span>{{ t('containerImages.fields.manifestMediaType') }}</span>
            <v-text-field
              :model-value="form.media_type"
              :aria-label="t('containerImages.fields.manifestMediaType')"
              :readonly="readonly"
              :disabled="sessionLoading || syncLoading"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              data-test="container-image-push-media-type"
              @update:model-value="updateField('media_type', $event)"
            />
            <small>{{ t('containerImages.help.pushMediaType') }}</small>
          </label>

          <label class="container-image-push-dialog__field container-image-push-dialog__field--full">
            <span>{{ t('common.fields.description') }}</span>
            <v-textarea
              :model-value="form.description"
              :aria-label="t('common.fields.description')"
              :readonly="readonly"
              :disabled="sessionLoading || syncLoading"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              rows="3"
              auto-grow
              data-test="container-image-push-description"
              @update:model-value="updateField('description', $event)"
            />
            <small>{{ t('containerImages.help.pushDescription') }}</small>
          </label>
        </v-form>

        <v-divider />

        <section class="container-image-push-dialog__command" aria-labelledby="container-image-push-command-title">
          <h3 id="container-image-push-command-title">{{ t('containerImages.sections.pushCommand') }}</h3>
          <dl>
            <div>
              <dt>{{ t('containerImages.fields.registryAddress') }}</dt>
              <dd>{{ registryAddress }}</dd>
            </div>
            <div v-if="pushSession">
              <dt>{{ t('containerImages.fields.temporaryUser') }}</dt>
              <dd>
                {{ pushSession.username || '-' }}
                <span v-if="pushSession.expires_at">
                  / {{ t('containerImages.fields.expiresAt') }}：{{ displayBrowserDateTime(pushSession.expires_at, pushSession.expires_at) }}
                </span>
              </dd>
            </div>
            <div>
              <dt>{{ t('containerImages.fields.pushCommand') }}</dt>
              <dd class="container-image-push-dialog__command-lines">
                <code v-for="line in commandLines" :key="line">{{ line }}</code>
              </dd>
            </div>
          </dl>

          <div v-if="registryInfo?.noteKey" class="container-image-push-dialog__note">
            {{ t(registryInfo.noteKey) }}
          </div>

          <div class="container-image-push-dialog__command-actions">
            <v-btn
              color="primary"
              variant="outlined"
              prepend-icon="mdi-key-plus"
              :loading="sessionLoading"
              :disabled="readonly || sessionLoading || syncLoading"
              data-test="container-image-push-issue-session"
              @click="issueSession"
            >
              {{ t('containerImages.actions.issuePushCredentials') }}
            </v-btn>
            <v-btn
              color="primary"
              variant="outlined"
              prepend-icon="mdi-content-copy"
              :disabled="sessionLoading || syncLoading || !copyableCommands"
              data-test="container-image-push-copy-command"
              @click="copyCommand"
            >
              {{ t('containerImages.actions.copyCommand') }}
            </v-btn>
          </div>
        </section>

        <section class="container-image-push-dialog__sessions" aria-labelledby="container-image-push-sessions-title">
          <div class="container-image-push-dialog__sessions-head">
            <h3 id="container-image-push-sessions-title">{{ t('containerImages.sections.recentPushSessions') }}</h3>
            <v-btn
              icon="mdi-refresh"
              variant="text"
              size="small"
              :loading="sessionsLoading"
              :disabled="sessionLoading || syncLoading"
              :aria-label="t('common.actions.refresh')"
              data-test="container-image-push-refresh-sessions"
              @click="emit('refresh-sessions')"
            />
          </div>
          <v-table density="compact">
            <thead>
              <tr>
                <th class="text-left">{{ t('containerImages.fields.repository') }}</th>
                <th class="text-left">{{ t('common.fields.status') }}</th>
                <th class="text-left">{{ t('containerImages.fields.temporaryUser') }}</th>
                <th class="text-left">{{ t('containerImages.fields.expiresAt') }}</th>
                <th class="text-left">{{ t('common.fields.actions') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="session in pushSessions" :key="session.id || `${session.repository}:${session.tag}:${session.created_at}`">
                <td class="container-image-push-dialog__session-object">
                  {{ session.repository || '-' }}:{{ session.tag || '-' }}
                  <span>{{ session.architecture || '-' }}</span>
                </td>
                <td>{{ session.status || '-' }}</td>
                <td>{{ session.username || '-' }}</td>
                <td>{{ displayBrowserDateTime(session.expires_at, '-') }}</td>
                <td>
                  <v-btn
                    v-if="session.status === 'active'"
                    size="small"
                    variant="text"
                    color="warning"
                    :loading="revokingSessionId === session.id"
                    data-test="container-image-push-revoke-session"
                    @click="emit('revoke-session', session)"
                  >
                    {{ t('containerImages.actions.revokeSession') }}
                  </v-btn>
                </td>
              </tr>
              <tr v-if="!pushSessions.length">
                <td colspan="5" class="container-image-push-dialog__sessions-empty">
                  {{ t('containerImages.empty.pushSessions') }}
                </td>
              </tr>
            </tbody>
          </v-table>
        </section>

        <div class="container-image-push-dialog__sync-row">
          <v-btn
            color="primary"
            variant="flat"
            size="large"
            prepend-icon="mdi-database-sync"
            :loading="syncLoading"
            :disabled="readonly || sessionLoading || syncLoading"
            data-test="container-image-push-sync"
            @click="syncMetadata"
          >
            {{ t('containerImages.actions.syncMetadata') }}
          </v-btn>
        </div>
      </v-card-text>

      <v-card-actions class="container-image-push-dialog__actions">
        <v-spacer />
        <v-btn
          color="error"
          variant="text"
          :disabled="sessionLoading || syncLoading"
          data-test="container-image-push-close"
          @click="dialogValue = false"
        >
          {{ t('common.actions.close') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.container-image-push-dialog {
  max-height: min(820px, calc(100vh - 32px));
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.container-image-push-dialog__header {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  min-height: 48px;
  padding: 10px 18px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
}

.container-image-push-dialog__header :deep(.v-btn--icon) {
  width: 32px;
  height: 32px;
}

.container-image-push-dialog__icon {
  display: inline-flex;
  width: 30px;
  height: 30px;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}

.container-image-push-dialog__header h2 {
  margin: 0;
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 15.5px;
  font-weight: 650;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.container-image-push-dialog__content {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 16px 18px;
  min-block-size: 0;
  overflow-y: auto;
}

/* Alerts and forms retain intrinsic height when the dialog scrolls. */
.container-image-push-dialog__content > * {
  flex: 0 0 auto;
  min-inline-size: 0;
}

.container-image-push-dialog__form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px 32px;
}

.container-image-push-dialog__field {
  display: grid;
  gap: 8px;
  min-width: 0;
}

.container-image-push-dialog__field--full {
  grid-column: 1 / -1;
}

.container-image-push-dialog__field > span {
  color: rgb(var(--v-theme-on-surface));
  font-size: 14px;
  font-weight: 700;
  line-height: 1.4;
}

.container-image-push-dialog__field em {
  color: rgb(var(--v-theme-error));
  font-style: normal;
}

.container-image-push-dialog__field small,
.container-image-push-dialog__note {
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 13px;
  line-height: 1.45;
}

.container-image-push-dialog__command {
  display: grid;
  gap: 14px;
  padding: 16px;
  border: 1px solid rgba(var(--v-theme-primary), 0.22);
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.04);
}

.container-image-push-dialog__sessions {
  display: grid;
  gap: 10px;
  padding: 14px 16px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
}

.container-image-push-dialog__sessions-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.container-image-push-dialog__sessions-head h3 {
  margin: 0;
  font-size: 16px;
  line-height: 1.35;
}

.container-image-push-dialog__session-object {
  word-break: break-all;
}

.container-image-push-dialog__session-object span {
  display: block;
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 12px;
}

.container-image-push-dialog__sessions-empty {
  padding: 18px;
  color: rgb(var(--v-theme-on-surface-variant));
  text-align: center;
}

.container-image-push-dialog__command h3 {
  margin: 0;
  color: rgb(var(--v-theme-on-surface));
  font-size: 16px;
  font-weight: 700;
  line-height: 1.4;
}

.container-image-push-dialog__command dl {
  display: grid;
  gap: 12px;
  margin: 0;
}

.container-image-push-dialog__command dl > div {
  display: grid;
  grid-template-columns: 180px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

.container-image-push-dialog__command dt {
  color: rgb(var(--v-theme-on-surface));
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
}

.container-image-push-dialog__command dd {
  min-width: 0;
  margin: 0;
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 14px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.container-image-push-dialog__command-lines {
  display: grid;
  gap: 8px;
}

.container-image-push-dialog__command-lines code {
  display: block;
  min-width: 0;
  padding: 12px 14px;
  overflow-x: auto;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 13px;
  line-height: 1.5;
  white-space: pre;
}

.container-image-push-dialog__command-actions,
.container-image-push-dialog__sync-row {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

.container-image-push-dialog__command-actions :deep(.v-btn) {
  min-width: 150px;
}

.container-image-push-dialog__sync-row :deep(.v-btn) {
  min-width: 220px;
}

.container-image-push-dialog__actions {
  min-height: 48px;
  padding: 10px 18px;
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

@media (max-width: 640px) {
  .container-image-push-dialog {
    max-height: calc(100vh - 24px);
  }

  .container-image-push-dialog__header {
    gap: 10px;
    padding: 10px 14px;
  }

  .container-image-push-dialog__header h2 {
    font-size: 15px;
  }

  .container-image-push-dialog__content {
    gap: 16px;
    padding: 14px;
  }

  .container-image-push-dialog__command {
    padding: 14px;
  }

  .container-image-push-dialog__form {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }

  .container-image-push-dialog__command dl > div {
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }

  .container-image-push-dialog__command-actions,
  .container-image-push-dialog__sync-row {
    display: grid;
    gap: 10px;
  }

  .container-image-push-dialog__command-actions :deep(.v-btn),
  .container-image-push-dialog__sync-row :deep(.v-btn) {
    width: 100%;
    min-width: 0;
  }

  .container-image-push-dialog__actions {
    padding: 10px 14px;
  }
}
</style>

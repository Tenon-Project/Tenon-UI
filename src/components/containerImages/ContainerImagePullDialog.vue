<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import containerImagesApi from '@/shared/api/container_images'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import { registryAccountList, type RegistryAccount, type PageResult } from '@/shared/container-images/types'

export interface ContainerImagePullForm {
  source_reference: string
  target_repository: string
  target_tag: string
  architecture: string
  registry_account_id: number | null
}

export interface ContainerImagePullSelectItem {
  title: string
  value: string
}

export interface ContainerImagePullTask {
  id: string | number
  source_reference?: string
  target_repository?: string
  target_tag?: string
  status?: string
  progress?: Record<string, unknown>
  created_at?: string
  errorKey?: string
  errorParams?: Record<string, unknown>
  error_message?: string
}

type PullFormField = keyof ContainerImagePullForm

const IMPORT_STATUS_TEXT: Record<string, string> = {
  pending: 'containerImages.importStatus.pending',
  running: 'containerImages.importStatus.running',
  success: 'containerImages.importStatus.success',
  failed: 'containerImages.importStatus.failed',
  canceled: 'containerImages.buildStatus.canceled',
}

const props = withDefaults(defineProps<{
  modelValue: boolean
  form: ContainerImagePullForm
  architectureItems: ContainerImagePullSelectItem[]
  tasks?: ContainerImagePullTask[]
  submitting?: boolean
  tasksLoading?: boolean
  retryingTaskId?: string | number
  sourceErrors?: string[]
  errorMessage?: string
  readonly?: boolean
  taskProgressText?: (task: ContainerImagePullTask) => string
  taskErrorText?: (task: ContainerImagePullTask) => string
}>(), {
  tasks: () => [],
  submitting: false,
  tasksLoading: false,
  retryingTaskId: '',
  sourceErrors: () => [],
  errorMessage: '',
  readonly: false,
  taskProgressText: undefined,
  taskErrorText: undefined,
})

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'update:form', value: ContainerImagePullForm): void
  (event: 'submit'): void
  (event: 'refresh'): void
  (event: 'retry', task: ContainerImagePullTask): void
  (event: 'detail', task: ContainerImagePullTask): void
  (event: 'clear-source-errors'): void
}>()

const { t } = useI18n()
const displayDateTime = (value: string | null | undefined) => displayBrowserDateTime(value, value || '-')

const registryAccounts = ref<RegistryAccount[]>([])
const registryAccountsLoading = ref(false)

function loadRegistryAccounts() {
  registryAccountsLoading.value = true
  containerImagesApi.listRegistryAccounts({ page: 1, pageSize: 100, scope: 'global' }).then((res: { data?: RegistryAccount[] | PageResult<RegistryAccount> }) => {
    registryAccounts.value = (registryAccountList(res.data) ?? []).filter(account => account.scope === 'global')
  }).catch(() => {
    registryAccounts.value = []
  }).finally(() => {
    registryAccountsLoading.value = false
  })
}

const registryAccountItems = computed(() => [
  { title: t('containerImages.registryAccount.selectAccountPlaceholder'), value: null as number | null },
  ...registryAccounts.value.map((account) => ({
    title: `${account.name} (${account.registry_url})`,
    value: account.id as number | null,
  })),
])

watch(() => props.modelValue, (open) => {
  if (open) loadRegistryAccounts()
})

const dialogValue = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

// Keep the backend's full image reference contract, but let users enter
// repository and tag independently. Registry ports are not image tags.
function splitSourceReference(reference: string) {
  const at = reference.indexOf('@')
  if (at !== -1) return { repository: reference.slice(0, at), tag: reference.slice(at + 1) }
  const colon = reference.lastIndexOf(':')
  const slash = reference.lastIndexOf('/')
  if (colon > slash && !(slash === -1 && reference.slice(0, colon).includes('.'))) {
    return { repository: reference.slice(0, colon), tag: reference.slice(colon + 1) }
  }
  return { repository: reference, tag: 'latest' }
}

const sourceRepository = ref('')
const sourceTag = ref('latest')
function joinSourceReference(repository: string, tag: string) {
  const clean = repository.trim()
  const suffix = tag.trim() || 'latest'
  return clean ? clean + (suffix.startsWith('sha256:') ? '@' : ':') + suffix : ''
}
watch(() => props.form.source_reference, (value) => {
  if (value === joinSourceReference(sourceRepository.value, sourceTag.value)) return
  const parsed = splitSourceReference(value)
  sourceRepository.value = parsed.repository
  sourceTag.value = parsed.tag
}, { immediate: true })

function writeSource(repository: string, tag: string) {
  sourceRepository.value = repository
  sourceTag.value = tag
  emit('update:form', {
    ...props.form,
    source_reference: joinSourceReference(repository, tag),
    target_repository: '',
    target_tag: '',
  })
  emit('clear-source-errors')
}
watch(() => props.modelValue, (open) => {
  if (open) {
    const parsed = splitSourceReference(props.form.source_reference)
    sourceRepository.value = parsed.repository
    sourceTag.value = parsed.tag
  }
})

function updateRepository(value: unknown) {
  const repository = String(value ?? '')
  const parsed = splitSourceReference(repository)
  writeSource(parsed.repository, parsed.repository !== repository ? parsed.tag : sourceTag.value)
}

function submitPull() {
  const repository = sourceRepository.value.trim()
  const account = registryAccounts.value.find(item => item.id === props.form.registry_account_id)
  if (repository && account && account.registry_url !== 'docker.io') {
    const first = repository.split('/')[0]
    if (!first.includes('.') && !first.includes(':') && first !== 'localhost') {
      writeSource(`${account.registry_url}/${repository}`, sourceTag.value)
    }
  }
  emit('submit')
}

function updateField(field: PullFormField | 'registry_account_id', value: unknown) {
  if (field === 'registry_account_id') {
    emit('update:form', {
      ...props.form,
      registry_account_id: (value as number | null) ?? null,
    })
    return
  }
  emit('update:form', {
    ...props.form,
    [field]: String(value ?? ''),
  })
  if (field === 'source_reference') {
    emit('clear-source-errors')
  }
}

function statusColor(status?: string) {
  if (status === 'success') return 'success'
  if (status === 'failed') return 'error'
  if (status === 'running') return 'primary'
  if (status === 'canceled') return 'grey'
  return 'warning'
}

function progressText(task: ContainerImagePullTask) {
  if (props.taskProgressText) return props.taskProgressText(task)
  const progress = task.progress || {}
  return String(progress.stage || '-')
}

function errorText(task: ContainerImagePullTask) {
  if (props.taskErrorText) return props.taskErrorText(task)
  return task.error_message || ''
}

function conciseError(task: ContainerImagePullTask) {
  const detail = errorText(task)
  if (/\b429\b|TOOMANYREQUESTS/.test(detail)) {
    return t('containerImages.messages.upstreamRateLimited')
  }
  return detail
}
</script>

<template>
  <v-dialog
    v-model="dialogValue"
    max-width="820"
    scrollable
  >
    <v-card
      class="container-image-pull-dialog"
      rounded="lg"
      data-test="container-image-pull-dialog"
    >
      <header class="container-image-pull-dialog__header">
        <span class="container-image-pull-dialog__icon" aria-hidden="true">
          <v-icon icon="mdi-cloud-download-outline" size="18" />
        </span>
        <h2>{{ t('containerImages.dialogs.pull') }}</h2>
        <v-btn
          icon="mdi-refresh"
          variant="text"
          size="small"
          rounded="lg"
          color="primary"
          :loading="tasksLoading"
          :disabled="submitting"
          :aria-label="t('common.actions.refresh')"
          data-test="container-image-pull-refresh"
          @click="emit('refresh')"
        />
      </header>

      <v-card-text class="container-image-pull-dialog__content">
        <v-alert
          v-if="errorMessage"
          type="error"
          variant="tonal"
          density="comfortable"
          data-test="container-image-pull-error"
        >
          {{ errorMessage }}
        </v-alert>

        <section class="container-image-pull-dialog__form" aria-labelledby="container-image-pull-form-title">
          <h3 id="container-image-pull-form-title" class="sr-only">
            {{ t('containerImages.dialogs.pull') }}
          </h3>

          <label class="container-image-pull-dialog__field">
            <span>{{ t('containerImages.fields.repository') }} <em>*</em></span>
            <v-text-field
              :model-value="sourceRepository"
              :aria-label="t('containerImages.fields.repository')"
              :error-messages="sourceErrors"
              :readonly="readonly"
              :disabled="submitting"
              placeholder="library/nginx"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              required
              data-test="container-image-pull-source"
              @update:model-value="updateRepository($event)"
            />
          </label>

          <label class="container-image-pull-dialog__field">
            <span>{{ t('containerImages.fields.tag') }}</span>
            <v-text-field
              :model-value="sourceTag"
              :aria-label="t('containerImages.fields.tag')"
              :readonly="readonly"
              :disabled="submitting"
              placeholder="latest"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              data-test="container-image-pull-target-tag"
              @update:model-value="writeSource(sourceRepository, String($event ?? ''))"
            />
          </label>

          <label class="container-image-pull-dialog__field container-image-pull-dialog__field--full">
            <span>{{ t('containerImages.registryAccount.selectAccount') }}</span>
            <v-select
              :model-value="form.registry_account_id"
              :items="registryAccountItems"
              :loading="registryAccountsLoading"
              :aria-label="t('containerImages.registryAccount.selectAccount')"
              :readonly="readonly"
              :disabled="submitting"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              item-title="title"
              item-value="value"
              data-test="container-image-pull-registry-account"
              @update:model-value="updateField('registry_account_id', $event)"
            />
          </label>

          <label class="container-image-pull-dialog__field container-image-pull-dialog__field--full">
            <span>{{ t('containerImages.fields.targetArchitecture') }}</span>
            <v-select
              :model-value="form.architecture"
              :items="architectureItems"
              :aria-label="t('containerImages.fields.targetArchitecture')"
              :readonly="readonly"
              :disabled="submitting"
              item-title="title"
              item-value="value"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              data-test="container-image-pull-architecture"
              @update:model-value="updateField('architecture', $event)"
            />
          </label>

          <div class="container-image-pull-dialog__submit-row">
            <v-btn
              color="primary"
              variant="flat"
              size="large"
              prepend-icon="mdi-cloud-download-outline"
              :loading="submitting"
              :disabled="readonly || submitting"
              data-test="container-image-pull-submit"
              @click="submitPull()"
            >
              {{ t('containerImages.actions.startPull') }}
            </v-btn>
          </div>
        </section>

        <section class="container-image-pull-dialog__tasks" aria-labelledby="container-image-pull-tasks-title">
          <div class="container-image-pull-dialog__tasks-heading">
            <h3 id="container-image-pull-tasks-title">{{ t('containerImages.sections.recentPullTasks') }}</h3>
            <v-progress-circular
              v-if="tasksLoading"
              indeterminate
              size="20"
              width="2"
              color="primary"
              data-test="container-image-pull-tasks-loading"
            />
          </div>

          <div class="container-image-pull-dialog__table-wrap">
            <v-table class="sm-list-table" density="compact">
              <thead>
                <tr>
                  <th class="text-left">{{ t('containerImages.filters.source') }}</th>
                  <th class="text-left">{{ t('containerImages.fields.target') }}</th>
                  <th class="text-left">{{ t('common.fields.status') }}</th>
                  <th class="text-left">{{ t('containerImages.fields.progress') }}</th>
                  <th class="text-left">{{ t('common.fields.time') }}</th>
                  <th class="text-left">{{ t('common.fields.actions') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="task in tasks" :key="task.id">
                  <td><span class="container-image-pull-dialog__reference" :title="task.source_reference">{{ task.source_reference || '-' }}</span></td>
                  <td><span class="container-image-pull-dialog__reference" :title="`${task.target_repository || '-'}:${task.target_tag || '-'}`">{{ task.target_repository || '-' }}:{{ task.target_tag || '-' }}</span></td>
                  <td>
                    <v-chip :color="statusColor(task.status)" size="small" variant="tonal">
                      {{ task.status && IMPORT_STATUS_TEXT[task.status] ? t(IMPORT_STATUS_TEXT[task.status]) : (task.status || '-') }}
                    </v-chip>
                  </td>
                  <td>
                    <template v-if="!errorText(task)">
                      <span v-if="task.status !== 'failed'">{{ progressText(task) }}</span>
                      <span v-if="task.progress?.total">({{ task.progress.current }}/{{ task.progress.total }})</span>
                    </template>
                    <div v-if="errorText(task)" class="container-image-pull-dialog__task-error" :title="errorText(task)">
                      {{ conciseError(task) }}
                    </div>
                  </td>
                  <td class="text-no-wrap">{{ displayDateTime(task.created_at) }}</td>
                  <td class="text-no-wrap">
                    <v-btn
                      icon="mdi-information-outline"
                      size="small"
                      variant="text"
                      color="info"
                      :aria-label="t('common.actions.detail')"
                      data-test="container-image-pull-detail"
                      @click="emit('detail', task)"
                    />
                    <v-btn
                      v-if="task.status === 'failed'"
                      icon="mdi-refresh"
                      size="small"
                      variant="text"
                      color="primary"
                      :loading="retryingTaskId === task.id"
                      :aria-label="t('common.actions.retry')"
                      data-test="container-image-pull-retry"
                      @click="emit('retry', task)"
                    />
                  </td>
                </tr>
                <tr v-if="!tasks.length">
                  <td colspan="6" class="container-image-pull-dialog__empty">
                    {{ t('containerImages.empty.importTasks') }}
                  </td>
                </tr>
              </tbody>
            </v-table>
          </div>
        </section>
      </v-card-text>

      <v-card-actions class="container-image-pull-dialog__actions">
        <v-spacer />
        <v-btn
          variant="tonal"
          rounded="lg"
          :disabled="submitting"
          data-test="container-image-pull-close"
          @click="dialogValue = false"
        >
          {{ t('common.actions.close') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.container-image-pull-dialog {
  max-height: min(820px, calc(100vh - 32px));
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.container-image-pull-dialog__header {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  min-height: 48px;
  padding: 10px 18px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
}

.container-image-pull-dialog__header :deep(.v-btn--icon) {
  width: 32px;
  height: 32px;
}

.container-image-pull-dialog__icon {
  display: inline-flex;
  width: 30px;
  height: 30px;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}

.container-image-pull-dialog__header h2 {
  margin: 0;
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 15.5px;
  font-weight: 650;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.container-image-pull-dialog__content {
  display: grid;
  gap: 18px;
  padding: 16px 18px;
  overflow-y: auto;
}

.container-image-pull-dialog__form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px 32px;
}

.container-image-pull-dialog__field {
  display: grid;
  gap: 8px;
  min-width: 0;
}

.container-image-pull-dialog__field--full {
  grid-column: 1 / -1;
}

.container-image-pull-dialog__field > span {
  color: rgb(var(--v-theme-on-surface));
  font-size: 14px;
  font-weight: 700;
  line-height: 1.4;
}

.container-image-pull-dialog__field em {
  color: rgb(var(--v-theme-error));
  font-style: normal;
}

.container-image-pull-dialog__field small {
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 13px;
  line-height: 1.45;
}

.container-image-pull-dialog__submit-row {
  grid-column: 1 / -1;
  display: flex;
  justify-content: flex-end;
  padding-top: 4px;
}

.container-image-pull-dialog__submit-row :deep(.v-btn) {
  min-width: 180px;
}

.container-image-pull-dialog__tasks {
  display: grid;
  gap: 12px;
  padding-top: 20px;
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.container-image-pull-dialog__tasks-heading {
  display: flex;
  min-height: 28px;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.container-image-pull-dialog__tasks-heading h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.4;
}

.container-image-pull-dialog__table-wrap {
  width: 100%;
  min-width: 0;
}

.container-image-pull-dialog__table-wrap :deep(.v-table) {
  width: 100%;
  min-width: 0;
}

.container-image-pull-dialog__table-wrap :deep(.v-table__wrapper) {
  overflow-x: auto;
}

.container-image-pull-dialog__table-wrap :deep(.v-table__wrapper > table) {
  width: 100%;
  min-width: 760px;
}

.container-image-pull-dialog__task-error {
  margin-top: 2px;
  color: rgb(var(--v-theme-error));
  font-size: 12px;
  max-width: 170px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.container-image-pull-dialog__empty {
  padding: 24px;
  color: rgb(var(--v-theme-on-surface-variant));
  text-align: center;
}

.container-image-pull-dialog__actions {
  min-height: 48px;
  padding: 10px 18px;
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.container-image-pull-dialog__reference {
  display: block;
  max-width: 150px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 640px) {
  .container-image-pull-dialog {
    max-height: calc(100vh - 24px);
  }

  .container-image-pull-dialog__header {
    gap: 10px;
    padding: 10px 14px;
  }

  .container-image-pull-dialog__header h2 {
    font-size: 15px;
  }

  .container-image-pull-dialog__content {
    gap: 16px;
    padding: 14px;
  }

  .container-image-pull-dialog__form {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }

  .container-image-pull-dialog__submit-row {
    justify-content: stretch;
  }

  .container-image-pull-dialog__submit-row :deep(.v-btn) {
    width: 100%;
    min-width: 0;
  }

  .container-image-pull-dialog__actions {
    padding: 10px 14px;
  }
}
</style>

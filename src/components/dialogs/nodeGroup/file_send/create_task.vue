<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import UploadFiles from '@/components/input/uploadFiles.vue'
import message from '@/scripts/utils/message'
import clusterFileSend from '@/shared/api/cluster_file_send'
import { apiFilesPath } from '@/shared/api/paths'

interface UploadedFile {
  file_name?: string
  name?: string
  rel_path?: string
  path?: string
  hash: string
  size?: number
  file_size?: number
  mode?: string
  [key: string]: unknown
}

const props = withDefaults(defineProps<{
  groupId?: number
  groupName?: string
}>(), {
  groupId: undefined,
  groupName: '',
})

const emit = defineEmits<{
  success: [taskUuid?: string]
}>()
const DEFAULT_DEPLOY_DIRECTORY = '/tmp/deploy'
const { t } = useI18n()
const path = ref(DEFAULT_DEPLOY_DIRECTORY)
const files = ref<UploadedFile[]>([])
const uploading = ref(false)
const submitting = ref(false)
const fileUploadBaseUrl = apiFilesPath()
const targetGroupId = computed(() => props.groupId ?? null)
const canSubmit = computed(() => (
  targetGroupId.value !== null
  && files.value.length > 0
  && !uploading.value
  && !submitting.value
))

function fileUploadStart(): void {
  uploading.value = true
}

function fileUploadResult(fileInfo: UploadedFile): void {
  files.value.push(fileInfo)
}

function fileUploadEnd(): void {
  uploading.value = false
}

async function submit(): Promise<void> {
  if (!canSubmit.value || targetGroupId.value === null) return
  submitting.value = true
  try {
    const response = await clusterFileSend.create_file_send_task(
      targetGroupId.value,
      path.value || DEFAULT_DEPLOY_DIRECTORY,
      files.value,
    ) as { data?: { uuid?: string } }
    message.showSuccess(null, t('cluster.fileSend.messages.taskCreated'))
    files.value = []
    emit('success', response.data?.uuid)
  } finally {
    submitting.value = false
  }
}
</script>

<template>

  <v-card class="file-send-create">
    <v-card-title class="file-send-create__title">{{ $t('cluster.fileSend.createTask') }}</v-card-title>
    <v-card-text class="file-send-create__content">
      <div v-if="!groupName" class="file-send-create__target" aria-live="polite">
        <span>{{ $t('cluster.fileSend.fields.currentCluster') }}</span>
        <strong>{{ groupName || $t('clusterWorkspace.selectTarget') }}</strong>
      </div>
      <v-text-field
        v-model="path"
        variant="outlined"
        density="comfortable"
        hide-details="auto"
        :label="$t('cluster.fileSend.fields.targetDirectory')"
        :hint="$t('cluster.fileSend.fields.targetDirectoryHint')"
        persistent-hint
      />
       <upload-files
         :base_url="fileUploadBaseUrl"
         upload_mode="s3"
         :label="$t('cluster.fileSend.fields.filesToSend')"
         prepend_icon=""
         multiple
         :start_callback="fileUploadStart"
         :end_callback="fileUploadEnd"
         :success_callback="fileUploadResult"
       />
    </v-card-text>
    <v-card-actions class="file-send-create__actions">
      <v-spacer />
      <v-btn color="success" variant="flat" :disabled="!canSubmit" :loading="submitting" @click="submit">
        {{ $t('cluster.fileSend.start') }}
      </v-btn>
    </v-card-actions>
  </v-card>


</template>

<style scoped>
.file-send-create {
  min-width: 0;
}

.file-send-create__title {
  padding: 16px 16px 0;
  font-size: 16px;
  font-weight: 700;
}

.file-send-create__content {
  display: grid;
  gap: 16px;
  padding: 16px;
}

.file-send-create__target {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-left: 3px solid rgb(var(--v-theme-primary));
  border-radius: var(--sm-radius);
  background: rgba(var(--v-theme-primary), 0.06);
}

.file-send-create__target span {
  color: var(--sm-muted);
  font-size: 12px;
  font-weight: 700;
}

.file-send-create__target strong {
  min-width: 0;
  overflow: hidden;
  font-size: 14px;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file-send-create__actions {
  min-height: 60px;
  padding: 4px 16px 16px;
}
</style>

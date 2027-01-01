<script setup lang="ts">
/**
 * DockerLogViewer — 容器/Compose 日志查看对话框。
 *
 * Docker Desktop 的日志体验关键点：日志区独立滚动、默认跟随最新、可以
 * 按需刷新，并且明确区分「正在加载」与「没有日志」。这里按这个模型实现，
 * 不用一个裸 textarea 代替。
 */
import { computed } from 'vue'
import SnapshotLogViewer from '@/components/common/logViewer/SnapshotLogViewer.vue'
import { useI18n } from 'vue-i18n'

const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(defineProps<{
  /** 日志标题，通常是容器名或 Compose 项目名。 */
  title?: string
  /** 节点和容器/Compose 范围。 */
  resourceKey: string
  /** 每次完整快照的版本。 */
  snapshotVersion?: number
  /** 日志正文。 */
  content?: string
  /** 是否正在拉取。 */
  loading?: boolean
  /** 拉取失败时的错误文案。 */
  error?: string
}>(), {
  title: '',
  snapshotVersion: 0,
  content: '',
  loading: false,
  error: '',
})

const emit = defineEmits<{
  refresh: []
}>()

const { t } = useI18n()
const hasContent = computed(() => props.content.length > 0)
</script>

<template>
  <v-dialog v-model="open" max-width="980" scrollable>
    <v-card class="docker-logs">
      <v-card-title class="docker-logs__title">
        <span>{{ title || t('node.control.docker.dialogs.logs') }}</span>
        <v-spacer />
        <v-btn
          icon="mdi-refresh"
          size="small"
          variant="text"
          :loading="loading"
          :aria-label="t('node.control.docker.actions.refreshLogs')"
          @click="emit('refresh')"
        />
        <v-btn
          icon="mdi-close"
          size="small"
          variant="text"
          :aria-label="t('common.actions.close')"
          @click="open = false"
        />
      </v-card-title>
      <v-divider />
      <v-card-text class="docker-logs__body">
        <v-progress-linear v-if="loading" indeterminate color="primary" class="docker-logs__progress" />
        <v-alert v-if="error" type="error" variant="tonal" density="compact">{{ error }}</v-alert>
        <SnapshotLogViewer
          v-if="open && (hasContent || (!loading && !error))"
          class="docker-logs__output"
          :resource-key="resourceKey"
          :snapshot-version="snapshotVersion"
          :text="content"
          history="excerpt"
        >
          <template #empty>{{ t('node.control.docker.detail.noLogs') }}</template>
        </SnapshotLogViewer>
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.docker-logs {
  display: flex;
  flex-direction: column;
  max-height: min(80vh, 760px);
}

.docker-logs__title {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 15px;
}

.docker-logs__body {
  position: relative;
  min-height: 0;
  padding-top: 8px;
}

.docker-logs__progress {
  margin-bottom: 8px;
}

.docker-logs__output {
  height: min(64vh, 620px);
}
</style>

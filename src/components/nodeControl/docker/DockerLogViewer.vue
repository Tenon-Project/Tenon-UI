<script setup lang="ts">
/**
 * DockerLogViewer — 容器/Compose 日志查看对话框。
 *
 * Docker Desktop 的日志体验关键点：日志区独立滚动、默认跟随最新、可以
 * 按需刷新，并且明确区分「正在加载」与「没有日志」。这里按这个模型实现，
 * 不用一个裸 textarea 代替。
 */
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(defineProps<{
  /** 日志标题，通常是容器名或 Compose 项目名。 */
  title?: string
  /** 日志正文。 */
  content?: string
  /** 是否正在拉取。 */
  loading?: boolean
  /** 拉取失败时的错误文案。 */
  error?: string
}>(), {
  title: '',
  content: '',
  loading: false,
  error: '',
})

const emit = defineEmits<{
  refresh: []
}>()

const { t } = useI18n()
const body = ref<HTMLElement | null>(null)
/** 是否跟随最新一行；用户向上滚动查看历史时自动关闭。 */
const follow = ref(true)

const hasContent = computed(() => props.content.length > 0)

/** 滚动到底部。 */
async function scrollToBottom(): Promise<void> {
  await nextTick()
  const element = body.value
  if (element) element.scrollTop = element.scrollHeight
}

/** 用户滚动时判断是否仍在底部，用于自动关闭跟随。 */
function onScroll(): void {
  const element = body.value
  if (!element) return
  const distance = element.scrollHeight - element.scrollTop - element.clientHeight
  follow.value = distance < 24
}

watch(() => props.content, () => {
  if (follow.value) void scrollToBottom()
})

watch(open, (value) => {
  if (value) {
    follow.value = true
    void scrollToBottom()
  }
})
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
        <p v-else-if="!hasContent && !loading" class="docker-logs__empty">
          {{ t('node.control.docker.detail.noLogs') }}
        </p>
        <pre
          v-else
          ref="body"
          class="docker-logs__output"
          tabindex="0"
          @scroll="onScroll"
        >{{ content }}</pre>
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
  margin: 0;
  padding: 12px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  background: rgb(var(--v-theme-surface-variant));
  color: rgb(var(--v-theme-on-surface-variant));
  font-family: var(--v-font-monospace, ui-monospace, monospace);
  font-size: 12px;
  line-height: 1.55;
  max-height: min(64vh, 620px);
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
}

.docker-logs__empty {
  margin: 0;
  padding: 36px 0;
  color: var(--sm-muted);
  font-size: 13px;
  text-align: center;
}
</style>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'

const MAX_HISTORY = 20

const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(defineProps<{
  containerName?: string
  output?: string
  running?: boolean
}>(), {
  containerName: '',
  output: '',
  running: false,
})

const emit = defineEmits<{
  execute: [command: string]
  'clear-output': []
}>()

const { t } = useI18n()

const command = ref('')
const history = ref<string[]>([])
const historyIndex = ref(-1)
const draftCommand = ref('')

watch(open, (val) => {
  if (val) {
    command.value = ''
    historyIndex.value = -1
    draftCommand.value = ''
  }
})

function recordHistory(cmd: string): void {
  history.value = [cmd, ...history.value.filter((item) => item !== cmd)].slice(0, MAX_HISTORY)
  historyIndex.value = -1
  draftCommand.value = ''
}

function submitCommand(): void {
  const trimmed = command.value.trim()
  if (!trimmed || props.running) return
  recordHistory(trimmed)
  emit('execute', trimmed)
}

function selectHistory(cmd: string): void {
  command.value = cmd
  historyIndex.value = history.value.indexOf(cmd)
}

function onHistoryUp(): void {
  if (!history.value.length) return
  if (historyIndex.value === -1) {
    draftCommand.value = command.value
    historyIndex.value = 0
  } else if (historyIndex.value < history.value.length - 1) {
    historyIndex.value += 1
  }
  command.value = history.value[historyIndex.value]
}

function onHistoryDown(): void {
  if (historyIndex.value === -1) return
  if (historyIndex.value > 0) {
    historyIndex.value -= 1
    command.value = history.value[historyIndex.value]
  } else {
    historyIndex.value = -1
    command.value = draftCommand.value
  }
}

async function copyOutput(): Promise<void> {
  if (!props.output) return
  try {
    await navigator.clipboard.writeText(props.output)
    message.showSuccess(null, t('common.feedback.copySuccess'))
  } catch {
    message.showError(null, t('common.feedback.operationFailed'))
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="880" data-test="docker-exec-dialog">
    <v-card>
      <v-card-title class="d-flex align-center justify-space-between text-subtitle-1">
        <span>{{ t('node.control.docker.dialogs.executeCommand', { name: containerName }) }}</span>
        <v-btn
          icon="mdi-close"
          size="small"
          variant="text"
          :aria-label="t('common.actions.close')"
          @click="open = false"
        />
      </v-card-title>
      <v-card-text class="docker-exec__body">
        <v-text-field
          v-model="command"
          hide-details="auto"
          :label="t('node.control.docker.fields.command')"
          :hint="t('node.control.docker.hints.execHistory')"
          persistent-hint
          :disabled="running"
          data-test="docker-exec-command"
          @keyup.enter="submitCommand"
          @keydown.up.prevent="onHistoryUp"
          @keydown.down.prevent="onHistoryDown"
        />
        <div v-if="history.length" class="docker-exec__history" data-test="docker-exec-history">
          <span class="docker-exec__history-label">{{ t('node.control.docker.fields.commandHistory') }}</span>
          <div class="d-flex flex-wrap ga-1">
            <v-chip
              v-for="cmd in history"
              :key="cmd"
              size="x-small"
              variant="tonal"
              class="docker-exec__history-chip"
              @click="selectHistory(cmd)"
            >
              <code>{{ cmd }}</code>
            </v-chip>
          </div>
        </div>
        <div class="docker-exec__output-header">
          <span class="text-caption text-medium-emphasis">{{ t('node.control.docker.fields.output') }}</span>
          <div class="d-flex ga-1">
            <v-btn
              size="x-small"
              variant="text"
              prepend-icon="mdi-content-copy"
              :disabled="!output"
              data-test="docker-exec-copy"
              @click="copyOutput"
            >
              {{ t('node.control.docker.actions.copyOutput') }}
            </v-btn>
            <v-btn
              size="x-small"
              variant="text"
              prepend-icon="mdi-eraser"
              :disabled="!output"
              data-test="docker-exec-clear"
              @click="emit('clear-output')"
            >
              {{ t('node.control.docker.actions.clearOutput') }}
            </v-btn>
          </div>
        </div>
        <v-textarea
          :model-value="output"
          rows="12"
          readonly
          hide-details
          variant="outlined"
          class="docker-exec__output"
          data-test="docker-exec-output"
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="open = false">{{ t('common.actions.close') }}</v-btn>
        <v-btn
          color="primary"
          variant="tonal"
          :loading="running"
          :disabled="!command.trim()"
          data-test="docker-exec-submit"
          @click="submitCommand"
        >
          {{ t('node.control.docker.actions.execute') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.docker-exec__body {
  display: grid;
  gap: 12px;
}

.docker-exec__history {
  display: grid;
  gap: 6px;
}

.docker-exec__history-label {
  color: var(--sm-muted);
  font-size: 11px;
}

.docker-exec__history-chip {
  cursor: pointer;
}

.docker-exec__output-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.docker-exec__output :deep(textarea) {
  font-family: var(--v-font-monospace, ui-monospace, monospace);
  font-size: 12px;
}
</style>

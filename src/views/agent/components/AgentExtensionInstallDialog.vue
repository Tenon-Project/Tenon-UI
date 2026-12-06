<template>
  <dialog
    ref="dialog"
    class="aui-settings-confirm aui-settings-install"
    :aria-label="dialogTitle"
    data-test="agent-extension-install-dialog"
    @cancel.prevent="close"
  >
    <h3>{{ dialogTitle }}</h3>
    <form class="aui-settings-install-form" @submit.prevent="submit">
      <label class="aui-settings-field">
        <span>{{ text('agent.config.install.kind', '类型') }}</span>
        <select v-model="form.kind" name="install-kind" :disabled="saving">
          <option v-for="item in kindItems" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
      </label>
      <label class="aui-settings-field">
        <span>{{ text('agent.config.install.source', '来源地址') }}</span>
        <input v-model="form.source_url" name="install-source" type="url" required :disabled="saving" :placeholder="text('agent.config.install.sourceHint', 'https 声明文件直链或 zip / tar.gz 压缩包')" />
      </label>
      <label class="aui-settings-field">
        <span>{{ text('agent.config.install.key', '安装标识') }}</span>
        <input v-model="form.key" name="install-key" type="text" required :disabled="saving" :placeholder="text('agent.config.install.keyHint', '小写字母开头，个人范围内唯一')" />
      </label>
      <label class="aui-settings-field">
        <span>{{ text('agent.config.install.displayName', '显示名称') }}</span>
        <input v-model="form.display_name" name="install-display-name" type="text" required :disabled="saving" />
      </label>
    </form>
    <div v-if="tasks.length" class="aui-settings-install-tasks">
      <h4 class="aui-settings-subtitle">{{ text('agent.config.install.tasks', '安装任务') }}</h4>
      <article v-for="task in tasks" :key="task.id" class="aui-settings-resource-row">
        <div class="aui-settings-resource-main">
          <strong>{{ task.payload.display_name || task.payload.key }}</strong>
          <span class="aui-settings-resource-description">{{ task.payload.source_url }}</span>
          <span class="aui-settings-resource-meta">
            <span>{{ statusLabel(task.status) }}</span>
            <span v-if="task.error_message">{{ task.error_message }}</span>
          </span>
        </div>
        <div class="aui-settings-resource-actions">
          <button
            v-if="task.status === 'queued' || task.status === 'running'"
            type="button"
            class="aui-settings-text-button"
            :disabled="saving"
            @click="cancel(task)"
          >
            {{ text('agent.config.actions.cancel', '取消') }}
          </button>
        </div>
      </article>
    </div>
    <footer>
      <button type="button" class="aui-settings-text-button" :disabled="saving" @click="close">{{ text('agent.config.actions.cancel', '取消') }}</button>
      <button type="button" class="aui-settings-primary" :disabled="saving" @click="submit">{{ text('agent.config.install.submit', '安装') }}</button>
    </footer>
  </dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import notify from '@/scripts/utils/message'
import {
  cancelAgentExtensionInstall,
  createAgentExtensionInstall,
  listAgentExtensionInstalls,
  type AgentExtensionInstallRecord,
  type AgentExtensionInstallPayload,
} from '../services/agentConfigApi.ts'

interface Props {
  modelValue: boolean
  apiBase: string
  kind?: 'skill' | 'mcp'
  saving?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  kind: 'skill',
  saving: false,
})
const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  'update:saving': [value: boolean]
  installed: []
}>()

const { t } = useI18n()
const dialog = ref<HTMLDialogElement>()
const tasks = ref<AgentExtensionInstallRecord[]>([])
let polling = 0
let disposed = false
// 弹窗是否处于开启状态：页面不可见时暂停轮询、恢复可见时据此重启。
let dialogOpen = false

const form = ref<AgentExtensionInstallPayload>({
  kind: props.kind,
  source_url: '',
  key: '',
  display_name: '',
  idempotency_key: '',
})

const dialogTitle = computed(() =>
  props.kind === 'mcp'
    ? text('agent.config.mcp.installTitle', '安装 MCP 连接')
    : text('agent.config.skills.installTitle', '安装 Skill'),
)

const kindItems = computed(() => [
  { value: 'skill' as const, label: t('agent.config.skills.title') },
  { value: 'mcp' as const, label: t('agent.config.mcp.title') },
])

function text(key: string, fallback: string, params?: Record<string, unknown>): string {
  const translated = t(key, params || {})
  const value = typeof translated === 'string' ? translated : String(translated ?? '')
  return value && value !== key ? value : fallback
}

function statusLabel(status: AgentExtensionInstallRecord['status']): string {
  const map: Record<AgentExtensionInstallRecord['status'], [string, string]> = {
    queued: ['agent.config.install.statusQueued', '排队中'],
    running: ['agent.config.install.statusRunning', '安装中'],
    succeeded: ['agent.config.install.statusSucceeded', '已安装'],
    failed: ['agent.config.install.statusFailed', '安装失败'],
    cancelled: ['agent.config.install.statusCancelled', '已取消'],
  }
  const [key, fallback] = map[status] || map.queued
  return text(key, fallback)
}

watch(
  () => props.modelValue,
  async (open: boolean) => {
    await nextTick()
    if (!dialog.value) return
    if (open && !dialog.value.open) dialog.value.showModal()
    else if (!open && dialog.value.open) dialog.value.close()
    dialogOpen = open
    if (!open) {
      stopPolling()
      return
    }
    form.value = { kind: props.kind, source_url: '', key: '', display_name: '', idempotency_key: crypto.randomUUID() }
    await loadTasks()
    startPolling()
  },
  { immediate: true },
)

function handleVisibilityChange(): void {
  // 页面不可见时暂停轮询（标签页后台 4s 一次的请求纯属空转），恢复可见
  // 且弹窗仍在开启状态时重启。终态停止与弹窗关闭停止的既有语义不变。
  if (document.hidden) {
    stopPolling()
  } else if (dialogOpen) {
    startPolling()
  }
}

document.addEventListener('visibilitychange', handleVisibilityChange)

onBeforeUnmount(() => {
  disposed = true
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  stopPolling()
  if (dialog.value?.open) dialog.value.close()
})

function startPolling(): void {
  stopPolling()
  polling = window.setInterval(() => void loadTasks(), 4000)
}

function stopPolling(): void {
  if (polling) {
    window.clearInterval(polling)
    polling = 0
  }
}

async function loadTasks(): Promise<void> {
  try {
    const rows = await listAgentExtensionInstalls(props.apiBase, text('agent.config.install.loadFailed', '安装任务加载失败'))
    if (disposed) return
    tasks.value = rows
    // 全部到达终态后停止轮询：安装是低频人工操作，持续轮询只是空转。
    if (rows.length > 0 && rows.every((task) => task.status !== 'queued' && task.status !== 'running')) {
      stopPolling()
    }
  } catch (error) {
    if (!disposed) notify.showError(null, error instanceof Error ? error.message : text('agent.config.install.loadFailed', '安装任务加载失败'))
  }
}

async function submit(): Promise<void> {
  if (props.saving) return
  // 浏览器级 required 在 jsdom 不生效，且真实浏览器里表单 submit 与按钮
  // 点击都会到这一步：这里显式校验必填项，避免空载荷打到服务端。
  const source = form.value.source_url.trim()
  const key = form.value.key.trim()
  const displayName = form.value.display_name.trim()
  if (!source || !key || !displayName) {
    notify.showError(null, text('agent.config.install.incomplete', '请填写来源地址、安装标识和显示名称'))
    return
  }
  const payload = { ...form.value, source_url: source, key, display_name: displayName, idempotency_key: form.value.idempotency_key || crypto.randomUUID() }
  emit('update:saving', true)
  try {
    await createAgentExtensionInstall(props.apiBase, payload, text('agent.config.install.submitFailed', '安装任务提交失败'))
    form.value.source_url = ''
    form.value.key = ''
    form.value.display_name = ''
    form.value.idempotency_key = crypto.randomUUID()
    notify.showSuccess(null, text('agent.config.install.submitted', '安装任务已提交'))
    await loadTasks()
  } catch (error) {
    notify.showError(null, error instanceof Error ? error.message : text('agent.config.install.submitFailed', '安装任务提交失败'))
  } finally {
    emit('update:saving', false)
  }
}

async function cancel(task: AgentExtensionInstallRecord): Promise<void> {
  emit('update:saving', true)
  try {
    await cancelAgentExtensionInstall(props.apiBase, task.id, text('agent.config.install.cancelFailed', '取消失败'))
    await loadTasks()
  } catch (error) {
    notify.showError(null, error instanceof Error ? error.message : text('agent.config.install.cancelFailed', '取消失败'))
  } finally {
    emit('update:saving', false)
  }
}

function close(): void {
  emit('update:modelValue', false)
}
</script>

<style scoped>
.aui-settings-install {
  max-width: 640px;
  width: calc(100% - 32px);
}

.aui-settings-install-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 12px 0;
}

.aui-settings-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 0.85rem;
}

.aui-settings-field input,
.aui-settings-field select {
  padding: 8px 10px;
  border: 1px solid var(--v-theme-outline, rgba(0, 0, 0, 0.24));
  border-radius: 6px;
  background: transparent;
  color: inherit;
}

.aui-settings-install-tasks {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 40vh;
  overflow-y: auto;
}

.aui-settings-subtitle {
  font-size: 0.9rem;
  font-weight: 600;
  margin: 0;
}
</style>

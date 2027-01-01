<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from 'xterm-addon-fit'
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'
import '@xterm/xterm/css/xterm.css'
import NodeOfflineOverlay from '@/components/nodeControl/nodeOfflineOverlay.vue'
import message from '@/scripts/utils/message'
import { createNodeWebSocket, type RealtimeClient } from '@/shared/realtime/client'
import type { NodeControlPort } from '@/modules/nodes/node-control/api/NodeControlClient'

const { t } = useI18n()

const props = defineProps<{
  client?: NodeControlPort
  node_uuid: string
  online: boolean
  os: string | null
}>()

const sheetRef = ref<HTMLElement | null>(null)
const terminalRef = ref<HTMLElement | null>(null)
const resend = ref<string>('')
const terminal_login = ref<boolean>(false)
const connecting = ref<boolean>(false)
const lastError = ref<string>('')
const usernameOverride = ref<string>('')
const fontSize = ref<number>(14)
const isFullscreen = ref<boolean>(false)
const connectedAt = ref<number | null>(null)
const elapsedText = ref<string>('00:00')

let terminal!: Terminal
let fitAddon!: FitAddon
let dataDisposable: { dispose: () => void } | null = null
let fullscreenChangeHandler: (() => void) | null = null
let elapsedTimer: ReturnType<typeof setInterval> | null = null
let readyBound = false
type TerminalSessionPhase = 'idle' | 'opening' | 'active' | 'closed'
let terminalSessionPhase: TerminalSessionPhase = 'idle'
let terminalCloseSent = false
let terminalClient: RealtimeClient | null = null
let connectGeneration = 0
let lastLoginData: Record<string, unknown> = {}

const isWindows = computed(() => String(props.os || '').toLowerCase().includes('win'))
const showActiveWorkspace = computed(() => (terminal_login.value || connecting.value) && props.online)
const statusColor = computed(() => {
  if (terminal_login.value) return 'success'
  if (connecting.value) return 'info'
  return 'default'
})
const statusLabel = computed(() => {
  if (terminal_login.value) return t('node.control.terminal.statusConnected')
  if (connecting.value) return t('node.control.terminal.statusConnecting')
  return t('node.control.terminal.statusDisconnected')
})

function updateElapsed() {
  if (!connectedAt.value) {
    elapsedText.value = '00:00'
    return
  }
  const totalSeconds = Math.max(0, Math.floor((Date.now() - connectedAt.value) / 1000))
  const mins = String(Math.floor(totalSeconds / 60)).padStart(2, '0')
  const secs = String(totalSeconds % 60).padStart(2, '0')
  elapsedText.value = `${mins}:${secs}`
}

function startElapsedTimer() {
  stopElapsedTimer()
  connectedAt.value = Date.now()
  updateElapsed()
  elapsedTimer = setInterval(updateElapsed, 1000)
}

function stopElapsedTimer() {
  if (elapsedTimer) {
    clearInterval(elapsedTimer)
    elapsedTimer = null
  }
  connectedAt.value = null
  elapsedText.value = '00:00'
}

function init() {
  terminal = new Terminal({
    convertEol: true,
    cursorBlink: true,
    macOptionIsMeta: true,
    fontSize: fontSize.value,
    theme: {
      background: '#1e1f1c', foreground: '#F8F8F2', cursor: '#F8F8F2',
      selectionBackground: 'rgba(248, 248, 242, 0.3)', black: '#272822', red: '#F92672',
      green: '#A6E22E', yellow: '#F4BF75', blue: '#66D9EF', magenta: '#AE81FF',
      cyan: '#A1EFE4', white: '#F8F8F2', brightBlack: '#75715E', brightRed: '#F92672',
      brightGreen: '#A6E22E', brightYellow: '#F4BF75', brightBlue: '#66D9EF',
      brightMagenta: '#AE81FF', brightCyan: '#A1EFE4', brightWhite: '#F8F8F2',
    },
  })
  fitAddon = new FitAddon()
  terminal.loadAddon(fitAddon)
  if (terminalRef.value) terminal.open(terminalRef.value)
}

function handleClipboardKey(event: KeyboardEvent): boolean {
  const key = event.key.toLowerCase()
  const isCopy = key === 'c' || event.code === 'KeyC'
  const isPaste = key === 'v' || event.code === 'KeyV'
  if (!isCopy && !isPaste) return true

  // Leave the browser's native copy/paste events to xterm on macOS.
  if (event.metaKey && !event.ctrlKey && !event.altKey) return false
  if (!event.ctrlKey || !event.shiftKey || event.metaKey || event.altKey) return true
  if (event.type !== 'keydown') return false

  if (isCopy) {
    event.preventDefault()
    if (event.repeat || !terminal.hasSelection()) return false
    const selection = terminal.getSelection()
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(selection).catch(() => {
        message.showError(null, t('node.control.terminal.clipboardUnavailable'))
      })
    } else if (!document.execCommand('copy')) {
      message.showError(null, t('node.control.terminal.clipboardUnavailable'))
    }
    return false
  }

  // In insecure contexts the browser's native paste event can still work.
  if (!navigator.clipboard?.readText) return false
  event.preventDefault()
  if (event.repeat || terminalSessionPhase !== 'active') return false
  const generation = connectGeneration
  void navigator.clipboard.readText().then(text => {
    if (text && generation === connectGeneration && terminalSessionPhase === 'active'
      && props.online && terminal.element?.contains(document.activeElement)) {
      terminal.paste(text)
    }
  }).catch(() => {
    if (generation === connectGeneration) {
      message.showError(null, t('node.control.terminal.clipboardUnavailable'))
    }
  })
  return false
}

function ready() {
  if (readyBound) return
  readyBound = true
  window.addEventListener('resize', resize)
  dataDisposable = terminal.onData(input)
  terminal.attachCustomKeyEventHandler(handleClipboardKey)
}

function extractErrorReason(payload: unknown): string {
  if (typeof payload === 'string') return payload.trim()
  if (!payload || typeof payload !== 'object') return ''
  const record = payload as Record<string, unknown>
  const respData = (record.response as { data?: unknown } | undefined)?.data
  if (respData && typeof respData === 'object') {
    const nested = extractErrorReason(respData)
    if (nested) return nested
  }
  for (const key of ['reason', 'message', 'error', 'detail']) {
    const val = record[key]
    if (typeof val === 'string' && val.trim()) return val.trim()
  }
  return ''
}

function failPendingConnection(reason?: string) {
  const errText = (reason || '').trim() || t('node.control.terminal.loginFailed')
  terminalSessionPhase = 'idle'
  terminalCloseSent = false
  connecting.value = false
  terminal_login.value = false
  lastError.value = errText
  stopElapsedTimer()
  disposeTerminalTransport()
  message.showError(null, errText)
}

function disposeTerminalTransport() {
  connectGeneration += 1
  if (terminalClient) {
    terminalClient.close()
    terminalClient = null
  }
}

function handleTerminalMessage(action: string, data: unknown) {
  switch (action) {
    case 'terminal:output': {
      const output = typeof data === 'string'
        ? data
        : data && typeof data === 'object' && 'data' in data
          ? String((data as { data?: unknown }).data ?? '')
          : ''
      terminal.write(output)
      break
    }
    case 'terminal:ready':
      terminalSessionPhase = 'active'
      terminalCloseSent = false
      connecting.value = false
      terminal_login.value = true
      lastError.value = ''
      startElapsedTimer()
      ready()
      void nextTick(() => {
        resize()
        terminal?.focus?.()
      })
      break
    case 'terminal:login_failed': {
      failPendingConnection(extractErrorReason(data))
      break
    }
    case 'terminal:close': {
      terminalSessionPhase = 'closed'
      terminalCloseSent = true
      connecting.value = false
      terminal_login.value = false
      stopElapsedTimer()
      disposeTerminalTransport()
      break
    }
    case 'terminal:error': {
      const code = data && typeof data === 'object' && 'code' in data
        ? String((data as { code?: unknown }).code ?? '')
        : ''
      message.showError(null, t('node.control.terminal.operationFailed', { code: code || '-' }))
      break
    }
  }
}

function resize() {
  if (!terminal || !fitAddon) return
  fitAddon.fit()
  send({ action: 'terminal:resize', data: { cols: terminal.cols, rows: terminal.rows } })
}

const MAX_TERMINAL_MESSAGE_BYTES = 1 << 20

function input(key: string): boolean {
  if (!key || terminalSessionPhase !== 'active' || !props.online
    || terminalClient?.readyState !== WebSocket.OPEN) return false
  const frame = { action: 'terminal:input', data: key }
  // The gateway reads a complete WebSocket message, including JSON escaping.
  // Reject an oversized paste as a whole instead of silently truncating it.
  if (key.length > 100_000
    && new TextEncoder().encode(JSON.stringify(frame)).byteLength > MAX_TERMINAL_MESSAGE_BYTES) {
    message.showError(null, t('node.control.terminal.inputTooLarge'))
    return false
  }
  return send(frame)
}

function send_line() {
  if (resend.value && input(`${resend.value}\r`)) resend.value = ''
}

function handleCommandEnter(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  send_line()
}

function adjustFontSize(delta: number) {
  const next = Math.min(22, Math.max(11, fontSize.value + delta))
  if (next === fontSize.value) return
  fontSize.value = next
  if (terminal?.options) {
    terminal.options.fontSize = next
  }
  resize()
}

function clearTerminalScreen() {
  terminal?.clear?.()
}

async function toggleFullscreen() {
  const target = sheetRef.value
  if (!target || typeof document === 'undefined') return
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen()
    } else if (target.requestFullscreen) {
      await target.requestFullscreen()
    }
  } catch {
    // 浏览器不支持或被策略拒绝时静默降级
  }
}

function startTerminalConnection(loginPayload: Record<string, unknown> = {}) {
  if (!props.node_uuid || !props.online) return false
  disposeTerminalTransport()
  const generation = connectGeneration
  const osUser = typeof loginPayload.os_user === 'string' && loginPayload.os_user.trim()
    ? loginPayload.os_user.trim()
    : (typeof loginPayload.username === 'string' && loginPayload.username.trim()
      ? loginPayload.username.trim()
      : undefined)
  lastLoginData = osUser ? { os_user: osUser } : {}
  terminalSessionPhase = 'opening'
  terminalCloseSent = false
  lastError.value = ''
  connecting.value = true

  const cols = typeof terminal?.cols === 'number' && terminal.cols > 0 ? terminal.cols : 80
  const rows = typeof terminal?.rows === 'number' && terminal.rows > 0 ? terminal.rows : 24

  void createNodeWebSocket(
    props.node_uuid,
    {
      kind: 'terminal',
      ...(osUser ? { os_user: osUser } : {}),
      cols,
      rows,
    },
    {
      autoReconnect: false,
      onopen: (wsClient) => {
        if (generation !== connectGeneration || terminalCloseSent) {
          wsClient.close()
          return
        }
        wsClient.sendJson({
          action: 'terminal:login',
          data: {
            ...lastLoginData,
            cols: terminal?.cols || cols,
            rows: terminal?.rows || rows,
          },
        })
      },
      onmessage: (event) => {
        if (generation !== connectGeneration) return
        try {
          const parsed = JSON.parse(String(event.data ?? '{}')) as { action?: unknown; data?: unknown }
          if (typeof parsed?.action === 'string') {
            handleTerminalMessage(parsed.action, parsed.data)
          }
        } catch {
          // Ignore malformed JSON frames
        }
      },
      onerror: () => {
        if (generation !== connectGeneration || terminalCloseSent) return
        if (terminalSessionPhase === 'opening' && !terminal_login.value) {
          failPendingConnection()
        }
      },
      onclose: () => {
        if (generation !== connectGeneration || terminalCloseSent) return
        if (terminalSessionPhase === 'opening' && !terminal_login.value) {
          failPendingConnection()
          return
        }
        terminalSessionPhase = 'closed'
        connecting.value = false
        terminal_login.value = false
        stopElapsedTimer()
        disposeTerminalTransport()
      },
    },
  ).then((wsClient) => {
    if (generation !== connectGeneration || terminalCloseSent) {
      wsClient.close()
      return
    }
    terminalClient = wsClient
  }).catch((err: unknown) => {
    if (generation !== connectGeneration) return
    failPendingConnection(extractErrorReason(err))
  })
  return true
}

function openLocalPty() {
  const user = !isWindows.value ? usernameOverride.value.trim() : ''
  startTerminalConnection(user ? { os_user: user } : {})
}

function reconnectTerminal() {
  closeTerminalOnce()
  openLocalPty()
}

function sendRequest(action: string, data: unknown = {}) {
  if (action === 'terminal:close') return closeTerminalOnce()
  if (action === 'terminal:login') {
    const loginPayload = (data && typeof data === 'object' && !Array.isArray(data))
      ? (data as Record<string, unknown>)
      : {}
    if (terminalClient && terminalClient.readyState === WebSocket.OPEN) {
      terminalSessionPhase = 'opening'
      terminalCloseSent = false
      terminalClient.sendJson({ action: 'terminal:login', data: loginPayload })
      return true
    }
    return startTerminalConnection(loginPayload)
  }
  if (!terminalClient) return false
  try {
    terminalClient.sendJson({ action, data })
    return true
  } catch {
    return false
  }
}

function send(data: { action: string; data?: unknown }) {
  return sendRequest(data.action, data.data)
}

/**
 * 关闭当前标签页独占的网关终端 WebSocket 会话并释放资源，
 * 保证每个会话最多发送一次 close。未成功发起 login 时不发送关闭帧。
 */
function closeTerminalOnce(): boolean {
  if (
    terminalCloseSent
    || (terminalSessionPhase !== 'opening' && terminalSessionPhase !== 'active')
  ) return false
  terminalCloseSent = true
  terminalSessionPhase = 'closed'
  connecting.value = false
  terminal_login.value = false
  stopElapsedTimer()
  let sent = false
  if (terminalClient) {
    try {
      terminalClient.sendJson({ action: 'terminal:close', data: {} })
      sent = true
    } catch {
      sent = false
    }
  }
  disposeTerminalTransport()
  return sent
}

onMounted(() => {
  init()
  fullscreenChangeHandler = () => {
    isFullscreen.value = Boolean(document.fullscreenElement)
    resize()
  }
  document.addEventListener('fullscreenchange', fullscreenChangeHandler)
  if (isWindows.value && props.online) {
    startTerminalConnection({})
  }
})

onUnmounted(() => {
  closeTerminalOnce()
  disposeTerminalTransport()
  stopElapsedTimer()
  window.removeEventListener('resize', resize)
  dataDisposable?.dispose()
  dataDisposable = null
  if (fullscreenChangeHandler) document.removeEventListener('fullscreenchange', fullscreenChangeHandler)
  fullscreenChangeHandler = null
  readyBound = false
  terminal?.dispose()
})

// 终端在 KeepAlive 缓存里被隐藏时容器尺寸归零，FitAddon 会把行列数算成 1x1；
// 重新启用必须重算，否则回滚缓冲的排版会错乱。
usePanelRefresh(() => {
  if (!readyBound) return
  resize()
}, { staleMs: 0 })
</script>

<template>
  <v-sheet ref="sheetRef" class="terminal-sheet" min-height="360" width="100%">
    <node-offline-overlay :flag="!online" />

    <div v-show="showActiveWorkspace" class="terminal-workspace">
      <div class="terminal-toolbar">
        <div class="terminal-toolbar__status">
          <v-chip :color="statusColor" size="x-small" variant="tonal" class="font-weight-medium">
            <v-icon start size="10" icon="mdi-circle" />
            {{ statusLabel }}
          </v-chip>
          <v-chip size="x-small" variant="outlined">
            {{ isWindows ? 'WinPTY' : (usernameOverride.trim() || $t('node.control.terminal.defaultUser')) }}
          </v-chip>
          <span v-if="terminal_login" class="terminal-toolbar__elapsed">{{ elapsedText }}</span>
        </div>

        <div class="terminal-toolbar__actions">
          <v-btn
            size="x-small"
            variant="text"
            icon="mdi-format-font-size-decrease"
            :title="$t('node.control.terminal.fontDecrease')"
            @click="adjustFontSize(-1)"
          />
          <v-btn
            size="x-small"
            variant="text"
            icon="mdi-format-font-size-increase"
            :title="$t('node.control.terminal.fontIncrease')"
            @click="adjustFontSize(1)"
          />
          <v-btn
            size="x-small"
            variant="text"
            icon="mdi-broom"
            :title="$t('node.control.terminal.clearScreen')"
            @click="clearTerminalScreen"
          />
          <v-btn
            size="x-small"
            variant="text"
            :icon="isFullscreen ? 'mdi-fullscreen-exit' : 'mdi-fullscreen'"
            :title="$t('node.control.terminal.fullscreen')"
            @click="toggleFullscreen"
          />
          <v-btn
            size="x-small"
            variant="text"
            icon="mdi-refresh"
            :title="$t('node.control.terminal.reconnect')"
            @click="reconnectTerminal"
          />
          <v-btn
            data-testid="terminal-disconnect"
            size="x-small"
            color="error"
            variant="tonal"
            prepend-icon="mdi-power"
            @click="closeTerminalOnce"
          >
            {{ $t('node.control.terminal.disconnect') }}
          </v-btn>
        </div>
      </div>

      <div id="terminal" ref="terminalRef" class="terminal-canvas" />

      <div class="terminal-input-bar">
        <v-text-field
          v-model="resend"
          clearable
          density="compact"
          variant="outlined"
          hide-details
          :label="$t('node.control.terminal.commandInput')"
          @keydown.enter="handleCommandEnter"
        />
        <v-btn
          prepend-icon="mdi-send"
          variant="tonal"
          color="primary"
          :disabled="!terminal_login || !resend"
          @click="send_line"
        >
          {{ $t('node.control.terminal.send') }}
        </v-btn>
      </div>
    </div>

    <div v-show="!showActiveWorkspace && online" class="terminal-launch" data-testid="terminal-launch-card">
      <v-card variant="outlined" class="terminal-launch__card">
        <v-card-text class="d-flex flex-column ga-4 pa-6">
          <div class="d-flex align-center ga-3">
            <v-avatar color="primary" variant="tonal" rounded="lg" size="42">
              <v-icon icon="mdi-console" size="22" />
            </v-avatar>
            <div>
              <h3 class="text-subtitle-1 font-weight-bold mb-1">
                {{ $t('node.control.terminal.localPtyTitle') }}
              </h3>
              <p class="text-body-2 text-medium-emphasis mb-0">
                {{ $t('node.control.terminal.localPtySubtitle') }}
              </p>
            </div>
          </div>

          <div
            v-if="lastError"
            class="terminal-launch__error"
            role="alert"
            data-testid="terminal-error"
          >
            <v-icon icon="mdi-alert-circle-outline" size="18" class="flex-shrink-0" />
            <span>{{ lastError }}</span>
          </div>

          <v-text-field
            v-if="!isWindows"
            v-model="usernameOverride"
            data-testid="terminal-username-input"
            density="compact"
            variant="outlined"
            clearable
            hide-details="auto"
            :label="$t('node.control.terminal.usernameOptional')"
            :placeholder="$t('node.control.terminal.usernamePlaceholder')"
            @keyup.enter="openLocalPty"
          />

          <div class="d-flex justify-end">
            <v-btn
              data-testid="terminal-connect"
              color="primary"
              variant="flat"
              prepend-icon="mdi-console-line"
              :loading="connecting"
              @click="openLocalPty"
            >
              {{ $t('node.control.terminal.openLocalTerminal') }}
            </v-btn>
          </div>
        </v-card-text>
      </v-card>
    </div>
  </v-sheet>
</template>

<style scoped>
@font-face {
  font-family: 'NotoSansSC-Medium';
  src: url('@/assets/fonts/NotoSansSC-Medium.otf');
}

.terminal-sheet {
  position: relative;
  height: clamp(380px, calc(100dvh - 300px), 840px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 10px;
  padding: 2px;
  box-sizing: border-box;
}

.terminal-workspace {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  gap: 8px;
  padding-bottom: 4px;
}

.terminal-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  flex: 0 0 auto;
}

.terminal-toolbar__status,
.terminal-toolbar__actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.terminal-toolbar__elapsed {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.68);
}

.terminal-canvas {
  flex: 1 1 auto;
  min-height: 0;
  border-radius: 8px;
  overflow: hidden;
  padding: 6px;
  font-family: 'NotoSansSC-Medium', 'Courier New', Courier, monospace;
  background-color: #1e1f1c;
  color: #F8F8F2;
}

.terminal-input-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
}

.terminal-launch {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.terminal-launch__card {
  width: min(460px, 100%);
  border-radius: 12px;
}

.terminal-launch__error {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(var(--v-theme-error), 0.1);
  color: rgb(var(--v-theme-error));
  font-size: 13px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
</style>

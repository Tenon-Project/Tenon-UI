<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Terminal } from "@xterm/xterm"
import { FitAddon } from "xterm-addon-fit"
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'
import "@xterm/xterm/css/xterm.css"
import NodeOfflineOverlay from "@/components/nodeControl/nodeOfflineOverlay.vue"
import TerminalLogin from "@/components/nodeControl/terminalLogin.vue"
import message from "@/scripts/utils/message"
import type { NodeControlPort } from '@/modules/nodes/node-control/api/NodeControlClient'

const { t } = useI18n()

const props = defineProps<{
  client: NodeControlPort
  node_uuid: string
  online: boolean
  os: string | null
}>()

const terminalRef = ref<HTMLElement | null>(null)
const resend = ref<string>('')
const terminal_login = ref<boolean>(false)

let terminal!: Terminal
let fitAddon!: FitAddon
let keyDisposable: { dispose: () => void } | null = null
let compositionEndHandler: ((event: CompositionEvent) => void) | null = null
let documentKeydownHandler: ((event: KeyboardEvent) => void) | null = null
let readyBound = false
type TerminalSessionPhase = 'idle' | 'opening' | 'active' | 'closed'
let terminalSessionPhase: TerminalSessionPhase = 'idle'
let terminalCloseSent = false

function init() {
  terminal = new Terminal({
    convertEol: true,
    cursorBlink: true,
    macOptionIsMeta: true,
    theme: {
      background: '#272822', foreground: '#F8F8F2', cursor: '#F8F8F2',
      selectionBackground: 'rgba(248, 248, 242, 0.3)', black: '#272822', red: '#F92672',
      green: '#A6E22E', yellow: '#F4BF75', blue: '#66D9EF', magenta: '#AE81FF',
      cyan: '#A1EFE4', white: '#F8F8F2', brightBlack: '#75715E', brightRed: '#F92672',
      brightGreen: '#A6E22E', brightYellow: '#F4BF75', brightBlue: '#66D9EF',
      brightMagenta: '#AE81FF', brightCyan: '#A1EFE4', brightWhite: '#F8F8F2',
    }
  })
  fitAddon = new FitAddon()
  terminal.loadAddon(fitAddon)
  if (terminalRef.value) terminal.open(terminalRef.value)
}

function ready() {
  if (readyBound) return
  readyBound = true
  window.addEventListener('resize', resize)
  keyDisposable = terminal.onKey(({ key }: { key: string }) => { input(key) })
  compositionEndHandler = (event: CompositionEvent) => { input(event.data) }
  terminal.element?.addEventListener('compositionend', compositionEndHandler)
  documentKeydownHandler = (e: KeyboardEvent) => {
    if (e.ctrlKey && e.shiftKey && e.code === 'KeyC') { document.execCommand('copy'); e.preventDefault() }
    if (e.ctrlKey && e.shiftKey && e.code === 'KeyV') {
      navigator.clipboard.readText().then((text: string) => { input(text) })
      e.preventDefault()
    }
  }
  document.addEventListener('keydown', documentKeydownHandler)
}

function handleTerminalMessage(action: string, data: unknown) {
  switch (action) {
    case "terminal:output": {
      const output = typeof data === 'string'
        ? data
        : data && typeof data === 'object' && 'data' in data
          ? String((data as { data?: unknown }).data ?? '')
          : ''
      terminal.write(output)
      break
    }
    case "terminal:ready":
      terminalSessionPhase = 'active'
      terminalCloseSent = false
      terminal_login.value = true
      ready()
      break
    case "terminal:login_failed":
      terminalSessionPhase = 'idle'
      terminalCloseSent = false
      terminal_login.value = false
      message.showError(null, t('node.control.terminal.loginFailed'))
      break
    case "terminal:error": {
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

function input(key: string) { send({ action: 'terminal:input', data: key }) }

function send_line() { input(resend.value + "\r"); resend.value = '' }

function sendRequest(action: string, data: unknown = {}) {
  if (action === 'terminal:close') return closeTerminalOnce()
  const sent = props.client.send(action, data)
  if (action === 'terminal:login' && sent) {
    terminalSessionPhase = 'opening'
    terminalCloseSent = false
  }
  return sent
}

function send(data: { action: string; data?: unknown }) {
  return sendRequest(data.action, data.data)
}

/**
 * 终端运行在页面共享的 NodeControlPort 上；切换面板不会断开该控制连接。
 * 因此组件必须显式释放自己创建或正在创建的服务端终端，并保证每个会话
 * 最多发送一次 close。未成功发出 login 的表单不拥有服务端会话，无需关闭。
 */
function closeTerminalOnce(): boolean {
  if (
    terminalCloseSent
    || (terminalSessionPhase !== 'opening' && terminalSessionPhase !== 'active')
  ) return false
  terminalCloseSent = true
  terminalSessionPhase = 'closed'
  terminal_login.value = false
  // close_terminal 是无 payload 动作；传入空对象会让通用 consumer 误按
  // 二参数 handler 调用，无法真正释放后端终端。
  return props.client.send('terminal:close')
}

const controlUnsubscribers: Array<() => void> = []

onMounted(() => {
  init()
  if (props.os === "Windows") {
    terminal_login.value = send({ action: 'terminal:login', data: {} })
  }
  controlUnsubscribers.push(
    props.client.subscribe('terminal:output', (data) => handleTerminalMessage('terminal:output', data)),
    props.client.subscribe('terminal:ready', (data) => handleTerminalMessage('terminal:ready', data)),
    props.client.subscribe('terminal:login_failed', (data) => handleTerminalMessage('terminal:login_failed', data)),
    props.client.subscribe('terminal:error', (data) => handleTerminalMessage('terminal:error', data)),
  )
})

onUnmounted(() => {
  closeTerminalOnce()
  controlUnsubscribers.splice(0).forEach(unsubscribe => unsubscribe())
  window.removeEventListener('resize', resize)
  keyDisposable?.dispose()
  keyDisposable = null
  if (compositionEndHandler) terminal?.element?.removeEventListener('compositionend', compositionEndHandler)
  compositionEndHandler = null
  if (documentKeydownHandler) document.removeEventListener('keydown', documentKeydownHandler)
  documentKeydownHandler = null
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
  <v-sheet class="terminal-sheet" min-height="320" width="100%">
    <node-offline-overlay :flag="!online"/>
    <div class="terminal_box" v-show="terminal_login && online">
      <div id="terminal" ref="terminalRef"></div>
      <v-row class="terminal_input_bar d-flex align-center">
        <v-col class="flex-grow-1">
          <v-text-field
            clearable
            :label="$t('node.control.terminal.commandInput')"
            v-model="resend"
            hide-details
          >
          </v-text-field>
        </v-col>
        <v-col cols="auto">
          <v-btn
            prepend-icon="$vuetify"
            variant="tonal"
            @click="send_line">
            {{ $t('node.control.terminal.send') }}
          </v-btn>
        </v-col>
      </v-row>
    </div>
    <div class="terminal-login" v-show="!terminal_login && online">
      <terminalLogin :send-request="sendRequest"></terminalLogin>
    </div>
  </v-sheet>
</template>

<style scoped>
@font-face {
  font-family: 'NotoSansSC-Medium';
  src: url('@/assets/fonts/NotoSansSC-Medium.otf');
}

/*
 * 终端高度跟随视口而不是固定 75vh：面板本身已有外层留白与页头，
 * 固定视口单位会在矮窗口下超出工作区被裁切。
 */
.terminal-sheet {
  height: clamp(320px, calc(100dvh - 360px), 800px);
}

#terminal {
  font-family: 'NotoSansSC-Medium', 'Courier New', Courier, monospace;
  font-size: 16px;
  line-height: 1.5;
  background-color: #272822;
  color: #F8F8F2;
}

.terminal_box {
  height: 100%;

  #terminal {
    height: calc(100% - 80px);
  }

  .terminal_input_bar {
    margin-top: 10px;
    height: 80px;
  }
}

.terminal-login {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>

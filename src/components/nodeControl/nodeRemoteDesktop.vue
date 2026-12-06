<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Guacamole from "guacamole-common-js"
import NodeOfflineOverlay from '@/components/nodeControl/nodeOfflineOverlay.vue'
import message from "@/scripts/utils/message"
import { getApiMessage } from "@/scripts/utils/apiMessage"
import { closeRemoteDesktopSessionApi, createRemoteDesktopConnectTicketApi, createRemoteDesktopSessionApi } from "@/shared/api/node_manager"
import type { NodeControlPort } from '@/modules/nodes/node-control/api/NodeControlClient'
import type { NodeControlMessage } from '@/modules/nodes/node-control/protocol'

const CLIENT_STATE_KEY: Record<number, string> = { 0: "idle", 1: "connecting", 2: "waitingRemote", 3: "connected", 4: "disconnecting", 5: "disconnected" }

interface RemoteDesktopSession {
  session_id: string
  token?: string
  connect_url?: string
  client_gateway_url?: string
}

interface RemoteDesktopTicket {
  gateway_url?: string
  connect_token?: string
}

interface ApiResponse<T> {
  data?: T
}

interface RemoteDesktopPayload extends Record<string, unknown> {
  session_id?: string
  message?: string
  msg?: string
  msgKey?: string
  messageKey?: string
}

interface RemoteDesktopMessage {
  action?: string
  data?: RemoteDesktopPayload
}

interface GuacamoleStatus {
  message?: string
}

interface GuacamoleDisplay {
  getElement(): HTMLElement
  getWidth(): number
  getHeight(): number
  scale(value: number): void
  onresize?: () => void
}

interface GuacamoleTunnel {
  onerror?: (status: GuacamoleStatus) => void
}

interface GuacamoleClient {
  getDisplay(): GuacamoleDisplay
  onstatechange?: (state: number) => void
  onerror?: (status: GuacamoleStatus) => void
  connect(query: string): void
  disconnect(): void
  sendMouseState(mouseState: unknown, relative?: boolean): void
  sendKeyEvent(pressed: 0 | 1, keysym: number): void
  sendSize(width: number, height: number): void
}

interface GuacamoleKeyboard {
  onkeydown?: (keysym: number) => boolean
  onkeyup?: (keysym: number) => void
  reset(): void
}

interface GuacamoleMouse {
  onmousedown?: (mouseState: unknown) => void
  onmouseup?: (mouseState: unknown) => void
  onmousemove?: (mouseState: unknown) => void
  reset(): void
}

interface GuacamoleModule {
  WebSocketTunnel: new (url: string) => GuacamoleTunnel
  Client: new (tunnel: GuacamoleTunnel) => GuacamoleClient
  Mouse: new (element: HTMLElement) => GuacamoleMouse
  Keyboard: new (element: HTMLElement) => GuacamoleKeyboard
}

const Guac = Guacamole as unknown as GuacamoleModule

const { t } = useI18n()

const props = withDefaults(defineProps<{
  client: NodeControlPort
  node_uuid: string
  online: boolean
  os?: string
}>(), { os: "" })

const viewport = ref<HTMLElement | null>(null)
const display = ref<HTMLElement | null>(null)

const protocol = ref<string>("rdp")
const host = ref<string>("127.0.0.1")
const port = ref<number>(3389)
const username = ref<string>("")
const password = ref<string>("")
const domain = ref<string>("")
const security = ref<string>("any")
const dpi = ref<number>(96)
const fitMode = ref<string>("contain")
const loading = ref<boolean>(false)
const connected = ref<boolean>(false)
const waitingNode = ref<boolean>(false)
const statusKey = ref<string | null>("notConnected")
const statusPayload = ref<Record<string, unknown> | null>(null)
const _statusText = ref<string>("")
const session = ref<RemoteDesktopSession | null>(null)
let client: GuacamoleClient | null = null
let tunnel: GuacamoleTunnel | null = null
let keyboard: GuacamoleKeyboard | null = null
let mouse: GuacamoleMouse | null = null
let resizeObserver: ResizeObserver | null = null

const isRdp = computed(() => protocol.value === "rdp")
const isVnc = computed(() => protocol.value === "vnc")
const displayDisabled = computed(() => !props.online || loading.value || connected.value)
const statusText = computed(() => statusKey.value ? t(`node.control.remoteDesktop.states.${statusKey.value}`, statusPayload.value || {}) : _statusText.value)
const fitOptions = computed(() => [
  { title: t('node.control.remoteDesktop.fit.contain'), value: 'contain' },
  { title: t('node.control.remoteDesktop.fit.actual'), value: 'actual' },
])

function setStatus(key: string, payload: Record<string, unknown> | null = null) { statusKey.value = key; statusPayload.value = payload; _statusText.value = "" }
function updatePortByProtocol() { port.value = protocol.value === "rdp" ? 3389 : 5900 }

function onControlMessage(data: unknown, messageEnvelope: NodeControlMessage) {
  const payload = data && typeof data === 'object' && !Array.isArray(data)
    ? data as RemoteDesktopPayload
    : {}
  if (session.value && payload.session_id && payload.session_id !== session.value.session_id) return
  switch (messageEnvelope.action) {
    case "remote_desktop:session_created":
      session.value = {
        ...(session.value || { session_id: String(payload.session_id || '') }),
        ...(payload as Partial<RemoteDesktopSession>),
      }
      break
    case "remote_desktop:ready": waitingNode.value = false; setStatus("nodeReady"); break
    case "remote_desktop:error":
      loading.value = false; waitingNode.value = false
      if (payload.message || payload.msg || payload.msgKey || payload.messageKey) {
        const errorMessage = getApiMessage(payload, 'node.control.remoteDesktop.status.prepareFailed')
        message.showError(null, errorMessage); statusKey.value = null; _statusText.value = errorMessage
      } else { setStatus("prepareFailed"); message.showError(null, statusText.value) }
      break
    case "remote_desktop:closed": disconnect(true); setStatus("sessionClosed"); break
  }
}

async function createSession() {
  loading.value = true; waitingNode.value = true; setStatus("creatingSession")
  try {
    const res = await createRemoteDesktopSessionApi(props.node_uuid, { protocol: protocol.value, host: host.value, port: port.value }) as ApiResponse<RemoteDesktopSession>
    if (!res.data) throw new Error(t('node.control.remoteDesktop.status.createFailed'))
    session.value = res.data; setStatus("waitingNodeForward"); return res.data
  } catch (e: unknown) {
    loading.value = false; waitingNode.value = false
    if (e instanceof Error && e.message) { statusKey.value = null; _statusText.value = e.message } else { setStatus("createFailed") }
    throw e
  }
}

async function createConnectTicket(s: RemoteDesktopSession) {
  const size = currentViewportSize()
  const res = await createRemoteDesktopConnectTicketApi(props.node_uuid, s.session_id, {
    token: s.token, width: size.width, height: size.height, dpi: dpi.value,
    username: username.value, password: password.value, domain: domain.value, security: security.value,
  }) as ApiResponse<RemoteDesktopTicket>
  const ticket = res.data || {}
  return { gatewayUrl: ticket.gateway_url || s.connect_url || s.client_gateway_url || '', connectToken: ticket.connect_token || '' }
}

async function connect() {
  if (!props.online || loading.value || connected.value) return
  resetDisplay()
  try {
    const s = await createSession()
    const ticket = await createConnectTicket(s)
    openGuacamoleClient(ticket.gatewayUrl, ticket.connectToken)
  } catch (e) { loading.value = false; waitingNode.value = false }
}

function openGuacamoleClient(gatewayUrl: string, connectToken: string) {
  if (!gatewayUrl || !connectToken) { loading.value = false; setStatus("addressIncomplete"); message.showError(null, statusText.value); return }
  setStatus("connectingStream")
  tunnel = new Guac.WebSocketTunnel(gatewayUrl)
  client = new Guac.Client(tunnel)
  const d = client.getDisplay()
  const displayElement = d.getElement()
  displayElement.classList.add("guac-display")
  if (display.value) { display.value.innerHTML = ""; display.value.appendChild(displayElement) }
  d.onresize = () => scaleDisplay()
  client.onstatechange = (state: number) => {
    setStatus(CLIENT_STATE_KEY[state] || "unknown")
    if (state === 3) { connected.value = true; loading.value = false; waitingNode.value = false; bindInput(displayElement); scaleDisplay() }
    if (state === 5) { connected.value = false; loading.value = false; waitingNode.value = false }
  }
  client.onerror = (status: GuacamoleStatus) => {
    if (status.message) { statusKey.value = null; _statusText.value = status.message } else { setStatus("connectionError") }
    loading.value = false; waitingNode.value = false; message.showError(null, statusKey.value ? statusText.value : _statusText.value)
  }
  tunnel.onerror = (status: GuacamoleStatus) => {
    if (status.message) { statusKey.value = null; _statusText.value = status.message } else { setStatus("gatewayError") }
    loading.value = false; waitingNode.value = false; message.showError(null, statusKey.value ? statusText.value : _statusText.value)
  }
  client.connect(`connect_token=${encodeURIComponent(connectToken)}`)
  installResizeObserver()
  window.addEventListener("beforeunload", disconnect)
}

function bindInput(displayElement: HTMLElement) {
  if (mouse || keyboard) return
  displayElement.tabIndex = 0; displayElement.focus()
  mouse = new Guac.Mouse(displayElement)
  mouse.onmousedown = mouse.onmouseup = mouse.onmousemove = (mouseState: unknown) => { if (client) client.sendMouseState(mouseState, true) }
  keyboard = new Guac.Keyboard(displayElement)
  keyboard.onkeydown = (keysym: number) => { if (client) client.sendKeyEvent(1, keysym); return false }
  keyboard.onkeyup = (keysym: number) => { if (client) client.sendKeyEvent(0, keysym) }
}

function installResizeObserver() {
  if (resizeObserver || !viewport.value) return
  resizeObserver = new ResizeObserver(() => {
    scaleDisplay()
    if (connected.value && client) { const size = currentViewportSize(); client.sendSize(size.width, size.height) }
  })
  resizeObserver.observe(viewport.value)
}

function currentViewportSize() {
  const rect = viewport.value?.getBoundingClientRect()
  return { width: Math.max(640, Math.floor(rect?.width || 1280)), height: Math.max(480, Math.floor(rect?.height || 720)) }
}

function scaleDisplay() {
  if (!client || !viewport.value) return
  const d = client.getDisplay()
  const w = d.getWidth(), h = d.getHeight()
  if (!w || !h) return
  const scale = fitMode.value === "actual" ? 1 : Math.min(viewport.value.clientWidth / w, viewport.value.clientHeight / h)
  d.scale(Math.max(0.1, Math.min(scale, 4)))
}

function resetDisplay() {
  if (display.value) display.value.innerHTML = ""
  connected.value = false; client = null; tunnel = null; keyboard = null; mouse = null
}

async function disconnect(skipApi: boolean | Event = false) {
  const shouldCallApi = skipApi !== true
  window.removeEventListener("beforeunload", disconnect)
  if (resizeObserver) { resizeObserver.disconnect(); resizeObserver = null }
  if (keyboard) keyboard.reset()
  if (mouse) mouse.reset()
  if (client) { try { client.disconnect() } catch (e) { console.warn(e) } }
  const sessionId = session.value?.session_id
  resetDisplay(); loading.value = false; waitingNode.value = false; setStatus("disconnected"); session.value = null
  if (shouldCallApi && sessionId) { try { await closeRemoteDesktopSessionApi(props.node_uuid, sessionId) } catch (e) { console.warn(e) } }
}

function focusDisplay() { const element = client?.getDisplay()?.getElement(); if (element) element.focus() }

let unsubscribeControlMessages: (() => void) | null = null

onMounted(() => {
  unsubscribeControlMessages = props.client.subscribeAll(onControlMessage)
  updatePortByProtocol()
})
onUnmounted(() => {
  disconnect(true)
  unsubscribeControlMessages?.()
  unsubscribeControlMessages = null
})
watch(protocol, () => { updatePortByProtocol() })
watch(fitMode, () => { scaleDisplay() })
watch(() => props.online, (val) => { if (!val) disconnect() })
</script>

<template>
  <!--
    最小高度只属于「可操作状态」：离线时只需要一条状态提示，
    若仍保留 620px 的内容高度，会在面板内撑出无意义的滚动条。
  -->
  <v-sheet class="remote-desktop" :min-height="online ? 620 : undefined">
    <!--
      离线时只呈现离线态：协议选择、凭据表单、连接按钮和画布都需要节点
      实时连接，渲染它们既会误导（看起来可以连），也会把整块面板撑出滚动条。
    -->
    <node-offline-overlay v-if="!online" :flag="true" />

    <template v-else>
    <div class="remote-toolbar">
      <v-btn-toggle
        v-model="protocol"
        mandatory
        density="comfortable"
        variant="outlined"
        divided
        :disabled="displayDisabled"
      >
        <v-btn value="rdp">RDP</v-btn>
        <v-btn value="vnc">VNC</v-btn>
      </v-btn-toggle>

      <v-text-field
        v-model="host"
        :label="$t('node.control.remoteDesktop.fields.host')"
        density="compact"
        hide-details
        variant="outlined"
        class="host-input"
        :disabled="displayDisabled"
      />
      <v-text-field
        v-model.number="port"
        :label="$t('node.control.remoteDesktop.fields.port')"
        type="number"
        density="compact"
        hide-details
        variant="outlined"
        class="port-input"
        :disabled="displayDisabled"
      />
      <v-text-field
        v-model="username"
        :label="$t('node.control.remoteDesktop.fields.username')"
        density="compact"
        hide-details
        variant="outlined"
        class="user-input"
        :disabled="displayDisabled || isVnc"
      />
      <v-text-field
        v-model="password"
        :label="$t('node.control.remoteDesktop.fields.password')"
        type="password"
        density="compact"
        hide-details
        variant="outlined"
        class="user-input"
        :disabled="displayDisabled"
      />
      <v-text-field
        v-model="domain"
        :label="$t('node.control.remoteDesktop.fields.domain')"
        density="compact"
        hide-details
        variant="outlined"
        class="domain-input"
        :disabled="displayDisabled || !isRdp"
      />
      <v-select
        v-model="fitMode"
        :label="$t('node.control.remoteDesktop.fields.scaling')"
        density="compact"
        hide-details
        variant="outlined"
        class="fit-input"
        :items="fitOptions"
      />

      <v-btn
        color="primary"
        prepend-icon="mdi-monitor-screenshot"
        :loading="loading"
        :disabled="!online || connected"
        @click="connect"
      >
        {{ $t('node.control.remoteDesktop.actions.connect') }}
      </v-btn>
      <v-btn
        color="error"
        variant="tonal"
        prepend-icon="mdi-close-network"
        :disabled="!connected && !session"
        @click="disconnect(false)"
      >
        {{ $t('node.control.remoteDesktop.actions.disconnect') }}
      </v-btn>
    </div>

    <div class="remote-status">
      <v-chip size="small" :color="connected ? 'success' : waitingNode ? 'warning' : ''" variant="tonal">
        {{ statusText }}
      </v-chip>
      <span v-if="session" class="session-id">{{ $t('node.control.remoteDesktop.session', { id: session.session_id }) }}</span>
    </div>

    <div ref="viewport" class="remote-viewport" @click="focusDisplay">
      <div v-if="!client" class="empty-state">
        <v-icon icon="mdi-monitor-eye" size="56"/>
        <span>{{ $t('node.control.remoteDesktop.empty') }}</span>
      </div>
      <div ref="display" class="remote-display"></div>
    </div>
    </template>
  </v-sheet>
</template>

<style scoped>
.remote-desktop {
  position: relative;
  width: 100%;
}

.remote-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  margin-bottom: 12px;
}

.host-input {
  min-width: 170px;
  max-width: 230px;
}

.port-input {
  width: 108px;
}

.user-input {
  min-width: 150px;
  max-width: 200px;
}

.domain-input {
  width: 120px;
}

.fit-input {
  width: 140px;
}

.remote-status {
  display: flex;
  gap: 12px;
  align-items: center;
  min-height: 32px;
  margin-bottom: 8px;
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-size: 13px;
}

.session-id {
  max-width: 420px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.remote-viewport {
  position: relative;
  width: 100%;
  height: 72vh;
  min-height: 460px;
  max-height: 900px;
  overflow: auto;
  background: #101418;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.remote-display {
  min-width: 100%;
  min-height: 100%;
  display: flex;
  align-items: flex-start;
  justify-content: center;
}

.empty-state {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.72);
}

:deep(.guac-display) {
  outline: none;
  transform-origin: top left;
}

@media screen and (max-width: 900px) {
  .remote-toolbar {
    align-items: stretch;
  }

  .host-input,
  .user-input,
  .domain-input,
  .fit-input,
  .port-input {
    width: 100%;
    max-width: none;
  }

  .remote-viewport {
    height: 64vh;
  }
}
</style>

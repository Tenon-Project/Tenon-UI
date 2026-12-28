<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Guacamole from 'guacamole-common-js'
import NodeOfflineOverlay from '@/components/nodeControl/nodeOfflineOverlay.vue'
import message from '@/scripts/utils/message'
import { getApiMessage } from '@/scripts/utils/apiMessage'
import { closeRemoteDesktopSessionApi, createRemoteDesktopConnectTicketApi, createRemoteDesktopSessionApi } from '@/shared/api/node_manager'
import type { NodeControlPort } from '@/modules/nodes/node-control/api/NodeControlClient'
import type { NodeControlMessage } from '@/modules/nodes/node-control/protocol'

const CLIENT_STATE_KEY: Record<number, string> = { 0: 'idle', 1: 'connecting', 2: 'waitingRemote', 3: 'connected', 4: 'disconnecting', 5: 'disconnected' }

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

interface ApiResponse<T> { data?: T }
interface RemoteDesktopPayload extends Record<string, unknown> { session_id?: string; message?: string; msg?: string; msgKey?: string; messageKey?: string }
interface GuacamoleStatus { message?: string }
interface GuacamoleDisplay { getElement(): HTMLElement; getWidth(): number; getHeight(): number; scale(value: number): void; onresize?: () => void }
interface GuacamoleTunnel { onerror?: (status: GuacamoleStatus) => void }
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
interface GuacamoleKeyboard { onkeydown?: (keysym: number) => boolean; onkeyup?: (keysym: number) => void; reset(): void }
interface GuacamoleMouse { onmousedown?: (mouseState: unknown) => void; onmouseup?: (mouseState: unknown) => void; onmousemove?: (mouseState: unknown) => void; reset(): void }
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
}>(), { os: '' })

const sheetRef = ref<HTMLElement | null>(null)
const viewport = ref<HTMLElement | null>(null)
const display = ref<HTMLElement | null>(null)

const protocol = ref<string>('rdp')
const host = ref<string>('127.0.0.1')
const port = ref<number>(3389)
const username = ref<string>('')
const password = ref<string>('')
const domain = ref<string>('')
const security = ref<string>('any')
const dpi = ref<number>(96)
const fitMode = ref<string>('contain')
const showPassword = ref<boolean>(false)
const loading = ref<boolean>(false)
const connected = ref<boolean>(false)
const hasClient = ref<boolean>(false)
const waitingNode = ref<boolean>(false)
const isFullscreen = ref<boolean>(false)
const statusKey = ref<string | null>('notConnected')
const statusPayload = ref<Record<string, unknown> | null>(null)
const _statusText = ref<string>('')
const session = ref<RemoteDesktopSession | null>(null)

let client: GuacamoleClient | null = null
let tunnel: GuacamoleTunnel | null = null
let keyboard: GuacamoleKeyboard | null = null
let mouse: GuacamoleMouse | null = null
let resizeObserver: ResizeObserver | null = null
let fullscreenHandler: (() => void) | null = null

const isRdp = computed(() => protocol.value === 'rdp')
const isActiveSession = computed(() => connected.value || loading.value || hasClient.value || Boolean(session.value))
const statusText = computed(() => statusKey.value ? t(`node.control.remoteDesktop.states.${statusKey.value}`, statusPayload.value || {}) : _statusText.value)
const fitOptions = computed(() => [
  { title: t('node.control.remoteDesktop.fit.contain'), value: 'contain' },
  { title: t('node.control.remoteDesktop.fit.actual'), value: 'actual' },
])

function setStatus(key: string, payload: Record<string, unknown> | null = null) { statusKey.value = key; statusPayload.value = payload; _statusText.value = '' }
function updatePortByProtocol() { port.value = protocol.value === 'rdp' ? 3389 : 5900 }

function onControlMessage(data: unknown, messageEnvelope: NodeControlMessage) {
  const payload = data && typeof data === 'object' && !Array.isArray(data) ? data as RemoteDesktopPayload : {}
  if (session.value && payload.session_id && payload.session_id !== session.value.session_id) return
  switch (messageEnvelope.action) {
    case 'remote_desktop:session_created':
      session.value = { ...(session.value || { session_id: String(payload.session_id || '') }), ...(payload as Partial<RemoteDesktopSession>) }
      break
    case 'remote_desktop:ready': waitingNode.value = false; setStatus('nodeReady'); break
    case 'remote_desktop:error':
      loading.value = false; waitingNode.value = false
      if (payload.message || payload.msg || payload.msgKey || payload.messageKey) {
        const errorMessage = getApiMessage(payload, 'node.control.remoteDesktop.status.prepareFailed')
        message.showError(null, errorMessage); statusKey.value = null; _statusText.value = errorMessage
      } else { setStatus('prepareFailed'); message.showError(null, statusText.value) }
      break
    case 'remote_desktop:closed': disconnect(true); setStatus('sessionClosed'); break
  }
}

async function createSession() {
  loading.value = true; waitingNode.value = true; setStatus('creatingSession')
  try {
    const res = await createRemoteDesktopSessionApi(props.node_uuid, { protocol: protocol.value, host: host.value, port: port.value }) as ApiResponse<RemoteDesktopSession>
    if (!res.data) throw new Error(t('node.control.remoteDesktop.status.createFailed'))
    session.value = res.data; setStatus('waitingNodeForward'); return res.data
  } catch (e: unknown) {
    loading.value = false; waitingNode.value = false
    if (e instanceof Error && e.message) { statusKey.value = null; _statusText.value = e.message } else { setStatus('createFailed') }
    throw e
  }
}

async function createConnectTicket(s: RemoteDesktopSession) {
  const size = currentViewportSize()
  const res = await createRemoteDesktopConnectTicketApi(props.node_uuid, s.session_id, {
    token: s.token, width: size.width, height: size.height, dpi: dpi.value,
    username: isRdp.value ? username.value : '', password: password.value, domain: isRdp.value ? domain.value : '', security: security.value,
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
  } catch { loading.value = false; waitingNode.value = false }
}

function openGuacamoleClient(gatewayUrl: string, connectToken: string) {
  if (!gatewayUrl || !connectToken) { loading.value = false; setStatus('addressIncomplete'); message.showError(null, statusText.value); return }
  setStatus('connectingStream')
  tunnel = new Guac.WebSocketTunnel(gatewayUrl)
  client = new Guac.Client(tunnel)
  hasClient.value = true
  const d = client.getDisplay()
  const displayElement = d.getElement()
  displayElement.classList.add('guac-display')
  if (display.value) { display.value.innerHTML = ''; display.value.appendChild(displayElement) }
  d.onresize = () => scaleDisplay()
  client.onstatechange = (state: number) => {
    setStatus(CLIENT_STATE_KEY[state] || 'unknown')
    if (state === 3) { connected.value = true; loading.value = false; waitingNode.value = false; bindInput(displayElement); scaleDisplay() }
    if (state === 5) { connected.value = false; loading.value = false; waitingNode.value = false }
  }
  client.onerror = (status: GuacamoleStatus) => {
    if (status.message) { statusKey.value = null; _statusText.value = status.message } else { setStatus('connectionError') }
    loading.value = false; waitingNode.value = false; message.showError(null, statusKey.value ? statusText.value : _statusText.value)
  }
  tunnel.onerror = (status: GuacamoleStatus) => {
    if (status.message) { statusKey.value = null; _statusText.value = status.message } else { setStatus('gatewayError') }
    loading.value = false; waitingNode.value = false; message.showError(null, statusKey.value ? statusText.value : _statusText.value)
  }
  client.connect(`connect_token=${encodeURIComponent(connectToken)}`)
  installResizeObserver()
  window.addEventListener('beforeunload', disconnect)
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

function sendCtrlAltDel() {
  if (!client || !connected.value) return
  const CTRL = 0xffe3, ALT = 0xffe9, DEL = 0xffff
  client.sendKeyEvent(1, CTRL)
  client.sendKeyEvent(1, ALT)
  client.sendKeyEvent(1, DEL)
  client.sendKeyEvent(0, DEL)
  client.sendKeyEvent(0, ALT)
  client.sendKeyEvent(0, CTRL)
}

async function toggleFullscreen() {
  const target = sheetRef.value
  if (!target || typeof document === 'undefined') return
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (target.requestFullscreen) await target.requestFullscreen()
  } catch { /* ignore */ }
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
  const scale = fitMode.value === 'actual' ? 1 : Math.min(viewport.value.clientWidth / w, viewport.value.clientHeight / h)
  d.scale(Math.max(0.1, Math.min(scale, 4)))
}

function resetDisplay() {
  if (display.value) display.value.innerHTML = ''
  connected.value = false; hasClient.value = false; client = null; tunnel = null; keyboard = null; mouse = null
}

async function disconnect(skipApi: boolean | Event = false) {
  const shouldCallApi = skipApi !== true
  window.removeEventListener('beforeunload', disconnect)
  if (resizeObserver) { resizeObserver.disconnect(); resizeObserver = null }
  if (keyboard) keyboard.reset()
  if (mouse) mouse.reset()
  if (client) { try { client.disconnect() } catch (e) { console.warn(e) } }
  const sessionId = session.value?.session_id
  resetDisplay(); loading.value = false; waitingNode.value = false; setStatus('disconnected'); session.value = null
  if (shouldCallApi && sessionId) { try { await closeRemoteDesktopSessionApi(props.node_uuid, sessionId) } catch (e) { console.warn(e) } }
}

function focusDisplay() { const element = client?.getDisplay()?.getElement(); if (element) element.focus() }

let unsubscribeControlMessages: (() => void) | null = null

onMounted(() => {
  unsubscribeControlMessages = props.client.subscribeAll(onControlMessage)
  updatePortByProtocol()
  fullscreenHandler = () => { isFullscreen.value = Boolean(document.fullscreenElement); scaleDisplay() }
  document.addEventListener('fullscreenchange', fullscreenHandler)
})
onUnmounted(() => {
  disconnect(true)
  unsubscribeControlMessages?.()
  unsubscribeControlMessages = null
  if (fullscreenHandler) document.removeEventListener('fullscreenchange', fullscreenHandler)
})
watch(protocol, () => { updatePortByProtocol() })
watch(fitMode, () => { scaleDisplay() })
watch(() => props.online, (val) => { if (!val) disconnect() })
</script>

<template>
  <v-sheet ref="sheetRef" class="remote-desktop" :min-height="online ? 520 : undefined">
    <node-offline-overlay v-if="!online" :flag="true" />

    <template v-else>
      <!-- 状态 1：未连接时居中呈现精简连接卡片（VNC 模式下隐藏用户名与域字段） -->
      <div v-if="!isActiveSession" class="remote-connect-stage" data-testid="remote-desktop-connect-card">
        <v-card variant="outlined" class="remote-connect-card">
          <v-card-text class="d-flex flex-column ga-4 pa-6">
            <div class="d-flex align-center justify-space-between ga-3">
              <div class="d-flex align-center ga-3">
                <v-avatar color="primary" variant="tonal" rounded="lg" size="40">
                  <v-icon icon="mdi-remote-desktop" />
                </v-avatar>
                <div>
                  <h3 class="text-subtitle-1 font-weight-bold mb-0">{{ $t('node.control.tabs.remoteDesktop') }}</h3>
                  <span class="text-caption text-medium-emphasis">{{ statusText }}</span>
                </div>
              </div>
              <v-btn-toggle v-model="protocol" mandatory density="compact" variant="outlined" divided color="primary">
                <v-btn value="rdp" size="small">RDP</v-btn>
                <v-btn value="vnc" size="small">VNC</v-btn>
              </v-btn-toggle>
            </div>

            <div class="remote-connect-grid">
              <v-text-field v-model="host" :label="$t('node.control.remoteDesktop.fields.host')" density="compact" hide-details variant="outlined" />
              <v-text-field v-model.number="port" :label="$t('node.control.remoteDesktop.fields.port')" type="number" density="compact" hide-details variant="outlined" />
            </div>

            <div v-if="isRdp" class="remote-connect-grid">
              <v-text-field v-model="username" :label="$t('node.control.remoteDesktop.fields.username')" density="compact" hide-details variant="outlined" />
              <v-text-field v-model="domain" :label="$t('node.control.remoteDesktop.fields.domain')" density="compact" hide-details variant="outlined" />
            </div>

            <v-text-field
              v-model="password"
              :label="$t('node.control.remoteDesktop.fields.password')"
              :type="showPassword ? 'text' : 'password'"
              :append-inner-icon="showPassword ? 'mdi-eye-off' : 'mdi-eye'"
              density="compact"
              hide-details
              variant="outlined"
              @click:append-inner="showPassword = !showPassword"
              @keyup.enter="connect"
            />

            <div class="d-flex align-center justify-space-between ga-3">
              <v-select v-model="fitMode" :label="$t('node.control.remoteDesktop.fields.scaling')" density="compact" hide-details variant="outlined" :items="fitOptions" style="max-width: 180px" />
              <v-btn color="primary" variant="flat" prepend-icon="mdi-monitor-screenshot" :loading="loading" @click="connect">
                {{ $t('node.control.remoteDesktop.actions.connect') }}
              </v-btn>
            </div>
          </v-card-text>
        </v-card>
      </div>

      <!-- 状态 2：会话进行中，收起连接表单为单行紧凑状态条 + 全高画布 -->
      <div v-else class="remote-session-workspace" data-testid="remote-desktop-session-bar">
        <div class="remote-session-bar">
          <div class="d-flex align-center flex-wrap ga-2">
            <v-chip size="x-small" :color="connected ? 'success' : waitingNode ? 'warning' : 'info'" variant="tonal">
              {{ statusText }}
            </v-chip>
            <v-chip size="x-small" variant="outlined">{{ protocol.toUpperCase() }} · {{ host }}:{{ port }}</v-chip>
          </div>
          <div class="d-flex align-center ga-1">
            <v-select v-model="fitMode" density="compact" hide-details variant="outlined" :items="fitOptions" style="width: 130px" />
            <v-btn size="x-small" variant="tonal" :disabled="!connected" @click="sendCtrlAltDel">Ctrl+Alt+Del</v-btn>
            <v-btn size="x-small" variant="text" :icon="isFullscreen ? 'mdi-fullscreen-exit' : 'mdi-fullscreen'" @click="toggleFullscreen" />
            <v-btn size="x-small" color="error" variant="tonal" prepend-icon="mdi-close-network" @click="disconnect(false)">
              {{ $t('node.control.remoteDesktop.actions.disconnect') }}
            </v-btn>
          </div>
        </div>

        <div ref="viewport" class="remote-viewport" @click="focusDisplay">
          <div v-if="!hasClient" class="empty-state">
            <v-progress-circular v-if="loading" indeterminate color="primary" />
            <StateIllustration name="no-remote-session" :width="168" v-else />
            <span>{{ statusText || $t('node.control.remoteDesktop.empty') }}</span>
          </div>
          <div ref="display" class="remote-display" />
        </div>
      </div>
    </template>
  </v-sheet>
</template>

<style scoped>
.remote-desktop {
  position: relative;
  width: 100%;
  display: flex;
  flex-direction: column;
}

.remote-connect-stage {
  min-height: 460px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.remote-connect-card {
  width: min(480px, 100%);
  border-radius: 12px;
}

.remote-connect-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.8fr) minmax(0, 1fr);
  gap: 10px;
}

.remote-session-workspace {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.remote-session-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.remote-viewport {
  position: relative;
  width: 100%;
  height: clamp(460px, calc(100dvh - 280px), 920px);
  overflow: auto;
  background: #101418;
  border-radius: 8px;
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

@media (max-width: 560px) {
  .remote-connect-grid {
    grid-template-columns: 1fr;
  }
}
</style>

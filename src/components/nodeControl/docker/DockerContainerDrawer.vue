<script setup lang="ts">
/**
 * DockerContainerDrawer — 容器详情侧拉面板。
 *
 * 参照 Docker Desktop 的容器详情页组织：顶部是名称/状态与主操作，
 * 下面按「资源占用 → 端口与网络 → 运行信息」分组，避免把全部字段堆进
 * 一张平铺的键值表。数据由父面板下发，本组件只负责渲染与事件上抛。
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import format from '@/scripts/utils/format'
import {
  canStartDockerContainer,
  dockerMemoryPercent,
  formatDockerPort,
  isDockerRunning,
  normalizeDockerPorts,
  type DockerRawPorts,
  type DockerResourceUsage,
} from '@/modules/nodes/node-control/dockerFormat'

/** 容器载荷（节点返回的 summary 字段子集）。 */
export interface DockerDrawerContainer {
  readonly id?: string
  readonly short_id?: string
  readonly name?: string
  readonly image?: string
  readonly status?: string
  readonly created?: string
  readonly started_at?: string
  readonly restart_count?: number | null
  readonly exit_code?: number | null
  readonly ports?: DockerRawPorts
  readonly networks?: Record<string, unknown> | null
  readonly labels?: Record<string, unknown> | null
}

const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(defineProps<{
  /** 展示的容器；为 null 时不渲染内容。 */
  container: DockerDrawerContainer | null
  /** 该容器的实时资源用量。 */
  usage?: DockerResourceUsage | null
  /** 当前是否有针对该容器的请求在途。 */
  busy?: boolean
}>(), {
  usage: null,
  busy: false,
})

const emit = defineEmits<{
  action: [operation: string]
  logs: []
  exec: []
  refresh: []
}>()

const { t } = useI18n()

const ports = computed(() => normalizeDockerPorts(props.container?.ports))
const running = computed(() => isDockerRunning(props.container?.status))
const canStart = computed(() => canStartDockerContainer(props.container?.status))
const memoryPercent = computed(() => dockerMemoryPercent(
  props.usage?.memoryUsage ?? null,
  props.usage?.memoryLimit ?? null,
))

/** 网络名列表。 */
const networkNames = computed(() => Object.keys(props.container?.networks || {}))

/** 状态色：与容器表保持一致，避免同一状态两种配色。 */
const statusColor = computed(() => {
  if (props.container?.status === 'running') return 'success'
  if (props.container?.status === 'paused') return 'warning'
  if (props.container?.status === 'exited') return 'grey'
  return 'primary'
})

/** 时间戳展示：Docker 用 RFC3339 且以 0 表示未设置。 */
function displayTime(value?: string | null): string {
  if (!value || value.startsWith('0001-01-01')) return t('node.control.docker.detail.never')
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? value : format.formatTimestampToStr(parsed)
}
</script>

<template>
  <v-navigation-drawer v-model="open" location="right" temporary width="480" class="docker-drawer">
    <div v-if="container" class="docker-drawer__content">
      <header class="docker-drawer__header">
        <div class="docker-drawer__title">
          <h2 :title="container.name">{{ container.name }}</h2>
          <p :title="container.image">{{ container.image }}</p>
        </div>
        <v-btn icon="mdi-close" variant="text" :aria-label="t('common.actions.close')" @click="open = false" />
      </header>

      <div class="docker-drawer__status">
        <v-chip :color="statusColor" size="small" variant="tonal">
          {{ container.status }}
        </v-chip>
        <span class="docker-drawer__id">{{ container.short_id }}</span>
        <v-spacer />
        <v-btn
          icon="mdi-refresh"
          size="small"
          variant="text"
          :loading="busy"
          :title="t('node.control.docker.actions.refreshUsage')"
          @click="emit('refresh')"
        />
      </div>

      <div class="docker-drawer__actions">
        <v-btn
          v-if="running"
          variant="tonal"
          size="small"
          prepend-icon="mdi-stop"
          :disabled="busy"
          @click="emit('action', 'stop')"
        >
          {{ t('node.control.docker.actions.stop') }}
        </v-btn>
        <v-btn
          v-else-if="canStart"
          variant="tonal"
          size="small"
          color="primary"
          prepend-icon="mdi-play"
          :disabled="busy"
          @click="emit('action', 'start')"
        >
          {{ t('node.control.docker.actions.start') }}
        </v-btn>
        <v-btn
          variant="tonal"
          size="small"
          prepend-icon="mdi-restart"
          :disabled="busy"
          @click="emit('action', 'restart')"
        >
          {{ t('node.control.docker.actions.restart') }}
        </v-btn>
        <v-btn
          variant="tonal"
          size="small"
          prepend-icon="mdi-text-box-outline"
          @click="emit('logs')"
        >
          {{ t('node.control.docker.actions.viewLogs') }}
        </v-btn>
        <v-btn
          variant="tonal"
          size="small"
          prepend-icon="mdi-console"
          :disabled="!running"
          @click="emit('exec')"
        >
          {{ t('node.control.docker.actions.exec') }}
        </v-btn>
      </div>

      <section class="docker-drawer__section" :aria-label="t('node.control.docker.detail.usage')">
        <h3>{{ t('node.control.docker.detail.usage') }}</h3>
        <div class="docker-drawer__metrics">
          <article>
            <span>CPU</span>
            <strong>{{ usage?.cpuPercent === null || usage?.cpuPercent === undefined ? '—' : `${usage.cpuPercent.toFixed(2)}%` }}</strong>
          </article>
          <article>
            <span>{{ t('node.control.docker.fields.memory') }}</span>
            <strong>{{ usage?.memoryUsage === null || usage?.memoryUsage === undefined ? '—' : format.formatBytes(usage.memoryUsage) }}</strong>
            <small v-if="memoryPercent !== null">{{ t('node.control.docker.detail.memoryShare', { percent: memoryPercent }) }}</small>
          </article>
          <article>
            <span>{{ t('node.control.docker.fields.network') }}</span>
            <strong v-if="usage && usage.networkRxBytes !== null">
              {{ format.formatBytes(usage.networkRxBytes) }} ↓ / {{ format.formatBytes(usage.networkTxBytes ?? 0) }} ↑
            </strong>
            <strong v-else>—</strong>
          </article>
          <article>
            <span>{{ t('node.control.docker.fields.pids') }}</span>
            <strong>{{ usage?.pids ?? '—' }}</strong>
          </article>
        </div>
      </section>

      <section class="docker-drawer__section" :aria-label="t('node.control.docker.detail.ports')">
        <h3>{{ t('node.control.docker.detail.ports') }}</h3>
        <p v-if="!ports.length" class="docker-drawer__empty">{{ t('node.control.docker.detail.noPorts') }}</p>
        <ul v-else class="docker-drawer__ports">
          <li v-for="port in ports" :key="`${port.type}-${port.privatePort}-${port.publicPort}`">
            <v-icon icon="mdi-lan-connect" size="14" />
            <code>{{ formatDockerPort(port) }}</code>
            <span v-if="port.hostIp" class="docker-drawer__port-ip">{{ port.hostIp }}</span>
          </li>
        </ul>
        <div v-if="networkNames.length" class="docker-drawer__networks">
          <v-chip
            v-for="name in networkNames"
            :key="name"
            size="small"
            variant="tonal"
            prepend-icon="mdi-lan"
          >
            {{ name }}
          </v-chip>
        </div>
      </section>

      <section class="docker-drawer__section" :aria-label="t('node.control.docker.detail.runtime')">
        <h3>{{ t('node.control.docker.detail.runtime') }}</h3>
        <dl class="docker-drawer__facts">
          <div>
            <dt>{{ t('node.control.docker.fields.containerId') }}</dt>
            <dd><code>{{ container.short_id }}</code></dd>
          </div>
          <div>
            <dt>{{ t('node.control.docker.fields.createdAt') }}</dt>
            <dd>{{ displayTime(container.created) }}</dd>
          </div>
          <div>
            <dt>{{ t('node.control.docker.fields.startedAt') }}</dt>
            <dd>{{ displayTime(container.started_at) }}</dd>
          </div>
          <div>
            <dt>{{ t('node.control.docker.fields.restartCount') }}</dt>
            <dd>{{ container.restart_count ?? '—' }}</dd>
          </div>
          <div v-if="container.exit_code !== null && container.exit_code !== undefined">
            <dt>{{ t('node.control.docker.fields.exitCode') }}</dt>
            <dd>{{ container.exit_code }}</dd>
          </div>
        </dl>
      </section>
    </div>
  </v-navigation-drawer>
</template>

<style scoped>
.docker-drawer {
  max-width: calc(100vw - 16px);
}

.docker-drawer__content {
  display: grid;
  align-content: start;
  gap: 18px;
  height: 100%;
  padding: 18px;
  overflow-y: auto;
}

.docker-drawer__header {
  display: flex;
  gap: 12px;
  justify-content: space-between;
}

.docker-drawer__title {
  min-width: 0;
}

.docker-drawer__title h2 {
  margin: 0 0 4px;
  overflow: hidden;
  font-size: 18px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.docker-drawer__title p {
  margin: 0;
  overflow: hidden;
  color: var(--sm-muted);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.docker-drawer__status {
  display: flex;
  align-items: center;
  gap: 8px;
}

.docker-drawer__id {
  overflow: hidden;
  color: var(--sm-muted);
  font-family: var(--v-font-monospace, monospace);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.docker-drawer__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.docker-drawer__section {
  display: grid;
  gap: 10px;
}

.docker-drawer__section h3 {
  margin: 0;
  color: var(--sm-muted);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.docker-drawer__metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.docker-drawer__metrics article {
  display: grid;
  min-width: 0;
  gap: 3px;
  padding: 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.48);
}

.docker-drawer__metrics span {
  color: var(--sm-muted);
  font-size: 11px;
}

.docker-drawer__metrics strong {
  overflow: hidden;
  font-size: 15px;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.docker-drawer__metrics small {
  color: var(--sm-muted);
  font-size: 11px;
}

.docker-drawer__ports {
  display: grid;
  margin: 0;
  padding: 0;
  gap: 6px;
  list-style: none;
}

.docker-drawer__ports li {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}

.docker-drawer__ports code {
  font-size: 12px;
}

.docker-drawer__port-ip {
  color: var(--sm-muted);
  font-size: 11px;
}

.docker-drawer__networks {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.docker-drawer__facts {
  display: grid;
  margin: 0;
  gap: 8px;
}

.docker-drawer__facts > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
}

.docker-drawer__facts dt {
  color: var(--sm-muted);
  font-size: 11px;
}

.docker-drawer__facts dd {
  margin: 0;
  overflow: hidden;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.docker-drawer__empty {
  margin: 0;
  color: var(--sm-muted);
  font-size: 12px;
}

@media screen and (max-width: 560px) {
  .docker-drawer__metrics {
    grid-template-columns: 1fr;
  }
}
</style>

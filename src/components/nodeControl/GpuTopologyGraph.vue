<script setup lang="ts">
/**
 * GPU 互联拓扑的内联 SVG 图。
 *
 * 自适应两种形态：
 * - 单域且全部为 NVLink / PCIe 交换机直连（或无连线）时，渲染环形网状图；
 * - 存在 PCIe 主机桥（PHB/SOC）或跨 NUMA（SYS/NODE）分域时，按域分组渲染，
 *   用主机桥总线与单条跨 NUMA 桥接（3+ 域用共享总线）替代两两交叉线，
 *   避免把主机桥 / 跨 NUMA 误看成 NVLink 或 P2P 全互联。
 * NIC 亲和不进图，精确数值由矩阵表兜底。
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GpuHealthLevel, GpuTopology } from '@/shared/api/node_manager'
import {
  GRAPH_NODE_RADIUS,
  GROUP_NODE_RADIUS,
  buildTopologyDiagram,
  healthLevelTone,
  type GraphEdge,
  type GraphNode,
} from '@/shared/utils/gpuHealth'

const props = defineProps<{
  topology: GpuTopology | null | undefined
  levels?: GpuHealthLevel[]
}>()

const { t } = useI18n()

const diagram = computed(() => buildTopologyDiagram(props.topology, props.levels ?? []))

const hasGraph = computed(() => diagram.value.nodes.length > 0)
const isGrouped = computed(() => diagram.value.mode === 'grouped')
const nodeRadius = computed(() => (isGrouped.value ? GROUP_NODE_RADIUS : GRAPH_NODE_RADIUS))

/** 用 Map 按真实 GPU 索引查找坐标，避免分组排序后下标错位。 */
const nodeMap = computed(() => {
  const map = new Map<number, GraphNode>()
  for (const node of diagram.value.nodes) {
    map.set(node.index, node)
  }
  return map
})

/** 图例只列出实际出现的档位，避免无关档位占位。 */
const legendTiers = computed(() => diagram.value.presentTiers)

/** 当前存在连线但没有任何 NVLink / PCIe 交换机直连时，显式提示分组语义。 */
const showNoDirectNotice = computed(
  () => isGrouped.value && diagram.value.presentTiers.length > 0 && !diagram.value.hasDirectLinks,
)

/** 按档位给连线取色；NVLink 用主题主色以突出高带宽直连。 */
function edgeColor(edge: GraphEdge): string {
  switch (edge.tier) {
    case 'nvlink':
      return 'rgb(var(--v-theme-primary))'
    case 'pcie-high':
      return 'rgb(var(--v-theme-info))'
    case 'pcie':
      return 'rgba(var(--v-theme-on-surface), .55)'
    default:
      return 'rgba(var(--v-theme-on-surface), .38)'
  }
}

/** 节点外环颜色跟随健康等级。 */
function nodeColor(level: GpuHealthLevel): string {
  const tone = healthLevelTone(level)
  if (tone === 'grey') return 'rgba(var(--v-theme-on-surface), .35)'
  return `rgb(var(--v-theme-${tone}))`
}

function nodeX(index: number): number {
  return nodeMap.value.get(index)?.x ?? 0
}

function nodeY(index: number): number {
  return nodeMap.value.get(index)?.y ?? 0
}

function badgeWidth(text: string): number {
  return Math.max(32, Math.round(text.length * 7.2 + 12))
}
</script>

<template>
  <div v-if="hasGraph" class="gpu-topology-graph">
    <p v-if="showNoDirectNotice" class="gpu-topology-graph__notice" data-testid="gpu-topology-no-direct">
      {{ t('node.control.gpu.topology.noDirectLinks') }}
    </p>

    <svg
      :viewBox="`0 0 ${diagram.width} ${diagram.height}`"
      class="gpu-topology-graph__svg"
      :class="{ 'gpu-topology-graph__svg--grouped': isGrouped }"
      role="img"
      :aria-label="t('node.control.gpu.topology.title')"
    >
      <!-- 分组域模式：主机桥 / NUMA 域容器 + 共享总线 + 单条跨 NUMA 桥接 -->
      <template v-if="isGrouped">
        <g class="gpu-topology-graph__domains">
          <g
            v-for="domain in diagram.domains"
            :key="domain.id"
            class="gpu-topology-graph__domain"
            :data-testid="`gpu-topology-domain-${domain.id}`"
          >
            <rect
              v-if="domain.showBox"
              :x="domain.x"
              :y="domain.y"
              :width="domain.width"
              :height="domain.height"
              rx="10"
              class="gpu-topology-graph__domain-box"
            />
            <text
              v-if="domain.showBox"
              :x="domain.x + 12"
              :y="domain.y + 18"
              class="gpu-topology-graph__domain-title"
            >{{ domain.label }}</text>
            <text
              v-if="domain.showBox && domain.badge && !domain.hasHostBridge"
              :x="domain.x + domain.width - 12"
              :y="domain.y + 18"
              text-anchor="end"
              class="gpu-topology-graph__domain-badge"
            >{{ domain.badge }}</text>

            <!-- 主机桥共享总线（PHB / SOC）：明确表示走主机桥而非卡间直连 -->
            <g v-if="domain.hasHostBridge" class="gpu-topology-graph__host-bridge">
              <line
                v-for="drop in domain.bridgeDrops"
                :key="drop.key"
                :x1="drop.x1"
                :y1="drop.y1"
                :x2="drop.x2"
                :y2="drop.y2"
                class="gpu-topology-graph__bridge-line"
              >
                <title>{{ drop.title }}</title>
              </line>
              <line
                :x1="domain.hostBridgeX1"
                :y1="domain.hostBridgeY"
                :x2="domain.hostBridgeX2"
                :y2="domain.hostBridgeY"
                class="gpu-topology-graph__bridge-bus"
              >
                <title>{{ `${domain.label} · ${domain.hostBridgeKind}` }}</title>
              </line>
              <g>
                <rect
                  :x="(domain.hostBridgeX1 + domain.hostBridgeX2) / 2 - badgeWidth(domain.hostBridgeKind) / 2"
                  :y="domain.hostBridgeY - 9"
                  :width="badgeWidth(domain.hostBridgeKind)"
                  height="18"
                  rx="9"
                  class="gpu-topology-graph__pill gpu-topology-graph__pill--pcie"
                />
                <text
                  :x="(domain.hostBridgeX1 + domain.hostBridgeX2) / 2"
                  :y="domain.hostBridgeY + 3.5"
                  text-anchor="middle"
                  class="gpu-topology-graph__pill-text"
                >{{ domain.hostBridgeKind }}</text>
                <title>{{ `${domain.label} · ${domain.hostBridgeKind}` }}</title>
              </g>
            </g>

            <!-- 域内直连边（仅 NVLink / PIX / PXB） -->
            <line
              v-for="edge in domain.directEdges"
              :key="edge.key"
              :x1="nodeX(edge.source)"
              :y1="nodeY(edge.source)"
              :x2="nodeX(edge.target)"
              :y2="nodeY(edge.target)"
              :stroke="edgeColor(edge)"
              :stroke-width="edge.width"
              :stroke-dasharray="edge.dashed ? '5 4' : undefined"
              stroke-linecap="round"
            >
              <title>{{ edge.title }}</title>
            </line>
          </g>
        </g>

        <!-- 双域间单条跨 NUMA 桥接 -->
        <g v-if="diagram.systemLinks.length" class="gpu-topology-graph__system-links">
          <g v-for="link in diagram.systemLinks" :key="link.key">
            <line
              :x1="link.x1"
              :y1="link.y1"
              :x2="link.x2"
              :y2="link.y2"
              class="gpu-topology-graph__system-line"
            >
              <title>{{ link.title }}</title>
            </line>
            <rect
              :x="link.labelX - badgeWidth(link.kind) / 2"
              :y="link.labelY - 9"
              :width="badgeWidth(link.kind)"
              height="18"
              rx="9"
              class="gpu-topology-graph__pill gpu-topology-graph__pill--system"
            />
            <text
              :x="link.labelX"
              :y="link.labelY + 3.5"
              text-anchor="middle"
              class="gpu-topology-graph__pill-text gpu-topology-graph__pill-text--muted"
            >{{ link.kind }}</text>
            <title>{{ link.title }}</title>
          </g>
        </g>

        <!-- 3+ 域共享跨 NUMA 系统互连总线 -->
        <g v-if="diagram.systemBus" class="gpu-topology-graph__system-bus">
          <line
            v-for="drop in diagram.systemBus.drops"
            :key="drop.key"
            :x1="drop.x1"
            :y1="drop.y1"
            :x2="drop.x2"
            :y2="drop.y2"
            class="gpu-topology-graph__system-line"
          >
            <title>{{ drop.title }}</title>
          </line>
          <line
            :x1="diagram.systemBus.x1"
            :y1="diagram.systemBus.y"
            :x2="diagram.systemBus.x2"
            :y2="diagram.systemBus.y"
            class="gpu-topology-graph__system-line"
          >
            <title>{{ diagram.systemBus.title }}</title>
          </line>
          <rect
            :x="diagram.systemBus.labelX - badgeWidth(diagram.systemBus.kind) / 2"
            :y="diagram.systemBus.labelY - 9"
            :width="badgeWidth(diagram.systemBus.kind)"
            height="18"
            rx="9"
            class="gpu-topology-graph__pill gpu-topology-graph__pill--system"
          />
          <text
            :x="diagram.systemBus.labelX"
            :y="diagram.systemBus.labelY + 3.5"
            text-anchor="middle"
            class="gpu-topology-graph__pill-text gpu-topology-graph__pill-text--muted"
          >{{ diagram.systemBus.kind }}</text>
          <title>{{ diagram.systemBus.title }}</title>
        </g>
      </template>

      <!-- 网状模式：全互联 NVLink / PCIe 交换机 -->
      <g v-else class="gpu-topology-graph__edges">
        <line
          v-for="edge in diagram.directEdges"
          :key="edge.key"
          :x1="nodeX(edge.source)"
          :y1="nodeY(edge.source)"
          :x2="nodeX(edge.target)"
          :y2="nodeY(edge.target)"
          :stroke="edgeColor(edge)"
          :stroke-width="edge.width"
          :stroke-dasharray="edge.dashed ? '5 4' : undefined"
          stroke-linecap="round"
        >
          <title>{{ edge.title }}</title>
        </line>
      </g>

      <!-- GPU 节点 -->
      <g class="gpu-topology-graph__nodes">
        <g v-for="node in diagram.nodes" :key="node.index">
          <circle
            :cx="node.x"
            :cy="node.y"
            :r="nodeRadius"
            :stroke="nodeColor(node.level)"
            stroke-width="2.5"
            fill="rgba(var(--v-theme-surface), 1)"
          >
            <title>{{ node.label }}</title>
          </circle>
          <text
            :x="node.x"
            :y="node.y + 4"
            text-anchor="middle"
            class="gpu-topology-graph__label"
          >{{ node.index }}</text>
        </g>
      </g>
    </svg>

    <ul v-if="legendTiers.length" class="gpu-topology-graph__legend">
      <li v-for="tier in legendTiers" :key="tier">
        <span class="gpu-topology-graph__swatch" :class="`gpu-topology-graph__swatch--${tier}`" />
        {{ t(`node.control.gpu.topology.tiers.${tier}`) }}
      </li>
    </ul>
  </div>
</template>

<style scoped>
.gpu-topology-graph {
  display: grid;
  gap: 8px;
}

.gpu-topology-graph__notice {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 12px;
  line-height: 1.45;
}

.gpu-topology-graph__svg {
  width: 100%;
  height: auto;
  max-height: 320px;
  display: block;
  margin: 0 auto;
}

.gpu-topology-graph__svg--grouped {
  max-width: 760px;
}

.gpu-topology-graph__domain-box {
  fill: rgba(var(--v-theme-on-surface), 0.03);
  stroke: rgba(var(--v-theme-on-surface), 0.16);
  stroke-width: 1;
}

.gpu-topology-graph__domain-title {
  fill: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  pointer-events: none;
}

.gpu-topology-graph__domain-badge {
  fill: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 10px;
  font-weight: 600;
  pointer-events: none;
}

.gpu-topology-graph__bridge-line {
  stroke: rgba(var(--v-theme-on-surface), 0.42);
  stroke-width: 1.4;
}

.gpu-topology-graph__bridge-bus {
  stroke: rgba(var(--v-theme-on-surface), 0.55);
  stroke-width: 2.2;
  stroke-linecap: round;
}

.gpu-topology-graph__system-line {
  stroke: rgba(var(--v-theme-on-surface), 0.36);
  stroke-width: 1.5;
  stroke-dasharray: 5 4;
  stroke-linecap: round;
}

.gpu-topology-graph__pill {
  fill: rgba(var(--v-theme-surface), 1);
  stroke-width: 1;
}

.gpu-topology-graph__pill--pcie {
  stroke: rgba(var(--v-theme-on-surface), 0.35);
}

.gpu-topology-graph__pill--system {
  stroke: rgba(var(--v-theme-on-surface), 0.28);
  stroke-dasharray: 3 2;
}

.gpu-topology-graph__pill-text {
  fill: rgba(var(--v-theme-on-surface), 0.82);
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.03em;
  pointer-events: none;
}

.gpu-topology-graph__pill-text--muted {
  fill: rgba(var(--v-theme-on-surface), 0.65);
}

.gpu-topology-graph__label {
  fill: rgb(var(--v-theme-on-surface));
  font-size: 11px;
  font-weight: 600;
  pointer-events: none;
}

.gpu-topology-graph__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
  color: rgba(var(--v-theme-on-surface), 0.66);
  font-size: 12px;
}

.gpu-topology-graph__legend li {
  display: flex;
  align-items: center;
  gap: 6px;
}

.gpu-topology-graph__swatch {
  width: 18px;
  height: 3px;
  border-radius: 2px;
}

.gpu-topology-graph__swatch--nvlink {
  height: 5px;
  background: rgb(var(--v-theme-primary));
}

.gpu-topology-graph__swatch--pcie-high {
  background: rgb(var(--v-theme-info));
}

.gpu-topology-graph__swatch--pcie {
  background: rgba(var(--v-theme-on-surface), 0.55);
}

.gpu-topology-graph__swatch--system {
  background: repeating-linear-gradient(
    90deg,
    rgba(var(--v-theme-on-surface), 0.38) 0 4px,
    transparent 4px 8px
  );
}
</style>

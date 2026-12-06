<script setup lang="ts">
/**
 * GPU 互联拓扑的内联 SVG 网状图。
 *
 * 连线宽度与虚实由带宽档位决定（NVLink 最粗、PCIe 次之、跨 NUMA 虚线），
 * 让“卡间互联是否降级”一眼可见。NIC 亲和不进图，避免卫星节点挤乱主结构；
 * 精确数值由同面板下方的亲和矩阵表兜底。
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GpuHealthLevel, GpuTopology } from '@/shared/api/node_manager'
import {
  GRAPH_NODE_RADIUS,
  buildGraphLayout,
  healthLevelTone,
  type GraphEdge,
} from '@/shared/utils/gpuHealth'

const props = defineProps<{
  topology: GpuTopology | null | undefined
  levels?: GpuHealthLevel[]
}>()

const { t } = useI18n()

const layout = computed(() => buildGraphLayout(props.topology, props.levels ?? []))

/** 有连线可画时才渲染 SVG，否则由父组件展示空状态。 */
const hasGraph = computed(() => layout.value.nodes.length > 0)

/** 图例只列出实际出现的档位，避免无关档位占位。 */
const legendTiers = computed(() => {
  const present = new Set(layout.value.edges.map((edge) => edge.tier))
  const order: GraphEdge['tier'][] = ['nvlink', 'pcie-high', 'pcie', 'system']
  return order.filter((tier) => present.has(tier))
})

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
      return 'rgba(var(--v-theme-on-surface), .3)'
  }
}

/** 节点外环颜色跟随健康等级。 */
function nodeColor(level: GpuHealthLevel): string {
  const tone = healthLevelTone(level)
  if (tone === 'grey') return 'rgba(var(--v-theme-on-surface), .35)'
  return `rgb(var(--v-theme-${tone}))`
}

function nodeX(index: number): number {
  return layout.value.nodes[index]?.x ?? 0
}

function nodeY(index: number): number {
  return layout.value.nodes[index]?.y ?? 0
}
</script>

<template>
  <div v-if="hasGraph" class="gpu-topology-graph">
    <svg
      :viewBox="`0 0 ${layout.width} ${layout.height}`"
      class="gpu-topology-graph__svg"
      role="img"
      :aria-label="t('node.control.gpu.topology.title')"
    >
      <g class="gpu-topology-graph__edges">
        <line
          v-for="edge in layout.edges"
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
      <g class="gpu-topology-graph__nodes">
        <g v-for="node in layout.nodes" :key="node.index">
          <circle
            :cx="node.x"
            :cy="node.y"
            :r="GRAPH_NODE_RADIUS"
            :stroke="nodeColor(node.level)"
            stroke-width="3"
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
    <ul class="gpu-topology-graph__legend">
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

.gpu-topology-graph__svg {
  width: 100%;
  height: auto;
  max-height: 320px;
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
  color: rgba(var(--v-theme-on-surface), 0.62);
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
    rgba(var(--v-theme-on-surface), 0.3) 0 4px,
    transparent 4px 8px
  );
}
</style>
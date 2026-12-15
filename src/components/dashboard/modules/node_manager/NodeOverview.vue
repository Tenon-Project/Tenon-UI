<script lang="ts">
import { defineComponent } from 'vue'
import EChart from '@/shared/charts/EChart.vue'
import AppAnimatedNumber from '@/components/common/AppAnimatedNumber.vue'
import { buildGaugeOption } from '@/shared/charts/echarts'
import { themeColorToRgba, useChartDarkTheme, useChartThemeColors } from '@/shared/charts/theme'
import {
  canNavigate,
  navigateTo,
  nodeListLocation,
  type DashboardNodeStatus,
} from '../dashboardNavigation'

export default defineComponent({
  name: 'NodeOverview',
  components: { EChart, AppAnimatedNumber },
  props: {
    dashboardLayout: { type: Object, required: true },
    dashboardModule: { type: Object, required: true },
    dashboardData: { type: Object, default: () => ({}) },
  },
  setup() {
    // 订阅主题：在线率数值与说明文字必须随深浅色切换重上色。
    const themeColors = useChartThemeColors()
    const isDarkTheme = useChartDarkTheme()
    return { themeColors, isDarkTheme }
  },
  computed: {
    summary() {
      return this.dashboardData?.summary || {}
    },
    total(): number {
      return this.summary.node_count ?? this.summary.total ?? 0
    },
    online(): number {
      return this.summary.node_online_count ?? this.summary.online ?? 0
    },
    offline(): number {
      return this.summary.node_offline_count ?? this.summary.offline ?? 0
    },
    warning(): number {
      return this.summary.node_warning_count ?? this.summary.warning ?? 0
    },
    onlineRate(): number {
      if (this.total === 0) return 100
      return Math.round((this.online / this.total) * 1000) / 10
    },
    offlineRate(): number {
      if (this.total === 0) return 0
      return Math.max(0, Math.round((100 - this.onlineRate) * 10) / 10)
    },
    onlineBarRatio(): number {
      return Math.max(0, Number(this.online) || 0)
    },
    offlineBarRatio(): number {
      return Math.max(0, Number(this.offline) || 0)
    },
    warningBarRatio(): number {
      return Math.max(0, Number(this.warning) || 0)
    },
    kpis() {
      return [
        {
          key: 'online' as DashboardNodeStatus,
          label: '在线节点',
          value: this.online,
          colorClass: 'overview-kpi--online',
          dotClass: 'node-overview__kpi-dot--online',
          hint: '点击筛选在线节点',
        },
        {
          key: 'offline' as DashboardNodeStatus,
          label: '离线节点',
          value: this.offline,
          colorClass: this.offline > 0 ? 'overview-kpi--offline' : 'overview-kpi--neutral',
          dotClass: 'node-overview__kpi-dot--offline',
          hint: '点击筛选离线节点',
        },
        {
          key: 'warning' as DashboardNodeStatus,
          label: '告警节点',
          value: this.warning,
          colorClass: this.warning > 0 ? 'overview-kpi--warning' : 'overview-kpi--neutral',
          dotClass: 'node-overview__kpi-dot--warning',
          hint: '点击筛选告警节点',
        },
      ]
    },
    /**
     * 当前主题色板。
     *
     * 直接读 Vuetify 主题对象而不是 DOM：主题切换时 DOM 上的 CSS 变量可能
     * 还没刷新，从 DOM 取色会拿到旧主题的值。
     *
     * @returns {Record<string, string>} 主题色板。
     */
    /**
     * 在线率仪表盘 option。
     *
     * 使用高辨识度状态色（在线绿色 / 离线降级蓝色 / 告警琥珀金）绘制进度弧，
     * 避免直接复用深褐对比度文本 token 导致圆环浑浊；中心数值仍跟随主题前景色。
     *
     * @returns {Record<string, unknown>} ECharts option。
     */
    gaugeOption(): Record<string, unknown> {
      const colors = this.themeColors
      const dark = Boolean(this.isDarkTheme)
      const onSurface = themeColorToRgba(colors['on-surface'], 1)
      const progressColor = this.warning > 0
        ? (dark ? '#FBBF24' : '#F59E0B')
        : (this.offline > 0 ? (dark ? '#60A5FA' : '#2563EB') : (dark ? '#34D399' : '#10B981'))
      return buildGaugeOption(this.onlineRate, {
        color: progressColor,
        // 轨道用 surface-variant：on-surface 在浅色主题下是近黑色，
        // 直接拿它做轨道会在白底上画出一圈黑边。
        trackColor: dark ? 'rgba(255, 255, 255, 0.14)' : (colors['surface-variant'] || themeColorToRgba(colors['on-surface'], 0.12)),
        valueColor: onSurface,
        labelColor: themeColorToRgba(colors['on-surface'], 0.62),
        // 82px 的圆环里 15px 数值 + 9px 说明刚好排开，字号再大就会重叠。
        valueSize: 15,
        labelSize: 9,
        label: '在线率',
      })
    },
  },
  methods: {
    canClick(status?: DashboardNodeStatus): boolean {
      return canNavigate(this.$router, nodeListLocation(status))
    },
    openNodeList(status?: DashboardNodeStatus) {
      navigateTo(this.$router, nodeListLocation(status))
    },
  },
})
</script>

<template>
  <div class="node-overview dashboard-module-body">
    <!-- 顶部状态与在线率环形图 -->
    <div class="node-overview__header">
      <div class="node-overview__status-block" @click="openNodeList()">
        <div class="node-overview__headline">
          <strong class="node-overview__title">{{ warning > 0 ? '存在异常节点' : (offline > 0 ? '存在离线节点' : '集群运行正常') }}</strong>
          <span
            class="dashboard-module-status"
            :class="warning > 0 ? 'dashboard-module-status--error' : (offline > 0 ? 'node-overview__status--offline' : 'dashboard-module-status--success')"
          >
            <i class="dashboard-module-status__dot" />
            {{ warning > 0 ? '存在告警' : (offline > 0 ? '存在离线' : '运行正常') }}
          </span>
        </div>
        <div class="node-overview__summary-line">
          <span>节点总数 <strong><AppAnimatedNumber :value="total" /></strong> 台</span>
          <span class="node-overview__divider">·</span>
          <span>在线 <strong><AppAnimatedNumber :value="online" /></strong> 台</span>
        </div>
      </div>

      <div class="node-overview__gauge" :title="`集群在线率 ${onlineRate.toFixed(1)}%`">
        <EChart :option="gaugeOption" fill />
      </div>
    </div>

    <!-- 中部节点状态分布指示条（在线 / 离线真实占比 + 清晰图例） -->
    <div class="node-overview__distribution">
      <div class="node-overview__distribution-header">
        <span class="node-overview__distribution-title">节点状态分布</span>
        <span class="node-overview__distribution-stat">
          在线 <strong><AppAnimatedNumber :value="online" /></strong>/<AppAnimatedNumber :value="total" /> 台
          <span v-if="warning > 0" class="node-overview__distribution-alert">
            · 含告警 <AppAnimatedNumber :value="warning" /> 台
          </span>
        </span>
      </div>
      <div class="node-overview__bar-track" :title="`在线: ${online}台 (${onlineRate.toFixed(1)}%), 离线: ${offline}台 (${offlineRate.toFixed(1)}%), 告警: ${warning}台`">
        <div
          v-if="onlineBarRatio > 0"
          class="node-overview__bar-segment node-overview__bar-segment--online"
          :style="{ flexGrow: onlineBarRatio, flexBasis: 0 }"
        />
        <div
          v-if="offlineBarRatio > 0"
          class="node-overview__bar-segment node-overview__bar-segment--offline"
          :style="{ flexGrow: offlineBarRatio, flexBasis: 0 }"
        />
        <div
          v-if="warningBarRatio > 0"
          class="node-overview__bar-segment node-overview__bar-segment--warning"
          :style="{ flexGrow: warningBarRatio, flexBasis: 0 }"
        />
      </div>
      <div class="node-overview__legend">
        <span class="node-overview__legend-item">
          <i class="node-overview__legend-dot node-overview__legend-dot--online" />
          在线 {{ online }} ({{ onlineRate.toFixed(1) }}%)
        </span>
        <span class="node-overview__legend-item">
          <i class="node-overview__legend-dot node-overview__legend-dot--offline" />
          离线 {{ offline }} ({{ offlineRate.toFixed(1) }}%)
        </span>
        <span v-if="warning > 0" class="node-overview__legend-item node-overview__legend-item--warning">
          <i class="node-overview__legend-dot node-overview__legend-dot--warning" />
          告警 {{ warning }} 台
        </span>
      </div>
    </div>

    <!-- 底部扁平开放式 KPI 栏（TrueNAS / 1Panel 纯净质感，无笨重长方块） -->
    <div class="node-overview__kpi-strip">
      <div
        v-for="kpi in kpis"
        :key="kpi.key"
        class="node-overview__kpi-col"
        :class="[kpi.colorClass, { 'node-overview__kpi-col--clickable': canClick(kpi.key) }]"
        :title="kpi.hint"
        role="button"
        tabindex="0"
        @click.stop="openNodeList(kpi.key)"
        @keydown.enter.stop="openNodeList(kpi.key)"
      >
        <span class="node-overview__kpi-label">
          <i class="node-overview__kpi-dot" :class="kpi.dotClass" />
          {{ kpi.label }}
        </span>
        <strong class="node-overview__kpi-number">{{ kpi.value }}</strong>
      </div>
    </div>
  </div>
</template>

<style scoped>
.node-overview {
  --node-online-fill: #10B981;
  --node-online-text: #15803D;
  --node-offline-fill: #CBD5E1;
  --node-offline-dot: #94A3B8;
  --node-offline-text: #475569;
  --node-warning-fill: #EF4444;
  --node-warning-text: #C62828;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  height: 100%;
  padding: 0;
}

:global(.v-theme--dark .node-overview) {
  --node-online-fill: #34D399;
  --node-online-text: #4ADE80;
  --node-offline-fill: #475569;
  --node-offline-dot: #64748B;
  --node-offline-text: #CBD5E1;
  --node-warning-fill: #F87171;
  --node-warning-text: #FCA5A5;
}

.node-overview__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.node-overview__status-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  cursor: pointer;
  min-width: 0;
}

.node-overview__headline {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.node-overview__status--offline {
  background: rgba(148, 163, 184, 0.16);
  color: var(--node-offline-text);
}

.node-overview__status--offline .dashboard-module-status__dot {
  background: var(--node-offline-dot);
}

.node-overview__title {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: rgb(var(--v-theme-on-surface));
}

.node-overview__status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 20px;
  letter-spacing: -0.01em;
}

.node-overview__status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}

.node-overview__status-badge--healthy {
  background: rgba(var(--v-theme-success), 0.1);
  color: rgb(var(--v-theme-success));
}
.node-overview__status-badge--healthy .node-overview__status-dot {
  background: rgb(var(--v-theme-success));
  box-shadow: 0 0 6px rgba(var(--v-theme-success), 0.5);
}

.node-overview__status-badge--attention {
  background: rgba(var(--v-theme-warning), 0.12);
  color: rgb(var(--v-theme-warning));
}
.node-overview__status-badge--attention .node-overview__status-dot {
  background: rgb(var(--v-theme-warning));
  box-shadow: 0 0 6px rgba(var(--v-theme-warning), 0.5);
}

.node-overview__summary-line {
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.65);
  display: flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}

.node-overview__summary-line strong {
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface));
}

.node-overview__divider {
  color: rgba(var(--v-theme-on-surface), 0.25);
}

.node-overview__gauge {
  position: relative;
  width: 82px;
  height: 82px;
  flex-shrink: 0;
}

/* 中部健康分布条（通透质感，自然填充空间） */
.node-overview__distribution {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.node-overview__distribution-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
}

.node-overview__distribution-title {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-weight: 500;
}

.node-overview__distribution-stat {
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.node-overview__distribution-stat strong {
  color: rgb(var(--v-theme-on-surface));
  font-weight: 700;
}

.node-overview__distribution-alert {
  color: var(--node-warning-text);
  font-weight: 600;
}

.node-overview__bar-track {
  display: flex;
  align-items: stretch;
  gap: 3px;
  height: 8px;
  width: 100%;
  border-radius: 999px;
  overflow: hidden;
  background: rgba(var(--v-border-color), 0.12);
}

.node-overview__bar-segment {
  height: 100%;
  min-width: 8px;
  border-radius: 999px;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.node-overview__bar-segment--online {
  background: var(--node-online-fill);
}

.node-overview__bar-segment--offline {
  background: var(--node-offline-fill);
}

.node-overview__bar-segment--warning {
  background: var(--node-warning-fill);
}

.node-overview__legend {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin-top: 2px;
  font-size: 11.5px;
  line-height: 1.35;
  color: rgba(var(--v-theme-on-surface), 0.72);
}

.node-overview__legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}

.node-overview__legend-item--warning {
  color: var(--node-warning-text);
  font-weight: 600;
}

.node-overview__legend-dot,
.node-overview__kpi-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}

.node-overview__legend-dot--online,
.node-overview__kpi-dot--online {
  background: var(--node-online-fill);
}

.node-overview__legend-dot--offline,
.node-overview__kpi-dot--offline {
  background: var(--node-offline-dot);
}

.node-overview__legend-dot--warning,
.node-overview__kpi-dot--warning {
  background: var(--node-warning-fill);
}

/* 底部扁平开放式 KPI 条（TrueNAS / 1Panel 经典设计：通透、纯净、无任何突兀大方块） */
.node-overview__kpi-strip {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0;
  padding: 6px 0 0;
  border-top: 1px solid rgba(var(--v-border-color), 0.1);
}

.node-overview__kpi-col {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 4px;
  border-radius: 6px;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
  min-width: 0;
}

.node-overview__kpi-col + .node-overview__kpi-col::before {
  content: '';
  position: absolute;
  left: 0;
  top: 15%;
  bottom: 15%;
  width: 1px;
  background: rgba(var(--v-border-color), 0.12);
}

.node-overview__kpi-col--clickable {
  cursor: pointer;
}

.node-overview__kpi-col--clickable:hover {
  background: rgba(var(--v-theme-primary), 0.05);
}

.node-overview__kpi-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: rgba(var(--v-theme-on-surface), 0.65);
  font-weight: 500;
  white-space: nowrap;
}

.node-overview__kpi-number {
  font-size: 23px;
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: -0.02em;
  margin-top: 2px;
}

/* 状态色映射 */
.overview-kpi--online .node-overview__kpi-number {
  color: var(--node-online-text);
}
.overview-kpi--offline .node-overview__kpi-number {
  color: var(--node-offline-text);
}
.overview-kpi--warning .node-overview__kpi-number {
  color: var(--node-warning-text);
}
.overview-kpi--neutral .node-overview__kpi-number {
  color: rgba(var(--v-theme-on-surface), 0.7);
}

@media (max-width: 599px) {
  .node-overview {
    gap: 6px;
  }

  .node-overview__gauge {
    width: 72px;
    height: 72px;
  }

  .node-overview__distribution {
    gap: 4px;
    padding: 6px 8px;
  }

  .node-overview__kpi-strip {
    padding-top: 4px;
  }

  .node-overview__kpi-col {
    padding: 2px 4px;
  }

  .node-overview__kpi-number {
    font-size: 21px;
  }
}
</style>

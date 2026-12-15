<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import general_chart from "@/components/dashboard/general_chart.vue";
import AppSkeleton from "@/components/common/AppSkeleton.vue";
import { getStatisticsApi } from "@/shared/api/dashboard";
import { useChartDarkTheme } from "@/shared/charts/theme";

export default defineComponent({
  name: "statistics_list_card",
  components: {general_chart, AppSkeleton},
  setup() {
    const isDarkTheme = useChartDarkTheme()
    return { isDarkTheme }
  },
  data() {
    return {
      api_speed: {
        labels: [],
        datasets: []
      },
      alarm_trend: {
        labels: [],
        datasets: []
      },
      loading: true
    }
  },
  mounted() {
    this.getStatistics()
  },
  methods: {
    getStatistics() {
      this.loading = true
      getStatisticsApi().then(res => {
        const d = res.data
        if (!d) return
        if (d.API_Speed) {
          this.api_speed.labels = Object.keys(d.API_Speed).map(key => parseInt(key))
          this.api_speed.datasets = [{
            label: 'API',
            data: Object.values(d.API_Speed),
            area: true,
            pointRadius: 0,
            smooth: true,
            color: this.isDarkTheme ? '#38BDF8' : '#0EA5E9'
          }]
        }
        if (d.alarm_trend) {
          this.alarm_trend.labels = Object.keys(d.alarm_trend).map(key => parseInt(key))
          this.alarm_trend.datasets = [{
            label: 'Alarm',
            data: Object.values(d.alarm_trend),
            area: true,
            pointRadius: 0,
            smooth: true,
            color: this.isDarkTheme ? '#FBBF24' : '#F59E0B'
          }]
        }
      }).catch((err) => { console.warn('加载统计数据失败:', err) }).finally(() => {
        this.loading = false
      })
    },
    hasData(chart) {
      return chart.labels.length > 0 && chart.datasets.length > 0
    }
  },
  watch: {}
})
</script>

<template>
  <div class="statistics-grid">
    <article class="chart-panel">
      <div class="chart-panel__header">
        <span class="chart-panel__icon chart-panel__icon--info">
          <v-icon icon="mdi-pulse" size="20"/>
        </span>
        <div>
          <h3>{{ $t('dashboard.statistics.apiRequests') }}</h3>
          <p>{{ $t('dashboard.statistics.lastHours') }}</p>
        </div>
      </div>
      <div class="tenon-crossfade-container">
        <Transition name="tenon-crossfade">
          <AppSkeleton v-if="loading" key="api-skeleton" variant="chart" height="220px" />
          <general_chart
            v-else-if="hasData(api_speed)"
            key="api-chart"
            :datasets="api_speed.datasets"
            :labels="api_speed.labels"
          />
          <v-empty-state
            v-else
            key="api-empty"
            class="chart-panel__empty"
            icon="mdi-chart-line"
            :text="$t('common.feedback.noRelatedData')"
            :title="$t('common.feedback.noData')"
          />
        </Transition>
      </div>
    </article>

    <article class="chart-panel">
      <div class="chart-panel__header">
        <span class="chart-panel__icon chart-panel__icon--warning">
          <v-icon icon="mdi-alert-rhombus-outline" size="20"/>
        </span>
        <div>
          <h3>{{ $t('dashboard.statistics.alarmTrend') }}</h3>
          <p>{{ $t('dashboard.statistics.lastHours') }}</p>
        </div>
      </div>
      <div class="tenon-crossfade-container">
        <Transition name="tenon-crossfade">
          <AppSkeleton v-if="loading" key="alarm-skeleton" variant="chart" height="220px" />
          <general_chart
            v-else-if="hasData(alarm_trend)"
            key="alarm-chart"
            :datasets="alarm_trend.datasets"
            :labels="alarm_trend.labels"
          />
          <v-empty-state
            v-else
            key="alarm-empty"
            class="chart-panel__empty"
            icon="mdi-bell-off-outline"
            :text="$t('common.feedback.noRelatedData')"
            :title="$t('common.feedback.noData')"
          />
        </Transition>
      </div>
    </article>
  </div>
</template>

<style scoped>
.statistics-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 14px;
}

.chart-panel {
  min-width: 0;
  padding: 14px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.22);
}

.chart-panel__header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}

.chart-panel__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 36px;
  height: 36px;
  border-radius: 8px;
}

.chart-panel__icon--info {
  background: rgba(var(--v-theme-info), 0.14);
  color: rgb(var(--v-theme-info));
}

.chart-panel__icon--warning {
  background: rgba(var(--v-theme-warning), 0.14);
  color: rgb(var(--v-theme-warning));
}

.chart-panel h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 750;
  line-height: 1.3;
}

.chart-panel p {
  margin: 2px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.54);
  font-size: 12px;
}

.chart-panel__skeleton {
  height: 180px;
  background: transparent;
}

.chart-panel__empty {
  min-height: 180px;
}

@media (min-width: 1280px) {
  .statistics-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

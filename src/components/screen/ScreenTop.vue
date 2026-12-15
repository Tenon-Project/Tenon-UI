<template>
  <v-row dense>
    <v-col v-if="!isStatHidden('total_count')" cols="12" md="2">
      <v-card border flat rounded="lg" class="stat-top-card">
        <v-card-text class="d-flex align-center justify-space-between py-3 px-4">
          <div class="d-flex flex-column">
            <div class="text-caption text-medium-emphasis mb-1 font-weight-medium">{{ $t('screen.modules.stats.totalCount') }}</div>
            <div class="text-h5 font-weight-bold stat-number">{{ displayCounts.total_count }}</div>
          </div>
          <v-avatar class="stat-avatar" rounded="lg" size="40">
            <v-icon size="20">mdi-server-network</v-icon>
          </v-avatar>
        </v-card-text>
      </v-card>
    </v-col>
    <v-col v-if="!isStatHidden('on_line_count')" cols="12" md="2">
      <v-card border flat rounded="lg" class="stat-top-card">
        <v-card-text class="d-flex align-center justify-space-between py-3 px-4">
          <div class="d-flex flex-column">
            <div class="text-caption text-medium-emphasis mb-1 font-weight-medium">{{ $t('screen.modules.stats.onlineCount') }}</div>
            <div class="text-h5 font-weight-bold stat-number">{{ displayCounts.on_line_count }}</div>
          </div>
          <v-avatar class="stat-avatar" color="success" variant="tonal" rounded="lg" size="40">
            <v-icon size="20">mdi-server-network</v-icon>
          </v-avatar>
        </v-card-text>
      </v-card>
    </v-col>
    <v-col v-if="!isStatHidden('warning_count')" cols="12" md="2">
      <v-card border flat rounded="lg" class="stat-top-card">
        <v-card-text class="d-flex align-center justify-space-between py-3 px-4">
          <div class="d-flex flex-column">
            <div class="text-caption text-medium-emphasis mb-1 font-weight-medium">{{ $t('screen.modules.stats.warningCount') }}</div>
            <div class="text-h5 font-weight-bold stat-number">{{ displayCounts.warning_count }}</div>
          </div>
          <v-avatar class="stat-avatar" color="warning" variant="tonal" rounded="lg" size="40">
            <v-icon size="20">mdi-alert-circle-outline</v-icon>
          </v-avatar>
        </v-card-text>
      </v-card>
    </v-col>
    <v-col v-if="!isStatHidden('monitor_site_count')" cols="12" md="2">
      <v-card border flat rounded="lg" class="stat-top-card">
        <v-card-text class="d-flex align-center justify-space-between py-3 px-4">
          <div class="d-flex flex-column">
            <div class="text-caption text-medium-emphasis mb-1 font-weight-medium">{{ $t('screen.modules.stats.monitorSiteCount') }}</div>
            <div class="text-h5 font-weight-bold stat-number">{{ displayCounts.monitor_site_count }}</div>
          </div>
          <v-avatar class="stat-avatar" color="teal" variant="tonal" rounded="lg" size="40">
            <v-icon size="20">mdi-web-check</v-icon>
          </v-avatar>
        </v-card-text>
      </v-card>
    </v-col>
    <v-col v-if="!isStatHidden('open_incident_count')" cols="12" md="2">
      <v-card border flat rounded="lg" class="stat-top-card">
        <v-card-text class="d-flex align-center justify-space-between py-3 px-4">
          <div class="d-flex flex-column">
            <div class="text-caption text-medium-emphasis mb-1 font-weight-medium">{{ $t('screen.modules.stats.openIncidentCount') }}</div>
            <div class="text-h5 font-weight-bold stat-number" :class="{'text-error-glow': topData.open_incident_count > 0}">{{ displayCounts.open_incident_count }}</div>
          </div>
          <v-avatar class="stat-avatar" :color="topData.open_incident_count > 0 ? 'red' : 'grey'" variant="tonal" rounded="lg" size="40">
            <v-icon size="20">mdi-alert-octagon-outline</v-icon>
          </v-avatar>
        </v-card-text>
      </v-card>
    </v-col>
    <v-col v-if="!isStatHidden('account_count')" cols="12" md="2">
      <v-card border flat rounded="lg" class="stat-top-card">
        <v-card-text class="d-flex align-center justify-space-between py-3 px-4">
          <div class="d-flex flex-column">
            <div class="text-caption text-medium-emphasis mb-1 font-weight-medium">{{ $t('screen.modules.stats.accountCount') }}</div>
            <div class="text-h5 font-weight-bold stat-number">{{ displayCounts.account_count }}</div>
          </div>
          <v-avatar class="stat-avatar" color="deep-purple" variant="tonal" rounded="lg" size="40">
            <v-icon size="20">mdi-account-group-outline</v-icon>
          </v-avatar>
        </v-card-text>
      </v-card>
    </v-col>
    <v-col v-for="stat in sortedPluginStats" :key="stat.id" cols="12" md="2">
      <v-card border flat rounded="lg" class="stat-top-card">
        <v-card-text class="d-flex align-center justify-space-between py-3 px-4">
          <div class="d-flex flex-column">
            <div class="text-caption text-medium-emphasis mb-1 font-weight-medium">{{ stat.label }}</div>
            <div class="text-h5 font-weight-bold stat-number">0</div>
          </div>
          <v-avatar class="stat-avatar" :color="stat.color" variant="tonal" rounded="lg" size="40">
            <v-icon size="20">{{ stat.icon }}</v-icon>
          </v-avatar>
        </v-card-text>
      </v-card>
    </v-col>
  </v-row>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { animateNumberValue } from '@/shared/motion/animePresets'

const STAT_KEYS = [
  'total_count',
  'on_line_count',
  'warning_count',
  'monitor_site_count',
  'open_incident_count',
  'account_count',
] as const

const displayCounts = reactive<Record<(typeof STAT_KEYS)[number], number>>({
  total_count: 0,
  on_line_count: 0,
  warning_count: 0,
  monitor_site_count: 0,
  open_incident_count: 0,
  account_count: 0,
})

const props = defineProps({
  topData: {
    type: Object,
    required: true
  },
  pluginHooks: {
    type: Object,
    default: () => ({ stats: { hidden: [], added: [] } })
  },
  screenConfig: {
    type: Object,
    default: null,
  },
})

watch(
  () => props.topData,
  (next) => {
    for (const key of STAT_KEYS) {
      const target = Number(next?.[key] || 0)
      const from = displayCounts[key]
      animateNumberValue(from, target, (v) => {
        displayCounts[key] = Math.round(v)
      })
    }
  },
  { immediate: true, deep: true },
)

const hiddenStats = computed(() => new Set(props.pluginHooks.stats?.hidden || []))
const addedStats = computed(() => props.pluginHooks.stats?.added || [])
const visibleCards = computed(() => props.screenConfig?.stat_cards || null)
const isStatHidden = (statKey: string) => {
  if (hiddenStats.value.has(statKey)) return true
  if (visibleCards.value && !visibleCards.value.includes(statKey)) return true
  return false
}
const sortedPluginStats = computed(() => [...addedStats.value].sort((a, b) => a.order - b.order))
</script>

<style scoped>
.stat-top-card {
  background: rgba(15, 23, 42, 0.85) !important;
  backdrop-filter: blur(10px);
  border: 1px solid rgba(0, 229, 255, 0.15) !important;
  box-shadow: 0 0 15px rgba(0, 229, 255, 0.06) !important;
  transition:
    transform var(--tenon-motion-duration-short, 160ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)),
    opacity var(--tenon-motion-duration-short, 160ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}
.stat-top-card:hover {
  border-color: rgba(0, 229, 255, 0.3) !important;
  box-shadow: 0 0 25px rgba(0, 229, 255, 0.12) !important;
}
.stat-number {
  font-family: 'SF Mono', 'Fira Code', 'Consolas', monospace;
  color: #fff !important;
  text-shadow: 0 0 10px rgba(255, 255, 255, 0.3);
}
.stat-avatar {
  background: linear-gradient(135deg, rgba(0, 229, 255, 0.15), rgba(0, 229, 255, 0.05)) !important;
  border: 1px solid rgba(0, 229, 255, 0.2);
}
:deep(.v-card-text) {
  color: rgba(255, 255, 255, 0.85) !important;
}
:deep(.text-caption) {
  color: rgba(255, 255, 255, 0.6) !important;
}
.text-error-glow {
  color: #ef5350 !important;
  text-shadow: 0 0 12px rgba(239, 83, 80, 0.6) !important;
}
</style>

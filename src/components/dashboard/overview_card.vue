<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getNodeOverviewApi } from "@/shared/api/dashboard"
import AppSkeleton from '@/components/common/AppSkeleton.vue'
import AppAnimatedNumber from '@/components/common/AppAnimatedNumber.vue'

const router = useRouter()
const { t } = useI18n()

const node_count = ref<number>(0)
const node_online_count = ref<number>(0)
const node_offline_count = ref<number>(0)
const node_warning_count = ref<number>(0)
const loading = ref<boolean>(true)

const onlineRate = computed(() => {
  if (!node_count.value) return 0
  return Math.round((node_online_count.value / node_count.value) * 100)
})

const overviewItems = computed(() => [
  { key: 'total', label: t('dashboard.overview.totalNodes'), value: node_count.value, icon: 'mdi-server-network', color: 'primary', route: { name: 'nodeList' } },
  { key: 'online', label: t('dashboard.overview.onlineNodes'), value: node_online_count.value, icon: 'mdi-check-circle-outline', color: 'success', route: { name: 'nodeList', query: { search: 'status:online' } } },
  { key: 'offline', label: t('dashboard.overview.offlineNodes'), value: node_offline_count.value, icon: 'mdi-close-circle-outline', color: 'error', route: { name: 'nodeList', query: { search: 'status:offline' } } },
  { key: 'warning', label: t('dashboard.overview.warningNodes'), value: node_warning_count.value, icon: 'mdi-alert-circle-outline', color: 'warning', route: { name: 'nodeList', query: { search: 'status:warning' } } },
])

function get_overview() {
  loading.value = true
  getNodeOverviewApi().then((response: any) => {
    const data = response.data
    node_count.value = data.node_count || 0
    node_online_count.value = data.node_online_count || 0
    node_offline_count.value = data.node_offline_count || 0
    node_warning_count.value = data.node_warning_count || 0
  }).catch((err) => { console.warn('加载概览数据失败:', err) }).finally(() => { loading.value = false })
}

function goTo(route: any) { router.push(route) }

onMounted(() => { get_overview() })
</script>

<template>
  <div class="tenon-crossfade-container">
    <Transition name="tenon-crossfade">
      <AppSkeleton v-if="loading" key="health-skeleton" variant="health-score" :rows="2" />
      <div v-else key="health-content">
        <div class="overview">
          <button
            v-for="item in overviewItems"
            :key="item.key"
            class="overview-item"
            type="button"
            @click="goTo(item.route)"
          >
            <span class="overview-item__icon" :class="`overview-item__icon--${item.color}`">
              <v-icon :icon="item.icon" size="24"/>
            </span>
            <span class="overview-item__content">
              <span class="overview-item__value">
                <AppAnimatedNumber :value="item.value" />
              </span>
              <span class="overview-item__label">{{ item.label }}</span>
            </span>
            <v-icon class="overview-item__arrow" icon="mdi-chevron-right" size="18"/>
          </button>
        </div>
        <div class="overview-health">
          <div class="overview-health__copy">
            <span>{{ $t('dashboard.overview.onlineRate') }}</span>
            <strong><AppAnimatedNumber :value="onlineRate" suffix="%" /></strong>
          </div>
          <v-progress-linear
            :model-value="onlineRate"
            bg-color="surface-variant"
            color="success"
            height="8"
            rounded
          />
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.overview {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.overview-item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 72px;
  padding: 12px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.32);
  color: rgb(var(--v-theme-on-surface));
  cursor: pointer;
  text-align: left;
  transition: transform var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)), opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.overview-item:hover {
  border-color: rgba(var(--v-theme-primary), 0.4);
  background: rgba(var(--v-theme-primary), 0.08);
  transform: translateY(-1px);
}

.overview-item__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 36px;
  border-radius: 8px;
}

.overview-item__icon--primary {
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}

.overview-item__icon--success {
  background: rgba(var(--v-theme-success), 0.14);
  color: rgb(var(--v-theme-success));
}

.overview-item__icon--error {
  background: rgba(var(--v-theme-error), 0.14);
  color: rgb(var(--v-theme-error));
}

.overview-item__icon--warning {
  background: rgba(var(--v-theme-warning), 0.16);
  color: rgb(var(--v-theme-warning));
}

.overview-item__content {
  min-width: 0;
}

.overview-item__value {
  display: block;
  min-height: 28px;
  font-size: 26px;
  font-weight: 800;
  letter-spacing: 0;
  line-height: 1.15;
}

.overview-item__label {
  display: block;
  margin-top: 4px;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.35;
}

.overview-item__arrow {
  color: rgba(var(--v-theme-on-surface), 0.38);
}

.overview-item__skeleton {
  width: 72px;
  background: transparent;
}

.overview-health {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(var(--v-theme-success), 0.08);
}

.overview-health__copy {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 6px;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 13px;
}

.overview-health__copy strong {
  color: rgb(var(--v-theme-success));
  font-size: 15px;
}

@media (max-width: 1180px) {
  .overview {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 600px) {
  .overview {
    grid-template-columns: 1fr;
  }
}
</style>

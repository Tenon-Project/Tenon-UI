<template>
  <AppMotion preset="fade-slide" appear>
    <div class="screen-empty-state">
      <v-icon size="28" color="cyan-accent-3">{{ icon }}</v-icon>
      <div class="screen-empty-title">{{ displayTitle }}</div>
      <div v-if="text" class="screen-empty-text">{{ text }}</div>
    </div>
  </AppMotion>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AppMotion from '@/components/common/AppMotion.vue'

const { t } = useI18n()

const props = defineProps({
  icon: {
    type: String,
    default: 'mdi-chart-box-outline',
  },
  title: {
    type: String,
    default: '',
  },
  text: {
    type: String,
    default: '',
  },
})

const displayTitle = computed(() => props.title || t('screen.charts.empty.noData'))
</script>

<style scoped>
.screen-empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  min-height: 0;
  border: 1px dashed rgba(0, 229, 255, 0.16);
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.28);
  color: rgba(255, 255, 255, 0.58);
}

.screen-empty-title {
  margin-top: 6px;
  font-size: 12px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.64);
}

.screen-empty-text {
  margin-top: 2px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.4);
}
</style>

<script lang="ts">
import { defineComponent } from 'vue'

export default defineComponent({
  name: 'DashboardFallback',
  props: {
    title: {
      type: String,
      default: '模块不可用',
    },
    message: {
      type: String,
      default: '该模块不存在、已禁用或加载失败。',
    },
    moduleType: {
      type: String,
      default: '',
    },
    showTitle: {
      type: Boolean,
      default: true,
    },
    editable: {
      type: Boolean,
      default: false,
    },
  },
  emits: ['remove'],
  methods: {
    handleRemove(event?: Event) {
      event?.preventDefault?.()
      event?.stopPropagation?.()
      this.$emit('remove')
    },
  },
})
</script>

<template>
  <div class="dashboard-fallback">
    <div class="dashboard-fallback__inner">
      <div class="dashboard-fallback__icon-badge" aria-hidden="true">
        <v-icon icon="mdi-puzzle-remove-outline" size="22" />
      </div>

      <div class="dashboard-fallback__copy">
        <strong v-if="showTitle" class="dashboard-fallback__title">{{ title }}</strong>
        <p class="dashboard-fallback__message">{{ message }}</p>
        <code v-if="moduleType" class="dashboard-fallback__type" :title="moduleType">
          {{ moduleType }}
        </code>
      </div>

      <v-btn
        v-if="editable"
        class="dashboard-fallback__action"
        color="error"
        size="small"
        variant="tonal"
        rounded="lg"
        prepend-icon="mdi-delete-outline"
        @click="handleRemove"
        @mousedown.stop
        @pointerdown.stop
      >
        移除模块
      </v-btn>
    </div>
  </div>
</template>

<style scoped>
.dashboard-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 14px;
  border: 1px dashed rgba(var(--v-theme-warning), 0.32);
  border-radius: 8px;
  background: rgba(var(--v-theme-warning), 0.045);
  box-sizing: border-box;
  container-type: size;
}

.dashboard-fallback__inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  max-width: 300px;
  text-align: center;
  min-width: 0;
}

.dashboard-fallback__icon-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: 10px;
  background: rgba(var(--v-theme-warning), 0.12);
  color: rgb(var(--v-theme-warning));
}

.dashboard-fallback__copy {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
}

.dashboard-fallback__title {
  font-size: 13.5px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
  line-height: 1.3;
}

.dashboard-fallback__message {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.64);
  font-size: 12.5px;
  line-height: 1.45;
}

.dashboard-fallback__type {
  display: inline-block;
  max-width: 100%;
  margin-top: 2px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 11px;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dashboard-fallback__action {
  margin-top: 2px;
  flex-shrink: 0;
}

/* 矮模块（如 2 格高）自动切换紧凑横排，防止内容溢出或裁切 */
@container (max-height: 145px) {
  .dashboard-fallback {
    padding: 8px 12px;
  }

  .dashboard-fallback__inner {
    flex-direction: row;
    max-width: 100%;
    text-align: left;
    gap: 10px;
  }

  .dashboard-fallback__icon-badge {
    width: 32px;
    height: 32px;
    border-radius: 8px;
  }

  .dashboard-fallback__copy {
    align-items: flex-start;
    flex: 1 1 auto;
  }

  .dashboard-fallback__type {
    display: none;
  }

  .dashboard-fallback__action {
    margin-top: 0;
  }
}
</style>

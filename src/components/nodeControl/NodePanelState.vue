<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
/**
 * NodePanelState — 节点工作台面板的统一状态占位。
 *
 * 视觉沿用工作台原有的离线提示（图标 + 标题 + 说明，细边框浅色底），
 * 只是把散落在各面板里的多套实现收敛到一处：此前同样的语义在不同面板
 * 分别用虚线框、info alert、纯文字呈现，高度与配色都不一致。
 *
 * 语气按状态区分：
 * - offline / unavailable：受阻状态，用警示色，让用户知道要处理什么；
 * - empty：正常空数据，中性色，只说现状与下一步；
 * - loading：等待中，只给进度指示。
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

/** 占位状态类型。 */
export type NodePanelStateKind = 'offline' | 'unavailable' | 'empty' | 'loading'

const props = withDefaults(defineProps<{
  /** 状态类型，决定图标与配色。 */
  kind?: NodePanelStateKind
  illustration?: string
  /** 标题；为空时按 kind 取默认文案。 */
  title?: string
  /** 说明文字，通常一句话。 */
  description?: string
  /** 主操作按钮文案；不传则不渲染按钮。 */
  actionLabel?: string
  /** 紧凑模式：用于表格内部等空间有限的位置。 */
  compact?: boolean
}>(), {
  kind: 'empty',
  title: '',
  description: '',
  actionLabel: '',
  compact: false,
})

const emit = defineEmits<{
  action: []
}>()

const { t } = useI18n()

/** 每个状态对应的图标。 */
const PRESET: Record<NodePanelStateKind, string> = {
  offline: 'mdi-cloud-off-outline',
  unavailable: 'mdi-alert-circle-outline',
  empty: 'mdi-inbox-outline',
  loading: '',
}

const icon = computed(() => PRESET[props.kind])
const resolvedTitle = computed(() => props.title || t(`node.control.panelState.${props.kind}.title`))
const resolvedDescription = computed(() => props.description || t(`node.control.panelState.${props.kind}.description`))
</script>

<template>
  <div
    class="node-panel-state"
    :class="[`node-panel-state--${kind}`, { 'node-panel-state--compact': compact }]"
    :data-panel-state="kind"
    role="status"
  >
    <template v-if="kind === 'loading'">
      <v-progress-circular indeterminate size="22" />
      <div class="node-panel-state__copy">
        <h3>{{ resolvedTitle }}</h3>
      </div>
    </template>
    <template v-else>
      <StateIllustration v-if="illustration" :name="illustration" :width="compact ? 80 : 112" class="mx-0" />
      <v-icon v-else class="node-panel-state__icon" :icon="icon" />
      <div class="node-panel-state__copy">
        <h3>{{ resolvedTitle }}</h3>
        <p v-if="resolvedDescription">{{ resolvedDescription }}</p>
      </div>
      <v-btn
        v-if="actionLabel"
        class="node-panel-state__action"
        variant="tonal"
        size="small"
        @click="emit('action')"
      >
        {{ actionLabel }}
      </v-btn>
    </template>
  </div>
</template>

<style scoped>
.node-panel-state {
  display: flex;
  align-items: center;
  min-height: 144px;
  gap: 12px;
  padding: 20px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.16);
  color: rgba(var(--v-theme-on-surface), 0.76);
}

.node-panel-state__icon {
  flex: 0 0 auto;
  color: rgba(var(--v-theme-on-surface), 0.5);
  font-size: 28px;
}

.node-panel-state__copy {
  min-width: 0;
  flex: 1 1 auto;
}

.node-panel-state h3 {
  margin: 0 0 4px;
  color: rgb(var(--v-theme-on-surface));
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0;
}

.node-panel-state p {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 12px;
  line-height: 1.45;
}

.node-panel-state__action {
  flex: 0 0 auto;
}

/* 受阻状态用警示色，与中性空态区分开。 */
.node-panel-state--offline,
.node-panel-state--unavailable {
  border-color: rgba(var(--v-theme-warning), 0.32);
  background: rgba(var(--v-theme-warning), 0.08);
}

.node-panel-state--offline .node-panel-state__icon,
.node-panel-state--unavailable .node-panel-state__icon {
  color: rgb(var(--v-theme-warning));
}

/* 紧凑模式用于表格 no-data 等位置：去掉外框与最小高度。 */
.node-panel-state--compact {
  min-height: 0;
  padding: 12px 8px;
  border: 0;
  background: transparent;
}

@media screen and (max-width: 560px) {
  .node-panel-state {
    align-items: flex-start;
    min-height: 0;
    padding: 16px;
  }
}
</style>

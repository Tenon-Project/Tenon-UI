<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import {
  definitionColor,
  definitionIcon,
  moduleSourceLabel,
} from '@/modules/dashboard/metadata'
import DashboardFallback from './DashboardFallback.vue'
import MetadataRenderer from './MetadataRenderer.vue'
import PluginModuleRenderer from './PluginModuleRenderer.vue'
import CustomModuleRenderer from './CustomModuleRenderer.vue'
import {
  contentLayoutFor,
  defaultTimeRangeFor,
  densityFor,
  headerActionFor,
  moduleClassFor,
  moduleTypeFor,
  timeRangeOptionsFor,
  titleFor,
  type DashboardFrameContentLayout,
  type DashboardFrameDefinition,
  type DashboardFrameDensity,
  type DashboardFrameHeaderAction,
  type DashboardFrameItem,
  type DashboardFrameModuleData,
  type DashboardFrameResizeDirection,
  type DashboardFrameTimeRangeOption,
} from './dashboardModuleFrame'

export default defineComponent({
  name: 'DashboardModuleFrame',
  components: {
    DashboardFallback,
    MetadataRenderer,
    PluginModuleRenderer,
    CustomModuleRenderer,
  },
  props: {
    item: {
      type: Object as PropType<DashboardFrameItem>,
      required: true,
    },
    definition: {
      type: Object as PropType<DashboardFrameDefinition | null>,
      default: null,
    },
    dataSource: {
      type: Object as PropType<Record<string, unknown> | null>,
      default: null,
    },
    moduleData: {
      type: Object as PropType<DashboardFrameModuleData>,
      default: () => ({}),
    },
    editable: {
      type: Boolean,
      default: false,
    },
    selected: {
      type: Boolean,
      default: false,
    },
    dragging: {
      type: Boolean,
      default: false,
    },
    draggingSelf: {
      type: Boolean,
      default: false,
    },
    livePaused: {
      type: Boolean,
      default: false,
    },
  },
  emits: ['select', 'configure', 'remove', 'move-start', 'resize-start', 'header-action'],
  data() {
    return {
      selectedTimeRange: '',
    }
  },
  computed: {
    moduleType(): string {
      return moduleTypeFor(this.item, this.definition)
    },
    moduleClass(): string {
      return moduleClassFor(this.moduleType)
    },
    contentLayout(): DashboardFrameContentLayout {
      return contentLayoutFor(this.moduleType, this.definition)
    },
    title(): string {
      return titleFor(this.moduleType, this.definition, this.item)
    },
    icon(): string {
      return definitionIcon(this.definition, this.item.displayConfig || {})
    },
    color(): string {
      return definitionColor(this.definition, this.item.displayConfig || {})
    },
    density(): DashboardFrameDensity {
      return densityFor(this.item, this.definition)
    },
    sourceLabel(): string {
      return moduleSourceLabel(this.definition)
    },
    timeRangeOptions(): DashboardFrameTimeRangeOption[] {
      return timeRangeOptionsFor(this.moduleType)
    },
    defaultTimeRange(): string {
      return defaultTimeRangeFor(this.moduleType)
    },
    headerAction(): DashboardFrameHeaderAction | null {
      return headerActionFor(this.moduleType, this.moduleData, this.livePaused, this.definition)
    },
    isSamplePreview(): boolean {
      return Boolean(this.editable && (this.moduleData as Record<string, unknown>)?.__isSamplePreview)
    },
    isUnavailable(): boolean {
      return !this.definition || Boolean((this.moduleData as Record<string, unknown>)?.unavailable)
    },
  },
  watch: {
    timeRangeOptions: {
      immediate: true,
      handler(options: DashboardFrameTimeRangeOption[]) {
        if (!Array.isArray(options) || options.length === 0) {
          this.selectedTimeRange = ''
          return
        }
        if (!options.some(option => option.value === this.selectedTimeRange)) {
          this.selectedTimeRange = this.defaultTimeRange || options[0].value
        }
      },
    },
  },
  methods: {
    hasPointerEvents(): boolean {
      return typeof window !== 'undefined' && 'PointerEvent' in window
    },
    startMoveWithMouse(event: MouseEvent) {
      if (this.hasPointerEvents()) return
      this.$emit('move-start', event)
    },
    startHeaderMove(event: PointerEvent) {
      if (!this.editable || event.button !== 0) return
      const target = event.target as HTMLElement | null
      if (target?.closest('button, select, input, a')) return
      this.$emit('move-start', event)
    },
    startHeaderMoveWithMouse(event: MouseEvent) {
      if (!this.editable || this.hasPointerEvents() || event.button !== 0) return
      const target = event.target as HTMLElement | null
      if (target?.closest('button, select, input, a')) return
      this.$emit('move-start', event)
    },
    configureModule(event?: Event) {
      event?.preventDefault?.()
      event?.stopPropagation?.()
      if (!this.editable) return
      this.$emit('configure')
    },
    startResizeWithMouse(event: MouseEvent, direction: DashboardFrameResizeDirection = 'se') {
      if (this.hasPointerEvents()) return
      this.$emit('resize-start', { event, direction })
    },
    removeModule(event?: Event) {
      event?.preventDefault?.()
      event?.stopPropagation?.()
      this.$emit('remove')
    },
    handleHeaderAction(event?: Event) {
      event?.preventDefault?.()
      event?.stopPropagation?.()
      if (this.headerAction?.actionable) {
        this.$emit('header-action', { action: this.headerAction.action })
      }
    },
  },
})
</script>

<template>
  <article
    class="dashboard-module-frame"
    :class="{
      'dashboard-module-frame--editable': editable,
      'dashboard-module-frame--selected': selected,
      'dashboard-module-frame--dragging-self': draggingSelf,
      'dashboard-module-frame--unavailable': isUnavailable,
      [`dashboard-module-frame--density-${density}`]: true,
      [`dashboard-module-frame--${color}`]: true,
      [`dashboard-module-frame--module-${moduleClass}`]: true,
      [`dashboard-module-frame--content-${contentLayout}`]: true,
    }"
    @click.stop="$emit('select')"
    @dblclick.stop="configureModule"
  >
    <div
      class="dashboard-module-frame__header"
      @pointerdown="startHeaderMove"
      @mousedown="startHeaderMoveWithMouse"
    >
      <button
        v-if="editable"
        class="dashboard-module-frame__drag"
        type="button"
        aria-label="移动模块"
        @mousedown.stop="startMoveWithMouse"
        @pointerdown.stop="$emit('move-start', $event)"
      >
        <v-icon icon="mdi-drag" size="20" />
        <v-tooltip activator="parent" location="top">移动模块</v-tooltip>
      </button>
      <span class="dashboard-module-frame__icon">
        <v-icon :icon="icon" size="20" />
        <v-icon
          v-if="definition?.presentation?.iconOverlay"
          class="dashboard-module-frame__icon-overlay"
          :icon="definition.presentation.iconOverlay"
          size="16"
        />
      </span>
      <div class="dashboard-module-frame__title">
        <h3 :title="title">{{ title }}</h3>
        <span v-if="isSamplePreview" class="dashboard-module-frame__sample-badge">
          {{ $t('screen.editor.sampleBadge') }}
        </span>
      </div>
      <div
        v-if="timeRangeOptions.length || headerAction || editable"
        class="dashboard-module-frame__header-controls"
        :class="{ 'dashboard-module-frame__header-controls--editable': editable }"
      >
        <select
          v-if="timeRangeOptions.length"
          v-model="selectedTimeRange"
          class="dashboard-module-frame__range"
          :aria-label="`${title}时间范围`"
          @click.stop
          @change.stop
          @mousedown.stop
          @pointerdown.stop
        >
          <option
            v-for="option in timeRangeOptions"
            :key="option.value"
            :value="option.value"
          >
            {{ option.label }}
          </option>
        </select>
        <v-icon
          v-if="timeRangeOptions.length"
          class="dashboard-module-frame__range-icon"
          icon="mdi-chevron-down"
          size="16"
          aria-hidden="true"
        />
        <button
          v-else-if="headerAction?.actionable"
          class="dashboard-module-frame__action"
          :class="{
            'dashboard-module-frame__action--button': true,
            'dashboard-module-frame__action--danger': headerAction.danger,
            'dashboard-module-frame__action--icon': headerAction.iconOnly,
            'dashboard-module-frame__action--primary': headerAction.primary,
          }"
          type="button"
          :title="headerAction.label || title"
          :aria-pressed="headerAction.action === 'toggle-live' ? !livePaused : undefined"
          @click="handleHeaderAction"
          @mousedown.stop
          @pointerdown.stop
        >
          <i v-if="headerAction.live" class="dashboard-module-frame__live-dot" />
          <v-icon
            v-if="headerAction.icon && headerAction.iconBefore"
            :icon="headerAction.icon"
            :size="headerAction.iconOnly ? 20 : 16"
          />
          <span v-if="headerAction.label">{{ headerAction.label }}</span>
          <v-icon
            v-if="headerAction.icon && !headerAction.iconBefore"
            :icon="headerAction.icon"
            :size="headerAction.iconOnly ? 20 : 16"
          />
        </button>
        <span
          v-else-if="headerAction"
          class="dashboard-module-frame__action dashboard-module-frame__action--status"
          :class="{ 'dashboard-module-frame__action--danger': headerAction.danger }"
          :title="headerAction.label"
        >
          <i v-if="headerAction.live" class="dashboard-module-frame__live-dot" />
          <span v-if="headerAction.label">{{ headerAction.label }}</span>
        </span>
        <button
          v-if="editable && !isUnavailable"
          class="dashboard-module-frame__configure"
          type="button"
          :aria-label="$t('screen.editor.configureModule')"
          @click="configureModule"
          @mousedown.stop
          @pointerdown.stop
        >
          <v-icon icon="mdi-tune-variant" size="17" />
          <v-tooltip activator="parent" location="top">{{ $t('screen.editor.configureModule') }}</v-tooltip>
        </button>
        <button
          v-if="editable"
          class="dashboard-module-frame__remove"
          type="button"
          aria-label="删除模块"
          @click="removeModule"
          @mousedown.stop
          @pointerdown.stop
        >
          <v-icon icon="mdi-delete-outline" size="18" />
          <v-tooltip activator="parent" location="top">删除模块</v-tooltip>
        </button>
      </div>
    </div>

    <div class="dashboard-module-frame__body tenon-crossfade-container">
    <Transition name="tenon-crossfade">
      <div
        v-if="!definition || moduleData?.unavailable"
        key="fallback"
        class="dashboard-module-frame__content dashboard-module-frame__content--fallback"
      >
        <dashboard-fallback
          :title="title"
          :module-type="moduleType"
          :show-title="false"
          message="该模块不存在、已禁用或加载失败。"
          :editable="editable"
          @remove="$emit('remove')"
        />
      </div>
      <div
        v-else-if="$slots.preview"
        key="preview"
        class="dashboard-module-frame__content"
      >
        <slot name="preview" />
      </div>
      <plugin-module-renderer
        v-else-if="definition.component === 'plugin'"
        key="plugin"
        class="dashboard-module-frame__content"
        :item="item"
        :definition="definition"
        :module-data="moduleData"
        :editable="editable"
        @remove="$emit('remove')"
      />
      <custom-module-renderer
        v-else-if="definition.component === 'custom'"
        key="custom"
        class="dashboard-module-frame__content"
        :item="item"
        :definition="definition"
        :module-data="moduleData"
        :editable="editable"
        @remove="$emit('remove')"
      />
      <metadata-renderer
        v-else
        key="metadata"
        class="dashboard-module-frame__content"
        :item="item"
        :definition="definition"
        :data-source="dataSource || undefined"
        :module-data="moduleData"
        :paused="dragging"
        :density="density"
        :time-range="selectedTimeRange"
      />
    </Transition>
    </div>

    <button
      v-if="editable"
      class="dashboard-module-frame__resize dashboard-module-frame__resize--sw"
      type="button"
      aria-label="从左侧调整模块大小"
      @mousedown.stop="startResizeWithMouse($event, 'sw')"
      @pointerdown.stop="$emit('resize-start', { event: $event, direction: 'sw' })"
    >
      <v-icon icon="mdi-resize-bottom-right" size="18" />
      <v-tooltip activator="parent" location="top">向左调整宽度</v-tooltip>
    </button>
    <button
      v-if="editable"
      class="dashboard-module-frame__resize dashboard-module-frame__resize--se"
      type="button"
      aria-label="从右侧调整模块大小"
      @mousedown.stop="startResizeWithMouse($event, 'se')"
      @pointerdown.stop="$emit('resize-start', { event: $event, direction: 'se' })"
    >
      <v-icon icon="mdi-resize-bottom-right" size="18" />
      <v-tooltip activator="parent" location="top">向右调整宽度</v-tooltip>
    </button>
  </article>
</template>

<style scoped>
.dashboard-module-frame {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.1);
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
  transition:
    transform var(--tenon-motion-duration-short, 160ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)),
    opacity var(--tenon-motion-duration-short, 160ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
  container-type: size;
  --dashboard-module-color: var(--v-theme-primary);
  --dashboard-frame-padding: 16px;
  --dashboard-frame-header-gap: 8px;
  --dashboard-frame-icon-size: 14px;
  --dashboard-frame-title-size: 14px;
  --dashboard-frame-header-height: 42px;
  --dashboard-frame-inline-padding: 16px;
  --dashboard-frame-content-block-padding: 14px;
  --dashboard-frame-header-controls-width: 118px;
}

.dashboard-module-frame::before {
  display: none;
}

.dashboard-module-frame:hover {
  border-color: rgba(var(--v-theme-primary), 0.24);
}

.dashboard-module-frame--secondary {
  --dashboard-module-color: var(--v-theme-secondary);
}

.dashboard-module-frame--success {
  --dashboard-module-color: var(--v-theme-success);
}

.dashboard-module-frame--warning {
  --dashboard-module-color: var(--v-theme-warning);
}

.dashboard-module-frame--error {
  --dashboard-module-color: var(--v-theme-error);
}

.dashboard-module-frame--info {
  --dashboard-module-color: var(--v-theme-info);
}

.dashboard-module-frame--surface {
  --dashboard-module-color: var(--v-theme-surface);
}

.dashboard-module-frame--surface-variant {
  --dashboard-module-color: var(--v-theme-surface-variant);
}

.dashboard-module-frame--editable {
  cursor: pointer;
}

.dashboard-module-frame--density-compact {
  --dashboard-frame-padding: 12px;
  --dashboard-frame-inline-padding: 12px;
  --dashboard-frame-content-block-padding: 10px;
  --dashboard-frame-header-height: 38px;
  --dashboard-frame-header-gap: 7px;
  --dashboard-frame-icon-size: 13px;
  --dashboard-frame-title-size: 13px;
}

.dashboard-module-frame--density-spacious {
  --dashboard-frame-padding: 18px;
  --dashboard-frame-inline-padding: 18px;
  --dashboard-frame-content-block-padding: 16px;
  --dashboard-frame-header-height: 46px;
  --dashboard-frame-header-gap: 9px;
  --dashboard-frame-icon-size: 15px;
  --dashboard-frame-title-size: 15px;
}

.dashboard-module-frame--editable:hover {
  transform: none;
}

.dashboard-module-frame--editable .dashboard-module-frame__action,
.dashboard-module-frame--editable .dashboard-module-frame__range {
  display: none;
}

.dashboard-module-frame--selected {
  border-color: rgba(var(--v-theme-primary), 0.6);
  box-shadow: 0 0 0 2px rgba(var(--v-theme-primary), 0.14);
}

.dashboard-module-frame--dragging-self {
  border-color: rgba(var(--v-theme-primary), 0.78);
  box-shadow: 0 14px 32px rgba(15, 23, 42, 0.22), 0 0 0 2px rgba(var(--v-theme-primary), 0.2);
}

.dashboard-module-frame--dragging-self .dashboard-module-frame__drag {
  cursor: grabbing;
  background: rgba(var(--v-theme-primary), 0.16);
  color: rgb(var(--v-theme-primary));
}

.dashboard-module-frame--unavailable {
  border-style: dashed;
  border-color: rgba(var(--v-theme-warning), 0.34);
}

.dashboard-module-frame--unavailable .dashboard-module-frame__icon {
  background: rgba(var(--v-theme-warning), 0.12);
  color: rgb(var(--v-theme-warning));
}

.dashboard-module-frame__content--fallback {
  display: flex;
  flex-direction: column;
}

.dashboard-module-frame__sample-badge {
  flex: 0 0 auto;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(var(--v-theme-info), 0.14);
  color: rgb(var(--v-theme-info));
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.4;
}

/* 1Panel / iKuai / TrueNAS Clean Header: no bottom border, no tinted box */
.dashboard-module-frame__header {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: var(--dashboard-frame-header-gap);
  min-height: var(--dashboard-frame-header-height);
  padding: 12px var(--dashboard-frame-inline-padding) 6px;
  border-bottom: 0;
  background: transparent;
}

.dashboard-module-frame__body {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}

.dashboard-module-frame__content {
  flex: 1 1 auto;
  min-height: 0;
  padding: 4px var(--dashboard-frame-inline-padding) var(--dashboard-frame-content-block-padding);
  overflow: hidden;
}

.dashboard-module-frame--editable .dashboard-module-frame__header,
.dashboard-module-frame__drag,
.dashboard-module-frame__resize {
  touch-action: none;
}

.dashboard-module-frame__drag {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 5px;
  background: rgba(var(--v-theme-surface-variant), 0.5);
  color: rgba(var(--v-theme-on-surface), 0.6);
  cursor: grab;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.dashboard-module-frame__drag:hover {
  background: rgba(var(--v-theme-surface-variant), 0.85);
}

/* TrueNAS / iKuai 精致模块图标徽章 */
.dashboard-module-frame__icon {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
  flex: 0 0 24px;
  overflow: hidden;
  transition: transform var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)), opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.dashboard-module-frame--secondary .dashboard-module-frame__icon {
  background: rgba(var(--v-theme-secondary), 0.1);
  color: rgb(var(--v-theme-secondary));
}
.dashboard-module-frame--success .dashboard-module-frame__icon {
  background: rgba(var(--v-theme-success), 0.1);
  color: rgb(var(--v-theme-success));
}
.dashboard-module-frame--warning .dashboard-module-frame__icon {
  background: rgba(var(--v-theme-warning), 0.1);
  color: rgb(var(--v-theme-warning));
}
.dashboard-module-frame--error .dashboard-module-frame__icon {
  background: rgba(var(--v-theme-error), 0.1);
  color: rgb(var(--v-theme-error));
}
.dashboard-module-frame--info .dashboard-module-frame__icon {
  background: rgba(var(--v-theme-info), 0.1);
  color: rgb(var(--v-theme-info));
}

.dashboard-module-frame__icon :deep(i) {
  font-size: 14px;
  color: inherit;
}

.dashboard-module-frame__title {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  min-width: 0;
  gap: 8px;
}

.dashboard-module-frame__title h3 {
  margin: 0;
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: var(--dashboard-frame-title-size);
  font-weight: 600;
  letter-spacing: 0;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dashboard-module-frame__header-controls {
  position: relative;
  display: flex;
  flex: 0 0 var(--dashboard-frame-header-controls-width);
  align-items: center;
  justify-content: flex-end;
  width: var(--dashboard-frame-header-controls-width);
  min-width: 0;
}

.dashboard-module-frame__header-controls--editable {
  flex-basis: auto;
  width: auto;
}

.dashboard-module-frame__header-controls > .dashboard-module-frame__action {
  max-width: 100%;
  justify-content: flex-end;
}

.dashboard-module-frame__action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 0;
  padding: 3px 6px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.52);
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.dashboard-module-frame__action--button {
  min-height: 24px;
  padding: 3px 8px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 4px;
  cursor: pointer;
}

.dashboard-module-frame__action--button:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
  color: rgb(var(--v-theme-on-surface));
}

.dashboard-module-frame__action--icon {
  width: 24px;
  min-width: 24px;
  padding: 0;
  border: 0;
}

.dashboard-module-frame__action--danger {
  color: rgb(var(--v-theme-error));
  font-weight: 600;
}

.dashboard-module-frame__action--primary {
  color: rgb(var(--v-theme-primary));
  border-color: rgba(var(--v-theme-primary), 0.24);
  cursor: pointer;
}

.dashboard-module-frame__action--primary:hover {
  background: rgba(var(--v-theme-primary), 0.08);
}

.dashboard-module-frame__range {
  appearance: none;
  width: auto;
  max-width: 100%;
  min-width: 82px;
  min-height: 24px;
  padding: 2px 22px 2px 8px !important;
  border: 1px solid rgba(var(--v-border-color), 0.18);
  border-radius: 4px;
  background-color: transparent;
  color: rgba(var(--v-theme-on-surface), 0.68);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.2;
  cursor: pointer;
}

.dashboard-module-frame__range-icon {
  position: absolute;
  right: 6px;
  width: 14px;
  height: 14px;
  color: rgba(var(--v-theme-on-surface), 0.5);
  pointer-events: none;
}

.dashboard-module-frame__range:focus-visible {
  border-color: rgba(var(--v-theme-primary), 0.72);
  outline: 2px solid rgba(var(--v-theme-primary), 0.2);
  outline-offset: 1px;
}

.dashboard-module-frame__live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgb(var(--v-theme-success));
}

.dashboard-module-frame__icon-overlay {
  position: absolute;
  inset: 0;
  width: 0 !important;
  height: 0 !important;
  opacity: 0;
}

.dashboard-module-frame--content-inset .dashboard-module-frame__content,
.dashboard-module-frame--content-inline .dashboard-module-frame__content,
.dashboard-module-frame--content-flush .dashboard-module-frame__content {
  padding: 4px var(--dashboard-frame-inline-padding) var(--dashboard-frame-content-block-padding) !important;
}

.dashboard-module-frame__resize {
  position: absolute;
  bottom: 8px;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 5px;
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
  cursor: nwse-resize;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.dashboard-module-frame__resize--se {
  right: 8px;
}

.dashboard-module-frame__resize--sw {
  left: 8px;
  transform: scaleX(-1);
}

.dashboard-module-frame__resize--sw :deep(.v-tooltip) {
  transform: scaleX(-1);
}

.dashboard-module-frame__resize:hover {
  background: rgba(var(--v-theme-primary), 0.2);
}

.dashboard-module-frame--editable .dashboard-module-frame__header {
  cursor: grab;
}

.dashboard-module-frame--dragging-self .dashboard-module-frame__header {
  cursor: grabbing;
}

.dashboard-module-frame__configure {
  position: relative;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.65);
  cursor: pointer;
  opacity: 0;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.dashboard-module-frame__configure:hover {
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}

.dashboard-module-frame:hover .dashboard-module-frame__configure,
.dashboard-module-frame--selected .dashboard-module-frame__configure {
  opacity: 1;
}

.dashboard-module-frame__remove {
  position: relative;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: rgb(var(--v-theme-error));
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.dashboard-module-frame__remove:hover {
  background: rgba(var(--v-theme-error), 0.1);
}

.dashboard-module-frame:hover .dashboard-module-frame__remove,
.dashboard-module-frame--selected .dashboard-module-frame__remove {
  opacity: 1;
}

@container (max-width: 340px) {
  .dashboard-module-frame {
    --dashboard-frame-padding: 10px;
    --dashboard-frame-header-gap: 7px;
    --dashboard-frame-header-height: 38px;
    --dashboard-frame-icon-size: 13px;
    --dashboard-frame-title-size: 13.5px;
  }

  .dashboard-module-frame__header {
    padding-top: 8px;
    padding-bottom: 4px;
  }

  .dashboard-module-frame__title h3 {
    font-size: var(--dashboard-frame-title-size) !important;
  }

  .dashboard-module-frame__action {
    max-width: 92px;
    overflow: hidden;
    font-size: 11px !important;
    text-overflow: ellipsis;
  }

  .dashboard-module-frame__header-controls {
    --dashboard-frame-header-controls-width: 92px;
  }

  .dashboard-module-frame__drag,
  .dashboard-module-frame__configure,
  .dashboard-module-frame__remove {
    width: 24px;
    height: 24px;
  }
}

@container (max-width: 220px) {
  .dashboard-module-frame {
    --dashboard-frame-padding: 8px;
    --dashboard-frame-header-gap: 6px;
    --dashboard-frame-header-height: 34px;
    --dashboard-frame-icon-size: 12px;
    --dashboard-frame-title-size: 12.5px;
  }

  .dashboard-module-frame__header {
    padding-top: 6px;
    padding-bottom: 4px;
  }

  .dashboard-module-frame__header-controls {
    --dashboard-frame-header-controls-width: 72px;
  }

  .dashboard-module-frame__range {
    min-width: 100%;
  }
}

@media (max-width: 700px) {
  .dashboard-module-frame {
    --dashboard-mobile-header-height: 44px;
    --dashboard-mobile-inline-padding: 14px;
    --dashboard-frame-header-height: var(--dashboard-mobile-header-height);
    --dashboard-frame-inline-padding: var(--dashboard-mobile-inline-padding);
    --dashboard-frame-content-block-padding: 12px;
    --dashboard-frame-header-controls-width: 104px;
    --dashboard-frame-padding: 14px;
    --dashboard-frame-header-gap: 8px;
    --dashboard-frame-icon-size: 14px;
    --dashboard-frame-title-size: 14px;
  }
}
</style>

<script lang="ts">
// @ts-nocheck
import StateIllustration from '@/components/common/StateIllustration.vue'
import { defineComponent } from 'vue'
import {
  DEFAULT_GRID,
  GRID_COLUMNS,
  GRID_MAX_ROWS,
  clampItemToGrid,
  findOpenSlot,
  layoutGeometrySignature,
  layoutRenderSignature,
  repairLayout,
  resizeItemFromDelta,
  resolveLayoutMove,
  toInt,
} from '@/modules/dashboard/layout'
import { buildDashboardSampleData, isDashboardModuleDataEmpty } from '@/modules/dashboard/sampleData'
import { captureFlipRects, playFlipAnimation } from '@/shared/ui/gridFlip'
import { staggerCardsEnter } from '@/shared/motion/animePresets'
import DashboardModuleFrame from './DashboardModuleFrame.vue'
import { visibleDashboardModules } from '@/modules/dashboard/visibleLayout'

const MOBILE_MODULE_HEIGHTS = Object.freeze({
  'builtin.node_list': 184,
})

export default defineComponent({
  name: 'DashboardCanvas',
  components: { StateIllustration, DashboardModuleFrame },
  props: {
    layout: {
      type: Object,
      required: true,
    },
    modules: {
      type: Array,
      default: () => [],
    },
    dataSources: {
      type: Array,
      default: () => [],
    },
    moduleData: {
      type: Object,
      default: () => ({}),
    },
    editMode: {
      type: Boolean,
      default: false,
    },
    previewMode: {
      type: String,
      default: 'live',
    },
    selectedId: {
      type: String,
      default: '',
    },
    livePaused: {
      type: Object,
      default: () => ({}),
    },
  },
  emits: ['update-layout', 'select', 'configure', 'remove', 'add-module', 'feedback', 'module-action', 'interaction-start'],
  data() {
    return {
      interaction: null,
      renderLayout: { ...DEFAULT_GRID, modules: [] },
      syncingRenderLayout: false,
      dropPreview: null,
      sampleCache: {},
      initialStaggerPlayed: false,
    }
  },
  mounted() {
    this.playInitialCardEntrance()
  },
  watch: {
    layout: {
      deep: true,
      immediate: true,
      handler() {
        this.syncRenderLayout()
      },
    },
    modules: {
      deep: true,
      handler() {
        this.syncRenderLayout()
      },
    },
    editMode(val) {
      if (!val) {
        this.dropPreview = null
      }
    },
  },
  computed: {
    grid() {
      return { ...DEFAULT_GRID, ...(this.renderLayout?.grid || {}) }
    },
    visibleModules() {
      const modules = Array.isArray(this.renderLayout?.modules) ? this.renderLayout.modules : []
      return this.editMode ? modules : visibleDashboardModules(modules, this.modules, this.moduleData)
    },
    moduleMap() {
      return this.modules.reduce((result, item) => {
        result[item.moduleType] = item
        return result
      }, {})
    },
    dataSourceMap() {
      return this.dataSources.reduce((result, item) => {
        result[item.sourceKey] = item
        return result
      }, {})
    },
    liveDataByType() {
      const byType = {}
      const modules = Array.isArray(this.renderLayout?.modules) ? this.renderLayout.modules : []
      modules.forEach((item) => {
        if (byType[item.moduleType]) return
        const candidate = this.moduleData?.[item.id]
        if (!isDashboardModuleDataEmpty(candidate)) {
          byType[item.moduleType] = candidate
        }
      })
      return byType
    },
    canvasStyle() {
      return {
        '--dashboard-row-height': `${this.grid.rowHeight || 72}px`,
        '--dashboard-gap': `${this.grid.gap || 10}px`,
      }
    },
    activeGhost() {
      if (this.dropPreview) {
        return {
          x: this.dropPreview.x,
          y: this.dropPreview.y,
          w: this.dropPreview.w,
          h: this.dropPreview.h,
          label: `${this.dropPreview.w} × ${this.dropPreview.h}`,
          mode: 'drop',
        }
      }
      if (!this.interaction || !this.interaction.activated) return null
      const activeItem = (this.renderLayout?.modules || []).find(m => m.id === this.interaction.itemId)
      if (!activeItem) return null
      return {
        x: activeItem.x,
        y: activeItem.y,
        w: activeItem.w,
        h: activeItem.h,
        label: `${activeItem.w} × ${activeItem.h}`,
        mode: this.interaction.type,
      }
    },
  },
  beforeUnmount() {
    this.detachInteraction()
  },
  methods: {
    playInitialCardEntrance() {
      if (this.initialStaggerPlayed || this.editMode) return
      this.$nextTick(() => {
        const container = this.$refs.canvasRef
        if (!(container instanceof HTMLElement)) return
        const cells = container.querySelectorAll('.dashboard-canvas__cell')
        if (cells.length === 0) return
        this.initialStaggerPlayed = true
        staggerCardsEnter(cells)
      })
    },
    definitionFor(item) {
      return this.moduleMap[item.moduleType] || null
    },
    dataSourceFor(item) {
      const definition = this.definitionFor(item)
      return definition?.dataSourceKey ? this.dataSourceMap[definition.dataSourceKey] : null
    },
    sampleDataFor(item) {
      const key = `${item.moduleType}:${this.dataSourceFor(item)?.sourceKey || ''}`
      if (!this.sampleCache[key]) {
        this.sampleCache[key] = buildDashboardSampleData(item.moduleType, this.dataSourceFor(item))
      }
      return this.sampleCache[key]
    },
    resolvedModuleDataFor(item) {
      const realData = this.moduleData?.[item.id]
      if (!this.editMode) {
        return realData || {}
      }
      if (this.previewMode === 'sample') {
        return this.sampleDataFor(item)
      }
      if (!isDashboardModuleDataEmpty(realData)) {
        return realData
      }
      const sameTypeReal = this.liveDataByType[item.moduleType]
      if (sameTypeReal) {
        return sameTypeReal
      }
      return this.sampleDataFor(item)
    },
    mobileHeightFor(item) {
      const layoutHeight = Math.max(280, Math.min(360, Number(item.h || 4) * 64))
      if (this.editMode) return layoutHeight
      return MOBILE_MODULE_HEIGHTS[item.moduleType] || layoutHeight
    },
    isItemBeingDragged(item) {
      return Boolean(this.interaction && this.interaction.activated && this.interaction.type === 'move' && this.interaction.itemId === item.id)
    },
    isItemBeingResized(item) {
      return Boolean(this.interaction && this.interaction.activated && this.interaction.type === 'resize' && this.interaction.itemId === item.id)
    },
    styleFor(item) {
      const mobileHeight = this.mobileHeightFor(item)
      const style = {
        gridColumn: `${item.x + 1} / span ${item.w}`,
        gridRow: `${item.y + 1} / span ${item.h}`,
        '--dashboard-mobile-min-height': `${mobileHeight}px`,
      }
      if (this.isItemBeingDragged(item)) {
        const ox = this.interaction.offsetX || 0
        const oy = this.interaction.offsetY || 0
        style.transform = `translate3d(${ox}px, ${oy}px, 0) scale(1.015)`
      }
      return style
    },
    ghostStyle(ghost) {
      return {
        gridColumn: `${ghost.x + 1} / span ${ghost.w}`,
        gridRow: `${ghost.y + 1} / span ${ghost.h}`,
      }
    },
    syncRenderLayout() {
      if (this.syncingRenderLayout) return
      const result = repairLayout(this.layout, this.modules)
      if (!result.layout) {
        this.$emit('feedback', result.error || this.$t('dashboard.customizer.feedback.invalidLayoutRender'))
        return
      }
      const next = result.layout
      const currentSignature = layoutRenderSignature(this.renderLayout)
      const nextSignature = layoutRenderSignature(next)
      if (currentSignature !== nextSignature) {
        const shouldAnimate = this.editMode && Boolean(this.$refs.canvas) && (this.renderLayout?.modules?.length || 0) > 0
        const prevRects = shouldAnimate ? captureFlipRects(this.$refs.canvas) : null
        this.renderLayout = next
        if (prevRects && prevRects.size > 0) {
          const ignoreId = this.interaction?.type === 'move' ? this.interaction.itemId : null
          this.$nextTick(() => {
            playFlipAnimation(this.$refs.canvas, prevRects, { ignoreId })
          })
        }
      }
      if (result.repaired && layoutGeometrySignature(this.layout) !== layoutGeometrySignature(next)) {
        this.syncingRenderLayout = true
        this.$nextTick(() => {
          this.$emit('update-layout', next)
          this.syncingRenderLayout = false
        })
      }
    },
    copyModules() {
      return (this.renderLayout?.modules || []).map(item => ({ ...item }))
    },
    emitModules(modules) {
      const result = repairLayout({ ...this.renderLayout, modules }, this.modules)
      if (!result.layout) {
        this.$emit('feedback', result.error || this.$t('dashboard.customizer.feedback.invalidLayoutAdjust'))
        return false
      }
      const prevRects = this.editMode ? captureFlipRects(this.$refs.canvas) : null
      this.renderLayout = result.layout
      if (prevRects && prevRects.size > 0) {
        const ignoreId = this.interaction?.type === 'move' ? this.interaction.itemId : null
        this.$nextTick(() => {
          playFlipAnimation(this.$refs.canvas, prevRects, { ignoreId })
        })
      }
      this.$emit('update-layout', {
        ...result.layout,
        modules: result.layout.modules.map(item => ({ ...item })),
      })
      return true
    },
    cellMetrics() {
      const rect = this.$refs.canvas.getBoundingClientRect()
      const gap = Number(this.grid.gap || 10)
      const cellWidth = (rect.width - gap * 11) / 12
      const cellHeight = Number(this.grid.rowHeight || 72)
      return { rect, gap, cellWidth, cellHeight }
    },
    eventToGridPosition(event, size = { w: 1, h: 1 }) {
      const { rect, gap, cellWidth, cellHeight } = this.cellMetrics()
      const unitWidth = cellWidth + gap
      const unitHeight = cellHeight + gap
      const x = Math.max(0, Math.min(GRID_COLUMNS - size.w, Math.floor((event.clientX - rect.left - gap) / unitWidth)))
      const y = Math.max(0, Math.min(GRID_MAX_ROWS - size.h, Math.floor((event.clientY - rect.top - gap) / unitHeight)))
      return { x, y }
    },
    droppedModuleDefinition(event) {
      const raw = event.dataTransfer?.getData('application/x-dashboard-module')
      if (!raw) return null
      try {
        const payload = JSON.parse(raw)
        return this.moduleMap[payload.moduleType] || null
      } catch {
        return null
      }
    },
    onDragOver(event) {
      if (!this.editMode) return
      if (!event.dataTransfer?.types?.includes('application/x-dashboard-module')) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
      const defaultW = 4
      const defaultH = 3
      const preferred = this.eventToGridPosition(event, { w: defaultW, h: defaultH })
      const slot = findOpenSlot(defaultW, defaultH, this.renderLayout?.modules || [], preferred)
      if (slot) {
        this.dropPreview = { x: slot.x, y: slot.y, w: defaultW, h: defaultH }
      }
    },
    onDragLeave(event) {
      if (!this.$refs.canvas?.contains(event.relatedTarget)) {
        this.dropPreview = null
      }
    },
    onDrop(event) {
      this.dropPreview = null
      if (!this.editMode) return
      const definition = this.droppedModuleDefinition(event)
      if (!definition) return
      event.preventDefault()
      const sized = clampItemToGrid({
        moduleType: definition.moduleType,
        w: definition.layoutConstraints?.defaultW,
        h: definition.layoutConstraints?.defaultH,
      }, definition.layoutConstraints || {})
      const preferred = this.eventToGridPosition(event, { w: sized.w, h: sized.h })
      const slot = findOpenSlot(sized.w, sized.h, this.renderLayout?.modules || [], preferred)
      if (!slot) {
        this.$emit('feedback', this.$t('dashboard.customizer.feedback.noSpaceAdd'))
        return
      }
      this.$emit('add-module', { moduleType: definition.moduleType, slot, size: { w: sized.w, h: sized.h } })
    },
    startMove(item, event) {
      if (!this.editMode) return
      this.startInteraction('move', item, event)
    },
    selectItem(item) {
      if (!this.editMode) return
      this.$emit('select', item.id)
    },
    startResize(item, payload) {
      if (!this.editMode) return
      const event = payload?.event || payload
      this.startInteraction('resize', item, event, payload?.direction || 'se')
    },
    startInteraction(type, item, event, resizeDirection = 'se') {
      if (this.interaction) {
        this.onPointerUp()
      }
      const metrics = this.cellMetrics()
      const baseModules = this.copyModules()
      const origin = baseModules.find(module => module.id === item.id) || item
      this.interaction = {
        type,
        itemId: item.id,
        startX: event.clientX,
        startY: event.clientY,
        origin: { ...origin },
        resizeDirection,
        metrics,
        baseModules,
        lastDeltaCols: 0,
        lastDeltaRows: 0,
        offsetX: 0,
        offsetY: 0,
        activated: type === 'resize',
        notifiedStart: false,
      }
      window.addEventListener('pointermove', this.onPointerMove)
      window.addEventListener('pointerup', this.onPointerUp, { once: true })
      window.addEventListener('pointercancel', this.onPointerUp, { once: true })
      window.addEventListener('mousemove', this.onPointerMove)
      window.addEventListener('mouseup', this.onPointerUp, { once: true })
      window.addEventListener('blur', this.onPointerUp, { once: true })
      event.preventDefault()
      if (event.pointerId !== undefined) {
        event.currentTarget?.setPointerCapture?.(event.pointerId)
      }
    },
    detachInteraction() {
      window.removeEventListener('pointermove', this.onPointerMove)
      window.removeEventListener('pointerup', this.onPointerUp)
      window.removeEventListener('pointercancel', this.onPointerUp)
      window.removeEventListener('mousemove', this.onPointerMove)
      window.removeEventListener('mouseup', this.onPointerUp)
      window.removeEventListener('blur', this.onPointerUp)
    },
    onPointerMove(event) {
      if (!this.interaction) return
      if (event.buttons !== undefined && event.buttons === 0) {
        this.onPointerUp()
        return
      }
      const { type, origin, metrics, itemId } = this.interaction
      const unitWidth = metrics.cellWidth + metrics.gap
      const unitHeight = metrics.cellHeight + metrics.gap
      const rawDx = event.clientX - this.interaction.startX
      const rawDy = event.clientY - this.interaction.startY

      if (!this.interaction.activated) {
        if (Math.hypot(rawDx, rawDy) < 4) {
          return
        }
        this.interaction.activated = true
        this.$emit('select', itemId)
      }

      const deltaCols = Math.round(rawDx / unitWidth)
      const deltaRows = Math.round(rawDy / unitHeight)

      if (type === 'move') {
        const currentItem = (this.renderLayout?.modules || []).find(m => m.id === itemId) || origin
        const snappedDx = (toInt(currentItem.x, 0) - toInt(origin.x, 0)) * unitWidth
        const snappedDy = (toInt(currentItem.y, 0) - toInt(origin.y, 0)) * unitHeight
        this.interaction.offsetX = Math.max(-unitWidth * 0.65, Math.min(unitWidth * 0.65, rawDx - snappedDx))
        this.interaction.offsetY = Math.max(-unitHeight * 0.65, Math.min(unitHeight * 0.65, rawDy - snappedDy))
      }

      if (
        deltaCols === this.interaction.lastDeltaCols &&
        deltaRows === this.interaction.lastDeltaRows
      ) {
        return
      }
      this.interaction.lastDeltaCols = deltaCols
      this.interaction.lastDeltaRows = deltaRows
      const modules = (this.interaction.baseModules || this.copyModules()).map(item => ({ ...item }))
      const index = modules.findIndex(item => item.id === itemId)
      if (index < 0) return
      const definition = this.definitionFor(modules[index])
      const constraints = definition?.layoutConstraints || {}
      let candidate
      if (type === 'resize') {
        candidate = resizeItemFromDelta(
          origin,
          { dx: deltaCols, dy: deltaRows },
          constraints,
          this.interaction.resizeDirection,
        )
      } else {
        candidate = clampItemToGrid({
          ...origin,
          x: toInt(origin.x, 0) + deltaCols,
          y: toInt(origin.y, 0) + deltaRows,
        }, constraints)
      }

      let resolvedModules
      if (type === 'move') {
        resolvedModules = resolveLayoutMove(
          modules,
          itemId,
          candidate,
          { dx: deltaCols, dy: deltaRows },
          this.modules,
        )
      } else {
        resolvedModules = resolveLayoutMove(
          modules,
          itemId,
          candidate,
          { dx: deltaCols, dy: Math.max(0, deltaRows) },
          this.modules,
        )
      }

      if (!resolvedModules) {
        this.$emit('feedback', this.$t('dashboard.customizer.feedback.noSpacePlace'))
        return
      }
      if (!this.interaction.notifiedStart) {
        this.interaction.notifiedStart = true
        this.$emit('interaction-start')
      }
      this.emitModules(resolvedModules)
      if (type === 'move') {
        const updatedItem = resolvedModules.find(m => m.id === itemId)
        if (updatedItem) {
          const snappedDx = (toInt(updatedItem.x, 0) - toInt(origin.x, 0)) * unitWidth
          const snappedDy = (toInt(updatedItem.y, 0) - toInt(origin.y, 0)) * unitHeight
          this.interaction.offsetX = Math.max(-unitWidth * 0.65, Math.min(unitWidth * 0.65, rawDx - snappedDx))
          this.interaction.offsetY = Math.max(-unitHeight * 0.65, Math.min(unitHeight * 0.65, rawDy - snappedDy))
        }
      }
    },
    onPointerUp() {
      this.detachInteraction()
      this.interaction = null
    },
  },
})
</script>

<template>
  <div
    ref="canvas"
    class="dashboard-canvas"
    :class="{
      'dashboard-canvas--edit': editMode,
      'sm-panel': editMode && !visibleModules.length,
      'dashboard-canvas--interacting': Boolean(interaction && interaction.activated),
    }"
    :style="canvasStyle"
    @click.self="editMode && $emit('select', '')"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <div
      v-if="editMode && activeGhost"
      class="dashboard-canvas__drop-ghost"
      :class="`dashboard-canvas__drop-ghost--${activeGhost.mode}`"
      :style="ghostStyle(activeGhost)"
      aria-hidden="true"
    >
      <span class="dashboard-canvas__ghost-badge">{{ activeGhost.label }}</span>
    </div>

    <div
      v-for="item in visibleModules"
      :key="item.id"
      :data-flip-id="item.id"
      class="dashboard-canvas__cell"
      :class="{
        'dashboard-canvas__cell--dragging': isItemBeingDragged(item),
        'dashboard-canvas__cell--resizing': isItemBeingResized(item),
      }"
      :style="styleFor(item)"
    >
      <dashboard-module-frame
        :item="item"
        :definition="definitionFor(item)"
        :data-source="dataSourceFor(item)"
        :module-data="resolvedModuleDataFor(item)"
        :editable="editMode"
        :dragging="Boolean(interaction && interaction.activated)"
        :dragging-self="isItemBeingDragged(item) || isItemBeingResized(item)"
        :selected="selectedId === item.id"
        :live-paused="Boolean(livePaused[item.id])"
        @select="selectItem(item)"
        @configure="$emit('configure', item.id)"
        @remove="$emit('remove', item.id)"
        @move-start="startMove(item, $event)"
        @resize-start="startResize(item, $event)"
        @header-action="$emit('module-action', { ...$event, itemId: item.id, moduleType: item.moduleType })"
      />
    </div>
    <div v-if="visibleModules.length === 0" class="dashboard-canvas__empty">
      <StateIllustration name="dashboard-not-configured" :width="128" />
      <span>{{ $t('dashboard.customizer.empty.editText') }}</span>
    </div>
  </div>
</template>

<style scoped>
.dashboard-canvas {
  position: relative;
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-auto-rows: var(--dashboard-row-height);
  gap: var(--dashboard-gap);
  align-items: stretch;
  min-height: 360px;
}

.dashboard-canvas--edit:not(.sm-panel) {
  padding: 12px;
  border: 1px dashed rgba(var(--v-theme-primary), 0.24);
  border-radius: 8px;
  background-image: radial-gradient(circle, rgba(var(--v-theme-primary), 0.15) 1px, transparent 1px);
  background-size: calc((100% - var(--dashboard-gap) * 11) / 12 + var(--dashboard-gap)) calc(var(--dashboard-row-height) + var(--dashboard-gap));
}

.dashboard-canvas--interacting {
  user-select: none;
}

.dashboard-canvas__drop-ghost {
  position: relative;
  z-index: 1;
  pointer-events: none;
  border: 2px dashed rgba(var(--v-theme-primary), 0.55);
  border-radius: 10px;
  background: rgba(var(--v-theme-primary), 0.09);
  box-shadow: inset 0 0 0 1px rgba(var(--v-theme-primary), 0.12);
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  padding: 8px;
  animation: dashboard-ghost-pulse 1.4s ease-in-out infinite;
}

.dashboard-canvas__ghost-badge {
  padding: 2px 7px;
  border-radius: 5px;
  background: rgba(var(--v-theme-primary), 0.9);
  color: rgb(var(--v-theme-on-primary));
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
}

.dashboard-canvas__cell {
  position: relative;
  z-index: 2;
  min-width: 0;
  min-height: 0;
  container-type: size;
  transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease;
  animation: dashboard-cell-enter 0.22s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.dashboard-canvas__cell--dragging {
  z-index: 20;
  transition: none;
  will-change: transform;
  cursor: grabbing;
}

.dashboard-canvas__cell--resizing {
  z-index: 18;
}

.dashboard-canvas__empty {
  position: absolute;
  inset: 0;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 260px;
  gap: 12px;
  color: rgba(var(--v-theme-on-surface), 0.64);
  font-size: 14px;
}

@keyframes dashboard-cell-enter {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes dashboard-ghost-pulse {
  0%, 100% {
    opacity: 0.65;
  }
  50% {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dashboard-canvas__cell,
  .dashboard-canvas__drop-ghost {
    animation: none;
    transition: none;
  }
}

@media (max-width: 700px) {
  .dashboard-canvas {
    display: flex;
    flex-direction: column;
    gap: var(--dashboard-mobile-card-gap, 10px);
  }

  .dashboard-canvas__cell {
    height: var(--dashboard-mobile-min-height, 280px);
    min-height: var(--dashboard-mobile-min-height, 280px);
  }

  .dashboard-canvas--edit {
    padding: 8px;
    background-size: 24px 24px;
  }
}
</style>

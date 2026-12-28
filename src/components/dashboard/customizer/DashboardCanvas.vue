<script lang="ts">
// @ts-nocheck
import StateIllustration from '@/components/common/StateIllustration.vue'
import { defineComponent } from 'vue'
import { containsPointer } from '@/shared/ui/libraryDrag'
import {
  DEFAULT_GRID,
  GRID_COLUMNS,
  GRID_MAX_ROWS,
  clampItemToGrid,
  findOpenSlot,
  makeRoomForDrop,
  layoutGeometrySignature,
  layoutRenderSignature,
  repairLayout,
  resizeItemFromDelta,
  resolveLayoutMove,
  toInt,
} from '@/modules/dashboard/layout'
import { buildDashboardSampleData, isDashboardModuleDataEmpty } from '@/modules/dashboard/sampleData'
import { cancelFlip, captureFlipRects, moveGridPreview, playFlipAnimation } from '@/shared/ui/gridFlip'
import { MOTION_STAGGER } from '@/shared/motion/tokens'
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
    }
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
    activeGhost(next, previous) {
      if (next && previous && (next.x !== previous.x || next.y !== previous.y || next.w !== previous.w || next.h !== previous.h)) {
        moveGridPreview(this.$refs.canvas)
      }
    },
    editMode(val) {
      if (!val) {
        this.cancelInteraction()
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
      return this.editMode ? (this.dropPreview?.modules || modules) : visibleDashboardModules(modules, this.modules, this.moduleData)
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
    styleFor(item, index) {
      const mobileHeight = this.mobileHeightFor(item)
      const style = {
        '--entrance-delay': this.editMode ? '0ms' : `${Math.min(index * MOTION_STAGGER.step, MOTION_STAGGER.cap)}ms`,
        gridColumn: `${item.x + 1} / span ${item.w}`,
        gridRow: `${item.y + 1} / span ${item.h}`,
        '--dashboard-mobile-min-height': `${mobileHeight}px`,
      }
      if (this.isItemBeingDragged(item)) {
        const ox = this.interaction.offsetX || 0
        const oy = this.interaction.offsetY || 0
        style.transform = `translate3d(${ox}px, ${oy}px, 0)`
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
        if (this.interaction) this.cancelInteraction()
        this.applyLayout(next)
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
    applyLayout(layout) {
      const prevRects = this.editMode ? captureFlipRects(this.$refs.canvas) : null
      this.renderLayout = layout
      if (prevRects && prevRects.size > 0) {
        const ignoreId = this.interaction?.type === 'move' ? this.interaction.itemId : null
        this.$nextTick(() => {
          playFlipAnimation(this.$refs.canvas, prevRects, { ignoreId })
        })
      }
    },
    cellMetrics() {
      const canvas = this.$refs.canvas
      const bounds = canvas.getBoundingClientRect()
      const css = getComputedStyle(canvas)
      const left = parseFloat(css.paddingLeft) || 0
      const top = parseFloat(css.paddingTop) || 0
      const rect = {
        left: bounds.left + canvas.clientLeft + left,
        top: bounds.top + canvas.clientTop + top,
        width: canvas.clientWidth - left - (parseFloat(css.paddingRight) || 0),
      }
      const gap = Number(this.grid.gap || 10)
      const cellWidth = (rect.width - gap * 11) / 12
      const cellHeight = Number(this.grid.rowHeight || 72)
      return { rect, gap, cellWidth, cellHeight }
    },
    setDropPreview(next) {
      if (!next && !this.dropPreview) return
      const canvas = this.$refs.canvas
      const previous = captureFlipRects(canvas)
      this.dropPreview = next
      this.$nextTick(() => playFlipAnimation(canvas, previous))
    },
    previewLibraryDrop(event, definition) {
      if (!this.editMode || !containsPointer(this.$refs.canvas, event)) {
        this.setDropPreview(null)
        return
      }
      const constraints = definition.layoutConstraints || {}
      const { w, h } = clampItemToGrid({
        moduleType: definition.moduleType,
        w: constraints.defaultW,
        h: constraints.defaultH,
      }, constraints)
      const { rect, gap, cellWidth, cellHeight } = this.cellMetrics()
      const x = Math.max(0, Math.min(GRID_COLUMNS - w, Math.round((event.clientX - rect.left) / (cellWidth + gap) - w / 2)))
      const y = Math.max(0, Math.min(GRID_MAX_ROWS - h, Math.round((event.clientY - rect.top) / (cellHeight + gap) - h / 2)))
      if (this.dropPreview?.preferredX === x && this.dropPreview?.preferredY === y) return
      const base = this.renderLayout.modules
      const slot = { x, y, w, h }
      const mobile = getComputedStyle(this.$refs.canvas).display === 'flex'
      const shifted = mobile ? null : makeRoomForDrop(base, slot)
      const available = shifted ? slot : findOpenSlot(w, h, base, slot)
      this.setDropPreview(available ? {
        ...available, w, h, preferredX: x, preferredY: y, modules: shifted || base,
      } : null)
    },
    async finishLibraryDrop(event, definition) {
      if (!event || !this.editMode || !containsPointer(this.$refs.canvas, event)) {
        this.setDropPreview(null)
        return null
      }
      this.previewLibraryDrop(event, definition)
      const slot = this.dropPreview
      if (!slot) {
        this.$emit('feedback', this.$t('dashboard.customizer.feedback.noSpaceAdd'))
        return null
      }
      this.dropPreview = null
      this.$emit('add-module', { moduleType: definition.moduleType, modules: slot.modules, slot, size: { w: slot.w, h: slot.h } })
      await this.$nextTick()
      const added = this.$refs.canvas?.querySelector('.dashboard-canvas__cell:last-child')
      added?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      return added?.getBoundingClientRect() || null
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
      if (this.interaction || event.button !== 0 || event.isPrimary === false) return
      const cell = event.currentTarget?.closest('.dashboard-canvas__cell')
      if (cell) cancelFlip(cell)
      const metrics = this.cellMetrics()
      const mobile = getComputedStyle(this.$refs.canvas).display === 'flex'
      const cells = mobile ? Array.from(this.$refs.canvas.querySelectorAll('.dashboard-canvas__cell')) : []
      const scrollHost = this.scrollHost()
      const baseModules = this.copyModules()
      const origin = baseModules.find(module => module.id === item.id) || item
      this.interaction = {
        type,
        itemId: item.id,
        scrollHost,
        scrollLimit: scrollHost ? scrollHost.scrollHeight - scrollHost.clientHeight : 0,
        mobile,
        mobileIndex: cells.indexOf(cell),
        mobileTops: cells.map(node => node.offsetTop),
        mobileHeights: cells.map(node => node.offsetHeight),
        pointerId: event.pointerId,
        clientX: event.clientX,
        clientY: event.clientY,
        startX: event.clientX,
        startY: event.clientY,
        origin: { ...origin },
        resizeDirection,
        metrics,
        baseModules,
        lastRow: Math.max(...baseModules.map(module => module.y + module.h)),
        lastDeltaCols: 0,
        lastDeltaRows: 0,
        offsetX: 0,
        offsetY: 0,
        activated: type === 'resize',
        baseLayout: this.renderLayout,
      }
      if (event.pointerId !== undefined) {
        window.addEventListener('pointermove', this.onPointerMove)
        window.addEventListener('pointerup', this.onPointerUp)
        window.addEventListener('pointercancel', this.cancelInteraction)
      } else {
        window.addEventListener('mousemove', this.onPointerMove)
        window.addEventListener('mouseup', this.onPointerUp)
      }
      window.addEventListener('keydown', this.onInteractionKey)
      window.addEventListener('scroll', this.onCanvasScroll, true)
      window.addEventListener('blur', this.cancelInteraction)
      event.preventDefault()
      if (event.pointerId !== undefined) {
        event.currentTarget?.setPointerCapture?.(event.pointerId)
      }
    },
    scrollHost() {
      let node = this.$refs.canvas.parentElement
      while (node && node !== document.body) {
        if (/(auto|scroll)/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight) return node
        node = node.parentElement
      }
      return document.scrollingElement
    },
    scrollAtEdge() {
      const drag = this.interaction
      if (!drag?.activated || !drag.scrollHost) return
      drag.frame = null
      const host = drag.scrollHost
      const bounds = host === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : host.getBoundingClientRect()
      const top = Math.max(0, bounds.top)
      const bottom = Math.min(window.innerHeight, bounds.bottom)
      const edge = 54
      const distance = drag.clientY < top + edge
        ? drag.clientY - top - edge
        : Math.max(0, drag.clientY - bottom + edge)
      if (!distance) return
      const previous = host.scrollTop
      const step = Math.sign(distance) * Math.ceil(Math.min(16, Math.abs(distance) / 3))
      host.scrollTop = step > 0 ? Math.max(previous, Math.min(drag.scrollLimit, previous + step)) : previous + step
      if (host.scrollTop !== previous) drag.frame = requestAnimationFrame(this.scrollAtEdge)
    },
    detachInteraction() {
      if (this.interaction?.frame != null) cancelAnimationFrame(this.interaction.frame)
      window.removeEventListener('pointermove', this.onPointerMove)
      window.removeEventListener('pointerup', this.onPointerUp)
      window.removeEventListener('pointercancel', this.cancelInteraction)
      window.removeEventListener('mousemove', this.onPointerMove)
      window.removeEventListener('mouseup', this.onPointerUp)
      window.removeEventListener('keydown', this.onInteractionKey)
      window.removeEventListener('scroll', this.onCanvasScroll, true)
      window.removeEventListener('blur', this.cancelInteraction)
    },
    onInteractionKey(event) {
      if (event.key === 'Escape') this.cancelInteraction()
    },
    onCanvasScroll() {
      if (this.interaction?.activated) this.onPointerMove(this.interaction)
    },
    onPointerMove(event) {
      if (!this.interaction || event.pointerId !== this.interaction.pointerId) return
      this.interaction.clientX = event.clientX
      this.interaction.clientY = event.clientY
      if (event.buttons !== undefined && event.buttons === 0) {
        this.onPointerUp()
        return
      }
      const { type, origin, metrics, itemId } = this.interaction
      const unitWidth = metrics.cellWidth + metrics.gap
      const unitHeight = metrics.cellHeight + metrics.gap
      const { rect } = this.cellMetrics()
      const dx = event.clientX - this.interaction.startX + metrics.rect.left - rect.left
      const dy = event.clientY - this.interaction.startY + metrics.rect.top - rect.top
      const rawDx = type === 'move' ? Math.max(-origin.x * unitWidth, Math.min((GRID_COLUMNS - origin.x - origin.w) * unitWidth, dx)) : dx
      const maxRow = Math.min(this.interaction.lastRow, GRID_MAX_ROWS - origin.h)
      const rawDy = type === 'move' ? Math.max(-origin.y * unitHeight, Math.min((maxRow - origin.y) * unitHeight, dy)) : dy

      if (!this.interaction.activated) {
        if (Math.hypot(rawDx, rawDy) < 4) {
          return
        }
        this.interaction.activated = true
        this.$emit('select', itemId)
      }

      if (this.interaction.frame == null && event !== this.interaction) {
        this.interaction.frame = requestAnimationFrame(this.scrollAtEdge)
      }
      if (this.interaction.mobile && type === 'move') {
        this.moveMobile(dy)
        return
      }
      const deltaCols = Math.round(rawDx / unitWidth)
      const deltaRows = Math.round(rawDy / unitHeight)

      if (type === 'move') {
        const currentItem = (this.renderLayout?.modules || []).find(m => m.id === itemId) || origin
        const snappedDx = (toInt(currentItem.x, 0) - toInt(origin.x, 0)) * unitWidth
        const snappedDy = (toInt(currentItem.y, 0) - toInt(origin.y, 0)) * unitHeight
        this.interaction.offsetX = rawDx - snappedDx
        this.interaction.offsetY = rawDy - snappedDy
      }

      if (
        deltaCols === this.interaction.lastDeltaCols &&
        deltaRows === this.interaction.lastDeltaRows
      ) {
        return
      }
      this.interaction.lastDeltaCols = deltaCols
      this.interaction.lastDeltaRows = deltaRows
      const modules = this.interaction.baseModules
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

      const resolvedModules = resolveLayoutMove(
        modules,
        itemId,
        candidate,
        { dx: deltaCols, dy: type === 'move' ? deltaRows : Math.max(0, deltaRows) },
        this.modules,
      )
      if (!resolvedModules) {
        this.$emit('feedback', this.$t('dashboard.customizer.feedback.noSpacePlace'))
        return
      }
      const preview = { ...this.renderLayout, modules: resolvedModules }
      if (layoutGeometrySignature(preview) !== layoutGeometrySignature(this.renderLayout)) {
        this.applyLayout(preview)
      }
      if (type === 'move') {
        const updatedItem = resolvedModules.find(m => m.id === itemId)
        if (updatedItem) {
          const snappedDx = (toInt(updatedItem.x, 0) - toInt(origin.x, 0)) * unitWidth
          const snappedDy = (toInt(updatedItem.y, 0) - toInt(origin.y, 0)) * unitHeight
          this.interaction.offsetX = rawDx - snappedDx
          this.interaction.offsetY = rawDy - snappedDy
        }
      }
    },
    moveMobile(dy) {
      const drag = this.interaction
      const { mobileIndex: from, mobileTops: tops, mobileHeights: heights, baseModules } = drag
      if (from < 0) return
      const center = tops[from] + heights[from] / 2 + dy
      let to = from
      while (to > 0 && center < tops[to - 1] + heights[to - 1] / 2) to--
      while (to < tops.length - 1 && center > tops[to + 1] + heights[to + 1] / 2) to++
      const shift = tops[to] - tops[from] + (to > from ? heights[to] - heights[from] : 0)
      drag.offsetY = Math.max(tops[0] - tops[from], Math.min(tops.at(-1) + heights.at(-1) - heights[from] - tops[from], dy)) - shift
      if (drag.lastDeltaRows === to - from) return
      drag.lastDeltaRows = to - from
      const modules = [...baseModules]
      const [item] = modules.splice(from, 1)
      modules.splice(to, 0, item)
      this.applyLayout({ ...this.renderLayout, modules })
    },
    cancelInteraction(event) {
      if (!this.interaction || (event?.pointerId != null && event.pointerId !== this.interaction.pointerId)) return
      const { baseLayout } = this.interaction
      this.detachInteraction()
      this.interaction = null
      this.applyLayout(baseLayout)
    },
    onPointerUp(event) {
      if (!this.interaction || (event && event.pointerId !== this.interaction.pointerId)) return
      const { baseLayout, type, itemId, activated } = this.interaction
      if (activated && type === 'move') {
        const rects = captureFlipRects(this.$refs.canvas)
        const rect = rects.get(itemId)
        if (rect) this.$nextTick(() => playFlipAnimation(this.$refs.canvas, new Map([[itemId, rect]])))
      }
      this.detachInteraction()
      this.interaction = null
      if (layoutGeometrySignature(baseLayout) === layoutGeometrySignature(this.renderLayout)) return
      this.$emit('interaction-start')
      this.$emit('update-layout', this.renderLayout)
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
      'dashboard-canvas--interacting': Boolean(dropPreview || interaction?.activated),
    }"
    :style="canvasStyle"
    @click.self="editMode && $emit('select', '')"
  >
    <div
      v-if="editMode && activeGhost"
      data-grid-preview="slot"
      class="dashboard-canvas__drop-ghost"
      :class="`dashboard-canvas__drop-ghost--${activeGhost.mode}`"
      :style="ghostStyle(activeGhost)"
      aria-hidden="true"
    >
      <span class="dashboard-canvas__ghost-badge">{{ activeGhost.label }}</span>
    </div>

    <div
      v-for="(item, index) in visibleModules"
      :key="item.id"
      :data-flip-id="item.id"
      class="dashboard-canvas__cell"
      :class="{
        'dashboard-canvas__cell--dragging': isItemBeingDragged(item),
        'dashboard-canvas__cell--resizing': isItemBeingResized(item),
      }"
      :style="styleFor(item, index)"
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
  overflow-anchor: none;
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
  animation: dashboard-cell-enter 0.26s cubic-bezier(0.22, 1, 0.36, 1) var(--entrance-delay) backwards;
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
    translate: 0 4px;
  }
  to {
    opacity: 1;
    translate: 0 0;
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

:global(html[data-motion="reduced"] .dashboard-canvas__cell),
:global(html[data-motion="reduced"] .dashboard-canvas__drop-ghost) {
  animation: none;
}

@media (prefers-reduced-motion: reduce) {
  :global(html:not([data-motion="full"]) .dashboard-canvas__cell),
  :global(html:not([data-motion="full"]) .dashboard-canvas__drop-ghost) {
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

  .dashboard-canvas__drop-ghost,
  .dashboard-canvas :deep(.dashboard-module-frame__resize) {
    display: none;
  }

  .dashboard-canvas--edit {
    padding: 8px;
    background-size: 24px 24px;
  }
}
</style>

<template>
  <div class="screen-editor">
    <v-alert v-if="msg.text" :type="msg.type" density="compact" class="mb-4" closable @click:close="msg.text = ''">
      {{ msg.text }}
    </v-alert>

    <div v-if="loading" class="text-center py-8">
      <v-progress-circular indeterminate color="primary" />
    </div>

    <template v-else>
      <div class="screen-editor-entry">
        <div>
          <div class="text-subtitle-1 font-weight-bold">{{ t('screen.editor.title') }}</div>
        </div>
        <v-btn color="primary" prepend-icon="mdi-monitor-dashboard" @click="fullscreen = true">
          {{ t('screen.editor.openFullscreen') }}
        </v-btn>
      </div>

      <teleport to="body">
        <div v-if="fullscreen" class="screen-editor-fullscreen">
          <div class="fullscreen-header">
            <div class="fullscreen-header__left">
              <div class="text-h6 font-weight-bold">{{ t('screen.editor.layoutEditor') }}</div>
              <v-chip
                v-if="dirty"
                size="x-small"
                color="warning"
                variant="tonal"
                prepend-icon="mdi-content-save-alert-outline"
              >
                {{ t('screen.editor.unsavedChanges') }}
              </v-chip>
              <div class="data-mode-switch" role="group">
                <v-btn
                  size="small"
                  :color="dataMode === 'live' ? 'primary' : undefined"
                  :variant="dataMode === 'live' ? 'tonal' : 'text'"
                  prepend-icon="mdi-database-eye-outline"
                  @click="setDataMode('live')"
                >
                  {{ t('screen.editor.liveData') }}
                </v-btn>
                <v-btn
                  size="small"
                  :color="dataMode === 'sample' ? 'info' : undefined"
                  :variant="dataMode === 'sample' ? 'tonal' : 'text'"
                  prepend-icon="mdi-flask-outline"
                  @click="setDataMode('sample')"
                >
                  {{ t('screen.editor.sampleData') }}
                </v-btn>
                <v-btn
                  v-if="dataMode === 'live'"
                  size="small"
                  variant="text"
                  icon="mdi-refresh"
                  :loading="liveDataLoading"
                  :title="t('screen.editor.refreshPreview')"
                  :aria-label="t('screen.editor.refreshPreview')"
                  @click="loadLivePreviewData(true)"
                />
              </div>
            </div>
            <div class="toolbar-actions">
              <div v-if="!previewOnly" class="history-actions">
                <v-btn
                  size="small"
                  variant="text"
                  icon="mdi-undo"
                  :disabled="!canUndo"
                  :title="`${t('screen.editor.undo')} (Ctrl/Cmd+Z)`"
                  :aria-label="t('screen.editor.undo')"
                  @click="undo"
                />
                <v-btn
                  size="small"
                  variant="text"
                  icon="mdi-redo"
                  :disabled="!canRedo"
                  :title="`${t('screen.editor.redo')} (Ctrl/Cmd+Shift+Z)`"
                  :aria-label="t('screen.editor.redo')"
                  @click="redo"
                />
              </div>
              <v-btn
                size="small"
                :color="previewOnly ? 'primary' : undefined"
                :variant="previewOnly ? 'tonal' : 'outlined'"
                :prepend-icon="previewOnly ? 'mdi-pencil-outline' : 'mdi-eye-outline'"
                @click="togglePreviewOnly"
              >
                {{ previewOnly ? t('screen.editor.exitPreview') : t('screen.editor.previewMode') }}
              </v-btn>
              <template v-if="!previewOnly">
                <v-btn size="small" variant="outlined" prepend-icon="mdi-fit-to-screen-outline" @click="compactLayout">
                  {{ t('screen.editor.autoArrange') }}
                </v-btn>
                <v-btn size="small" variant="outlined" prepend-icon="mdi-restore" @click="resetDefault">
                  {{ t('screen.editor.resetDefault') }}
                </v-btn>
              </template>
              <v-btn size="small" color="primary" prepend-icon="mdi-content-save-outline" :loading="saving" @click="save">
                {{ t('common.actions.save') }}
              </v-btn>
              <v-btn size="small" variant="text" icon="mdi-close" @click="closeFullscreen" />
            </div>
          </div>

          <div class="fullscreen-body" :class="{ 'fullscreen-body--preview': previewOnly }">
            <aside v-if="!previewOnly" class="module-library">
              <div class="library-header">
                <div class="text-subtitle-1 font-weight-bold">{{ t('screen.editor.moduleLibrary') }}</div>
              </div>

              <v-tabs v-model="libraryTab" density="compact" class="mb-3">
                <v-tab value="stat">{{ t('screen.editor.statTab') }}</v-tab>
                <v-tab value="panel">{{ t('screen.editor.panelTab') }}</v-tab>
              </v-tabs>

              <div class="module-list">
                <button
                  v-for="item in libraryModules"
                  :key="item.id"
                  class="module-option"
                  :class="{
                    'module-option--added': hasModule(item),
                    'module-option--selected': selectedId === createModuleId(item.type, item.key),
                  }"
                  type="button"
                  :title="hasModule(item) ? t('screen.editor.locateModule') : item.label"
                  :draggable="!hasModule(item)"
                  @dragstart="startLibraryDrag($event, item)"
                  @dragend="endLibraryDrag"
                  @click="handleLibraryItemClick(item)"
                >
                  <v-icon size="18">{{ item.icon }}</v-icon>
                  <span>{{ item.label }}</span>
                  <v-icon v-if="hasModule(item)" size="16" color="success">mdi-check</v-icon>
                </button>
              </div>
            </aside>

            <main class="canvas-shell">
              <ScreenFrame>
                <div
                  ref="canvasRef"
                  class="preview-canvas"
                  :class="{
                    'preview-canvas--preview-only': previewOnly,
                    'preview-canvas--interacting': Boolean(interaction && interaction.activated),
                  }"
                  :style="canvasStyle"
                  @click.self="!previewOnly && (selectedId = '')"
                  @dragover.prevent="onCanvasDragOver"
                  @dragleave="onCanvasDragLeave"
                  @drop="dropOnCanvas"
                >
                  <div v-if="!previewOnly" class="grid-lines" :style="canvasStyle">
                    <span v-for="index in gridCellCount" :key="index"></span>
                  </div>
                  <div
                    v-if="!previewOnly && activeGhost"
                    class="drop-ghost-layer"
                    :style="canvasStyle"
                    aria-hidden="true"
                  >
                    <div class="drop-ghost" :style="ghostStyle(activeGhost)">
                      <span class="drop-ghost__badge">{{ activeGhost.w }} × {{ activeGhost.h }}</span>
                    </div>
                  </div>
                  <TransitionGroup
                    name="layout-module"
                    tag="div"
                    class="module-layer"
                    :class="{ 'is-interacting': Boolean(interaction && interaction.activated) }"
                    :style="canvasStyle"
                  >
                    <div
                      v-for="module in sortedModules"
                      :key="module.id"
                      :data-flip-id="module.id"
                      class="layout-module"
                      :class="{
                        active: !previewOnly && selectedId === module.id,
                        dragging: !previewOnly && interaction?.activated && interaction?.type === 'drag' && interaction?.id === module.id,
                        resizing: !previewOnly && interaction?.activated && interaction?.type === 'resize' && interaction?.id === module.id,
                        'layout-module--preview-only': previewOnly,
                      }"
                      :style="moduleStyle(module)"
                      @pointerdown.stop="!previewOnly && startDrag($event, module)"
                      @click.stop="!previewOnly && (selectedId = module.id)"
                    >
                      <div class="module-frame">
                        <div v-if="!previewOnly" class="module-actions">
                          <button
                            type="button"
                            class="icon-btn"
                            :title="t('screen.editor.deleteModule')"
                            :aria-label="t('screen.editor.deleteModule')"
                            @pointerdown.stop
                            @click.stop="removeModule(module.id)"
                          >
                            <v-icon size="15">mdi-close</v-icon>
                          </button>
                        </div>
                        <div class="module-preview">
                          <ScreenModulePreview
                            :module="module"
                            :top-data="previewData.topData"
                            :bottom-data="previewData.bottomData"
                            :extra-data="previewData.extraData"
                          />
                        </div>
                        <button
                          v-if="!previewOnly"
                          type="button"
                          class="resize-handle"
                          @pointerdown.stop="startResize($event, module)"
                        />
                      </div>
                    </div>
                  </TransitionGroup>
                </div>
              </ScreenFrame>
            </main>

            <aside v-if="!previewOnly" class="module-inspector">
              <div class="text-subtitle-1 font-weight-bold mb-4">{{ t('screen.editor.moduleProperties') }}</div>
              <template v-if="selectedModule">
                <div class="inspector-title mb-4">
                  <v-icon size="20">{{ getModuleDefinition(selectedModule)?.icon }}</v-icon>
                  <span>{{ getModuleLabel(selectedModule) }}</span>
                </div>
                <div class="field-grid">
                  <v-text-field v-model.number="selectedModule.x" label="X" type="number" density="compact" variant="outlined" hide-details @update:model-value="normalizeSelected" />
                  <v-text-field v-model.number="selectedModule.y" label="Y" type="number" density="compact" variant="outlined" hide-details @update:model-value="normalizeSelected" />
                  <v-text-field v-model.number="selectedModule.w" :label="t('screen.editor.width')" type="number" density="compact" variant="outlined" hide-details @update:model-value="normalizeSelected" />
                  <v-text-field v-model.number="selectedModule.h" :label="t('screen.editor.height')" type="number" density="compact" variant="outlined" hide-details @update:model-value="normalizeSelected" />
                </div>
                <v-btn block color="error" variant="tonal" class="mt-4" prepend-icon="mdi-delete-outline" @click="removeModule(selectedModule.id)">
                  {{ t('screen.editor.deleteModule') }}
                </v-btn>
              </template>
              <div v-else class="empty-inspector">
                {{ t('screen.editor.selectModule') }}
              </div>
            </aside>
          </div>
        </div>
      </teleport>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import dialogs from '@/scripts/utils/dialogs'
import { getScreenConfigApi, saveScreenConfigApi } from '@/shared/api/setting'
import { getScreenDataApi } from '@/shared/api/screen'
import { captureFlipRects, playFlipAnimation } from '@/shared/ui/gridFlip'
import {
  clearLayoutHistory,
  createLayoutHistory,
  isEditableKeyboardTarget,
  pushHistorySnapshot,
  redoHistory,
  undoHistory,
  type LayoutHistory,
} from '@/shared/ui/layoutHistory'
import ScreenFrame from '@/components/screen/ScreenFrame.vue'
import ScreenModulePreview from '@/components/screen/ScreenModule.vue'
import {
  DEFAULT_SCREEN_LAYOUT,
  SCREEN_GRID_COLUMNS,
  SCREEN_GRID_GAP,
  SCREEN_GRID_ROWS,
  cloneLayout,
  createModuleId,
  createSampleScreenData,
  getAllModuleDefinitions,
  normalizeScreenLayout,
  sortModules,
  updateLegacyFields,
} from '@/scripts/screen/screenLayout'
import type { ModuleDefinition, RawScreenLayout, ScreenLayout, ScreenModule as ScreenLayoutModule, ScreenModuleType } from '@/scripts/screen/screenLayout'
import { getApiMessage } from '@/scripts/utils/apiMessage'

type AlertType = 'error' | 'success' | 'warning' | 'info'
type GridPosition = { x: number; y: number }
type GridDelta = { dx: number; dy: number }
type PreviewDataBundle = {
  topData: Record<string, any>
  bottomData: Record<string, any>
  extraData: Record<string, any>
}
type InteractionState = {
  type: 'drag' | 'resize'
  id: string
  startX: number
  startY: number
  startClientX: number
  startClientY: number
  stepX: number
  stepY: number
  offsetX: number
  offsetY: number
  lastX: number
  lastY: number
  activated: boolean
  recordedHistory: boolean
  original: ScreenLayoutModule
  baseModules: ScreenLayoutModule[]
}
type DropGhostRect = { x: number; y: number; w: number; h: number }
type SearchOptions = {
  origin?: ScreenLayoutModule
  seeds?: ScreenLayoutModule[]
  anchor?: ScreenLayoutModule
  preferredDelta?: GridDelta
}
type PointerLikeEvent = MouseEvent | PointerEvent

const loading = ref(true)
const saving = ref(false)
const dirty = ref(false)
const history = ref<LayoutHistory<ScreenLayoutModule[]>>(createLayoutHistory<ScreenLayoutModule[]>(30))
const canUndo = computed(() => history.value.past.length > 0)
const canRedo = computed(() => history.value.future.length > 0)
const liveDataLoading = ref(false)
const dataMode = ref<'live' | 'sample'>('live')
const previewOnly = ref(false)
const liveData = ref<PreviewDataBundle | null>(null)
const definitions = ref<{ stat_cards: Record<string, string>; panels: Record<string, string> }>({ stat_cards: {}, panels: {} })
const layout = ref<ScreenLayout>(cloneLayout(DEFAULT_SCREEN_LAYOUT))
const msg = ref<{ text: string; type: AlertType }>({ text: '', type: 'success' })
const libraryTab = ref<ScreenModuleType>('stat')
const selectedId = ref('')
const canvasRef = ref<HTMLElement | null>(null)
const interaction = ref<InteractionState | null>(null)
const libraryDragItem = ref<ModuleDefinition | null>(null)
const libraryDropGhost = ref<DropGhostRect | null>(null)
const fullscreen = ref(true)
const lastValidModules = ref<ScreenLayoutModule[]>([])
const { t, te } = useI18n()
const sampleData = computed<PreviewDataBundle>(() => createSampleScreenData(t))
const previewData = computed<PreviewDataBundle>(() => {
  if (dataMode.value === 'live' && liveData.value) {
    return liveData.value
  }
  return sampleData.value
})
const gridCellCount = SCREEN_GRID_COLUMNS * SCREEN_GRID_ROWS

const activeGhost = computed<DropGhostRect | null>(() => {
  if (libraryDropGhost.value) return libraryDropGhost.value
  if (!interaction.value || !interaction.value.activated) return null
  const active = layout.value.modules.find(item => item.id === interaction.value?.id)
  if (!active) return null
  return { x: active.x, y: active.y, w: active.w, h: active.h }
})

const unwrapApiResponse = (res: any) => res?.data?.status !== undefined ? res.data : res
const getDefinitionLabel = (item: ModuleDefinition) => item.labelKey && te(item.labelKey) ? t(item.labelKey) : item.label
const allModuleDefinitions = computed(() => getAllModuleDefinitions(definitions.value).map(item => ({
  ...item,
  label: getDefinitionLabel(item),
})))
const libraryModules = computed(() => allModuleDefinitions.value.filter(item => item.type === libraryTab.value))
const sortedModules = computed(() => sortModules(layout.value.modules))
const selectedModule = computed(() => layout.value.modules.find(item => item.id === selectedId.value) || null)
const canvasStyle = computed(() => ({
  gridTemplateColumns: `repeat(${SCREEN_GRID_COLUMNS}, minmax(0, 1fr))`,
  gridTemplateRows: `repeat(${SCREEN_GRID_ROWS}, minmax(0, 1fr))`,
  gap: `${SCREEN_GRID_GAP}px`,
}))

onMounted(() => {
  void loadConfig()
  void loadLivePreviewData(false)
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  detachWindowInteraction()
  window.removeEventListener('keydown', handleKeydown)
})

function recordHistory(snapshot: ScreenLayoutModule[] = layout.value.modules) {
  history.value = pushHistorySnapshot(history.value, snapshot)
}

function undo() {
  if (!canUndo.value) return
  const result = undoHistory(history.value, layout.value.modules)
  history.value = result.history
  if (result.value) {
    runWithFlip(() => {
      layout.value.modules = result.value!
      updateLegacyFields(layout.value)
      rememberValidModules()
    })
    dirty.value = true
  }
}

function redo() {
  if (!canRedo.value) return
  const result = redoHistory(history.value, layout.value.modules)
  history.value = result.history
  if (result.value) {
    runWithFlip(() => {
      layout.value.modules = result.value!
      updateLegacyFields(layout.value)
      rememberValidModules()
    })
    dirty.value = true
  }
}

async function closeFullscreen() {
  if (dirty.value) {
    const confirmed = await dialogs.confirm(
      t('screen.editor.closeUnsavedTitle'),
      t('screen.editor.closeUnsavedText'),
      'warning',
    )
    if (!confirmed) return
  }
  endInteraction()
  fullscreen.value = false
}

function handleLibraryItemClick(item: ModuleDefinition) {
  if (hasModule(item)) {
    const existing = layout.value.modules.find(m => m.type === item.type && m.key === item.key)
    if (existing) {
      selectedId.value = existing.id
    }
    return
  }
  addModule(item)
}

function handleKeydown(event: KeyboardEvent) {
  if (!fullscreen.value) return
  const mod = event.metaKey || event.ctrlKey
  if (mod && event.key.toLowerCase() === 's') {
    event.preventDefault()
    if (!saving.value) void save()
    return
  }
  if (isEditableKeyboardTarget(event.target)) return
  if (mod && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    if (event.shiftKey) redo()
    else undo()
    return
  }
  if (mod && event.key.toLowerCase() === 'y') {
    event.preventDefault()
    redo()
    return
  }
  if (event.key === 'Escape') {
    if (previewOnly.value) {
      previewOnly.value = false
    } else if (selectedId.value) {
      selectedId.value = ''
    }
    return
  }
  if (previewOnly.value || !selectedModule.value) return
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    removeModule(selectedModule.value.id)
    return
  }
  const stepMap: Record<string, GridDelta> = {
    ArrowLeft: { dx: -1, dy: 0 },
    ArrowRight: { dx: 1, dy: 0 },
    ArrowUp: { dx: 0, dy: -1 },
    ArrowDown: { dx: 0, dy: 1 },
  }
  const delta = stepMap[event.key]
  if (!delta) return
  event.preventDefault()
  const current = selectedModule.value
  const candidate = event.shiftKey
    ? clampModule({ ...current, w: current.w + delta.dx, h: current.h + delta.dy })
    : clampModule({ ...current, x: current.x + delta.dx, y: current.y + delta.dy })
  const resolved = resolveLayoutMove(layout.value.modules, current.id, candidate, delta)
  if (resolved) {
    recordHistory()
    applyModules(resolved)
    dirty.value = true
  }
}

async function loadLivePreviewData(notify = false) {
  liveDataLoading.value = true
  try {
    const res = unwrapApiResponse(await getScreenDataApi())
    const payload = res?.status === 1 ? (res.data || {}) : (res?.top ? res : null)
    const hasRealPayload = Boolean(
      payload
      && (
        (payload.top && Object.keys(payload.top).length > 0)
        || (payload.body && Object.keys(payload.body).length > 0)
      ),
    )
    if (hasRealPayload) {
      liveData.value = {
        topData: payload.top || {},
        bottomData: payload.body || {},
        extraData: {
          trends: payload.trends || {},
          recent_events: payload.recent_events || [],
          recent_audit: payload.recent_audit || [],
          audit_heatmap: payload.audit_heatmap || {},
          cluster_distribution: payload.cluster_distribution || [],
          arch_distribution: payload.arch_distribution || [],
        },
      }
      if (notify) {
        msg.value = { text: t('screen.editor.liveDataLoaded'), type: 'success' }
      }
    } else {
      liveData.value = null
      dataMode.value = 'sample'
      if (notify) {
        msg.value = { text: t('screen.editor.liveDataFallback'), type: 'info' }
      }
    }
  } catch {
    liveData.value = null
    dataMode.value = 'sample'
    if (notify) {
      msg.value = { text: t('screen.editor.liveDataFallback'), type: 'info' }
    }
  } finally {
    liveDataLoading.value = false
  }
}

function setDataMode(mode: 'live' | 'sample') {
  dataMode.value = mode
  if (mode === 'live' && !liveData.value && !liveDataLoading.value) {
    void loadLivePreviewData(true)
  }
}

function togglePreviewOnly() {
  previewOnly.value = !previewOnly.value
  if (previewOnly.value) {
    endInteraction()
    libraryDropGhost.value = null
  }
}

function runWithFlip(mutate: () => void, ignoreId: string | null = null) {
  const prevRects = captureFlipRects(canvasRef.value)
  mutate()
  if (prevRects.size > 0) {
    nextTick(() => {
      playFlipAnimation(canvasRef.value, prevRects, { ignoreId })
    })
  }
}

async function loadConfig() {
  try {
    const res = unwrapApiResponse(await getScreenConfigApi())
    if (res.status === 1) {
      definitions.value = res.data?.definitions || { stat_cards: {}, panels: {} }
      layout.value = normalizeScreenLayout(res.data?.layout || DEFAULT_SCREEN_LAYOUT)
      if (isLayoutValid(layout.value.modules)) {
        rememberValidModules()
      } else {
        compactLayout()
      }
      selectedId.value = layout.value.modules[0]?.id || ''
    } else {
      msg.value = { text: getApiMessage(res, 'screen.editor.loadConfigFailed'), type: 'error' }
    }
  } catch (e) {
    console.error('Failed to load screen configuration:', e)
    msg.value = { text: t('screen.editor.loadConfigFailed'), type: 'error' }
  } finally {
    loading.value = false
  }
}

const hasModule = (item: ModuleDefinition) => layout.value.modules.some(module => module.type === item.type && module.key === item.key)

const addModule = (item: ModuleDefinition, position: GridPosition | null = null) => {
  if (hasModule(item)) return
  const size = item.defaultSize || { w: item.type === 'stat' ? 4 : 6, h: item.type === 'stat' ? 2 : 4 }
  const module: ScreenLayoutModule = {
    id: createModuleId(item.type, item.key),
    type: item.type,
    key: item.key,
    x: position?.x ?? 0,
    y: position?.y ?? 0,
    w: size.w,
    h: size.h,
  }
  if (!position) {
    const nextSlot = findNextSlot(module.w, module.h)
    module.x = nextSlot.x
    module.y = nextSlot.y
  }
  const clamped = clampModule(module)
  const available = findNearestAvailable(clamped, null)
  if (!available) {
    msg.value = { text: t('screen.editor.noSpace'), type: 'warning' }
    return
  }
  recordHistory()
  applyModules([...layout.value.modules, available])
  dirty.value = true
  selectedId.value = available.id
}

const removeModule = (id: string) => {
  recordHistory()
  runWithFlip(() => {
    layout.value.modules = layout.value.modules.filter(item => item.id !== id)
    updateLegacyFields(layout.value)
    rememberValidModules()
    selectedId.value = layout.value.modules[0]?.id || ''
  })
  dirty.value = true
}

const resetDefault = () => {
  recordHistory()
  runWithFlip(() => {
    layout.value = normalizeScreenLayout(cloneLayout(DEFAULT_SCREEN_LAYOUT) as unknown as RawScreenLayout)
    rememberValidModules()
    selectedId.value = layout.value.modules[0]?.id || ''
  })
  dirty.value = true
}

const compactLayout = () => {
  recordHistory()
  runWithFlip(() => {
    const modules = compactModules(sortModules(layout.value.modules))
    layout.value.modules = modules
    updateLegacyFields(layout.value)
    rememberValidModules()
  })
  dirty.value = true
}

const compactModules = (modules: ScreenLayoutModule[]): ScreenLayoutModule[] => {
  let cursorX = 0
  let cursorY = 0
  let rowHeight = 0
  return modules.map(module => {
    if (cursorX + module.w > SCREEN_GRID_COLUMNS) {
      cursorX = 0
      cursorY += rowHeight
      rowHeight = 0
    }
    const next = clampModule({ ...module, x: cursorX, y: cursorY })
    cursorX += next.w
    rowHeight = Math.max(rowHeight, next.h)
    return next
  })
}

const hasAnyCollision = (modules: ScreenLayoutModule[]) => modules.some((module, index) => modules.some((item, itemIndex) => itemIndex !== index && overlaps(module, item)))

const isLayoutValid = (modules: ScreenLayoutModule[]) => modules.every(module => (
  module.x >= 0 &&
  module.y >= 0 &&
  module.w >= 2 &&
  module.h >= 2 &&
  module.x + module.w <= SCREEN_GRID_COLUMNS &&
  module.y + module.h <= SCREEN_GRID_ROWS
)) && !hasAnyCollision(modules)

const applyModules = (modules: ScreenLayoutModule[], ignoreFlipId: string | null = null) => {
  if (!isLayoutValid(modules)) return false
  runWithFlip(() => {
    layout.value.modules = modules
    updateLegacyFields(layout.value)
    rememberValidModules()
  }, ignoreFlipId)
  return true
}

const rememberValidModules = () => {
  lastValidModules.value = layout.value.modules.map(module => ({ ...module }))
}

const restoreLastValidModules = () => {
  if (!lastValidModules.value.length) return
  layout.value.modules = lastValidModules.value.map(module => ({ ...module }))
  updateLegacyFields(layout.value)
}

const save = async () => {
  saving.value = true
  msg.value = { text: '', type: 'success' }
  try {
    const payload = updateLegacyFields(normalizeScreenLayout(layout.value))
    const res = unwrapApiResponse(await saveScreenConfigApi(payload))
    if (res.status === 1) {
      layout.value = payload
      rememberValidModules()
      dirty.value = false
      history.value = clearLayoutHistory(history.value)
      msg.value = { text: t('screen.editor.saveSuccess'), type: 'success' }
    } else {
      msg.value = { text: getApiMessage(res, 'screen.editor.saveFailed'), type: 'error' }
    }
  } catch (e) {
    msg.value = { text: t('screen.editor.saveFailed'), type: 'error' }
  } finally {
    saving.value = false
  }
}

const getModuleDefinition = (module: ScreenLayoutModule) => allModuleDefinitions.value.find(item => item.type === module.type && item.key === module.key)
const getModuleLabel = (module: ScreenLayoutModule) => getModuleDefinition(module)?.label || module.key

const moduleStyle = (module: ScreenLayoutModule) => {
  const style: Record<string, string> = {
    gridColumn: `${module.x + 1} / span ${module.w}`,
    gridRow: `${module.y + 1} / span ${module.h}`,
  }
  if (interaction.value && interaction.value.activated && interaction.value.type === 'drag' && interaction.value.id === module.id) {
    style.transform = `translate3d(${interaction.value.offsetX}px, ${interaction.value.offsetY}px, 0) scale(1.016)`
  }
  return style
}

const ghostStyle = (ghost: DropGhostRect) => ({
  gridColumn: `${ghost.x + 1} / span ${ghost.w}`,
  gridRow: `${ghost.y + 1} / span ${ghost.h}`,
})

const clampModule = (module: ScreenLayoutModule): ScreenLayoutModule => {
  const next: ScreenLayoutModule = { ...module }
  next.w = Math.min(Math.max(Number(next.w) || 2, 2), SCREEN_GRID_COLUMNS)
  next.h = Math.min(Math.max(Number(next.h) || 2, 2), SCREEN_GRID_ROWS)
  next.x = Math.min(Math.max(Number(next.x) || 0, 0), SCREEN_GRID_COLUMNS - next.w)
  next.y = Math.min(Math.max(Number(next.y) || 0, 0), SCREEN_GRID_ROWS - next.h)
  return next
}

const normalizeSelected = () => {
  if (!selectedModule.value) return
  const next = clampModule(selectedModule.value)
  const modules = layout.value.modules.map(module => module.id === next.id ? next : { ...module })
  if (!isLayoutValid(modules)) {
    restoreLastValidModules()
    msg.value = { text: t('screen.editor.moduleOverlap'), type: 'warning' }
    return
  }
  recordHistory(lastValidModules.value)
  applyModules(modules)
  dirty.value = true
}

const findNextSlot = (w: number, h: number): GridPosition => {
  const modules = layout.value.modules
  for (let y = 0; y <= SCREEN_GRID_ROWS - h; y++) {
    for (let x = 0; x <= SCREEN_GRID_COLUMNS - w; x++) {
      const overlaps = modules.some(module => x < module.x + module.w && x + w > module.x && y < module.y + module.h && y + h > module.y)
      if (!overlaps) return { x, y }
    }
  }
  return { x: 0, y: 0 }
}

const positionFromEvent = (event: PointerEvent | DragEvent | MouseEvent): GridPosition => {
  if (!canvasRef.value) return { x: 0, y: 0 }
  const rect = canvasRef.value.getBoundingClientRect()
  const logicalWidth = canvasRef.value.offsetWidth || rect.width
  const logicalHeight = canvasRef.value.offsetHeight || rect.height
  const localX = rect.width ? (event.clientX - rect.left) * (logicalWidth / rect.width) : 0
  const localY = rect.height ? (event.clientY - rect.top) * (logicalHeight / rect.height) : 0
  const trackWidth = (logicalWidth - SCREEN_GRID_GAP * (SCREEN_GRID_COLUMNS - 1)) / SCREEN_GRID_COLUMNS
  const trackHeight = (logicalHeight - SCREEN_GRID_GAP * (SCREEN_GRID_ROWS - 1)) / SCREEN_GRID_ROWS
  const stepX = trackWidth + SCREEN_GRID_GAP
  const stepY = trackHeight + SCREEN_GRID_GAP
  return {
    x: Math.min(Math.max(Math.floor(localX / stepX), 0), SCREEN_GRID_COLUMNS - 1),
    y: Math.min(Math.max(Math.floor(localY / stepY), 0), SCREEN_GRID_ROWS - 1),
  }
}

const capturePointer = (event: PointerLikeEvent) => {
  if (!(event instanceof PointerEvent)) return
  const target = event.currentTarget
  if (target instanceof HTMLElement) {
    target.setPointerCapture(event.pointerId)
  }
}

const getCanvasStepMetrics = () => {
  if (!canvasRef.value) return { stepX: 40, stepY: 40 }
  const rect = canvasRef.value.getBoundingClientRect()
  const trackWidth = (rect.width - SCREEN_GRID_GAP * (SCREEN_GRID_COLUMNS - 1)) / SCREEN_GRID_COLUMNS
  const trackHeight = (rect.height - SCREEN_GRID_GAP * (SCREEN_GRID_ROWS - 1)) / SCREEN_GRID_ROWS
  return {
    stepX: Math.max(1, trackWidth + SCREEN_GRID_GAP),
    stepY: Math.max(1, trackHeight + SCREEN_GRID_GAP),
  }
}

const attachWindowInteraction = () => {
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', endInteraction)
  window.addEventListener('pointercancel', endInteraction)
  window.addEventListener('blur', endInteraction)
}

const detachWindowInteraction = () => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', endInteraction)
  window.removeEventListener('pointercancel', endInteraction)
  window.removeEventListener('blur', endInteraction)
}

const startDrag = (event: PointerLikeEvent, module: ScreenLayoutModule) => {
  if (interaction.value) return
  selectedId.value = module.id
  const pos = positionFromEvent(event)
  const { stepX, stepY } = getCanvasStepMetrics()
  const baseModules = layout.value.modules.map(item => ({ ...item }))
  const original = baseModules.find(item => item.id === module.id) || module
  interaction.value = {
    type: 'drag',
    id: module.id,
    startX: pos.x,
    startY: pos.y,
    startClientX: event.clientX,
    startClientY: event.clientY,
    stepX,
    stepY,
    offsetX: 0,
    offsetY: 0,
    lastX: pos.x,
    lastY: pos.y,
    activated: false,
    recordedHistory: false,
    original: { ...original },
    baseModules,
  }
  attachWindowInteraction()
  event.preventDefault()
  capturePointer(event)
}

const startResize = (event: PointerLikeEvent, module: ScreenLayoutModule) => {
  if (interaction.value) return
  selectedId.value = module.id
  const pos = positionFromEvent(event)
  const { stepX, stepY } = getCanvasStepMetrics()
  const baseModules = layout.value.modules.map(item => ({ ...item }))
  const original = baseModules.find(item => item.id === module.id) || module
  interaction.value = {
    type: 'resize',
    id: module.id,
    startX: pos.x,
    startY: pos.y,
    startClientX: event.clientX,
    startClientY: event.clientY,
    stepX,
    stepY,
    offsetX: 0,
    offsetY: 0,
    lastX: pos.x,
    lastY: pos.y,
    activated: true,
    recordedHistory: false,
    original: { ...original },
    baseModules,
  }
  attachWindowInteraction()
  event.preventDefault()
  capturePointer(event)
}

const onPointerMove = (event: PointerEvent) => {
  if (!interaction.value) return
  const state = interaction.value
  const sourceModules = state.baseModules || layout.value.modules
  const target = sourceModules.find(item => item.id === state.id)
  if (!target) return

  const rawDx = event.clientX - state.startClientX
  const rawDy = event.clientY - state.startClientY

  if (!state.activated) {
    if (Math.hypot(rawDx, rawDy) < 4) return
    state.activated = true
  }

  if (state.type === 'drag') {
    const current = layout.value.modules.find(item => item.id === state.id) || state.original
    const snappedDx = (current.x - state.original.x) * state.stepX
    const snappedDy = (current.y - state.original.y) * state.stepY
    state.offsetX = Math.max(-state.stepX * 0.75, Math.min(state.stepX * 0.75, rawDx - snappedDx))
    state.offsetY = Math.max(-state.stepY * 0.75, Math.min(state.stepY * 0.75, rawDy - snappedDy))
  }

  const pos = positionFromEvent(event)
  if (pos.x === state.lastX && pos.y === state.lastY) return
  const dx = pos.x - state.startX
  const dy = pos.y - state.startY
  let next: ScreenLayoutModule
  if (state.type === 'drag') {
    next = clampModule({ ...target, x: state.original.x + dx, y: state.original.y + dy })
    const resolved = resolveLayoutMove(sourceModules, target.id, next, { dx, dy })
    if (resolved && applyModules(resolved, target.id)) {
      if (!state.recordedHistory) {
        recordHistory(state.baseModules)
        state.recordedHistory = true
      }
      dirty.value = true
      state.lastX = pos.x
      state.lastY = pos.y
      const updated = resolved.find(item => item.id === state.id)
      if (updated) {
        const snappedDx = (updated.x - state.original.x) * state.stepX
        const snappedDy = (updated.y - state.original.y) * state.stepY
        state.offsetX = Math.max(-state.stepX * 0.75, Math.min(state.stepX * 0.75, rawDx - snappedDx))
        state.offsetY = Math.max(-state.stepY * 0.75, Math.min(state.stepY * 0.75, rawDy - snappedDy))
      }
    }
    return
  } else {
    next = clampModule({ ...target, w: state.original.w + dx, h: state.original.h + dy })
  }
  const resolved = resolveLayoutMove(sourceModules, target.id, next, { dx: Math.max(0, dx), dy: Math.max(0, dy) })
  if (resolved && applyModules(resolved)) {
    if (!state.recordedHistory) {
      recordHistory(state.baseModules)
      state.recordedHistory = true
    }
    dirty.value = true
    state.lastX = pos.x
    state.lastY = pos.y
  }
}

const endInteraction = () => {
  detachWindowInteraction()
  interaction.value = null
}

const onCanvasDragOver = (event: DragEvent) => {
  if (previewOnly.value || !libraryDragItem.value) return
  const item = libraryDragItem.value
  const size = item.defaultSize || { w: item.type === 'stat' ? 4 : 6, h: item.type === 'stat' ? 2 : 4 }
  const pos = positionFromEvent(event)
  const candidate = clampModule({
    id: createModuleId(item.type, item.key),
    type: item.type,
    key: item.key,
    x: pos.x,
    y: pos.y,
    w: size.w,
    h: size.h,
  })
  const available = findNearestAvailable(candidate, null)
  if (available) {
    libraryDropGhost.value = { x: available.x, y: available.y, w: available.w, h: available.h }
  }
}

const onCanvasDragLeave = (event: DragEvent) => {
  if (!canvasRef.value?.contains(event.relatedTarget as Node | null)) {
    libraryDropGhost.value = null
  }
}

const dropOnCanvas = (event: DragEvent) => {
  libraryDropGhost.value = null
  libraryDragItem.value = null
  if (previewOnly.value) return
  const transfer = event.dataTransfer
  if (!transfer) return
  const raw = transfer.getData('application/json')
  if (!raw) return
  try {
    const item = JSON.parse(raw)
    const pos = positionFromEvent(event)
    addModule(item, pos)
  } catch {}
}

const startLibraryDrag = (event: DragEvent, item: ModuleDefinition) => {
  if (hasModule(item)) return
  const transfer = event.dataTransfer
  if (!transfer) return
  libraryDragItem.value = item
  transfer.setData('application/json', JSON.stringify(item))
  transfer.effectAllowed = 'copy'
}

const endLibraryDrag = () => {
  libraryDragItem.value = null
  libraryDropGhost.value = null
}

const overlaps = (a: ScreenLayoutModule, b: ScreenLayoutModule) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

const hasCollision = (module: ScreenLayoutModule, ignoreId: string | null = null, modules: ScreenLayoutModule[] = layout.value.modules) => modules.some(item => item.id !== ignoreId && overlaps(module, item))

const getCollidingModules = (module: ScreenLayoutModule, ignoreId: string | null = null, modules: ScreenLayoutModule[] = layout.value.modules) => modules.filter(item => item.id !== ignoreId && overlaps(module, item))

const getLayoutCollision = (modules: ScreenLayoutModule[]): [ScreenLayoutModule, ScreenLayoutModule] | null => {
  for (let index = 0; index < modules.length; index++) {
    for (let itemIndex = index + 1; itemIndex < modules.length; itemIndex++) {
      if (overlaps(modules[index], modules[itemIndex])) return [modules[index], modules[itemIndex]]
    }
  }
  return null
}

const distanceToModule = (a: ScreenLayoutModule, b: ScreenLayoutModule) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

const getDisplacementSeeds = (anchor: ScreenLayoutModule, module: ScreenLayoutModule, delta: GridDelta): ScreenLayoutModule[] => {
  const horizontalFirst = Math.abs(delta.dx) >= Math.abs(delta.dy)
  const horizontalDirection = delta.dx >= 0 ? 1 : -1
  const verticalDirection = delta.dy >= 0 ? 1 : -1
  const directions = horizontalFirst
    ? [{ x: horizontalDirection, y: 0 }, { x: 0, y: verticalDirection }, { x: -horizontalDirection, y: 0 }, { x: 0, y: -verticalDirection }]
    : [{ x: 0, y: verticalDirection }, { x: horizontalDirection, y: 0 }, { x: 0, y: -verticalDirection }, { x: -horizontalDirection, y: 0 }]

  return directions.map(direction => {
    const seed = { ...module }
    if (direction.x > 0) seed.x = anchor.x + anchor.w
    if (direction.x < 0) seed.x = anchor.x - module.w
    if (direction.y > 0) seed.y = anchor.y + anchor.h
    if (direction.y < 0) seed.y = anchor.y - module.h
    return clampModule(seed)
  })
}

const scoreCandidate = (candidate: ScreenLayoutModule, origin: ScreenLayoutModule, anchor: ScreenLayoutModule | undefined, preferredDelta: GridDelta) => {
  const originScore = Math.abs(candidate.x - origin.x) + Math.abs(candidate.y - origin.y)
  if (!anchor) return originScore

  const centerX = candidate.x + candidate.w / 2
  const centerY = candidate.y + candidate.h / 2
  const anchorCenterX = anchor.x + anchor.w / 2
  const anchorCenterY = anchor.y + anchor.h / 2
  const directionalPenalty =
    (preferredDelta.dx > 0 && centerX < anchorCenterX ? 24 : 0) +
    (preferredDelta.dx < 0 && centerX > anchorCenterX ? 24 : 0) +
    (preferredDelta.dy > 0 && centerY < anchorCenterY ? 24 : 0) +
    (preferredDelta.dy < 0 && centerY > anchorCenterY ? 24 : 0)

  return originScore + directionalPenalty
}

const findNearestAvailable = (module: ScreenLayoutModule, ignoreId: string | null = null, modules: ScreenLayoutModule[] = layout.value.modules, options: SearchOptions = {}) => {
  const origin = options.origin || module
  const candidates: ScreenLayoutModule[] = []
  const seen = new Set()
  const addCandidate = (candidate: ScreenLayoutModule) => {
    const clamped = clampModule(candidate)
    const key = `${clamped.x}:${clamped.y}:${clamped.w}:${clamped.h}`
    if (seen.has(key)) return
    seen.add(key)
    candidates.push(clamped)
  }

  ;(options.seeds || []).forEach(addCandidate)
  addCandidate(module)
  for (let radius = 1; radius < SCREEN_GRID_COLUMNS + SCREEN_GRID_ROWS; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue
        addCandidate({ ...module, x: module.x + dx, y: module.y + dy })
        ;(options.seeds || []).forEach(seed => addCandidate({ ...module, x: seed.x + dx, y: seed.y + dy }))
      }
    }
  }
  return candidates
    .filter(candidate => !hasCollision(candidate, ignoreId, modules))
    .sort((a, b) => scoreCandidate(a, origin, options.anchor, options.preferredDelta || { dx: 0, dy: 0 }) - scoreCandidate(b, origin, options.anchor, options.preferredDelta || { dx: 0, dy: 0 }))[0] || null
}

const packAroundFixed = (modules: ScreenLayoutModule[], fixedId: string, fixedModule: ScreenLayoutModule): ScreenLayoutModule[] | null => {
  const fixed = clampModule(fixedModule)
  const placed = [fixed]
  const others = sortModules(modules.filter(module => module.id !== fixedId)).map(module => clampModule(module))

  for (const module of others) {
    const available = findNearestAvailable(module, module.id, placed, { origin: module })
    if (!available) return null
    placed.push(available)
  }

  return isLayoutValid(placed) ? placed : null
}

const createSwapLayout = (sourceModules: ScreenLayoutModule[], movingId: string, movedModule: ScreenLayoutModule): ScreenLayoutModule[] | null => {
  const moving = sourceModules.find(module => module.id === movingId)
  if (!moving) return null
  const movingSizeChanged = moving.w !== movedModule.w || moving.h !== movedModule.h
  if (movingSizeChanged) return null
  const colliders = getCollidingModules(movedModule, movingId, sourceModules)
  if (colliders.length !== 1) return null

  const target = colliders[0]
  const sameSize = moving.w === target.w && moving.h === target.h
  if (!sameSize) return null

  const swapped = sourceModules.map(module => {
    if (module.id === movingId) return clampModule({ ...module, x: target.x, y: target.y })
    if (module.id === target.id) return clampModule({ ...module, x: moving.x, y: moving.y })
    return { ...module }
  })

  return isLayoutValid(swapped) ? swapped : null
}

const createReorderedLayout = (sourceModules: ScreenLayoutModule[], movingId: string, movedModule: ScreenLayoutModule): ScreenLayoutModule[] | null => {
  const modules = sourceModules.map(module => module.id === movingId ? clampModule(movedModule) : clampModule(module))
  const moving = modules.find(module => module.id === movingId)
  if (!moving) return null

  const ordered = sortModules(modules.filter(module => module.id !== movingId))
  const centerY = moving.y + moving.h / 2
  const centerX = moving.x + moving.w / 2
  const insertIndex = ordered.findIndex(module => centerY < module.y + module.h / 2 || (Math.abs(centerY - (module.y + module.h / 2)) < 0.001 && centerX < module.x + module.w / 2))
  const nextOrder = [...ordered]
  nextOrder.splice(insertIndex === -1 ? nextOrder.length : insertIndex, 0, moving)

  const compacted = compactModules(nextOrder)
  return isLayoutValid(compacted) ? compacted : null
}

const resolveLayoutMove = (sourceModules: ScreenLayoutModule[], movingId: string, movedModule: ScreenLayoutModule, delta: GridDelta): ScreenLayoutModule[] | null => {
  const swapped = createSwapLayout(sourceModules, movingId, movedModule)
  if (swapped) return swapped

  const modules = sourceModules.map(module => module.id === movingId ? clampModule(movedModule) : clampModule(module))
  const maxPasses = Math.max(12, modules.length * 4)

  for (let pass = 0; pass < maxPasses; pass++) {
    const collision = getLayoutCollision(modules)
    if (!collision) return modules

    const [first, second] = collision
    const firstIsMoving = first.id === movingId
    const secondIsMoving = second.id === movingId
    const anchor = firstIsMoving ? first : secondIsMoving ? second : distanceToModule(first, movedModule) <= distanceToModule(second, movedModule) ? first : second
    const displaced = anchor.id === first.id ? second : first
    const displacedIndex = modules.findIndex(module => module.id === displaced.id)
    if (displacedIndex < 0 || displaced.id === movingId) return null

    const original = sourceModules.find(module => module.id === displaced.id) || displaced
    const seeds = getDisplacementSeeds(anchor, displaced, delta)
    const available = findNearestAvailable(displaced, displaced.id, modules, {
      origin: seeds[0] || original,
      seeds,
      anchor,
      preferredDelta: delta,
    })
    if (!available) return packAroundFixed(modules, movingId, movedModule) || createReorderedLayout(sourceModules, movingId, movedModule)
    modules[displacedIndex] = available
  }

  return packAroundFixed(modules, movingId, movedModule) || createReorderedLayout(sourceModules, movingId, movedModule)
}
</script>

<style scoped>
.screen-editor {
  min-width: 0;
}

.screen-editor-entry {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.screen-editor-fullscreen {
  position: fixed;
  inset: 0;
  z-index: 2600;
  display: flex;
  flex-direction: column;
  background: rgb(var(--v-theme-background));
  color: rgb(var(--v-theme-on-background));
}

.fullscreen-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 18px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background: rgb(var(--v-theme-surface));
  flex-wrap: wrap;
}

.fullscreen-header__left {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.data-mode-switch {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.fullscreen-body {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr) 220px;
  gap: 14px;
  flex: 1;
  min-height: 0;
  padding: 14px;
  transition: opacity var(--tenon-motion-duration-short, 160ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.fullscreen-body--preview {
  grid-template-columns: minmax(0, 1fr);
}

.module-library,
.module-inspector {
  min-width: 0;
}

.module-library,
.module-inspector {
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  padding: 14px;
  background: rgb(var(--v-theme-surface));
}

.module-library,
.module-inspector {
  min-height: 0;
  overflow: hidden;
}

.library-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.history-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding-right: 4px;
  border-right: 1px solid rgba(var(--v-border-color), 0.16);
}

.toolbar-actions :deep(.v-btn) {
  align-self: center;
}

.module-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: none;
  height: calc(100vh - 178px);
  overflow-y: auto;
}

.module-option {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr) 16px;
  align-items: center;
  gap: 8px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  padding: 8px 10px;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
  text-align: left;
  cursor: pointer;
}

.module-option span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.module-option:hover {
  border-color: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-primary));
}

.module-option--added {
  opacity: 0.78;
}

.module-option--selected {
  opacity: 1;
  border-color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.08);
}

.canvas-shell {
  display: flex;
  min-width: 0;
  min-height: 0;
}

.preview-canvas {
  position: relative;
  display: grid;
  width: 100%;
  height: 100%;
  min-height: 0;
  min-width: 0;
  border: 1px solid rgba(0, 229, 255, 0.18);
  border-radius: 8px;
  background:
    linear-gradient(rgba(0, 229, 255, 0.03) 1px, transparent 1px),
    linear-gradient(90deg, rgba(0, 229, 255, 0.03) 1px, transparent 1px),
    radial-gradient(circle at 50% 0%, #172442 0%, #0b1120 70%);
  background-size: 32px 32px, 32px 32px, 100% 100%;
  overflow: hidden;
  user-select: none;
}

.grid-lines {
  position: absolute;
  inset: 0;
  display: grid;
  pointer-events: none;
  opacity: 0.28;
}

.grid-lines span {
  min-width: 0;
  min-height: 0;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 2px;
}

.preview-canvas--preview-only {
  border-color: transparent;
}

.drop-ghost-layer {
  position: absolute;
  inset: 0;
  display: grid;
  z-index: 1;
  pointer-events: none;
}

.drop-ghost {
  border: 2px dashed rgba(0, 229, 255, 0.72);
  border-radius: 10px;
  background: rgba(0, 229, 255, 0.11);
  box-shadow: inset 0 0 18px rgba(0, 229, 255, 0.14);
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  padding: 8px;
  animation: screen-ghost-pulse 1.35s ease-in-out infinite;
}

.drop-ghost__badge {
  padding: 2px 7px;
  border-radius: 5px;
  background: rgba(0, 229, 255, 0.9);
  color: #07131f;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.module-layer {
  position: absolute;
  inset: 0;
  display: grid;
  z-index: 2;
  pointer-events: none;
}

.layout-module {
  min-width: 0;
  min-height: 0;
  z-index: 2;
  cursor: grab;
  pointer-events: auto;
  transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease;
}

.layout-module--preview-only {
  cursor: default;
}

.layout-module-move,
.layout-module-enter-active,
.layout-module-leave-active {
  transition:
    transform 0.26s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.18s ease;
}

.layout-module-enter-from,
.layout-module-leave-to {
  opacity: 0;
  transform: scale(0.95);
}

.layout-module-leave-active {
  position: absolute;
}

.layout-module.dragging {
  z-index: 10;
  cursor: grabbing;
  transition: none;
  will-change: transform;
}

.layout-module.dragging .module-frame {
  outline: 2px solid rgba(0, 229, 255, 0.82);
  box-shadow: 0 18px 36px rgba(0, 0, 0, 0.42), 0 0 0 3px rgba(0, 229, 255, 0.18);
  transition: opacity var(--tenon-motion-duration-short, 160ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.layout-module.resizing {
  z-index: 9;
}

@keyframes screen-ghost-pulse {
  0%, 100% {
    opacity: 0.65;
  }
  50% {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .layout-module,
  .layout-module-move,
  .layout-module-enter-active,
  .layout-module-leave-active,
  .drop-ghost {
    animation: none;
    transition: none;
  }
}

.layout-module.active .module-frame {
  outline: 2px solid rgb(var(--v-theme-primary));
  box-shadow: 0 0 0 3px rgba(33, 150, 243, 0.18);
}

.module-frame {
  position: relative;
  height: 100%;
  min-height: 0;
  border-radius: 8px;
  overflow: hidden;
}

.module-actions {
  position: absolute;
  z-index: 3;
  top: 6px;
  right: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.icon-btn {
  width: 22px;
  height: 22px;
  flex: 0 0 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(255, 255, 255, 0.24);
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.86);
  color: #fff;
  pointer-events: auto;
  cursor: pointer;
  opacity: 0;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.layout-module.active .icon-btn,
.layout-module:hover .icon-btn,
.icon-btn:focus-visible {
  opacity: 1;
}

.icon-btn:hover {
  border-color: rgba(239, 83, 80, 0.78);
  background: rgba(127, 29, 29, 0.9);
}

.module-preview {
  height: 100%;
  min-height: 0;
}

.resize-handle {
  position: absolute;
  z-index: 4;
  right: 4px;
  bottom: 4px;
  width: 22px;
  height: 22px;
  border: 0;
  border-radius: 4px;
  background:
    linear-gradient(135deg, transparent 48%, rgba(255, 255, 255, 0.28) 50%, transparent 52%),
    linear-gradient(135deg, transparent 60%, rgba(255, 255, 255, 0.62) 62%, transparent 64%),
    rgba(15, 23, 42, 0.78);
  cursor: nwse-resize;
  opacity: 0;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.layout-module.active .resize-handle,
.layout-module:hover .resize-handle,
.resize-handle:focus-visible {
  opacity: 1;
}

.resize-handle:hover {
  background:
    linear-gradient(135deg, transparent 48%, rgba(0, 229, 255, 0.45) 50%, transparent 52%),
    linear-gradient(135deg, transparent 60%, rgba(0, 229, 255, 0.9) 62%, transparent 64%),
    rgba(8, 47, 73, 0.9);
}

.inspector-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.empty-inspector {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 13px;
}

@media (max-width: 1180px) {
  .fullscreen-body {
    grid-template-columns: 190px minmax(0, 1fr) 190px;
  }
}
</style>

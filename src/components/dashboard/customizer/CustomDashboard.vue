<script lang="ts">
// @ts-nocheck
import StateIllustration from '@/components/common/StateIllustration.vue'
import { defineComponent } from 'vue'
import { useLibraryDrag } from '@/shared/ui/libraryDrag'
import {
  activateDashboardConfigApi,
  createDashboardConfigApi,
  deleteDashboardConfigApi,
  getDashboardConfigsApi,
  getDashboardDataApi,
  updateDashboardConfigApi,
} from '@/shared/api/dashboard'
import { readAllApi } from '@/shared/api/message'
import { repairLayout, resolveLayoutMove, validateLayout } from '@/modules/dashboard/layout'
import { visibleDashboardModules } from '@/modules/dashboard/visibleLayout'
import {
  clearLayoutHistory,
  createLayoutHistory,
  isEditableKeyboardTarget,
  pushHistorySnapshot,
  redoHistory,
  undoHistory,
  type LayoutHistory,
} from '@/shared/ui/layoutHistory'
import dialogs from '@/scripts/utils/dialogs'
import { PollingClient } from '@/shared/polling'
import {
  createDashboardStreamClient,
  type DashboardStreamClient,
  type DashboardStreamEvent,
  type DashboardStreamStatus,
  DASHBOARD_MODULE_DATA_EVENT,
} from '@/shared/realtime/dashboardStream'
import DashboardCanvas from './DashboardCanvas.vue'
import DashboardInspector from './DashboardInspector.vue'
import DashboardModuleLibrary from './DashboardModuleLibrary.vue'
import DashboardToolbar from './DashboardToolbar.vue'
import type { DashboardLayoutDefinition, DashboardLayoutItem } from '@/modules/dashboard/layout'

interface SnackbarState {
  show: boolean
  text: string
  color: string
}

type DashboardModuleData = Record<string, unknown>

interface DashboardLayout {
  modules: DashboardLayoutItem[]
  [key: string]: unknown
}

interface DashboardConfig {
  id: string
  name: string
  layout: DashboardLayout
  isActive?: boolean
  updatedAt?: string
  [key: string]: unknown
}

interface DashboardDataSource {
  sourceKey?: string
  [key: string]: unknown
}

interface DashboardConfigsPayload {
  configs?: DashboardConfig[]
  activeConfig?: DashboardConfig | null
  modules?: DashboardLayoutDefinition[]
  dataSources?: DashboardDataSource[]
  defaultLayout?: DashboardLayout
  maxConfigs?: number
}

interface DashboardDataPayload {
  modules?: Record<string, DashboardModuleData>
}

interface DashboardLoadOptions {
  background?: boolean
  respectPaused?: boolean
  signal?: AbortSignal
}

interface LayoutRepairResult {
  layout?: DashboardLayout
  error?: string
  repaired?: boolean
}

interface LayoutRepairOptions {
  markDirty?: boolean
  feedback?: boolean
}

interface CanvasDropPayload {
  modules?: DashboardLayoutItem[]
  moduleType?: string
  slot?: {
    x: number
    y: number
  }
  size?: {
    w?: number
    h?: number
  }
}

interface ModuleActionPayload {
  action?: string
  itemId?: string
}

function fallbackErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

export default defineComponent({
  name: 'CustomDashboard',
  setup() {
    return { dragFromLibrary: useLibraryDrag() }
  },
  components: {
    StateIllustration,
    DashboardCanvas,
    DashboardInspector,
    DashboardModuleLibrary,
    DashboardToolbar,
  },
  data() {
    return {
      loading: true,
      initializing: false,
      dataLoading: false,
      saving: false,
      editMode: false,
      previewMode: 'live' as 'live' | 'sample',
      libraryOpen: false,
      inspectorOpen: false,
      draggingModuleType: '',
      dirty: false,
      configs: [] as DashboardConfig[],
      activeConfig: null as DashboardConfig | null,
      modules: [] as DashboardLayoutDefinition[],
      dataSources: [] as DashboardDataSource[],
      moduleData: {} as Record<string, DashboardModuleData>,
      defaultLayout: { modules: [] } as DashboardLayout,
      dataRequestKey: '',
      maxConfigs: 3,
      selectedId: '',
      snackbar: {
        show: false,
        text: '',
        color: 'info',
      } as SnackbarState,
      renameDialog: false,
      createDialog: false,
      nameDraft: '',
      repairingLayout: false,
      layoutHistory: createLayoutHistory<DashboardLayout>(30) as LayoutHistory<DashboardLayout>,
      savedLayoutSnapshot: null as DashboardLayout | null,
      livePaused: {} as Record<string, boolean>,
      dashboardPoller: null as PollingClient | null,
      dashboardStreamClient: null as DashboardStreamClient | null,
      dashboardStreamStatus: 'idle' as DashboardStreamStatus,
      dashboardStreamRefreshTimer: null as ReturnType<typeof setTimeout> | null,
    }
  },
  computed: {
    libraryDrag() {
      return this.libraryOpen ? this.draggingModuleType : ''
    },
    layout() {
      return this.activeConfig?.layout || { modules: [] }
    },
    isLayoutEmpty() {
      const modules = Array.isArray(this.layout?.modules) ? this.layout.modules : []
      return visibleDashboardModules(modules, this.modules, this.moduleData).length === 0
    },
    selectedItem() {
      return (this.layout.modules || []).find(item => item.id === this.selectedId) || null
    },
    moduleMap(): Record<string, DashboardLayoutDefinition> {
      return this.modules.reduce((result: Record<string, DashboardLayoutDefinition>, item: DashboardLayoutDefinition) => {
        result[item.moduleType] = item
        return result
      }, {} as Record<string, DashboardLayoutDefinition>)
    },
    sourceMap(): Record<string, DashboardDataSource> {
      return this.dataSources.reduce((result: Record<string, DashboardDataSource>, item: DashboardDataSource) => {
        if (item.sourceKey) result[item.sourceKey] = item
        return result
      }, {} as Record<string, DashboardDataSource>)
    },
    selectedDefinition() {
      return this.selectedItem ? this.moduleMap[this.selectedItem.moduleType] || null : null
    },
    selectedDataSource() {
      return this.selectedDefinition?.dataSourceKey ? this.sourceMap[this.selectedDefinition.dataSourceKey] || null : null
    },
    canUndo(): boolean {
      return this.layoutHistory.past.length > 0
    },
    canRedo(): boolean {
      return this.layoutHistory.future.length > 0
    },
    hasEnabledLiveModules() {
      const liveTypes = new Set([
        'builtin.cluster_availability',
        'builtin.audit_log_stream',
      ])
      return (this.layout?.modules || []).some(item => (
        !item.hidden
        && liveTypes.has(item.moduleType)
        && !this.livePaused[item.id]
      ))
    },
  },
  mounted() {
    this.startDashboardStream()
    this.startDashboardPolling()
    this.loadDashboard()
    window.addEventListener('beforeunload', this.beforeUnload)
    window.addEventListener('keydown', this.handleEditorKeydown)
  },
  beforeUnmount() {
    this.stopDashboardStream()
    this.dashboardPoller?.stop()
    window.removeEventListener('beforeunload', this.beforeUnload)
    window.removeEventListener('keydown', this.handleEditorKeydown)
    document.body.classList.remove('dashboard-layout-editing')
  },
  watch: {
    libraryOpen(value) {
      if (!value) this.draggingModuleType = ''
    },
    editMode(value) {
      document.body.classList.toggle('dashboard-layout-editing', Boolean(value))
    },
    modules() {
      this.$nextTick(() => {
        this.repairActiveLayout({ markDirty: false })
      })
    },
    'activeConfig.layout': {
      deep: true,
      handler() {
        if (this.repairingLayout) return
        this.$nextTick(() => {
          this.repairActiveLayout({
            markDirty: this.editMode && !this.initializing,
            feedback: this.editMode,
          })
        })
      },
    },
  },
  methods: {
    async loadDashboard() {
      this.loading = true
      this.initializing = true
      try {
        const res = await getDashboardConfigsApi()
        const data = (res.data || {}) as DashboardConfigsPayload
        this.configs = data.configs || []
        this.modules = data.modules || []
        this.dataSources = data.dataSources || []
        this.defaultLayout = data.defaultLayout || { modules: [] }
        this.maxConfigs = data.maxConfigs || 3
        this.activeConfig = this.normalizeConfig(data.activeConfig || this.configs[0] || null)
        this.selectedId = ''
        this.editMode = false
        this.libraryOpen = false
        this.inspectorOpen = false
        this.moduleData = {}
        this.livePaused = {}
        this.dirty = false
        if (this.activeConfig) {
          await this.loadModuleData()
        }
        this.markClean()
      } catch (e: unknown) {
        this.showFeedback(fallbackErrorMessage(e, this.$t('dashboard.customizer.feedback.loadFailed')), 'error')
      } finally {
        this.loading = false
        this.$nextTick(() => {
          this.initializing = false
          this.dirty = false
        })
      }
    },
    async loadModuleData(options: DashboardLoadOptions = {}) {
      const configId = this.activeConfig?.id
      if (!configId) {
        this.moduleData = {}
        return
      }
      const background = Boolean(options?.background)
      const respectPaused = Boolean(options?.respectPaused)
      const requestKey = `${configId}:${Date.now()}`
      this.dataRequestKey = requestKey
      if (!background) this.dataLoading = true
      try {
        const res = await getDashboardDataApi(configId, {
          signal: options?.signal,
        })
        if (this.dataRequestKey === requestKey && this.activeConfig?.id === configId) {
          const payload = (res.data || {}) as DashboardDataPayload
          const incoming = payload.modules || {}
          if (respectPaused) {
            const next = { ...incoming }
            Object.keys(this.livePaused).forEach(itemId => {
              if (this.livePaused[itemId] && this.moduleData[itemId]) {
                next[itemId] = this.moduleData[itemId]
              }
            })
            this.moduleData = next
          } else {
            this.moduleData = incoming
          }
        }
      } catch (e: unknown) {
        if (this.dataRequestKey === requestKey && !background) {
          this.moduleData = {}
          this.showFeedback(fallbackErrorMessage(e, this.$t('dashboard.customizer.feedback.moduleDataLoadFailed')), 'error')
        }
      } finally {
        if (this.dataRequestKey === requestKey && !background) {
          this.dataLoading = false
        }
      }
    },
    normalizeConfig(config: DashboardConfig | null): DashboardConfig | null {
      if (!config) return null
      const repaired = repairLayout(config.layout, this.modules) as LayoutRepairResult
      return {
        ...config,
        layout: repaired.layout || { modules: [] },
      }
    },
    validatedLayout(layout: DashboardLayout): LayoutRepairResult {
      const result = repairLayout(layout, this.modules) as LayoutRepairResult
      return result.layout ? result : { error: result.error }
    },
    validatedResolvedModules(modules: DashboardLayoutItem[]): string {
      const result = repairLayout({ modules }, this.modules) as LayoutRepairResult
      return result.layout ? '' : result.error
    },
    repairActiveLayout(options: LayoutRepairOptions = {}): boolean {
      if (!this.activeConfig?.layout || this.repairingLayout) return false
      const result = repairLayout(this.activeConfig.layout, this.modules) as LayoutRepairResult
      if (result.error) {
        if (options.feedback) this.showFeedback(result.error, 'warning')
        return false
      }
      if (!result.repaired) return false

      this.repairingLayout = true
      this.activeConfig = {
        ...this.activeConfig,
        layout: result.layout,
      }
      if (this.selectedId && !(result.layout.modules || []).some(item => item.id === this.selectedId)) {
        this.selectedId = ''
      }
      if (options.markDirty && !this.initializing) this.dirty = true
      if (options.feedback) this.showFeedback(this.$t('dashboard.customizer.feedback.layoutRepaired'), 'warning')
      this.$nextTick(() => {
        this.repairingLayout = false
      })
      return true
    },
    markClean() {
      this.dirty = false
      this.savedLayoutSnapshot = this.activeConfig?.layout
        ? JSON.parse(JSON.stringify(this.activeConfig.layout))
        : null
      this.layoutHistory = clearLayoutHistory(this.layoutHistory)
      this.$nextTick(() => {
        this.dirty = false
      })
    },
    recordHistory() {
      if (!this.activeConfig?.layout) return
      this.layoutHistory = pushHistorySnapshot(this.layoutHistory, this.activeConfig.layout)
    },
    handleCanvasInteractionStart() {
      this.recordHistory()
    },
    undoLayout() {
      if (!this.canUndo || !this.activeConfig?.layout) return
      const { history, value } = undoHistory(this.layoutHistory, this.activeConfig.layout)
      this.layoutHistory = history
      if (value) {
        this.setLayout(value, true)
      }
    },
    redoLayout() {
      if (!this.canRedo || !this.activeConfig?.layout) return
      const { history, value } = redoHistory(this.layoutHistory, this.activeConfig.layout)
      this.layoutHistory = history
      if (value) {
        this.setLayout(value, true)
      }
    },
    async discardChanges() {
      if (!this.dirty || !this.savedLayoutSnapshot) return
      const confirmed = await dialogs.confirm(
        this.$t('screen.editor.discardConfirmTitle'),
        this.$t('screen.editor.discardConfirmText'),
        'warning',
      ).catch(error => {
        if (error === 'close') return false
        throw error
      })
      if (!confirmed) return
      this.setLayout(JSON.parse(JSON.stringify(this.savedLayoutSnapshot)), false)
      this.selectedId = ''
      this.inspectorOpen = false
      this.markClean()
    },
    setLayout(layout: DashboardLayout, markDirty = true): void {
      if (!this.activeConfig) return
      const result = this.validatedLayout(layout)
      if (result.error) {
        this.showFeedback(result.error, 'warning')
        return
      }
      this.activeConfig = {
        ...this.activeConfig,
        layout: result.layout,
      }
      if (markDirty && !this.initializing) {
        this.dirty = JSON.stringify(result.layout) !== JSON.stringify(this.savedLayoutSnapshot)
      }
    },
    handleCanvasLayout(layout: DashboardLayout): void {
      const result = this.validatedLayout(layout)
      if (result.error) {
        this.showFeedback(result.error, 'warning')
        return
      }
      if (result.repaired) {
        this.showFeedback(this.$t('dashboard.customizer.feedback.overlapResolved'), 'info')
      }
      this.setLayout(result.layout, this.editMode && !this.initializing)
    },
    addModule(item: DashboardLayoutItem, modules = this.layout.modules): void {
      const result = this.validatedLayout({
        ...this.layout,
        modules: [...(modules || []), item],
      })
      if (result.error) {
        this.showFeedback(result.error, 'warning')
        return
      }
      this.recordHistory()
      this.setLayout(result.layout)
      this.selectedId = item.id
      this.showFeedback(this.$t('dashboard.customizer.feedback.moduleAdded'), 'info')
    },
    startLibraryDrag(event: PointerEvent, definition: DashboardLayoutDefinition) {
      const canvas = this.$refs.dashboardCanvas
      if (!canvas) return
      this.dragFromLibrary(event, point => {
        this.draggingModuleType = definition.moduleType
        canvas.previewLibraryDrop(point, definition)
      }, point => {
        this.draggingModuleType = ''
        return canvas.finishLibraryDrop(point, definition)
      })
    },
    addModuleFromCanvasDrop(payload: CanvasDropPayload): void {
      this.draggingModuleType = ''
      this.libraryOpen = false
      const definition = this.modules.find(item => item.moduleType === payload?.moduleType)
      if (!definition || !payload?.slot) {
        this.showFeedback(this.$t('dashboard.customizer.feedback.moduleUnavailable'), 'warning')
        return
      }
      const defaultMode = definition.presentation?.defaultDisplayMode || definition.displayModes?.[0]?.mode || 'card'
      const idPart = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}.${Math.random().toString(36).slice(2, 8)}`
      this.addModule({
        id: `${definition.moduleType}.${idPart}`,
        moduleType: definition.moduleType,
        x: payload.slot.x,
        y: payload.slot.y,
        w: payload.size?.w || definition.layoutConstraints?.defaultW || definition.layoutConstraints?.minW || 3,
        h: payload.size?.h || definition.layoutConstraints?.defaultH || definition.layoutConstraints?.minH || 2,
        displayMode: defaultMode,
        displayConfig: {
          color: definition.presentation?.color || 'primary',
          icon: definition.presentation?.icon || 'mdi-view-dashboard-outline',
          density: definition.presentation?.density || 'comfortable',
        },
        dataConfig: {},
        hidden: false,
      }, payload.modules)
    },
    removeModule(itemId: string): void {
      this.recordHistory()
      this.setLayout({
        ...this.layout,
        modules: (this.layout.modules || []).filter(item => item.id !== itemId),
      })
      if (this.selectedId === itemId) this.selectedId = ''
      if (!this.selectedId) this.inspectorOpen = false
    },
    resetToDefaultLayout() {
      if (!this.activeConfig) return
      if (this.dirty && !window.confirm(this.$t('dashboard.customizer.dialogs.resetDirtyConfirm'))) return
      const result = this.validatedLayout(this.defaultLayout)
      if (result.error) {
        this.showFeedback(result.error, 'warning')
        return
      }
      this.recordHistory()
      this.setLayout(result.layout, true)
      this.selectedId = ''
      this.showFeedback(this.$t('dashboard.customizer.feedback.defaultRestored'), 'info')
    },
    updateItem(nextItem: DashboardLayoutItem): void {
      const modules = this.layout.modules || []
      const current = modules.find(item => item.id === nextItem.id)
      if (!current) return
      const layoutChanged = ['x', 'y', 'w', 'h'].some(key => Number(current[key]) !== Number(nextItem[key]))
      if (!layoutChanged) {
        if (JSON.stringify(current) === JSON.stringify(nextItem)) return
        this.recordHistory()
        this.setLayout({
          ...this.layout,
          modules: modules.map(item => item.id === nextItem.id ? nextItem : item),
        })
        return
      }

      const resolved = resolveLayoutMove(
        modules,
        nextItem.id,
        nextItem,
        {
          dx: Number(nextItem.x || 0) - Number(current.x || 0),
          dy: Number(nextItem.y || 0) - Number(current.y || 0),
        },
        this.modules,
        { swapOnContact: true },
      )
      if (!resolved) {
        this.showFeedback(this.$t('dashboard.customizer.feedback.noSpaceAdjust'), 'warning')
        return
      }
      const validation = validateLayout({ modules: resolved })
      if (!validation.valid) {
        this.showFeedback(validation.message, 'warning')
        return
      }
      if (JSON.stringify(resolved) === JSON.stringify(modules)) return
      this.recordHistory()
      this.setLayout({ ...this.layout, modules: resolved })
    },
    async saveDashboard() {
      if (this.saving || !this.activeConfig?.id) return
      const repaired = this.validatedLayout(this.layout)
      if (repaired.error) {
        this.showFeedback(repaired.error, 'warning')
        return
      }
      if (repaired.repaired) {
        this.setLayout(repaired.layout, true)
      }
      const validation = validateLayout(repaired.layout)
      if (!validation.valid) {
        this.showFeedback(validation.message, 'warning')
        return
      }
      this.saving = true
      try {
        const res = await updateDashboardConfigApi(this.activeConfig.id, {
          name: this.activeConfig.name,
          layout: repaired.layout,
        })
        const saved = this.normalizeConfig(res.data || {})
        this.activeConfig = saved
        this.configs = this.configs.map(item => item.id === saved.id ? saved : item)
        this.editMode = false
        this.selectedId = ''
        this.libraryOpen = false
        this.inspectorOpen = false
        this.markClean()
        this.showFeedback(this.$t('dashboard.customizer.feedback.saved'), 'success')
        await this.loadModuleData()
      } catch (e: unknown) {
        this.showFeedback(fallbackErrorMessage(e, this.$t('dashboard.customizer.feedback.saveFailed')), 'error')
      } finally {
        this.saving = false
      }
    },
    async selectConfig(configId: string): Promise<void> {
      if (configId === this.activeConfig?.id) return
      if (this.dirty && !window.confirm(this.$t('dashboard.customizer.dialogs.switchDirtyConfirm'))) return
      try {
        const res = await activateDashboardConfigApi(configId)
        const config = this.normalizeConfig(res.data)
        this.activeConfig = config
        this.configs = this.configs.map(item => ({
          ...item,
          isActive: item.id === config.id,
        }))
        this.editMode = false
        this.selectedId = ''
        this.libraryOpen = false
        this.inspectorOpen = false
        this.markClean()
        await this.loadModuleData()
      } catch (e: unknown) {
        this.showFeedback(fallbackErrorMessage(e, this.$t('dashboard.customizer.feedback.switchFailed')), 'error')
      }
    },
    openCreateDialog() {
      if (this.configs.length >= this.maxConfigs) {
        this.showFeedback(this.$t('dashboard.customizer.feedback.maxConfigs', { count: this.maxConfigs }), 'warning')
        return
      }
      this.nameDraft = this.$t('dashboard.customizer.defaults.dashboardName', { index: this.configs.length + 1 })
      this.createDialog = true
    },
    async createConfig() {
      try {
        const res = await createDashboardConfigApi(this.nameDraft)
        this.configs = [...this.configs, res.data]
        this.createDialog = false
        await this.selectConfig(res.data.id)
        this.showFeedback(this.$t('dashboard.customizer.feedback.created'), 'success')
      } catch (e: unknown) {
        this.showFeedback(fallbackErrorMessage(e, this.$t('dashboard.customizer.feedback.createFailed')), 'error')
      }
    },
    openRenameDialog() {
      if (!this.activeConfig) return
      this.nameDraft = this.activeConfig.name
      this.renameDialog = true
    },
    async renameConfig() {
      if (!this.nameDraft.trim()) {
        this.showFeedback(this.$t('dashboard.customizer.feedback.nameRequired'), 'warning')
        return
      }
      try {
        const res = await updateDashboardConfigApi(this.activeConfig.id, { name: this.nameDraft.trim() })
        const renamed = res.data || {}
        this.activeConfig = {
          ...this.activeConfig,
          name: renamed.name || this.nameDraft.trim(),
          updatedAt: renamed.updatedAt || this.activeConfig.updatedAt,
        }
        this.configs = this.configs.map(item => item.id === renamed.id ? {
          ...item,
          name: renamed.name || this.nameDraft.trim(),
          updatedAt: renamed.updatedAt || item.updatedAt,
        } : item)
        this.renameDialog = false
        this.showFeedback(this.$t('dashboard.customizer.feedback.renamed'), 'success')
      } catch (e: unknown) {
        this.showFeedback(fallbackErrorMessage(e, this.$t('dashboard.customizer.feedback.renameFailed')), 'error')
      }
    },
    async deleteConfig() {
      if (!this.activeConfig || this.configs.length <= 1) return
      if (!window.confirm(this.$t('dashboard.customizer.dialogs.deleteConfirm', { name: this.activeConfig.name }))) return
      try {
        const res = await deleteDashboardConfigApi(this.activeConfig.id)
        const data = res.data || {}
        this.configs = data.configs || []
        this.activeConfig = this.normalizeConfig(data.activeConfig || this.configs[0] || null)
        this.selectedId = ''
        this.markClean()
        await this.loadModuleData()
        this.showFeedback(this.$t('dashboard.customizer.feedback.deleted'), 'success')
      } catch (e: unknown) {
        this.showFeedback(fallbackErrorMessage(e, this.$t('dashboard.customizer.feedback.deleteFailed')), 'error')
      }
    },
    toggleEditMode() {
      this.editMode = !this.editMode
      this.libraryOpen = false
      this.inspectorOpen = false
      if (!this.editMode) {
        this.previewMode = 'live'
        this.selectedId = ''
        if (this.dirty) this.showFeedback(this.$t('dashboard.customizer.feedback.unsavedChanges'), 'warning')
      }
    },
    selectModule(itemId: string) {
      if (!this.editMode) return
      this.selectedId = itemId
      if (!itemId) {
        this.inspectorOpen = false
      }
    },
    openModuleInspector(itemId: string) {
      if (!this.editMode || !itemId) return
      this.selectedId = itemId
      this.libraryOpen = false
      this.inspectorOpen = true
    },
    handleEditorKeydown(event: KeyboardEvent) {
      if (!this.editMode || this.createDialog || this.renameDialog) return
      const mod = event.metaKey || event.ctrlKey
      if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (this.dirty && !this.saving) void this.saveDashboard()
        return
      }
      if (isEditableKeyboardTarget(event.target)) return
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) this.redoLayout()
        else this.undoLayout()
        return
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault()
        this.redoLayout()
        return
      }
      if (event.key === 'Escape') {
        if (this.libraryOpen || this.inspectorOpen) {
          this.closeEditorPanels()
        } else if (this.selectedId) {
          this.selectedId = ''
        }
        return
      }
      if (!this.selectedItem) return
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        this.removeModule(this.selectedItem.id)
        return
      }
      const stepMap: Record<string, { dx: number; dy: number }> = {
        ArrowLeft: { dx: -1, dy: 0 },
        ArrowRight: { dx: 1, dy: 0 },
        ArrowUp: { dx: 0, dy: -1 },
        ArrowDown: { dx: 0, dy: 1 },
      }
      const delta = stepMap[event.key]
      if (!delta) return
      event.preventDefault()
      const current = this.selectedItem
      if (event.shiftKey) {
        this.updateItem({
          ...current,
          w: Math.max(1, Number(current.w || 1) + delta.dx),
          h: Math.max(1, Number(current.h || 1) + delta.dy),
        })
      } else {
        this.updateItem({
          ...current,
          x: Math.max(0, Number(current.x || 0) + delta.dx),
          y: Math.max(0, Number(current.y || 0) + delta.dy),
        })
      }
    },
    toggleLibrary() {
      this.libraryOpen = !this.libraryOpen
      if (this.libraryOpen) this.inspectorOpen = false
    },
    toggleInspector() {
      if (!this.selectedItem) return
      this.inspectorOpen = !this.inspectorOpen
      if (this.inspectorOpen) this.libraryOpen = false
    },
    closeEditorPanels() {
      this.libraryOpen = false
      this.inspectorOpen = false
    },
    async handleModuleAction(payload: ModuleActionPayload) {
      try {
        if (payload?.action === 'mark-messages-read') {
          await readAllApi()
          this.markMessagesReadLocally()
          this.showFeedback('消息已全部标为已读', 'success')
          return
        }
        if (payload?.action === 'toggle-live') {
          await this.toggleModuleLive(payload.itemId)
          return
        }
        if (payload?.action === 'refresh-data') {
          await this.loadModuleData()
          this.showFeedback('仪表盘数据已刷新', 'success')
        }
      } catch (e: unknown) {
        this.showFeedback(fallbackErrorMessage(e, '操作失败，请稍后重试'), 'error')
      }
    },
    markMessagesReadLocally() {
      const next = { ...this.moduleData }
      ;(this.layout?.modules || [])
        .filter(item => item.moduleType === 'builtin.messages')
        .forEach(item => {
          const current = next[item.id] || {}
          const summary = current.summary || {}
          const total = Number(summary.total || 0)
          next[item.id] = {
            ...current,
            summary: {
              ...summary,
              total,
              unread: 0,
              read: total,
            },
            items: Array.isArray(current.items)
              ? current.items.map(message => ({ ...message, read: true }))
              : [],
          }
        })
      this.moduleData = next
    },
    async toggleModuleLive(itemId: string) {
      if (!itemId) return
      const paused = !this.livePaused[itemId]
      this.livePaused = {
        ...this.livePaused,
        [itemId]: paused,
      }
      if (paused) {
        this.showFeedback('已暂停该模块的实时更新', 'info')
        return
      }
      await this.refreshSingleModule(itemId)
      this.showFeedback('已恢复该模块的实时更新', 'success')
    },
    async refreshSingleModule(itemId: string) {
      const configId = this.activeConfig?.id
      if (!configId) return
      const res = await getDashboardDataApi(configId)
      const incoming = res.data?.modules?.[itemId]
      if (!incoming) return
      this.moduleData = {
        ...this.moduleData,
        [itemId]: incoming,
      }
    },
    startDashboardStream() {
      this.stopDashboardStream()
      const client = createDashboardStreamClient({
        onStatus: (status: DashboardStreamStatus) => {
          this.dashboardStreamStatus = status
        },
      })
      client.onEvent(this.handleDashboardStreamEvent)
      this.dashboardStreamClient = client
      void client.connect()
    },
    stopDashboardStream() {
      if (this.dashboardStreamRefreshTimer !== null) {
        clearTimeout(this.dashboardStreamRefreshTimer)
        this.dashboardStreamRefreshTimer = null
      }
      if (this.dashboardStreamClient) {
        this.dashboardStreamClient.offEvent(this.handleDashboardStreamEvent)
        this.dashboardStreamClient.close()
        this.dashboardStreamClient = null
      }
    },
    handleDashboardStreamEvent(event: DashboardStreamEvent) {
      if (!event?.type) return
      if (event.type === DASHBOARD_MODULE_DATA_EVENT) {
        this.applyStreamModuleData(event)
        return
      }
      // 节点数/告警数变化的细节已包含在 module_data 推送中；仅在尚未收到推送时兜底刷新
      if (this.dashboardStreamStatus !== 'open') this.scheduleDashboardStreamRefresh()
    },
    applyStreamModuleData(event: DashboardStreamEvent) {
      const configId = this.activeConfig?.id
      if (!configId || Number(event.configId) !== Number(configId)) return
      const incoming = (event.modules || {}) as Record<string, DashboardModuleData>
      const removed = Array.isArray(event.removed) ? (event.removed as string[]) : []
      const next = { ...this.moduleData }
      Object.entries(incoming).forEach(([itemId, data]) => {
        if (this.livePaused[itemId]) return
        next[itemId] = data
      })
      removed.forEach(itemId => { delete next[itemId] })
      this.moduleData = next
    },
    scheduleDashboardStreamRefresh(delay = 250) {
      if (this.dashboardStreamRefreshTimer !== null) return
      this.dashboardStreamRefreshTimer = setTimeout(() => {
        this.dashboardStreamRefreshTimer = null
        if (!this.dashboardStreamClient) return
        if (!this.activeConfig?.id) return
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
        if (this.dataLoading) {
          this.scheduleDashboardStreamRefresh(500)
          return
        }
        void this.loadModuleData({
          background: true,
          respectPaused: true,
        })
      }, delay)
    },
    startDashboardPolling() {
      this.dashboardPoller?.stop()
      this.dashboardPoller = new PollingClient(
        async signal => {
          await this.loadModuleData({
            background: true,
            respectPaused: true,
            signal,
          })
        },
        {
          interval: 30000,
          backoffMultiplier: 2,
          maxInterval: 120000,
          enabled: () => (
            document.visibilityState !== 'hidden'
            && Boolean(this.activeConfig?.id)
            && this.hasEnabledLiveModules
            && !this.dataLoading
            && this.dashboardStreamStatus !== 'open'
          ),
        },
      )
      this.dashboardPoller.start()
    },
    beforeUnload(event: BeforeUnloadEvent): void {
      if (!this.dirty) return
      event.preventDefault()
      event.returnValue = ''
    },
    showFeedback(text: string, color = 'info'): void {
      this.snackbar = { show: true, text, color }
    },
    openScreen() {
      this.$router.push({ name: 'screen' })
    },
  },
})
</script>

<template>
  <div class="custom-dashboard" :class="{ 'custom-dashboard--editing': editMode }">
    <v-skeleton-loader
      v-if="loading"
      type="heading, paragraph, article, article"
    />
    <template v-else>
      <dashboard-toolbar
        :configs="configs"
        :active-id="activeConfig?.id || 0"
        :max-configs="maxConfigs"
        :edit-mode="editMode"
        :dirty="dirty"
        :saving="saving"
        :loading="dataLoading"
        @select-config="selectConfig"
        @new-config="openCreateDialog"
        @rename-config="openRenameDialog"
        @delete-config="deleteConfig"
        @reset-layout="resetToDefaultLayout"
        @toggle-edit="toggleEditMode"
        @save="saveDashboard"
        @refresh-data="loadModuleData"
        @open-screen="openScreen"
      />

      <div class="custom-dashboard__body" :class="{ 'custom-dashboard__body--edit': editMode }">
        <nav v-if="editMode" class="custom-dashboard__edit-dock" aria-label="布局编辑工具">
          <v-btn
            :color="libraryOpen ? 'primary' : undefined"
            prepend-icon="mdi-view-grid-plus-outline"
            size="small"
            :variant="libraryOpen ? 'tonal' : 'text'"
            @click="toggleLibrary"
          >
            模块库
          </v-btn>
          <v-divider vertical />
          <v-btn
            :color="inspectorOpen ? 'primary' : undefined"
            :disabled="!selectedItem"
            prepend-icon="mdi-tune-variant"
            size="small"
            :variant="inspectorOpen ? 'tonal' : 'text'"
            @click="toggleInspector"
          >
            模块设置
          </v-btn>
          <v-divider vertical />
          <div class="custom-dashboard__preview-switch" role="group" :aria-label="$t('screen.editor.liveData')">
            <v-btn
              size="small"
              :color="previewMode === 'live' ? 'primary' : undefined"
              :variant="previewMode === 'live' ? 'tonal' : 'text'"
              prepend-icon="mdi-database-eye-outline"
              @click="previewMode = 'live'"
            >
              {{ $t('screen.editor.liveData') }}
            </v-btn>
            <v-btn
              size="small"
              :color="previewMode === 'sample' ? 'info' : undefined"
              :variant="previewMode === 'sample' ? 'tonal' : 'text'"
              prepend-icon="mdi-flask-outline"
              @click="previewMode = 'sample'"
            >
              {{ $t('screen.editor.sampleData') }}
            </v-btn>
          </div>
          <v-divider vertical />
          <div class="custom-dashboard__history-controls">
            <v-btn
              icon="mdi-undo"
              size="small"
              variant="text"
              :disabled="!canUndo"
              :title="`${$t('screen.editor.undo')} (Ctrl/Cmd+Z)`"
              :aria-label="$t('screen.editor.undo')"
              @click="undoLayout"
            />
            <v-btn
              icon="mdi-redo"
              size="small"
              variant="text"
              :disabled="!canRedo"
              :title="`${$t('screen.editor.redo')} (Ctrl/Cmd+Shift+Z)`"
              :aria-label="$t('screen.editor.redo')"
              @click="redoLayout"
            />
            <v-btn
              v-if="dirty"
              size="small"
              variant="text"
              color="warning"
              prepend-icon="mdi-restore"
              @click="discardChanges"
            >
              {{ $t('screen.editor.discardChanges') }}
            </v-btn>
          </div>
          <span v-if="selectedDefinition" class="custom-dashboard__selection">
            {{ selectedDefinition.presentation?.title || selectedDefinition.title || selectedItem?.moduleType }}
          </span>
        </nav>

        <button
          v-if="editMode && !libraryDrag && (libraryOpen || inspectorOpen)"
          class="custom-dashboard__panel-scrim"
          type="button"
          aria-label="关闭编辑面板"
          @click="closeEditorPanels"
        />

        <dashboard-module-library
          v-if="editMode && libraryOpen"
          class="custom-dashboard__editor-panel"
          :closable="true"
          :modules="modules"
          :layout="layout"
          :class="{ 'custom-dashboard__editor-panel--dragging': libraryDrag }"
          @drag-module="startLibraryDrag"
          @add="addModule"
          @close="libraryOpen = false"
          @feedback="showFeedback"
        />

        <main class="custom-dashboard__canvas">
          <div v-if="!editMode && isLayoutEmpty" class="custom-dashboard__empty sm-panel">
            <StateIllustration name="dashboard-not-configured" />
            <h2>{{ $t('dashboard.customizer.empty.title') }}</h2>
            <p>{{ $t('dashboard.customizer.empty.text') }}</p>
            <v-btn
              color="primary"
              prepend-icon="mdi-tune-variant"
              variant="flat"
              @click="toggleEditMode"
            >
              {{ $t('dashboard.customizer.empty.action') }}
            </v-btn>
          </div>
          <dashboard-canvas
            v-else
            :layout="layout"
            :modules="modules"
            :data-sources="dataSources"
            :module-data="moduleData"
            :edit-mode="editMode"
            :preview-mode="previewMode"
            ref="dashboardCanvas"
            :selected-id="selectedId"
            :live-paused="livePaused"
            @update-layout="handleCanvasLayout"
            @select="selectModule"
            @configure="openModuleInspector"
            @interaction-start="handleCanvasInteractionStart"
            @remove="removeModule"
            @add-module="addModuleFromCanvasDrop"
            @feedback="showFeedback"
            @module-action="handleModuleAction"
          />
        </main>

        <dashboard-inspector
          v-if="editMode && inspectorOpen"
          class="custom-dashboard__editor-panel"
          :closable="true"
          :item="selectedItem"
          :definition="selectedDefinition"
          :data-source="selectedDataSource"
          @close="inspectorOpen = false"
          @update-item="updateItem"
          @remove="removeModule"
        />
      </div>
    </template>

    <v-dialog v-model="createDialog" width="420">
      <v-card>
        <v-card-title>{{ $t('dashboard.customizer.dialogs.createTitle') }}</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="nameDraft"
            autofocus
            :label="$t('common.fields.name')"
            maxlength="64"
            variant="outlined"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="createDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" @click="createConfig">{{ $t('common.actions.create') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="renameDialog" width="420">
      <v-card>
        <v-card-title>{{ $t('dashboard.customizer.dialogs.renameTitle') }}</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="nameDraft"
            autofocus
            :label="$t('common.fields.name')"
            maxlength="64"
            variant="outlined"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="renameDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" @click="renameConfig">{{ $t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-snackbar
      v-model="snackbar.show"
      :color="snackbar.color"
      location="bottom right"
      timeout="2600"
    >
      {{ snackbar.text }}
    </v-snackbar>
  </div>
</template>

<style scoped>
.custom-dashboard {
  width: min(var(--sm-page-max-width), 100%);
  margin: 0 auto;
}

.custom-dashboard__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
}

.custom-dashboard__body--edit {
  position: relative;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: 8px;
  overflow: visible;
  padding-bottom: 4px;
}

.custom-dashboard__edit-dock {
  display: flex;
  align-items: center;
  gap: 4px;
  min-height: 42px;
  padding: 4px 6px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 7px;
  background: rgb(var(--v-theme-surface));
}

.custom-dashboard__edit-dock .v-divider {
  height: 22px;
  margin: 0 2px;
}

.custom-dashboard__preview-switch,
.custom-dashboard__history-controls {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.custom-dashboard__selection {
  min-width: 0;
  margin-left: auto;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.custom-dashboard__panel-scrim {
  position: fixed;
  z-index: 1090;
  inset: 0;
  border: 0;
  background: rgba(0, 0, 0, 0.22);
}

.custom-dashboard__editor-panel {
  position: fixed;
  z-index: 1100;
  top: 76px;
  right: 16px;
  bottom: 16px;
  width: min(340px, calc(100vw - 32px));
  max-height: calc(100vh - 92px);
  overflow: auto;
  animation: inspector-slide-in 0.18s ease both;
}

.custom-dashboard__editor-panel--dragging {
  pointer-events: none;
  opacity: 0;
  animation: none;
  transition: opacity 140ms ease;
}

.custom-dashboard__canvas {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.custom-dashboard__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 420px;
  padding: 32px;
  color: rgba(var(--v-theme-on-surface), 0.64);
  text-align: center;
}

.custom-dashboard__empty h2 {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.86);
  font-size: 22px;
  font-weight: 700;
  letter-spacing: 0;
}

.custom-dashboard__empty p {
  max-width: 420px;
  margin: 0 0 4px;
  font-size: 14px;
  line-height: 1.7;
}

@keyframes inspector-slide-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes editor-sheet-up {
  from {
    opacity: 0;
    transform: translateY(100%);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 900px) {
  .custom-dashboard__editor-panel {
    top: auto;
    right: 0;
    bottom: 0;
    left: 0;
    width: 100%;
    height: min(52dvh, 480px);
    max-height: min(52dvh, 480px);
    border-right: 0;
    border-bottom: 0;
    border-left: 0;
    border-radius: 10px 10px 0 0;
    box-shadow: 0 -10px 28px rgba(0, 0, 0, 0.16);
    animation: editor-sheet-up 0.2s ease-out both;
    overscroll-behavior: contain;
  }

  .custom-dashboard__editor-panel::before {
    position: absolute;
    z-index: 2;
    top: 7px;
    left: 50%;
    width: 42px;
    height: 4px;
    border-radius: 2px;
    background: rgba(var(--v-theme-on-surface), 0.2);
    content: "";
    transform: translateX(-50%);
  }

  .custom-dashboard__panel-scrim {
    bottom: min(52dvh, 480px);
    background: transparent;
  }
}

:global(body.dashboard-layout-editing .agent-chat-dock__launcher) {
  opacity: 0 !important;
  pointer-events: none !important;
}

@media (max-width: 560px) {
  .custom-dashboard__edit-dock {
    position: sticky;
    z-index: 20;
    top: 4px;
  }

  .custom-dashboard__selection {
    display: none;
  }

  .custom-dashboard__edit-dock .v-btn {
    flex: 1 1 0;
  }

  .custom-dashboard__empty {
    min-height: 320px;
    padding: 24px 16px;
  }

  .custom-dashboard__empty h2 {
    font-size: 20px;
  }
}
</style>

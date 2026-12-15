<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import { clampItemToGrid, findOpenSlot } from '@/modules/dashboard/layout'
import {
  categoryLabel,
  definitionColor,
  definitionIcon,
  definitionTitle,
  moduleSourceLabel,
} from '@/modules/dashboard/metadata'

export default defineComponent({
  name: 'DashboardModuleLibrary',
  props: {
    modules: {
      type: Array,
      default: () => [],
    },
    layout: {
      type: Object,
      required: true,
    },
    closable: {
      type: Boolean,
      default: false,
    },
  },
  emits: ['add', 'feedback', 'close'],
  data() {
    return {
      search: '',
      category: 'all',
      draggingModuleType: '',
    }
  },
  computed: {
    categories() {
      const set = new Set(this.modules.map(item => item.presentation?.category || 'system'))
      return [
        { value: 'all', label: '全部' },
        ...Array.from(set).sort().map(value => ({ value, label: categoryLabel(value) })),
      ]
    },
    filteredModules() {
      const keyword = this.search.trim().toLowerCase()
      return this.modules.filter(item => {
        const title = definitionTitle(item).toLowerCase()
        const category = item.presentation?.category || 'system'
        const inCategory = this.category === 'all' || category === this.category
        const source = moduleSourceLabel(item).toLowerCase()
        return inCategory && (!keyword || title.includes(keyword) || source.includes(keyword))
      })
    },
    usedTypes() {
      return new Set((this.layout.modules || []).map(item => item.moduleType))
    },
  },
  methods: {
    defaultSize(definition) {
      const item = clampItemToGrid({
        moduleType: definition.moduleType,
        w: definition.layoutConstraints?.defaultW,
        h: definition.layoutConstraints?.defaultH,
      }, definition.layoutConstraints || {})
      return { defaultW: item.w, defaultH: item.h }
    },
    createModuleItem(definition, slot) {
      const size = this.defaultSize(definition)
      const defaultMode = definition.presentation?.defaultDisplayMode || definition.displayModes?.[0]?.mode || 'card'
      const idPart = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}.${Math.random().toString(36).slice(2, 8)}`
      return {
        id: `${definition.moduleType}.${idPart}`,
        moduleType: definition.moduleType,
        x: slot.x,
        y: slot.y,
        w: size.defaultW,
        h: size.defaultH,
        displayMode: defaultMode,
        displayConfig: {
          color: definitionColor(definition),
          icon: definitionIcon(definition),
          density: definition.presentation?.density || 'comfortable',
        },
        dataConfig: {},
        hidden: false,
      }
    },
    addModule(definition, preferred = null) {
      const size = this.defaultSize(definition)
      const slot = findOpenSlot(size.defaultW, size.defaultH, this.layout.modules || [], preferred)
      if (!slot) {
        this.$emit('feedback', '当前空间不足，无法添加模块')
        return
      }
      this.$emit('add', this.createModuleItem(definition, slot))
    },
    startDrag(definition, event) {
      this.draggingModuleType = definition.moduleType
      const payload = JSON.stringify({ moduleType: definition.moduleType })
      event.dataTransfer.effectAllowed = 'copy'
      event.dataTransfer.setData('application/x-dashboard-module', payload)
      event.dataTransfer.setData('text/plain', definitionTitle(definition))
    },
    endDrag() {
      this.draggingModuleType = ''
    },
    colorFor(definition) {
      return definitionColor(definition)
    },
    iconFor(definition) {
      return definitionIcon(definition)
    },
    titleFor(definition) {
      return definitionTitle(definition)
    },
    sourceFor(definition) {
      return moduleSourceLabel(definition)
    },
  },
})
</script>

<template>
  <aside class="dashboard-library">
    <div class="dashboard-library__header">
      <div>
        <h2>添加仪表盘模块</h2>
      </div>
      <v-btn
        v-if="closable"
        icon="mdi-close"
        size="small"
        variant="text"
        aria-label="关闭模块库"
        @click="$emit('close')"
      />
    </div>

    <v-text-field
      v-model="search"
      density="compact"
      hide-details
      prepend-inner-icon="mdi-magnify"
      placeholder="搜索模块"
      variant="outlined"
    />

    <v-chip-group
      v-model="category"
      class="dashboard-library__categories"
      mandatory
      selected-class="dashboard-library__category--active"
    >
      <v-chip
        v-for="item in categories"
        :key="item.value"
        :value="item.value"
        size="small"
        variant="tonal"
      >
        {{ item.label }}
      </v-chip>
    </v-chip-group>

    <div class="dashboard-library__list">
      <button
        v-for="module in filteredModules"
        :key="module.moduleType"
        class="dashboard-library__item"
        :class="{
          'dashboard-library__item--dragging': draggingModuleType === module.moduleType,
          'dashboard-library__item--used': usedTypes.has(module.moduleType),
        }"
        type="button"
        draggable="true"
        @click="addModule(module)"
        @dragstart="startDrag(module, $event)"
        @dragend="endDrag"
      >
        <span class="dashboard-library__icon" :class="`dashboard-library__icon--${colorFor(module)}`">
          <v-icon :icon="iconFor(module)" size="19" />
        </span>
        <span class="dashboard-library__copy">
          <span class="dashboard-library__title-row">
            <strong>{{ titleFor(module) }}</strong>
            <em class="dashboard-library__size-badge">
              {{ defaultSize(module).defaultW }}×{{ defaultSize(module).defaultH }}
            </em>
            <em v-if="usedTypes.has(module.moduleType)" class="dashboard-library__used-badge">已添加</em>
          </span>
          <span>{{ module.description || module.presentation?.description || sourceFor(module) }}</span>
        </span>
        <v-icon icon="mdi-plus" size="18" aria-hidden="true" />
      </button>
    </div>
  </aside>
</template>

<style scoped>
.dashboard-library {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  padding: 16px;
  border: 1px solid rgba(var(--v-border-color), 0.2);
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  box-shadow: none;
}

.dashboard-library__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.dashboard-library__header p {
  margin: 0 0 4px;
  color: rgba(var(--v-theme-on-surface), 0.5);
  font-size: 12px;
  font-weight: 600;
}

.dashboard-library__header h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0;
  line-height: 1.25;
}

.dashboard-library__categories {
  flex: 0 0 auto;
  margin: -2px 0;
}

.dashboard-library :deep(.v-input) {
  flex: 0 0 auto;
}

.dashboard-library__categories :deep(.v-chip) {
  transition: transform 0.15s ease;
}

.dashboard-library__categories :deep(.v-chip--selected) {
  transform: scale(1.05);
}

.dashboard-library :deep(.v-field--focused) {
  box-shadow: 0 0 0 3px rgba(var(--v-theme-primary), 0.12);
}

.dashboard-library__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: calc(100vh - 278px);
  min-height: 280px;
  overflow: auto;
  padding-right: 2px;
}

.dashboard-library__item {
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 56px;
  padding: 8px 10px;
  border: 1px solid rgba(var(--v-border-color), 0.08);
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.12);
  color: rgb(var(--v-theme-on-surface));
  cursor: pointer;
  text-align: left;
  overflow: hidden;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.dashboard-library__item::before {
  position: absolute;
  top: 8px;
  bottom: 8px;
  left: 0;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: rgb(var(--v-theme-primary));
  content: "";
  opacity: 0;
  transform: scaleY(0);
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.dashboard-library__item:hover {
  border-color: rgba(var(--v-theme-primary), 0.3);
  background: rgba(var(--v-theme-primary), 0.06);
}

.dashboard-library__item--dragging {
  border-color: rgba(var(--v-theme-primary), 0.45);
  background: rgba(var(--v-theme-primary), 0.1);
  opacity: 0.72;
}

.dashboard-library__item:hover::before {
  opacity: 1;
  transform: scaleY(1);
}

.dashboard-library__item:hover .v-icon:last-child {
  transform: rotate(90deg);
}

.dashboard-library__item .v-icon:last-child {
  transition: transform 0.25s ease;
  opacity: 0.5;
}

.dashboard-library__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
  transition: transform 0.2s ease;
}

.dashboard-library__icon--secondary {
  background: rgba(var(--v-theme-secondary), 0.12);
  color: rgb(var(--v-theme-secondary));
}

.dashboard-library__icon--success {
  background: rgba(var(--v-theme-success), 0.12);
  color: rgb(var(--v-theme-success));
}

.dashboard-library__icon--warning {
  background: rgba(var(--v-theme-warning), 0.14);
  color: rgb(var(--v-theme-warning));
}

.dashboard-library__icon--error {
  background: rgba(var(--v-theme-error), 0.12);
  color: rgb(var(--v-theme-error));
}

.dashboard-library__icon--info {
  background: rgba(var(--v-theme-info), 0.12);
  color: rgb(var(--v-theme-info));
}

.dashboard-library__copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.dashboard-library__title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.dashboard-library__copy strong,
.dashboard-library__copy > span:last-child {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dashboard-library__copy strong {
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.3;
}

.dashboard-library__size-badge {
  flex: 0 0 auto;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 10px;
  font-style: normal;
  font-variant-numeric: tabular-nums;
  line-height: 1.35;
}

.dashboard-library__used-badge {
  flex: 0 0 auto;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(var(--v-theme-success), 0.12);
  color: rgb(var(--v-theme-success));
  font-size: 10px;
  font-style: normal;
  font-weight: 600;
  line-height: 1.35;
}

.dashboard-library__copy > span:last-child {
  color: rgba(var(--v-theme-on-surface), 0.54);
  font-size: 11.5px;
  line-height: 1.35;
}

@media (max-width: 900px) {
  .dashboard-library {
    height: 100%;
    max-height: none;
    gap: 8px;
    padding: 20px 10px calc(8px + env(safe-area-inset-bottom));
    overflow: hidden;
  }

  .dashboard-library__header p {
    display: none;
  }

  .dashboard-library__categories {
    flex: 0 0 auto;
    overflow-x: auto;
  }

  .dashboard-library__categories :deep(.v-slide-group__content) {
    flex-wrap: nowrap;
  }

  .dashboard-library__list {
    flex: 1 1 auto;
    max-height: none;
    min-height: 0;
    overscroll-behavior: contain;
  }
}

</style>

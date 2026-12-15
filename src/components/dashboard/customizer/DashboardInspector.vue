<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import {
  DENSITY_OPTIONS,
  FIELD_ALIGN_OPTIONS,
  FIELD_WIDTH_OPTIONS,
  colorOptions,
  definitionTitle,
  iconOptions,
  sourceFields,
} from '@/modules/dashboard/metadata'
import { clampItemToGrid, clampSize, visualConstraints } from '@/modules/dashboard/layout'

export default defineComponent({
  name: 'DashboardInspector',
  props: {
    item: {
      type: Object,
      default: null,
    },
    definition: {
      type: Object,
      default: null,
    },
    dataSource: {
      type: Object,
      default: null,
    },
    closable: {
      type: Boolean,
      default: false,
    },
  },
  emits: ['update-item', 'remove', 'close'],
  data() {
    return {
      activeTab: 'appearance',
    }
  },
  computed: {
    title() {
      return this.item ? definitionTitle(this.definition) : '模块设置'
    },
    displayModes() {
      return (this.definition?.displayModes || []).map(item => ({
        title: item.label || item.mode,
        value: item.mode,
        icon: item.icon || 'mdi-view-dashboard-outline',
      }))
    },
    colors() {
      return colorOptions()
    },
    icons() {
      return iconOptions()
    },
    densities() {
      return DENSITY_OPTIONS
    },
    alignments() {
      return FIELD_ALIGN_OPTIONS
    },
    widths() {
      return FIELD_WIDTH_OPTIONS
    },
    fields() {
      return sourceFields(this.dataSource, this.item?.dataConfig)
    },
    layoutLimits() {
      const constraints = visualConstraints(
        this.item?.moduleType,
        this.definition?.layoutConstraints || {},
      )
      return clampSize(this.item || {}, constraints)
    },
    selectedFields: {
      get() {
        return this.fields.filter(item => item.selected).map(item => item.key)
      },
      set(value) {
        this.patchItem({
          dataConfig: {
            ...(this.item.dataConfig || {}),
            fields: value,
          },
        })
      },
    },
    sortOptions() {
      return (this.dataSource?.sortOptions || []).map(item => ({
        title: item.label || item.key,
        value: item.key,
      }))
    },
    limitValue: {
      get() {
        return Number(this.item?.dataConfig?.limit || this.dataSource?.defaultLimit || 6)
      },
      set(value) {
        this.patchItem({
          dataConfig: {
            ...(this.item.dataConfig || {}),
            limit: Number(value),
          },
        })
      },
    },
  },
  methods: {
    patchItem(patch) {
      if (!this.item) return
      const merged = {
        ...this.item,
        ...patch,
        displayConfig: {
          ...(this.item.displayConfig || {}),
          ...(patch.displayConfig || {}),
        },
        dataConfig: {
          ...(this.item.dataConfig || {}),
          ...(patch.dataConfig || {}),
        },
      }
      this.$emit('update-item', clampItemToGrid(merged, this.definition?.layoutConstraints || {}))
    },
    patchDisplayConfig(patch) {
      this.patchItem({ displayConfig: patch })
    },
    patchDataConfig(patch) {
      this.patchItem({ dataConfig: patch })
    },
    fieldConfig(field) {
      return this.item?.displayConfig?.fields?.[field.key] || {}
    },
    patchField(field, patch) {
      const currentFields = this.item?.displayConfig?.fields || {}
      this.patchDisplayConfig({
        fields: {
          ...currentFields,
          [field.key]: {
            ...(currentFields[field.key] || {}),
            ...patch,
          },
        },
      })
    },
  },
})
</script>

<template>
  <aside class="dashboard-inspector">
    <div class="dashboard-inspector__header">
      <div>
        <h2>{{ title }}</h2>
      </div>
      <div class="dashboard-inspector__header-actions">
        <v-btn
          v-if="item"
          icon="mdi-delete-outline"
          color="error"
          size="small"
          variant="text"
          aria-label="删除当前模块"
          @click="$emit('remove', item.id)"
        />
        <v-btn
          v-if="closable"
          icon="mdi-close"
          size="small"
          variant="text"
          aria-label="关闭模块设置"
          @click="$emit('close')"
        />
      </div>
    </div>

    <div v-if="!item" class="dashboard-inspector__empty">
      <v-icon icon="mdi-cursor-default-click-outline" size="28" />
      <span>选择一个模块后可配置显示方式、字段、颜色和尺寸。</span>
    </div>

    <template v-else>
      <v-tabs
        v-model="activeTab"
        class="dashboard-inspector__tabs"
        density="compact"
        grow
      >
        <v-tab value="appearance">
          <v-icon icon="mdi-palette-outline" size="16" start />
          外观
        </v-tab>
        <v-tab value="data">
          <v-icon icon="mdi-database-outline" size="16" start />
          数据
        </v-tab>
        <v-tab value="layout">
          <v-icon icon="mdi-resize" size="16" start />
          布局
        </v-tab>
      </v-tabs>

      <v-window v-model="activeTab" class="dashboard-inspector__window" :touch="false">
        <v-window-item value="appearance">
          <div class="dashboard-inspector__section">
            <v-select
              :model-value="item.displayMode"
              :items="displayModes"
              density="compact"
              hide-details
              item-title="title"
              item-value="value"
              label="显示方式"
              variant="outlined"
              @update:model-value="patchItem({ displayMode: $event })"
            >
              <template #selection="{ item: modeItem }">
                <v-icon :icon="modeItem.icon || 'mdi-view-dashboard-outline'" size="18" class="mr-2" />
                {{ modeItem.title }}
              </template>
              <template #item="{ props, item: modeItem }">
                <v-list-item v-bind="props">
                  <template #prepend>
                    <v-icon :icon="modeItem.icon || 'mdi-view-dashboard-outline'" size="18" />
                  </template>
                </v-list-item>
              </template>
            </v-select>

            <div class="dashboard-inspector__color-grid">
              <label>主题色</label>
              <div class="dashboard-inspector__swatches">
                <button
                  v-for="c in colors"
                  :key="c.value"
                  class="dashboard-inspector__swatch"
                  :class="[
                    `dashboard-inspector__swatch--${c.value}`,
                    { 'dashboard-inspector__swatch--active': (item.displayConfig?.color || definition?.presentation?.color || 'primary') === c.value }
                  ]"
                  type="button"
                  :title="c.label"
                  @click="patchDisplayConfig({ color: c.value })"
                />
              </div>
            </div>

            <v-select
              :model-value="item.displayConfig?.icon || definition?.presentation?.icon || 'mdi-view-dashboard-outline'"
              :items="icons"
              density="compact"
              hide-details
              item-title="label"
              item-value="value"
              label="图标"
              variant="outlined"
              @update:model-value="patchDisplayConfig({ icon: $event })"
            >
              <template #selection="{ item: iconItem }">
                <v-icon :icon="iconItem.value" size="18" class="mr-2" />
                {{ iconItem.label }}
              </template>
              <template #item="{ props, item: iconItem }">
                <v-list-item v-bind="props" :prepend-icon="iconItem.value" />
              </template>
            </v-select>

            <v-select
              :model-value="item.displayConfig?.density || definition?.presentation?.density || 'comfortable'"
              :items="densities"
              density="compact"
              hide-details
              item-title="label"
              item-value="value"
              label="显示密度"
              variant="outlined"
              @update:model-value="patchDisplayConfig({ density: $event })"
            />
          </div>
        </v-window-item>

        <v-window-item value="data">
          <div class="dashboard-inspector__section">
            <v-select
              v-if="fields.length > 0"
              v-model="selectedFields"
              :items="fields"
              chips
              closable-chips
              density="compact"
              hide-details
              item-title="label"
              item-value="key"
              label="展示字段"
              multiple
              variant="outlined"
            />

            <div v-if="fields.length > 0" class="dashboard-inspector__fields">
              <v-expansion-panels variant="accordion">
                <v-expansion-panel
                  v-for="field in fields"
                  :key="field.key"
                >
                  <v-expansion-panel-title>
                    <div class="dashboard-inspector__field-title">
                      <v-icon :icon="field.icon || 'mdi-circle-small'" size="17" />
                      <span>{{ fieldConfig(field).label || field.label }}</span>
                    </div>
                  </v-expansion-panel-title>
                  <v-expansion-panel-text>
                    <div class="dashboard-inspector__field-form">
                      <v-text-field
                        :model-value="fieldConfig(field).label || field.label"
                        density="compact"
                        hide-details
                        label="标签"
                        maxlength="32"
                        variant="outlined"
                        @update:model-value="patchField(field, { label: $event })"
                      />
                      <v-text-field
                        :model-value="fieldConfig(field).unit || field.unit"
                        density="compact"
                        hide-details
                        label="单位"
                        maxlength="16"
                        variant="outlined"
                        @update:model-value="patchField(field, { unit: $event })"
                      />
                      <v-text-field
                        :model-value="fieldConfig(field).precision ?? field.precision ?? 0"
                        :min="0"
                        :max="6"
                        density="compact"
                        hide-details
                        label="精度"
                        type="number"
                        variant="outlined"
                        @update:model-value="patchField(field, { precision: Number($event) })"
                      />
                      <v-select
                        :model-value="fieldConfig(field).color || field.color || 'primary'"
                        :items="colors"
                        density="compact"
                        hide-details
                        item-title="label"
                        item-value="value"
                        label="状态色"
                        variant="outlined"
                        @update:model-value="patchField(field, { color: $event })"
                      />
                      <v-select
                        :model-value="fieldConfig(field).align || field.align || 'start'"
                        :items="alignments"
                        density="compact"
                        hide-details
                        item-title="label"
                        item-value="value"
                        label="对齐"
                        variant="outlined"
                        @update:model-value="patchField(field, { align: $event })"
                      />
                      <v-select
                        :model-value="fieldConfig(field).width || field.width || 'auto'"
                        :items="widths"
                        density="compact"
                        hide-details
                        item-title="label"
                        item-value="value"
                        label="列宽"
                        variant="outlined"
                        @update:model-value="patchField(field, { width: $event })"
                      />
                    </div>
                  </v-expansion-panel-text>
                </v-expansion-panel>
              </v-expansion-panels>
            </div>

            <div class="dashboard-inspector__grid" v-if="dataSource">
              <v-text-field
                v-model="limitValue"
                :min="1"
                :max="50"
                density="compact"
                hide-details
                label="数量"
                type="number"
                variant="outlined"
              />
              <v-select
                v-if="sortOptions.length > 0"
                :model-value="item.dataConfig?.sortBy || dataSource.defaultSort || ''"
                :items="sortOptions"
                clearable
                density="compact"
                hide-details
                item-title="title"
                item-value="value"
                label="排序"
                variant="outlined"
                @update:model-value="patchDataConfig({ sortBy: $event || '' })"
              />
            </div>

            <div v-if="!dataSource && fields.length === 0" class="dashboard-inspector__empty-tab">
              <v-icon icon="mdi-database-off-outline" size="22" />
              <span>该模块无可配置数据源</span>
            </div>
          </div>
        </v-window-item>

        <v-window-item value="layout">
          <div class="dashboard-inspector__section">
            <div class="dashboard-inspector__grid">
              <v-text-field
                :model-value="item.w"
                :min="layoutLimits.minW"
                :max="layoutLimits.maxW"
                density="compact"
                hide-details
                label="宽度"
                type="number"
                variant="outlined"
                @update:model-value="patchItem({ w: Number($event) })"
              />
              <v-text-field
                :model-value="item.h"
                :min="layoutLimits.minH"
                :max="layoutLimits.maxH"
                density="compact"
                hide-details
                label="高度"
                type="number"
                variant="outlined"
                @update:model-value="patchItem({ h: Number($event) })"
              />
            </div>

            <v-switch
              :model-value="item.hidden"
              color="primary"
              density="compact"
              hide-details
              inset
              label="在查看模式隐藏"
              @update:model-value="patchItem({ hidden: $event })"
            />
          </div>
        </v-window-item>
      </v-window>
    </template>
  </aside>
</template>

<style scoped>
.dashboard-inspector {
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

.dashboard-inspector__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.dashboard-inspector__header-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}

.dashboard-inspector__header p {
  margin: 0 0 4px;
  color: rgba(var(--v-theme-on-surface), 0.5);
  font-size: 12px;
  font-weight: 600;
}

.dashboard-inspector__header h2 {
  margin: 0;
  overflow: hidden;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dashboard-inspector__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  min-height: 120px;
  padding: 32px 20px;
  border: 1px dashed rgba(var(--v-border-color), 0.15);
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.04);
  color: rgba(var(--v-theme-on-surface), 0.45);
  font-size: 13px;
  line-height: 1.45;
  text-align: center;
}

.dashboard-inspector__tabs {
  flex: 0 0 auto;
  margin: 0 -4px;
}

.dashboard-inspector__tabs :deep(.v-tab) {
  min-width: 0;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0;
  text-transform: none;
}

.dashboard-inspector__window {
  flex: 0 0 auto;
  min-height: 0;
}

.dashboard-inspector__window :deep(.v-window__container) {
  min-height: 0;
}

.dashboard-inspector__window :deep(.v-window-item--active) {
  min-height: 0;
}

.dashboard-inspector__section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 4px;
}

.dashboard-inspector__color-grid {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.dashboard-inspector__color-grid label {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 600;
}

.dashboard-inspector__swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.dashboard-inspector__swatch {
  display: inline-block;
  width: 24px;
  height: 24px;
  border: 2px solid transparent;
  border-radius: 6px;
  background: rgb(var(--v-theme-primary));
  cursor: pointer;
  transition: transform var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)), opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.dashboard-inspector__swatch:hover {
  transform: scale(1.2);
}

.dashboard-inspector__swatch--active {
  border-color: rgb(var(--v-theme-on-surface));
  transform: scale(1.15);
}

.dashboard-inspector__swatch--secondary {
  background: rgb(var(--v-theme-secondary));
}

.dashboard-inspector__swatch--success {
  background: rgb(var(--v-theme-success));
}

.dashboard-inspector__swatch--warning {
  background: rgb(var(--v-theme-warning));
}

.dashboard-inspector__swatch--error {
  background: rgb(var(--v-theme-error));
}

.dashboard-inspector__swatch--info {
  background: rgb(var(--v-theme-info));
}

.dashboard-inspector__swatch--surface,
.dashboard-inspector__swatch--surface-variant {
  border: 2px solid rgba(var(--v-border-color), 0.2);
  background: rgb(var(--v-theme-surface-variant));
}

.dashboard-inspector__swatch--surface.dashboard-inspector__swatch--active,
.dashboard-inspector__swatch--surface-variant.dashboard-inspector__swatch--active {
  border-color: rgb(var(--v-theme-on-surface));
}

.dashboard-inspector__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.dashboard-inspector__fields {
  max-height: 360px;
  overflow: auto;
}

.dashboard-inspector__fields :deep(.v-expansion-panel) {
  border-radius: 8px !important;
  margin-bottom: 4px;
}

.dashboard-inspector__field-title {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 8px;
}

.dashboard-inspector__field-title span {
  overflow: hidden;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dashboard-inspector__field-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}

.dashboard-inspector__empty-tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 24px 12px;
  color: rgba(var(--v-theme-on-surface), 0.4);
  font-size: 13px;
}

@media (max-width: 900px) {
  .dashboard-inspector {
    height: 100%;
    max-height: none;
    gap: 8px;
    padding: 20px 10px calc(8px + env(safe-area-inset-bottom));
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .dashboard-inspector__header p {
    display: none;
  }

  .dashboard-inspector__header h2 {
    font-size: 15px;
  }

  .dashboard-inspector__tabs {
    margin: 0;
    padding: 2px;
    border-radius: 7px;
    background: rgba(var(--v-theme-surface-variant), 0.42);
  }

  .dashboard-inspector__tabs :deep(.v-tab) {
    min-height: 34px;
    border-radius: 5px;
  }

  .dashboard-inspector__tabs :deep(.v-tab--selected) {
    background: rgb(var(--v-theme-surface));
  }

  .dashboard-inspector__tabs :deep(.v-tab__slider) {
    display: none;
  }

  .dashboard-inspector__window {
    flex: 1 1 auto;
    overflow-y: auto;
  }

  .dashboard-inspector__fields {
    max-height: none;
  }
}

@media (max-width: 520px) {
  .dashboard-inspector__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

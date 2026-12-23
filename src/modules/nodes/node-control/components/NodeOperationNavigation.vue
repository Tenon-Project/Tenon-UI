<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import {
  NODE_OPERATION_GROUPS,
  NODE_OPERATION_GROUP_LABEL_KEYS,
  NODE_OPERATION_SPECS,
  isNodeOperationVisible,
} from '../operations/registry'

/** 收起为图标栏的宽度阈值，必须与样式表里的媒体查询断点一致。 */
const ICON_RAIL_MAX_WIDTH = 1100

const props = defineProps<{
  activeOperationId: string
  effectivePermissions?: readonly string[] | null
  /** 节点侧功能开关（safe flag）：用于隐藏节点本身未开启的功能域。 */
  safeFlags?: Readonly<Record<string, unknown>> | null
}>()

const emit = defineEmits<{
  select: [operationId: string]
}>()

const { t } = useI18n()
const showLabels = ref(true)
const safeFlagsMenuOpen = ref(false)

// 用与 CSS 完全相同的媒体查询判断，避免 Vuetify 断点与样式表断点各自为政
// 导致「文字该隐藏却仍渲染」或反之。
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const query = window.matchMedia(`(min-width: ${ICON_RAIL_MAX_WIDTH + 1}px)`)
  showLabels.value = query.matches
  const onChange = (event: MediaQueryListEvent) => { showLabels.value = event.matches }
  query.addEventListener('change', onChange)
  onUnmounted(() => query.removeEventListener('change', onChange))
}

const operationsForGroup = (group: typeof NODE_OPERATION_GROUPS[number]) => (
  NODE_OPERATION_SPECS.filter(
    (spec) => spec.group === group
      && isNodeOperationVisible(spec, props.effectivePermissions, props.safeFlags),
  )
)

const disabledSafeFlagSpecs = computed(() => {
  if (!props.safeFlags) return []
  return NODE_OPERATION_SPECS.filter(
    (spec) => spec.requiredSafeFlags && spec.requiredSafeFlags.length > 0
      && !spec.requiredSafeFlags.some((flag) => props.safeFlags?.[flag] === true),
  )
})

const onMobileChange = (event: Event) => {
  emit('select', (event.target as HTMLSelectElement).value)
}
</script>

<template>
  <div class="node-operation-navigation">
    <div class="node-operation-navigation__mobile">
      <label for="node-operation-select">
        {{ $t('navigation.ariaLabel') }}
      </label>
      <select
        id="node-operation-select"
        data-testid="mobile-operation-select"
        :value="activeOperationId"
        @change="onMobileChange"
      >
        <optgroup
          v-for="group in NODE_OPERATION_GROUPS"
          :key="group"
          :label="t(NODE_OPERATION_GROUP_LABEL_KEYS[group])"
        >
          <option
            v-for="operation in operationsForGroup(group)"
            :key="operation.id"
            :value="operation.id"
          >
            {{ $t(operation.labelKey) }}
          </option>
        </optgroup>
      </select>
    </div>

    <nav class="node-operation-navigation__desktop" :aria-label="$t('navigation.ariaLabel')">
      <section v-for="group in NODE_OPERATION_GROUPS" :key="group" v-show="operationsForGroup(group).length > 0">
        <h3 v-show="showLabels">{{ $t(NODE_OPERATION_GROUP_LABEL_KEYS[group]) }}</h3>
        <v-tooltip
          v-for="operation in operationsForGroup(group)"
          :key="operation.id"
          location="end"
          :disabled="showLabels"
        >
          <template #activator="{ props: tooltipProps }">
            <button
              v-bind="tooltipProps"
              type="button"
              :data-operation-id="operation.id"
              :class="{ 'node-operation-navigation__button--active': operation.id === activeOperationId }"
              :aria-current="operation.id === activeOperationId ? 'page' : undefined"
              :aria-label="$t(operation.labelKey)"
              @click="emit('select', operation.id)"
            >
              <v-icon :icon="operation.icon" size="19" />
              <!--
                图标栏模式不渲染文字：用 CSS 裁切会让被裁掉的文本仍参与布局，
                既污染无障碍树也触发布局溢出检查。
              -->
              <span v-if="showLabels">{{ $t(operation.labelKey) }}</span>
            </button>
          </template>
          <span aria-hidden="true">{{ $t(operation.labelKey) }}</span>
        </v-tooltip>
      </section>
      <v-menu
        v-if="disabledSafeFlagSpecs.length > 0"
        v-model="safeFlagsMenuOpen"
        :close-on-content-click="false"
        location="end bottom"
      >
        <template #activator="{ props: hintProps }">
          <button
            v-bind="hintProps"
            type="button"
            class="node-operation-navigation__safe-hint"
            :class="{ 'node-operation-navigation__safe-hint--compact': !showLabels }"
            data-testid="safe-flags-hidden-hint"
            :aria-label="$t('node.control.header.safeFlagsHidden', { count: disabledSafeFlagSpecs.length })"
            :title="$t('node.control.header.safeFlagsHidden', { count: disabledSafeFlagSpecs.length })"
          >
            <v-icon icon="mdi-lock-outline" size="15" />
            <span v-if="showLabels">{{ $t('node.control.header.safeFlagsHidden', { count: disabledSafeFlagSpecs.length }) }}</span>
          </button>
        </template>
        <v-card width="330" class="pa-3 node-operation-navigation__safe-popover" data-testid="safe-flags-popover">
          <div class="node-operation-navigation__safe-popover-title">
            <v-icon icon="mdi-shield-lock-outline" size="16" color="warning" />
            <span>{{ $t('node.control.header.safeFlagsPopoverTitle') }}</span>
          </div>
          <p class="node-operation-navigation__safe-popover-guide">
            {{ $t('node.control.header.safeFlagsEnableGuide') }}
          </p>
          <div class="node-operation-navigation__safe-list">
            <div
              v-for="spec in disabledSafeFlagSpecs"
              :key="spec.id"
              class="node-operation-navigation__safe-item"
              :data-safe-flag-op="spec.id"
            >
              <div class="node-operation-navigation__safe-item-name">
                <v-icon :icon="spec.icon" size="15" />
                <span>{{ $t(spec.labelKey) }}</span>
              </div>
              <div class="node-operation-navigation__safe-item-flags">
                <code v-for="flag in (spec.requiredSafeFlags || [])" :key="flag">{{ flag }} = true</code>
              </div>
            </div>
          </div>
          <div class="node-operation-navigation__safe-popover-footer">
            {{ $t('node.control.header.safeFlagsConfigHint') }}
          </div>
        </v-card>
      </v-menu>
    </nav>
  </div>
</template>

<style scoped>
/*
 * 导航列是工作区 body 的左侧 grid 项。滚动放在这一层：
 * grid 项会被拉伸到行高，因此它自带确定高度，能可靠地约束内部导航。
 * （在导航自身上用 sticky + 百分比 max-height 时，百分比高度在 grid
 * 拉伸上下文中不解析，导致内容溢出被父级 clip 裁掉且无法滚动。）
 */
.node-operation-navigation {
  display: flex;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
}

.node-operation-navigation__desktop {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
  padding: 16px 12px;
  border-right: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background: rgba(var(--v-theme-surface-variant), 0.18);
}

.node-operation-navigation__desktop h3 {
  margin: 0;
  padding: 0 10px 5px;
  color: rgba(var(--v-theme-on-surface), 0.54);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.node-operation-navigation__desktop button {
  display: flex;
  align-items: center;
  width: 100%;
  min-inline-size: 0;
  gap: 10px;
  padding: 9px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.76);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.node-operation-navigation__desktop section {
  min-inline-size: 0;
}

.node-operation-navigation__desktop button > .v-icon {
  flex-shrink: 0;
}

.node-operation-navigation__desktop button > span {
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-operation-navigation__desktop button.node-operation-navigation__safe-hint {
  margin-top: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.node-operation-navigation__desktop button.node-operation-navigation__safe-hint--compact {
  width: auto;
  justify-content: center;
  padding: 8px;
}

.node-operation-navigation__safe-popover-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 700;
  margin-bottom: 6px;
}

.node-operation-navigation__safe-popover-guide {
  margin: 0 0 10px;
  font-size: 12px;
  line-height: 1.45;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.node-operation-navigation__safe-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.node-operation-navigation__safe-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 8px;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.node-operation-navigation__safe-item-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
}

.node-operation-navigation__safe-item-flags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.node-operation-navigation__safe-item-flags code {
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(var(--v-theme-warning), 0.12);
  color: rgb(var(--v-theme-on-surface));
  font-size: 11px;
}

.node-operation-navigation__safe-popover-footer {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid rgba(var(--v-border-color), 0.12);
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.node-operation-navigation__desktop button:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
  color: rgba(var(--v-theme-on-surface), 0.94);
}

.node-operation-navigation__button--active,
.node-operation-navigation__button--active:hover {
  background: rgba(var(--v-theme-primary), 0.14) !important;
  color: rgb(var(--v-theme-primary)) !important;
  font-weight: 700;
}

.node-operation-navigation__desktop button:focus-visible {
  outline: none;
  box-shadow: 0 0 0 2px rgba(var(--v-theme-primary), 0.36);
}

.node-operation-navigation__mobile {
  display: none;
}

/*
 * 中等宽度（平板与窄窗口）收成图标栏：图标 + tooltip 仍可操作，
 * 把横向空间让给表格与终端，而不是让内容被侧栏挤压。
 * 文字由 showLabels 在渲染期省略，这里只调整尺寸。
 */
@media (max-width: 1100px) {
  .node-operation-navigation__desktop {
    align-items: center;
    gap: 10px;
    padding: 12px 6px;
  }

  .node-operation-navigation__desktop section {
    display: grid;
    width: 100%;
    gap: 4px;
    justify-items: center;
  }

  .node-operation-navigation__desktop button {
    width: auto;
    justify-content: center;
    padding: 9px 8px;
  }
}

@media (max-width: 760px) {
  /* 手机端切换为下拉导航：wrapper 不再承担滚动，交回页面整体滚动。 */
  .node-operation-navigation {
    display: block;
    overflow: visible;
  }

  .node-operation-navigation__desktop {
    display: none;
  }

  .node-operation-navigation__mobile {
    display: grid;
    gap: 6px;
    margin-bottom: 12px;
    padding: 12px;
    border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    background: rgb(var(--v-theme-surface));
  }

  .node-operation-navigation__mobile label {
    color: rgba(var(--v-theme-on-surface), 0.62);
    font-size: 12px;
    font-weight: 700;
  }

  .node-operation-navigation__mobile select {
    width: 100%;
    min-height: 42px;
    padding: 0 10px;
    border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: 6px;
    background: rgb(var(--v-theme-surface));
    color: rgb(var(--v-theme-on-surface));
  }
}
</style>

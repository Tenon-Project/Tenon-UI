<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import { defineAsyncComponent, markRaw } from 'vue'
import DashboardFallback from './DashboardFallback.vue'

const customComponentRegistry = new Map()

const customModules = import.meta.glob([
  '../modules/**/*.vue',
  '../../../plugins/**/dashboard/*.vue',
], { eager: false })

/**
 * 注册自定义仪表盘组件
 * @param {string} key - 组件标识
 * @param {Object} component - Vue 组件
 */
export function registerCustomDashboardComponent(key, component) {
  customComponentRegistry.set(key, markRaw(component))
}

/**
 * 加载自定义仪表盘组件
 * @param {string} componentPath - 组件路径
 * @returns {Promise<Object>} Vue 组件
 */
async function loadCustomComponent(componentPath) {
  if (customComponentRegistry.has(componentPath)) {
    return customComponentRegistry.get(componentPath)
  }

  const normalizedPath = componentPath.replace(/^\/+/, '')

  const possiblePaths = [
    `../modules/${normalizedPath}.vue`,
    `../../../plugins/${normalizedPath}/index.vue`,
    `../../../${normalizedPath}.vue`,
  ]

  for (const path of possiblePaths) {
    const loader = customModules[path]
    if (loader) {
      try {
        const module = await loader()
        const component = markRaw(module.default || module)
        customComponentRegistry.set(componentPath, component)
        return component
      } catch (e) {
        console.warn(`Failed to load component from ${path}:`, e)
      }
    }
  }

  throw new Error(`找不到组件: ${componentPath}`)
}

export default defineComponent({
  name: 'CustomModuleRenderer',
  components: { DashboardFallback },
  props: {
    item: {
      type: Object,
      required: true,
    },
    definition: {
      type: Object,
      required: true,
    },
    moduleData: {
      type: Object,
      default: () => ({}),
    },
    editable: {
      type: Boolean,
      default: false,
    },
  },
  emits: ['remove'],
  data() {
    return {
      loading: true,
      loadVersion: 0,
      component: null,
      error: '',
    }
  },
  watch: {
    definition: {
      immediate: true,
      handler() {
        this.loadComponent()
      },
    },
  },
  beforeUnmount() {
    ++this.loadVersion
  },
  methods: {
    async loadComponent() {
      const version = ++this.loadVersion
      this.loading = true
      this.error = ''
      const componentPath = this.definition?.entryFile
      if (!componentPath) {
        this.component = null
        this.error = '组件路径未配置'
        this.loading = false
        return
      }

      try {
        const component = await loadCustomComponent(componentPath)
        if (version !== this.loadVersion) return
        this.component = component
      } catch (e) {
        if (version !== this.loadVersion) return
        this.component = null
        this.error = e?.message || String(e)
      } finally {
        if (version === this.loadVersion) this.loading = false
      }
    },
  },
})
</script>

<template>
  <div class="custom-module-renderer">
    <div v-if="loading" class="custom-module-renderer__loading">
      <v-progress-circular indeterminate color="primary" size="22" />
    </div>
    <dashboard-fallback
      v-else-if="error"
      title="自定义模块加载失败"
      :message="error"
      :editable="editable"
      @remove="$emit('remove')"
    />
    <component
      v-else-if="component"
      :is="component"
      :dashboard-layout="item"
      :dashboard-module="definition"
      :dashboard-data="moduleData"
      :dashboard-display-mode="item.displayMode"
      v-bind="definition.props || {}"
    />
  </div>
</template>

<style scoped>
.custom-module-renderer {
  min-height: 0;
}

.custom-module-renderer__loading {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 88px;
}
</style>

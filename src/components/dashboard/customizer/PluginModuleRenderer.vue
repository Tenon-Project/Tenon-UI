<script lang="ts">
// @ts-nocheck
import { defineComponent, onBeforeUnmount, ref } from 'vue'
import { loadPluginDashboardComponent } from '@/modules/dashboard/pluginLoader'
import DashboardFallback from './DashboardFallback.vue'

/**
 * 插件仪表盘模块渲染器。
 *
 * 懒加载策略：模块源码（SFC + 依赖 + i18n）只在模块进入视口时才拉取，
 * 避免首屏一次性加载所有插件模块（agent-core / patrol / duty 等）。
 * 在不可见、滚动区折叠或编辑态未展示的模块不会发起请求。
 */
export default defineComponent({
  name: 'PluginModuleRenderer',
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
  computed: {
    dashboardSize() {
      const width = Number(this.item?.w || 0)
      if (width >= 9) return 'wide'
      if (width >= 6) return 'large'
      if (width >= 4) return 'medium'
      return 'small'
    },
  },
  emits: ['remove'],
  data() {
    return {
      // 是否已进入视口（或被强制激活）。未激活前不加载组件源码。
      visible: false,
      loading: false,
      loadVersion: 0,
      component: null,
      error: '',
    }
  },
  watch: {
    definition() {
      // definition 变化时，只有之前已经加载过才重新加载，避免被 watch 触发首次加载。
      if (this.visible) this.loadComponent()
    },
  },
  mounted() {
    this.setupIntersectionObserver()
  },
  beforeUnmount() {
    ++this.loadVersion
    this.teardownIntersectionObserver()
  },
  methods: {
    setupIntersectionObserver() {
      if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
        // 测试或无 IO 环境直接加载，保证功能可用
        this.visible = true
        this.loadComponent()
        return
      }
      this.observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            this.visible = true
            this.teardownIntersectionObserver()
            this.loadComponent()
            break
          }
        }
      }, {
        // 预加载一点，让滚动到模块前能提前开始拉取，体验更平滑
        rootMargin: '200px',
        threshold: 0,
      })
      this.observer.observe(this.$el)
    },
    teardownIntersectionObserver() {
      if (this.observer) {
        this.observer.disconnect()
        this.observer = null
      }
    },
    async loadComponent() {
      const version = ++this.loadVersion
      this.loading = true
      this.error = ''
      try {
        const component = await loadPluginDashboardComponent(this.definition)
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
  <div class="plugin-module-renderer">
    <div v-if="loading" class="plugin-module-renderer__loading">
      <v-progress-circular indeterminate color="primary" size="22" />
    </div>
    <dashboard-fallback
      v-else-if="error"
      title="插件模块加载失败"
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
      :dashboard-size="dashboardSize"
      :plugin-id="definition.pluginId"
      v-bind="definition.props || {}"
    />
  </div>
</template>

<style scoped>
.plugin-module-renderer {
  min-height: 0;
}

.plugin-module-renderer__loading {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 88px;
}
</style>

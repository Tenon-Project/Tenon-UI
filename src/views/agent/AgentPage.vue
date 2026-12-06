<template>
  <!--
    高度用 CSS 撑满而不是 JS 算像素：宿主 `.app-main-content` 是 `min-height:100%`
    的普通块，本身没有确定高度；用 JS 写死 px 会与父级布局互相追着改，
    一旦首帧取到小值就自我锁死（曾锁在 320px，时间线只剩 128px，
    虚拟滚动只渲染一行，看上去"回答丢了"）。
  -->
  <div ref="pageRef" class="agent-page">
    <AgentWorkspace :api-base="apiBase" :dock="false" :show-title-bar="false" />
  </div>
</template>

<script setup lang="ts">
/**
 * Agent 对话页（宿主路由入口）。
 *
 * 工作区组件本身同时支持「侧边浮窗」与「整页」两种形态：
 * - 浮窗由 `AgentChatDock` 挂载，带标题栏与拖拽
 * - 整页由本页挂载，去掉标题栏，由宿主 AppBar 承担导航
 *
 * 页面必须自己锁定视口高度：宿主 `v-main` 是内容流容器，不限制高度，
 * 而消息时间线依赖「父级有确定高度」才能做虚拟滚动（否则被内容撑开，
 * 退化成全量渲染，长会话直接卡死）。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'

import AgentWorkspace from './workspace/AgentWorkspace.vue'
import { agentApiPath } from '@/shared/api/paths'

/** 后端 Agent API 前缀（见 apps/agent/manifest.py 的 url_prefix）。 */
const apiBase = agentApiPath()

const pageRef = ref<HTMLElement | null>(null)

/**
 * 把可用高度写成 CSS 变量，供样式里的 `height` 使用。
 *
 * 只依赖**视口**与 AppBar 已知高度，不读任何祖先的 clientHeight：
 * 宿主 `.app-main-content` 是 `min-height: 100%` 的流式容器，其高度由
 * 本元素决定，读它会形成"测量→变小→再测量"的正反馈，首帧一旦取到小值
 * 就永久锁死（曾锁在 320px，时间线只剩 128px，虚拟滚动只渲染一行，
 * 看上去"回答丢了"）。
 *
 * 顶栏高度取 `--v-layout-top`（Vuetify 维护的权威值），缺失时用 64px。
 */
function syncHeight() {
  const page = pageRef.value
  if (!page) return
  const appBar = getComputedStyle(document.documentElement)
    .getPropertyValue('--v-layout-top')
    .trim()
  const top = Number.parseInt(appBar, 10) || 64
  const parentStyles = page.parentElement ? getComputedStyle(page.parentElement) : null
  const verticalPadding = parentStyles
    ? (Number.parseFloat(parentStyles.paddingTop) || 0) + (Number.parseFloat(parentStyles.paddingBottom) || 0)
    : 48
  const available = Math.max(320, Math.round(window.innerHeight - top - verticalPadding))
  page.style.setProperty('--agent-page-height', `${available}px`)
}

onMounted(() => {
  syncHeight()
  window.addEventListener('resize', syncHeight, { passive: true })
  // 不需要 ResizeObserver：高度只由视口与顶栏决定，两者都不会因本元素
  // 的高度变化而改变。观察自身反而会在写入后再次触发回调。
  // 用 rAF 补一次首帧测量（挂载瞬间 --v-layout-top 可能还没写入）。
  requestAnimationFrame(() => syncHeight())
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', syncHeight)
})
</script>

<style scoped>
.agent-page {
  display: flex;
  /* 撑满 v-main 的内容区：不写宽度时 flex 容器会按内容收缩，
     导致三栏挤在一起、右侧留出空白。 */
  width: 100%;
  min-width: 0;
  min-height: 0;
  height: var(--agent-page-height, calc(100dvh - 64px - 48px));
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.85));
  border-radius: var(--sm-radius, 8px);
  background: rgb(var(--v-theme-surface));
  overflow: hidden;
}
</style>
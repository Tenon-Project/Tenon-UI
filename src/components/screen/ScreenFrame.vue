<template>
  <div ref="hostRef" class="screen-frame-host">
    <div class="screen-frame-viewport" :style="viewportStyle">
      <div class="screen-frame" :style="frameStyle">
        <slot />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  designWidth: {
    type: Number,
    default: 1920,
  },
  designHeight: {
    type: Number,
    default: 1080,
  },
})

const hostRef = ref<HTMLElement>()
const hostSize = ref({ width: 0, height: 0 })
let resizeObserver: ResizeObserver | null = null
let rafId = 0

const measure = () => {
  if (rafId) cancelAnimationFrame(rafId)
  rafId = requestAnimationFrame(() => {
    const rect = hostRef.value?.getBoundingClientRect()
    if (!rect) return
    hostSize.value = {
      width: rect.width,
      height: rect.height,
    }
  })
}

const measuredFrame = computed(() => {
  const width = hostSize.value.width
  const height = hostSize.value.height
  if (!width || !height) {
    return { width: 0, height: 0, scale: 1 }
  }

  const designWidth = props.designWidth > 0 ? props.designWidth : 1920
  const designHeight = props.designHeight > 0 ? props.designHeight : 1080
  const scale = Math.min(width / designWidth, height / designHeight)

  return {
    width: designWidth * scale,
    height: designHeight * scale,
    scale,
  }
})

const viewportStyle = computed(() => {
  if (!measuredFrame.value.width || !measuredFrame.value.height) {
    return {
      width: '100%',
      height: '100%',
    }
  }

  return {
    width: `${measuredFrame.value.width}px`,
    height: `${measuredFrame.value.height}px`,
  }
})

const frameStyle = computed(() => {
  const designWidth = props.designWidth > 0 ? props.designWidth : 1920
  const designHeight = props.designHeight > 0 ? props.designHeight : 1080
  const scale = measuredFrame.value.scale || 1

  return {
    width: `${designWidth}px`,
    height: `${designHeight}px`,
    transform: `scale(${scale})`,
  }
})

onMounted(() => {
  nextTick(measure)
  if (window.ResizeObserver && hostRef.value) {
    resizeObserver = new ResizeObserver(measure)
    resizeObserver.observe(hostRef.value)
  }
  window.addEventListener('resize', measure)
})

onBeforeUnmount(() => {
  if (rafId) cancelAnimationFrame(rafId)
  resizeObserver?.disconnect()
  window.removeEventListener('resize', measure)
})
</script>

<style scoped>
.screen-frame-host {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

.screen-frame-viewport {
  position: relative;
  flex: 0 0 auto;
  min-width: 0;
  min-height: 0;
  max-width: 100%;
  max-height: 100%;
  overflow: hidden;
}

.screen-frame {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: top left;
}
</style>

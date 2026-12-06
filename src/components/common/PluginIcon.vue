<template>
  <div
    class="plugin-icon"
    :style="containerStyle"
    :title="title"
  >
    <v-icon
      v-if="icon.type === 'mdi'"
      :size="size"
      :color="color"
    >
      {{ icon.value }}
    </v-icon>

    <span
      v-else-if="icon.type === 'emoji'"
      class="plugin-icon__emoji"
      :style="{ fontSize: size + 'px' }"
    >
      {{ icon.value }}
    </span>

    <img
      v-else-if="icon.type === 'image' && safeImageUrl"
      :src="safeImageUrl"
      :alt="title"
      class="plugin-icon__image"
      loading="lazy"
      :style="{ width: size + 'px', height: size + 'px' }"
      @error="onImageError"
    />

    <div
      v-else-if="icon.type === 'svg'"
      class="plugin-icon__svg"
      :style="{ width: size + 'px', height: size + 'px' }"
      v-html="safeSvg"
    />

    <i
      v-else-if="icon.type === 'font'"
      :class="icon.class"
      :style="{ fontSize: size + 'px', color: color }"
    />

    <v-icon v-else :size="size" :color="color">
      mdi-puzzle-outline
    </v-icon>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { sanitizeSvg } from '@/shared/utils/sanitizeHtml'
import { safeHttpUrl } from '@/shared/utils/safeNavigation'

interface IconConfig {
  type: 'mdi' | 'emoji' | 'image' | 'svg' | 'font'
  value?: string
  url?: string
  class?: string
  background?: string
}

const props = withDefaults(defineProps<{
  icon: IconConfig
  size?: number
  color?: string
  title?: string
}>(), {
  size: 24,
  color: '',
  title: '',
})

const imgError = ref(false)
const safeSvg = computed(() => sanitizeSvg(props.icon.value || ''))
const safeImageUrl = computed(() => safeHttpUrl(props.icon.url))

function safeBackground(value: unknown): string {
  const background = typeof value === 'string' ? value.trim() : ''
  // 插件 manifest 现有图标背景均为十六进制色值；拒绝 CSS 函数可避免 url() 等副作用。
  return /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(background) ? background : ''
}

const containerStyle = computed(() => {
  const bg = safeBackground(props.icon.background)
  if (!bg) return {}
  return {
    background: bg,
    borderRadius: '6px',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: '0',
  }
})

function onImageError() {
  imgError.value = true
}
</script>

<style scoped>
.plugin-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.plugin-icon__emoji {
  line-height: 1;
  user-select: none;
}

.plugin-icon__image {
  object-fit: contain;
  border-radius: 4px;
}

.plugin-icon__svg {
  display: flex;
  align-items: center;
  justify-content: center;
}

.plugin-icon__svg :deep(svg) {
  width: 100%;
  height: 100%;
}
</style>

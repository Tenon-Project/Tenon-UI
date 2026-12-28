<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  name?: string | null
  realName?: string | null
  disabled?: boolean
  size?: number
}>(), {
  name: '',
  realName: '',
  disabled: false,
  size: 34,
})

const PALETTE = ['primary', 'info', 'teal', 'indigo', 'deep-purple', 'cyan', 'blue-grey'] as const

const initials = computed(() => {
  const source = String(props.realName || props.name || '?').trim()
  if (!source) return '?'
  const chars = Array.from(source)
  if (/[\u4e00-\u9fff]/.test(chars[0])) {
    return props.size <= 24 ? chars[0] : chars.slice(0, 2).join('')
  }
  const parts = source.split(/[\s._-]+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return (props.size <= 24 ? chars[0] : chars.slice(0, 2).join('')).toUpperCase()
})

const color = computed(() => {
  if (props.disabled) return 'grey'
  const seed = String(props.name || props.realName || '')
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0
  }
  return PALETTE[Math.abs(hash) % PALETTE.length]
})
</script>

<template>
  <v-avatar
    :size="size"
    :color="color"
    variant="tonal"
    class="sm-user-avatar"
    aria-hidden="true"
  >
    <span class="sm-user-avatar__text" :style="{ fontSize: `${Math.max(11, Math.round(size * 0.38))}px` }">
      {{ initials }}
    </span>
  </v-avatar>
</template>

<style scoped>
.sm-user-avatar {
  flex-shrink: 0;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.sm-user-avatar__text {
  line-height: 1;
  user-select: none;
}
</style>

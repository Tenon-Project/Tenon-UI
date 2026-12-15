<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { animateNumberValue } from '@/shared/motion/animePresets'
import { MOTION_DURATION } from '@/shared/motion/tokens'

const props = withDefaults(defineProps<{
  value: number | string | null | undefined
  decimals?: number
  duration?: number
  prefix?: string
  suffix?: string
  useGrouping?: boolean
}>(), {
  decimals: 0,
  duration: MOTION_DURATION.numberRoll,
  prefix: '',
  suffix: '',
  useGrouping: false,
})

function toFiniteNumber(input: number | string | null | undefined): number | null {
  if (input === null || input === undefined || input === '') return null
  const num = Number(input)
  return Number.isFinite(num) ? num : null
}

const initialNumeric = toFiniteNumber(props.value)
const displayNumber = ref<number>(initialNumeric ?? 0)
const hasValidBaseline = ref<boolean>(initialNumeric !== null)

watch(
  () => props.value,
  (nextRaw, _previous, onCleanup) => {
    const nextNum = toFiniteNumber(nextRaw)
    if (nextNum === null) {
      hasValidBaseline.value = false
      return
    }
    if (!hasValidBaseline.value) {
      displayNumber.value = nextNum
      hasValidBaseline.value = true
      return
    }
    const animation = animateNumberValue(
      displayNumber.value,
      nextNum,
      (v) => {
        displayNumber.value = v
      },
      props.duration,
    )
    if (animation) onCleanup(() => animation.cancel())
  },
)

const formattedText = computed(() => {
  const rawNumeric = toFiniteNumber(props.value)
  if (rawNumeric === null) {
    return props.value === null || props.value === undefined ? '-' : String(props.value)
  }
  const rounded = props.decimals > 0
    ? Number(displayNumber.value.toFixed(props.decimals))
    : Math.round(displayNumber.value)
  const core = props.useGrouping
    ? rounded.toLocaleString(undefined, {
        minimumFractionDigits: props.decimals,
        maximumFractionDigits: props.decimals,
      })
    : props.decimals > 0
      ? rounded.toFixed(props.decimals)
      : String(rounded)
  return `${props.prefix}${core}${props.suffix}`
})
</script>

<template>
  <span class="app-animated-number">{{ formattedText }}</span>
</template>

<style scoped>
.app-animated-number {
  font-variant-numeric: tabular-nums;
}
</style>

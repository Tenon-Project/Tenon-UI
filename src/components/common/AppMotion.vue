<script setup lang="ts">
import {
  enterFadeSlide,
  enterScaleFade,
  leaveFadeSlide,
  leaveScaleFade,
} from '@/shared/motion/animePresets'

const props = withDefaults(defineProps<{
  preset?: 'fade-slide' | 'scale-fade' | 'fade'
  mode?: 'in-out' | 'out-in' | 'default'
  appear?: boolean
  duration?: number
  distance?: number
}>(), {
  preset: 'fade-slide',
  mode: 'out-in',
  appear: true,
})

function onEnter(el: Element, done: () => void) {
  if (!(el instanceof HTMLElement)) {
    done()
    return
  }
  if (props.preset === 'scale-fade') {
    enterScaleFade(el, { duration: props.duration, onComplete: done })
    return
  }
  enterFadeSlide(el, {
    duration: props.duration,
    distance: props.preset === 'fade' ? 0 : props.distance,
    onComplete: done,
  })
}

function onLeave(el: Element, done: () => void) {
  if (!(el instanceof HTMLElement)) {
    done()
    return
  }
  if (props.preset === 'scale-fade') {
    leaveScaleFade(el, { onComplete: done })
    return
  }
  leaveFadeSlide(el, {
    distance: props.preset === 'fade' ? 0 : props.distance,
    onComplete: done,
  })
}
</script>

<template>
  <Transition
    :css="false"
    :mode="mode === 'default' ? undefined : mode"
    :appear="appear"
    @enter="onEnter"
    @leave="onLeave"
  >
    <slot />
  </Transition>
</template>

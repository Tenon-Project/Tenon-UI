<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMotionPreference, type MotionPreference } from '@/shared/motion/preference'

const { t } = useI18n()
const { preference, setMotionPreference } = useMotionPreference()

const icon = computed(() => {
  if (preference.value === 'reduced') return 'mdi-motion-pause-outline'
  if (preference.value === 'full') return 'mdi-motion-play-outline'
  return 'mdi-motion-outline'
})

const tooltipText = computed(() => {
  if (preference.value === 'reduced') return t('motion.reduced')
  if (preference.value === 'full') return t('motion.full')
  return t('motion.system')
})

const options: Array<{ value: MotionPreference; labelKey: string; icon: string }> = [
  { value: 'system', labelKey: 'motion.systemOption', icon: 'mdi-motion-outline' },
  { value: 'full', labelKey: 'motion.fullOption', icon: 'mdi-motion-play-outline' },
  { value: 'reduced', labelKey: 'motion.reducedOption', icon: 'mdi-motion-pause-outline' },
]
</script>

<template>
  <v-menu location="bottom end" :close-on-content-click="true">
    <template #activator="{ props: menuProps }">
      <v-tooltip location="bottom" :text="tooltipText">
        <template #activator="{ props: tooltipProps }">
          <v-btn
            v-bind="{ ...menuProps, ...tooltipProps }"
            :aria-label="tooltipText"
            :icon="icon"
            variant="text"
            data-test="motion-preference-toggle"
          />
        </template>
      </v-tooltip>
    </template>
    <v-list density="compact" min-width="160">
      <v-list-subheader>{{ t('motion.label') }}</v-list-subheader>
      <v-list-item
        v-for="item in options"
        :key="item.value"
        :active="preference === item.value"
        :prepend-icon="item.icon"
        :title="t(item.labelKey)"
        :data-test="`motion-option-${item.value}`"
        @click="setMotionPreference(item.value)"
      />
    </v-list>
  </v-menu>
</template>

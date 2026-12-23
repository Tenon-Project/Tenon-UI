<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { useMotionPreference, type MotionPreference } from '@/shared/motion/preference'

defineProps<{ menuItem?: boolean }>()
const { smAndDown } = useDisplay()
const emit = defineEmits<{ selected: [] }>()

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

function selectMotion(value: MotionPreference) {
  setMotionPreference(value)
  emit('selected')
}
</script>

<template>
  <v-menu :location="menuItem && !smAndDown ? 'start' : 'bottom end'" max-width="calc(100vw - 24px)" :close-on-content-click="true">
    <template #activator="{ props: menuProps }">
      <v-list-item
        v-if="menuItem"
        v-bind="menuProps"
        role="menuitem"
        :prepend-icon="icon"
        :title="t('motion.label')"
        :subtitle="tooltipText"
        append-icon="mdi-chevron-right"
        data-test="motion-preference-toggle"
      />
      <v-tooltip v-else location="bottom" :text="tooltipText">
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
        @click="selectMotion(item.value)"
      />
    </v-list>
  </v-menu>
</template>

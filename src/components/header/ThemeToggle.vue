<script setup lang="ts">
import { computed } from 'vue'
import { useDisplay } from 'vuetify'
import { useI18n } from 'vue-i18n'
import { themePreference, type ThemePreference } from '@/shared/theme/preference'

defineProps<{ menuItem?: boolean }>()
const emit = defineEmits<{ selected: [] }>()
const { smAndDown } = useDisplay()
const { t } = useI18n()
const { preference, setPreference } = themePreference

const choices: Array<{ value: ThemePreference; icon: string }> = [
  { value: 'light', icon: 'mdi-white-balance-sunny' },
  { value: 'dark', icon: 'mdi-weather-night' },
  { value: 'system', icon: 'mdi-monitor' },
]
const selected = computed(() => choices.find(choice => choice.value === preference.value)!)
const label = computed(() => t('theme.' + preference.value))
const title = computed(() => t('theme.current', { preference: label.value }))

function selectTheme(value: ThemePreference) {
  setPreference(value)
  emit('selected')
}
</script>

<template>
  <v-menu :location="menuItem && !smAndDown ? 'start' : 'bottom end'" max-width="calc(100vw - 24px)" :offset="8">
    <template #activator="{ props: menuProps }">
      <v-list-item
        v-if="menuItem"
        v-bind="menuProps"
        role="menuitem"
        :prepend-icon="selected.icon"
        :title="t('theme.label')"
        :subtitle="label"
        append-icon="mdi-chevron-right"
        data-test="header-theme-action"
      />
      <v-tooltip v-else location="bottom" :text="title">
        <template #activator="{ props: tooltipProps }">
          <v-btn v-bind="{ ...menuProps, ...tooltipProps }" :aria-label="title"
            :icon="selected.icon" variant="text" data-test="header-theme-action" />
        </template>
      </v-tooltip>
    </template>
    <v-list density="comfortable" min-width="180" :aria-label="t('theme.label')" role="listbox" data-test="theme-preference-list">
      <v-list-item v-for="choice in choices" :key="choice.value" :prepend-icon="choice.icon"
        :title="t('theme.' + choice.value)" role="option"
        :active="preference === choice.value" :aria-selected="preference === choice.value"
        :data-test="`theme-option-${choice.value}`" @click="selectTheme(choice.value)">
        <template #append>
          <v-icon v-if="preference === choice.value" icon="mdi-check" size="small" color="primary" />
        </template>
      </v-list-item>
    </v-list>
  </v-menu>
</template>

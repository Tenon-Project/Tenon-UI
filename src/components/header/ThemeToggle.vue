<script setup lang="ts">
import {computed} from 'vue'
import {useTheme} from 'vuetify'
import {useI18n} from 'vue-i18n'

const THEME_STORAGE_KEY = 'tenon-theme'
const theme = useTheme()
const {t} = useI18n()

const isDark = computed(() => theme.global.name.value === 'dark')
const icon = computed(() => isDark.value ? 'mdi-weather-night' : 'mdi-white-balance-sunny')
const title = computed(() => isDark.value ? t('theme.switchToLight') : t('theme.switchToDark'))

function toggleTheme() {
  const nextTheme = isDark.value ? 'light' : 'dark'
  theme.global.name.value = nextTheme
  localStorage.setItem(THEME_STORAGE_KEY, nextTheme)
}
</script>

<template>
  <v-tooltip location="bottom" :text="title">
    <template #activator="{ props }">
      <v-btn
        v-bind="props"
        :aria-label="title"
        :icon="icon"
        variant="text"
        @click="toggleTheme"
      />
    </template>
  </v-tooltip>
</template>

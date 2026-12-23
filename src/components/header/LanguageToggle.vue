<script setup lang="ts">
import { computed } from 'vue'
import { useDisplay, useLocale } from 'vuetify'
import { useI18n } from 'vue-i18n'
import { getVuetifyLocale, LOCALES, setLocale } from '@/i18n'
import type { SupportedLocale } from '@/i18n'

defineProps<{ menuItem?: boolean }>()
const { smAndDown } = useDisplay()
const emit = defineEmits<{ selected: [] }>()

const { t, locale } = useI18n()
const vuetifyLocale = useLocale()

const items = computed(() => LOCALES.map((item) => ({
  title: t(item.labelKey),
  value: item.value,
})))

const currentValue = computed(() => locale.value as SupportedLocale)

function isCurrentLocale(value: SupportedLocale) {
  return value === currentValue.value
}

function changeLocale(nextLocale: SupportedLocale) {
  const normalizedLocale = setLocale(nextLocale)
  vuetifyLocale.current.value = getVuetifyLocale(normalizedLocale)
  emit('selected')
}
</script>

<template>
  <v-menu :location="menuItem && !smAndDown ? 'start' : 'bottom end'" max-width="calc(100vw - 24px)" :offset="8" content-class="language-toggle-menu">
    <template #activator="{ props }">
      <v-list-item
        v-if="menuItem"
        v-bind="props"
        role="menuitem"
        prepend-icon="mdi-translate"
        :title="t('language.label')"
        :subtitle="items.find(item => item.value === currentValue)?.title"
        append-icon="mdi-chevron-right"
        data-test="language-toggle-button"
      />
      <v-tooltip v-else location="bottom" :text="t('language.label')">
        <template #activator="{ props: tooltipProps }">
          <v-btn
            v-bind="{ ...props, ...tooltipProps }"
            :aria-label="t('language.label')"
            data-test="language-toggle-button"
            icon="mdi-translate"
            variant="text"
          />
        </template>
      </v-tooltip>
    </template>

    <v-list
      class="language-toggle-list"
      density="comfortable"
      width="280"
      max-width="calc(100vw - 24px)"
      :aria-label="t('language.label')"
      role="listbox"
      data-test="language-toggle-list"
    >
      <v-list-item
        v-for="item in items"
        :key="item.value"
        class="language-toggle-list__item"
        :active="isCurrentLocale(item.value)"
        :title="item.title"
        role="option"
        :aria-selected="isCurrentLocale(item.value)"
        @click="changeLocale(item.value)"
      >
        <template #append>
          <v-icon v-if="isCurrentLocale(item.value)" color="primary" icon="mdi-check" size="small"/>
        </template>
      </v-list-item>
    </v-list>
  </v-menu>
</template>

<style scoped>
:global(.language-toggle-menu) {
  overflow: visible;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 18px 40px rgba(15, 23, 42, 0.16);
}

.language-toggle-list {
  padding: 8px;
  border-radius: 8px;
}

.language-toggle-list__item {
  min-height: 48px;
  border-radius: 8px;
  font-size: 16px;
}

.language-toggle-list__item.v-list-item--active {
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-on-surface));
}
</style>

<template>
  <div v-if="!inAuthLayout" class="login-page auth-page" :class="pageClass">
    <div class="auth-topbar__tools" data-test="auth-topbar-tools">
      <ThemeToggle />
      <LanguageToggle />
    </div>

    <div class="login-shell auth-shell" :class="shellClass">
      <section class="login-hero auth-hero">
        <div class="login-brand auth-brand" :class="brandClass" data-test="auth-topbar">
          <img src="@/assets/logo.svg" alt="" class="login-brand__logo auth-brand__logo" loading="eager">
          <div>
            <h1 class="auth-brand__name">{{ siteTitle }}</h1>
          </div>
        </div>

        <div class="login-terminal" aria-hidden="true">
          <div class="login-terminal__bar">
            <span></span>
            <span></span>
            <span></span>
          </div>
          <div class="login-terminal__grid">
            <div class="metric-card metric-card--wide">
              <span>{{ $t('login.hero.cluster') }}</span>
              <strong>{{ $t('login.hero.clusterValue') }}</strong>
            </div>
            <div class="metric-card">
              <span>{{ $t('login.hero.audit') }}</span>
              <strong>{{ $t('login.hero.auditValue') }}</strong>
            </div>
            <div class="metric-card">
              <span>{{ $t('login.hero.dispatch') }}</span>
              <strong>{{ $t('login.hero.dispatchValue') }}</strong>
            </div>
          </div>
        </div>

        <p class="login-hero__text">{{ $t('login.subtitle') }}</p>
      </section>

      <v-card class="login-card auth-card" :class="cardClass" elevation="0">
        <div class="login-card__header auth-card__header">
          <div v-if="icon" class="login-card__icon auth-card__icon">
            <v-icon :icon="icon" size="26" />
          </div>
          <div class="auth-card__heading">
            <h2 class="auth-card__title">{{ title }}</h2>
            <p v-if="description" class="auth-card__description">{{ description }}</p>
          </div>
        </div>

        <slot />
        <slot name="footer" />
      </v-card>
    </div>
  </div>

  <v-card v-else class="login-card auth-card" :class="[pageClass, shellClass, cardClass]" elevation="0">
    <div class="login-card__header auth-card__header">
      <div v-if="icon" class="login-card__icon auth-card__icon">
        <v-icon :icon="icon" size="26" />
      </div>
      <div class="auth-card__heading">
        <h2 class="auth-card__title">{{ title }}</h2>
        <p v-if="description" class="auth-card__description">{{ description }}</p>
      </div>
    </div>

    <slot />
    <slot name="footer" />
  </v-card>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import ThemeToggle from '@/components/header/ThemeToggle.vue'
import LanguageToggle from '@/components/header/LanguageToggle.vue'
import { useWebsiteSettingStore } from '@/store/webSiteSetting'
import pinia from '@/plugins/pinia'
import { AUTH_LAYOUT_PROVIDED_KEY } from '@/layouts/authLayoutContext'

withDefaults(defineProps<{
  title: string
  description?: string
  icon?: string
  pageClass?: string
  shellClass?: string
  cardClass?: string
  brandClass?: string
}>(), {
  description: '',
  icon: 'mdi-shield-key-outline',
  pageClass: '',
  shellClass: '',
  cardClass: '',
  brandClass: '',
})

const { t } = useI18n()
const instance = getCurrentInstance()
const webConfigStore = useWebsiteSettingStore(pinia)
const inAuthLayout = inject<boolean>(AUTH_LAYOUT_PROVIDED_KEY, false)

const siteTitle = computed<string>(() => {
  const configuredName = webConfigStore.serverConfig?.webSite_name?.trim()
  if (configuredName) return configuredName
  const globalDefault = instance?.appContext.config.globalProperties?.$default_title
  if (typeof globalDefault === 'string' && globalDefault.trim()) return globalDefault.trim()
  return t('app.name')
})
</script>

<style lang="scss">
@use "@/styles/LoginPage/login";
</style>

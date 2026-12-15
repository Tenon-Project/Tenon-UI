<template>
  <div class="login-page auth-page">
    <div class="auth-topbar__tools" data-test="auth-topbar-tools">
      <MotionPreferenceToggle />
      <ThemeToggle />
      <LanguageToggle />
    </div>

    <div class="login-shell auth-shell">
      <section class="login-hero auth-hero">
        <div class="login-brand auth-brand" data-test="auth-topbar">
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

      <div ref="panelWrapperRef" class="auth-panel-frame">
        <router-view v-slot="{ Component, route: currentRoute }">
          <Transition
            name="auth-panel-swap"
            @before-leave="onBeforeLeave"
            @enter="onEnter"
            @after-enter="onAfterEnter"
          >
            <component :is="Component" :key="currentRoute.name || currentRoute.path" />
          </Transition>
        </router-view>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, provide, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ThemeToggle from '@/components/header/ThemeToggle.vue'
import MotionPreferenceToggle from '@/components/header/MotionPreferenceToggle.vue'
import LanguageToggle from '@/components/header/LanguageToggle.vue'
import { useWebsiteSettingStore } from '@/store/webSiteSetting'
import pinia from '@/plugins/pinia'
import { AUTH_LAYOUT_PROVIDED_KEY } from '@/layouts/authLayoutContext'

provide(AUTH_LAYOUT_PROVIDED_KEY, true)

const { t } = useI18n()
const instance = getCurrentInstance()
const webConfigStore = useWebsiteSettingStore(pinia)
const panelWrapperRef = ref<HTMLElement | null>(null)

const siteTitle = computed<string>(() => {
  const configuredName = webConfigStore.serverConfig?.webSite_name?.trim()
  if (configuredName) return configuredName
  const globalDefault = instance?.appContext.config.globalProperties?.$default_title
  if (typeof globalDefault === 'string' && globalDefault.trim()) return globalDefault.trim()
  return t('app.name')
})

function onBeforeLeave(el: Element) {
  const wrapper = panelWrapperRef.value
  if (!wrapper) return
  wrapper.style.height = `${(el as HTMLElement).offsetHeight}px`
}

function onEnter(el: Element) {
  const wrapper = panelWrapperRef.value
  if (!wrapper) return
  const nextHeight = (el as HTMLElement).offsetHeight
  requestAnimationFrame(() => {
    if (panelWrapperRef.value) {
      panelWrapperRef.value.style.height = `${nextHeight}px`
    }
  })
}

function onAfterEnter() {
  if (panelWrapperRef.value) {
    panelWrapperRef.value.style.height = ''
  }
}
</script>

<style lang="scss">
@use "@/styles/LoginPage/login";
</style>

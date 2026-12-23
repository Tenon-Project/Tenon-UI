<template>
  <v-app-bar color="appbar" class="app-header" v-if="showAppBar">
    <v-app-bar-nav-icon v-if="showSidebar" @click.stop="menu = !menu" :title="$t('navigation.openSidebar')">
      <v-icon icon="mdi-menu"/>
    </v-app-bar-nav-icon>

    <v-app-bar-title>{{ $default_title }}</v-app-bar-title>
    <template v-slot:append>
      <template v-if="!hasAccountMenu">
      <plugin-app-bar-widgets v-if="showSidebar" />
      <motion-preference-toggle v-if="showSidebar || $route.meta.pass_login"/>
      <theme-toggle v-if="showSidebar || $route.meta.pass_login"/>
      <language-toggle/>
      </template>
      <router-view v-if="hasAccountMenu" name="appBarBtn" v-slot="{ Component }">
        <component :is="Component"
          :show-agent="showAgentLauncher"
          :show-preferences="showSidebar || Boolean($route.meta.pass_login)"
          :show-plugins="showSidebar"
          @open-agent="emit('open-agent')"
        />
      </router-view>
    </template>
  </v-app-bar>
  <header_sidebar
    :display="menu"
    :mobile="isMobile"
    v-if="showSidebar"
    @close="menu = false"
  ></header_sidebar>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useDisplay } from 'vuetify'
import header_sidebar from "@/components/header/sidebar.vue"
import ThemeToggle from "@/components/header/ThemeToggle.vue"
import MotionPreferenceToggle from "@/components/header/MotionPreferenceToggle.vue"
import LanguageToggle from "@/components/header/LanguageToggle.vue"
import PluginAppBarWidgets from "@/components/header/PluginAppBarWidgets.vue"

withDefaults(defineProps<{
  showAgentLauncher?: boolean
}>(), {
  showAgentLauncher: false,
})

const emit = defineEmits<{
  (e: 'open-agent'): void
}>()

const route = useRoute()
const menu = ref<boolean>(false)
const { mdAndDown } = useDisplay()

const isRouteReady = computed<boolean>(() => route.matched.length > 0)
const showAppBar = computed<boolean>(() => isRouteReady.value && !route.meta.hide_app_bar)
const showSidebar = computed<boolean>(() => isRouteReady.value && !route.meta.hide_sidebar && !route.meta.routeError)
const hasAccountMenu = computed(() => !route.meta.routeError && route.matched.some(record => Boolean(record.components?.appBarBtn)))
const isMobile = computed<boolean>(() => mdAndDown.value)

watch(isMobile, (value: boolean) => {
  if (value) menu.value = false
}, { immediate: true })
</script>
<style lang="scss" scoped>
.app-header {
  border-bottom: 1px solid rgba(var(--v-border-color), 0.24);
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.04), 0 2px 10px rgba(0, 0, 0, 0.14);
  color: rgb(var(--v-theme-on-appbar));
}

.app-header :deep(.v-toolbar-title) {
  min-width: 0;
}

.app-header :deep(.v-toolbar-title__placeholder) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media screen and (max-width: 600px) {
  .app-header :deep(.v-toolbar-title) {
    flex: 0 1 auto;
    max-width: 42vw;
    margin-inline-start: 4px;
  }

  .app-header :deep(.v-toolbar__append) {
    gap: 0;
    margin-inline-start: auto;
  }

  .app-header :deep(.v-btn) {
    min-width: 38px;
    padding-inline: 6px;
  }
}
</style>

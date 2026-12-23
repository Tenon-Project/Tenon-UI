<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { hasPermission } from '@/shared/session/user'
import ThemeToggle from './ThemeToggle.vue'
import MotionPreferenceToggle from './MotionPreferenceToggle.vue'
import LanguageToggle from './LanguageToggle.vue'
import GuardInboxBell from './GuardInboxBell.vue'
import PluginAppBarWidgets from './PluginAppBarWidgets.vue'
import AgentLauncherIcon from '@/components/agent/AgentLauncherIcon.vue'

defineProps<{ showAgent?: boolean; showPreferences?: boolean; showPlugins?: boolean }>()
const emit = defineEmits<{ 'open-agent': []; pending: [count: number]; selected: [] }>()
const { t } = useI18n()
const canViewGuard = computed(() => hasPermission('guard.center.access'))
watch(canViewGuard, allowed => { if (!allowed) emit('pending', 0) })
</script>

<template>
  <v-list-item
    v-if="showAgent"
    class="agent-chat-dock__launcher"
    role="menuitem"
    :title="t('agent.chat.open')"
    data-test="header-agent-action"
    @click="emit('open-agent')"
  >
    <template #prepend><AgentLauncherIcon /></template>
  </v-list-item>
  <GuardInboxBell v-if="canViewGuard" menu-item @pending="emit('pending', $event)" @selected="emit('selected')" />
  <v-divider v-if="showPreferences && (showAgent || canViewGuard)" />
  <MotionPreferenceToggle v-if="showPreferences" menu-item @selected="emit('selected')" />
  <ThemeToggle v-if="showPreferences" menu-item @selected="emit('selected')" />
  <LanguageToggle menu-item @selected="emit('selected')" />
  <PluginAppBarWidgets v-if="showPlugins" menu-item />
</template>

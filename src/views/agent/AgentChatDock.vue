<template>
  <div class="agent-chat-dock">
    <v-tooltip
      v-if="showLauncher && !opened && route?.name !== 'agent'"
      location="left"
      :text="t('agent.chat.open') || 'AI助手'"
    >
      <template #activator="{ props: tooltipProps }">
        <v-btn
          v-bind="tooltipProps"
          class="agent-chat-dock__launcher agent-chat-dock__launcher--floating"
          color="primary"
          icon
          size="large"
          :aria-label="t('agent.chat.open') || 'AI助手'"
          @click="openDock"
        >
          <v-icon icon="mdi-robot-outline" />
        </v-btn>
      </template>
    </v-tooltip>

    <Teleport to="body">
      <Transition name="agent-dock">
        <section
          v-if="opened"
          class="agent-chat-dock__frame agent-workspace"
          :class="{
            'agent-workspace--dark': dockThemeClass === 'v-theme--dark',
            'is-maximized': frame.maximized,
            'is-dragging': dragging,
            'is-resizing': resizing,
            'v-theme--dark': dockThemeClass === 'v-theme--dark',
            'v-theme--light': dockThemeClass === 'v-theme--light',
          }"
          :style="frameStyle"
          aria-modal="false"
          role="dialog"
          :aria-label="t('agent.workspace.dockTitle')"
        >
          <button
            v-if="frame.minimized"
            type="button"
            class="agent-chat-dock__minimized"
            :aria-label="t('agent.workspace.dockTitle') || 'AI助手'"
            @click="toggleMinimized"
          >
            <v-icon icon="mdi-robot-outline" />
            <span>{{ t('agent.workspace.dockTitle') || 'AI助手' }}</span>
          </button>
          <AgentWorkspace
            :api-base="props.apiBase"
            dock
            show-title-bar
            @drag-start="startDrag"
            @minimize="toggleMinimized"
            @toggle-fullscreen="toggleFullScreen"
            @close="closeDock"
          />
          <span
            v-if="!frame.minimized && !frame.maximized"
            class="agent-chat-dock__resize"
            aria-hidden="true"
            @pointerdown.prevent="startResize"
          />
        </section>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTheme } from 'vuetify'
import { agentApiPath } from '@/shared/api/paths'
import {useRoute} from 'vue-router'
import { AGENT_WINDOW_STORAGE_KEY } from './services/layoutPersistence.ts'
import { useWindowDragResize } from './composables/useWindowDragResize.ts'
import AgentWorkspace from './workspace/AgentWorkspace.vue'

const FRAME_STORAGE_KEY = AGENT_WINDOW_STORAGE_KEY

const props = withDefaults(defineProps<{
  /** 接口前缀；默认对齐后端模块清单声明的 `api/agent/`。 */
  apiBase?: string
  opened?: boolean
  showLauncher?: boolean
}>(), {
  apiBase: agentApiPath(),
  opened: undefined,
  showLauncher: true,
})

const emit = defineEmits<{
  (e: 'update:opened', value: boolean): void
}>()

const { t } = useI18n()
const route=useRoute()
const theme = useTheme()
const localOpened = ref(false)
const opened = computed({
  get: () => (props.opened !== undefined ? props.opened : localOpened.value),
  set: (value: boolean) => {
    localOpened.value = value
    emit('update:opened', value)
  },
})
const dockThemeClass = computed(() => theme.global.current.value.dark ? 'v-theme--dark' : 'v-theme--light')
const {
  frame,
  frameStyle,
  dragging,
  resizing,
  startDrag,
  startResize,
  toggleFullScreen,
  toggleMinimized,
} = useWindowDragResize()

watch(opened, (isOpen) => {
  if (isOpen) frame.value.minimized = false
})

function openDock() {
  frame.value.minimized = false
  opened.value = true
}

function closeDock() {
  frame.value.minimized = false
  opened.value = false
}
</script>

<style scoped>
.agent-chat-dock__launcher--floating {
  position: fixed;
  right: 20px;
  bottom: calc(20px + env(safe-area-inset-bottom, 0px));
  z-index: 2400;
  box-shadow: 0 6px 18px rgba(24, 24, 27, 0.16);
}

.agent-chat-dock__frame {
  position: fixed;
  z-index: var(--agent-z-base, 2500);
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  overflow: hidden;
  border: 1px solid var(--agent-border, rgba(0, 0, 0, 0.1));
  border-radius: var(--agent-radius-lg, 12px);
  background: var(--agent-bg, #ffffff);
  box-shadow: 0 18px 44px rgba(24, 24, 27, 0.18);
  transition:
    width var(--agent-motion-base, 200ms) var(--agent-motion-ease, ease-out),
    height var(--agent-motion-base, 200ms) var(--agent-motion-ease, ease-out),
    left var(--agent-motion-base, 200ms) var(--agent-motion-ease, ease-out),
    top var(--agent-motion-base, 200ms) var(--agent-motion-ease, ease-out),
    border-radius var(--agent-motion-base, 200ms) var(--agent-motion-ease, ease-out);
}

/* 拖拽与缩放期间必须跟随指针即时变化，不能加尺寸过渡。 */
.agent-chat-dock__frame.is-dragging,
.agent-chat-dock__frame.is-resizing {
  transition: none;
}

.agent-chat-dock__frame.is-maximized {
  border: 0;
  border-radius: 0;
}

.agent-chat-dock__frame.is-dragging {
  user-select: none;
}

/* 浮窗入场/退场：轻微上浮 + 缩放，避免突兀弹出。 */
.agent-dock-enter-active,
.agent-dock-leave-active {
  transition:
    opacity var(--agent-motion-base, 200ms) var(--agent-motion-ease, ease-out),
    transform var(--agent-motion-base, 200ms) var(--agent-motion-ease, ease-out);
}

.agent-dock-enter-from,
.agent-dock-leave-to {
  opacity: 0;
  transform: translateY(6px) scale(0.98);
}

.agent-dock-enter-to,
.agent-dock-leave-from {
  opacity: 1;
  transform: translateY(0) scale(1);
}

.agent-chat-dock__minimized {
  display: flex;
  gap: 8px;
  align-items: center;
  width: 100%;
  height: 100%;
  padding: 0 14px;
  border: 0;
  background: var(--agent-bg-raised, #fff);
  color: var(--agent-text, #18181b);
  font-size: 13px;
  font-weight: 600;
  text-align: left;
}

.agent-chat-dock__loading,
.agent-chat-dock__error {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  min-height: 180px;
  padding: 16px;
  color: var(--agent-text);
  background: var(--agent-bg);
}

.agent-chat-dock__error {
  color: var(--agent-danger, #b42318);
  font-size: 13px;
  text-align: center;
}

.agent-chat-dock__resize {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 28px;
  height: 28px;
  cursor: nwse-resize;
  touch-action: none;
}

.agent-chat-dock__resize::after {
  position: absolute;
  right: 6px;
  bottom: 6px;
  width: 8px;
  height: 8px;
  border-right: 2px solid var(--agent-muted, #71717a);
  border-bottom: 2px solid var(--agent-muted, #71717a);
  opacity: 0.45;
  content: "";
  transition: opacity var(--agent-motion-fast, 120ms) var(--agent-motion-ease, ease-out);
}

.agent-chat-dock__resize:hover::after {
  opacity: 0.9;
}

@media (max-width: 767px) {
  .agent-chat-dock__launcher--floating {
    right: 14px;
    bottom: calc(24px + env(safe-area-inset-bottom, 0px));
    top: auto;
    transform: none;
  }

  /* 移动端全屏：用 dvh 避免地址栏收起时底部被裁切，并让出安全区。 */
  .agent-chat-dock__frame {
    inset: 0 !important;
    width: 100vw !important;
    height: 100dvh !important;
    padding-bottom: env(safe-area-inset-bottom, 0px);
    border-radius: 0;
  }

  .agent-chat-dock__resize {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .agent-chat-dock__frame,
  .agent-dock-enter-active,
  .agent-dock-leave-active {
    transition-duration: 0.001ms !important;
  }
}
</style>

<template>
  <div class="composer-controls">
    <v-btn
      class="composer-controls__attachment"
      variant="text"
      density="comfortable"
      size="large"
      :disabled="attachmentDisabled || !artifactApiAvailable"
      @click="$emit('pick-attachment')"
    >
      <template #prepend>
        <v-icon icon="mdi-paperclip" size="16" />
      </template>
      {{ t('agent.workspace.composer.attachment') }}
    </v-btn>

    <v-menu
      location="top start"
      content-class="composer-menu-overlay"
      :close-on-content-click="false"
      z-index="3600"
    >
      <template #activator="{ props: menuProps }">
        <v-btn
          v-bind="menuProps"
          class="composer-controls__more"
          data-test="agent-tools-menu-trigger"
          icon="mdi-plus"
          variant="text"
          density="comfortable"
          size="small"
          :aria-label="t('agent.workspace.composer.openTools')"
          :disabled="disabled"
        />
      </template>

      <v-list
        class="composer-menu composer-tools-menu"
        data-test="agent-tools-menu"
        density="comfortable"
        :aria-label="t('agent.workspace.composer.toolsMenu')"
      >
        <v-list-item
          class="composer-tools-menu__item"
          data-test="agent-tools-menu-add-files"
          :disabled="attachmentDisabled || !artifactApiAvailable"
          @click="$emit('pick-attachment')"
        >
          <template #prepend>
            <v-icon class="composer-tools-menu__icon" icon="mdi-paperclip" size="20" />
          </template>
          <div class="composer-tools-menu__copy">
            <span class="composer-tools-menu__title">{{ t('agent.workspace.composer.addFiles') }}</span>
          </div>
        </v-list-item>
        <v-list-item
          class="composer-tools-menu__item"
          data-test="agent-tools-menu-artifact"
          :disabled="!artifactApiAvailable"
        >
          <template #prepend>
            <v-icon class="composer-tools-menu__icon" icon="mdi-file-alert-outline" size="20" />
          </template>
          <div class="composer-tools-menu__copy">
            <span class="composer-tools-menu__title">{{ t('agent.workspace.composer.artifactUpload') }}</span>
          </div>
        </v-list-item>
        <v-divider class="composer-tools-menu__divider" />
        <v-list-item
          class="composer-tools-menu__item"
          data-test="agent-tools-menu-plan-mode"
          @click="setMode(isPlan ? 'build' : 'plan')"
        >
          <template #prepend>
            <v-icon class="composer-tools-menu__icon" icon="mdi-clipboard-text-outline" size="20" />
          </template>
          <div class="composer-tools-menu__copy">
            <span class="composer-tools-menu__title">{{ t('agent.workspace.composer.planMode') }}</span>
          </div>
          <template #append>
            <v-switch
              :model-value="isPlan"
              color="primary"
              density="compact"
              hide-details
              :disabled="disabled"
              @click.stop
              @update:model-value="setMode($event ? 'plan' : 'build')"
            />
          </template>
        </v-list-item>
        <v-list-item
          class="composer-tools-menu__item"
          data-test="agent-tools-menu-plugin-tools"
          :disabled="isPlan"
        >
          <template #prepend>
            <v-icon class="composer-tools-menu__icon" icon="mdi-puzzle-outline" size="20" />
          </template>
          <div class="composer-tools-menu__copy">
            <span class="composer-tools-menu__title">{{ t('agent.workspace.composer.pluginTools') }}</span>
          </div>
        </v-list-item>
      </v-list>
    </v-menu>

    <v-menu location="top start" z-index="3600">
      <template #activator="{ props: menuProps }">
        <v-btn
          v-bind="menuProps"
          class="composer-controls__pill composer-controls__access"
          variant="text"
          density="comfortable"
          size="small"
        >
          <template #prepend>
            <v-icon icon="mdi-shield-check-outline" size="15" />
          </template>
          {{ accessLabel }}
        </v-btn>
      </template>

      <v-list class="composer-menu composer-access-menu" density="compact">
        <v-list-item
          prepend-icon="mdi-hand-back-left-outline"
          :title="t('agent.workspace.composer.requestApproval')"
        >
          <template #append>
            <v-icon size="16">mdi-check</v-icon>
          </template>
        </v-list-item>
        <v-list-item
          prepend-icon="mdi-information-outline"
          :title="t('agent.workspace.composer.strategySource')"
        />
      </v-list>
    </v-menu>

    <v-btn
      class="composer-controls__pill composer-controls__mode"
      variant="text"
      density="comfortable"
      size="small"
      :disabled="disabled"
      :aria-label="t('agent.workspace.composer.planMode')"
      @click="setMode(isPlan ? 'build' : 'plan')"
    >
      <template #prepend>
        <v-icon :icon="isPlan ? 'mdi-clipboard-text-outline' : 'mdi-source-branch'" size="15" />
      </template>
      {{ modeLabel }}
    </v-btn>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AgentSessionMode } from '../../../types/session.ts'

const props = withDefaults(defineProps<{
  mode?: AgentSessionMode
  disabled?: boolean
  attachmentDisabled?: boolean
  artifactApiAvailable?: boolean
}>(), {
  mode: 'build',
  disabled: false,
  attachmentDisabled: false,
  artifactApiAvailable: true,
})

const emit = defineEmits<{
  'mode-change': [mode: AgentSessionMode]
  'pick-attachment': []
}>()

const { t } = useI18n()
const isPlan = computed(() => props.mode === 'plan')
const modeLabel = computed(() => t(`agent.workspace.mode.${isPlan.value ? 'plan' : 'build'}`))
const accessLabel = computed(() => isPlan.value
  ? t('agent.workspace.composer.accessPlan')
  : t('agent.workspace.composer.accessBuild'))

function setMode(mode: AgentSessionMode) {
  if (props.disabled) return
  emit('mode-change', mode)
}
</script>

<style scoped>
.composer-controls {
  display: inline-flex;
  flex-wrap: nowrap;
  gap: 4px;
  align-items: center;
  min-width: 0;
  color: var(--agent-muted);
}

.composer-controls__attachment {
  min-width: 0;
  height: 26px;
  padding-inline: 5px 7px;
  color: var(--agent-muted) !important;
  font-size: 12px;
  font-weight: 500;
}

.composer-controls__attachment :deep(.v-btn__prepend) {
  margin-inline-end: 4px;
}

.composer-controls__more {
  width: 26px;
  height: 26px;
  min-width: 26px;
  color: var(--agent-muted) !important;
  opacity: 0.86;
}

.composer-controls__pill {
  min-width: 0;
  height: 26px;
  padding-inline: 5px;
  font-size: 12px;
  font-weight: 500;
}

.composer-controls__pill :deep(.v-btn__prepend) {
  margin-inline-end: 4px;
}

.composer-controls__access {
  color: var(--agent-muted) !important;
}

.composer-controls__mode {
  color: var(--agent-muted) !important;
}

.composer-menu :deep(.v-list-item-subtitle) {
  white-space: normal;
}

.composer-access-menu {
  width: min(240px, calc(100vw - 24px));
  padding: 4px;
  border: 1px solid var(--agent-border, rgba(var(--v-theme-on-surface), 0.12));
  border-radius: 8px !important;
  background: var(--agent-bg-raised, rgb(var(--v-theme-surface)));
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12);
  color: var(--agent-text, rgb(var(--v-theme-on-surface)));
}

.composer-access-menu :deep(.v-list-item) {
  min-height: 32px;
  padding-block: 4px !important;
  padding-inline: 8px !important;
}

.composer-access-menu :deep(.v-list-item-title) {
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
}

.composer-access-menu :deep(.v-list-item-subtitle) {
  display: none;
}

.composer-tools-menu {
  width: min(240px, calc(100vw - 24px));
  padding: 4px;
  border: 1px solid var(--agent-border, rgba(var(--v-theme-on-surface), 0.12));
  border-radius: 8px !important;
  background: var(--agent-bg-raised, rgb(var(--v-theme-surface)));
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12);
  color: var(--agent-text, rgb(var(--v-theme-on-surface)));
}

.composer-tools-menu__item {
  min-height: 32px;
  padding-block: 4px !important;
  padding-inline: 8px !important;
  color: inherit;
}

.composer-tools-menu__item :deep(.v-list-item__prepend) {
  align-self: center;
  margin-inline-end: 10px;
  padding-top: 0;
  color: var(--agent-muted, rgba(var(--v-theme-on-surface), 0.68));
}

.composer-tools-menu__item :deep(.v-list-item__append) {
  align-self: center;
  margin-inline-start: 8px;
}

.composer-tools-menu__copy {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.composer-tools-menu__title {
  color: var(--agent-text, rgb(var(--v-theme-on-surface)));
  font-size: 13px;
  font-weight: 700;
  line-height: 1.25;
}

.composer-tools-menu__description {
  display: none;
  color: var(--agent-muted, rgba(var(--v-theme-on-surface), 0.68));
  font-size: 11px;
  line-height: 1.3;
  white-space: normal;
}

.composer-tools-menu__divider {
  margin-block: 4px;
  border-color: var(--agent-border, rgba(var(--v-theme-on-surface), 0.12));
  opacity: 1;
}

.composer-tools-menu :deep(.v-selection-control) {
  min-height: 28px;
}

.composer-tools-menu :deep(.v-switch .v-selection-control__wrapper) {
  transform: scale(0.82);
  transform-origin: center;
}

:global(.composer-menu-overlay) {
  overflow: visible !important;
}

/* 后代选择器必须整条放进 :global()。
 * vue3-sfc-loader 运行时编译器会把「:global(X) Y」里的 Y 丢掉，只剩 X，
 * 于是一条深层样式退化成命中 .v-theme--dark 的所有元素（深色主题下整页
 * 每个节点都被加上阴影）。写成 :global(X Y) 才会完整保留。 */
:global(.agent-workspace--dark .composer-tools-menu),
:global(.v-theme--dark .composer-tools-menu) {
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.34);
}

@media (max-width: 560px) {
  .composer-controls {
    gap: 1px;
  }

  .composer-controls__attachment {
    width: 28px;
    padding-inline: 0;
  }

  .composer-controls__attachment :deep(.v-btn__prepend) {
    margin-inline: 0;
  }

  .composer-controls__attachment :deep(.v-btn__content) {
    display: none;
  }
}

/* 输入区自身变窄时（浮窗或窄侧栏）只保留图标，把横向空间让给发送按钮。 */
@container (max-width: 520px) {
  .composer-controls {
    gap: 1px;
  }

  .composer-controls__attachment {
    width: 28px;
    padding-inline: 0;
  }

  .composer-controls__attachment :deep(.v-btn__prepend) {
    margin-inline: 0;
  }

  .composer-controls__attachment :deep(.v-btn__content) {
    display: none;
  }

  .composer-controls__access,
  .composer-controls__mode {
    display: none;
  }
}
</style>

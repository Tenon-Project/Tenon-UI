<template>
  <v-dialog
    v-model="flag"
    activator="parent"
    :persistent="persistent"
    width="calc(100vw - 24px)"
    max-width="560"
    @update:model-value="handleDialogToggle"
  >
    <v-card class="server-confirm-dialog" data-test="server-confirm-dialog">
      <v-card-title class="server-confirm-dialog__header">
        <v-icon v-if="levelIcon" :icon="levelIcon" :color="levelColor" size="20" />
        <span>{{ title }}</span>
      </v-card-title>

      <v-card-text class="server-confirm-dialog__body">
        <p>{{ description }}</p>
      </v-card-text>

      <v-card-actions class="server-confirm-dialog__actions">
        <v-spacer></v-spacer>
        <v-btn class="server-confirm-dialog__cancel" variant="text" @click="close()">{{ resolvedCloseText }}</v-btn>
        <v-btn class="server-confirm-dialog__confirm" :color="confirmButtonColor" variant="flat" rounded="lg" @click="confirm(true)">
          {{ resolvedConfirmText }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import { i18n } from '@/i18n'

const levelConfig: Record<string, { icon: string; color: string; confirmColor: string }> = {
  warning: { icon: 'mdi-alert-outline', color: 'warning', confirmColor: 'error' },
  error: { icon: 'mdi-alert-circle-outline', color: 'error', confirmColor: 'error' },
  info: { icon: 'mdi-information-outline', color: 'info', confirmColor: 'primary' },
  success: { icon: 'mdi-check-circle-outline', color: 'success', confirmColor: 'success' },
  primary: { icon: 'mdi-information-outline', color: 'primary', confirmColor: 'primary' },
}

export default defineComponent({
  name: 'ConfirmDialog',
  props: {
    title: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
    persistent: {
      type: Boolean,
      required: false,
      default: false,
    },
    confirm: {
      type: Function,
      required: true,
    },
    confirm_text: {
      type: String,
      required: false,
      default: null,
    },
    close: {
      type: Function,
      required: true,
    },
    close_text: {
      type: String,
      required: false,
      default: null,
    },
    level: {
      type: String,
      required: false,
      default: null,
    },
  },
  data() {
    return {
      flag: true,
    }
  },
  computed: {
    resolvedConfirmText() {
      return this.confirm_text || i18n.global.t('common.actions.confirm')
    },
    resolvedCloseText() {
      return this.close_text || i18n.global.t('common.actions.cancel')
    },
    levelConfig() {
      return this.level ? levelConfig[this.level] || null : null
    },
    levelIcon(): string {
      return this.levelConfig?.icon || ''
    },
    levelColor(): string {
      return this.levelConfig?.color || ''
    },
    confirmButtonColor(): string {
      return this.levelConfig?.confirmColor || 'success'
    },
  },
  methods: {
    handleDialogToggle(value: boolean) {
      this.flag = value
      if (!value) this.close()
    },
  },
})
</script>

<style scoped>
.server-confirm-dialog {
  overflow: hidden;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 18px 40px rgba(15, 23, 42, 0.16);
}

.server-confirm-dialog__header {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 48px;
  padding: 11px 18px;
  color: rgb(var(--v-theme-on-surface));
  font-size: 15.5px;
  font-weight: 650;
  line-height: 1.35;
}

.server-confirm-dialog__body {
  padding: 16px 18px;
}

.server-confirm-dialog__body p {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.82);
  font-size: 14px;
  line-height: 1.6;
}

.server-confirm-dialog__actions {
  gap: 8px;
  min-height: 48px;
  padding: 10px 18px;
}

.server-confirm-dialog__cancel {
  min-width: 72px;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.server-confirm-dialog__confirm {
  min-width: 84px;
  border-radius: var(--sm-radius, 8px);
}

@media (max-width: 640px) {
  .server-confirm-dialog__header,
  .server-confirm-dialog__actions {
    padding: 10px 14px;
  }

  .server-confirm-dialog__body {
    padding: 14px;
  }

  .server-confirm-dialog__header {
    min-height: 46px;
    font-size: 15px;
  }

  .server-confirm-dialog__body p {
    font-size: 16px;
  }
}
</style>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  modelValue: boolean
  codes?: string[]
  loading?: boolean
}>(), {
  modelValue: false,
  codes: () => [],
  loading: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  generate: []
  copy: []
}>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})
const hasCodes = computed(() => props.codes.length > 0)
</script>

<template>
  <v-dialog v-model="visible" max-width="640" scrollable>
    <v-card class="two-factor-recovery-dialog" rounded="lg" data-test="two-factor-recovery-dialog">
      <v-card-title class="two-factor-recovery-dialog__header">
        <v-icon icon="mdi-key-chain" color="primary" size="20" />
        <span>{{ $t('twoFactor.recoveryCodes.title') }}</span>
      </v-card-title>

      <v-card-text class="two-factor-recovery-dialog__content">
        <p class="text-body-2 text-medium-emphasis">
          {{ $t('twoFactor.recoveryCodes.subtitle') }}
        </p>

        <v-alert
          type="warning"
          variant="tonal"
          density="comfortable"
          class="two-factor-recovery-dialog__warning"
        >
          {{ $t('twoFactor.recoveryCodes.warning') }}
        </v-alert>

        <div v-if="hasCodes" class="two-factor-recovery-dialog__codes" data-test="two-factor-recovery-codes">
          <div
            v-for="(code, index) in codes"
            :key="`${code}-${index}`"
            class="two-factor-recovery-dialog__code"
          >
            <code>{{ code }}</code>
          </div>
        </div>
        <div v-else class="two-factor-recovery-dialog__empty" data-test="two-factor-recovery-empty">
          {{ $t('twoFactor.recoveryCodes.noCodes') }}
        </div>
      </v-card-text>

      <v-card-actions class="two-factor-recovery-dialog__actions">
        <v-spacer />
        <v-btn variant="text" :loading="loading" :disabled="loading" @click="$emit('generate')">
          {{ $t('twoFactor.recoveryCodes.regenerate') }}
        </v-btn>
        <v-btn color="primary" variant="flat" rounded="lg" :disabled="!hasCodes" @click="$emit('copy')">
          <v-icon icon="mdi-content-copy" size="18" start />
          {{ $t('twoFactor.recoveryCodes.copy') }}
        </v-btn>
        <v-btn variant="text" @click="visible = false">
          {{ $t('common.actions.close') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.two-factor-recovery-dialog__header {
  display: flex;
  gap: 8px;
  align-items: center;
  min-height: 48px;
  padding: 11px 18px;
  color: rgb(var(--v-theme-on-surface));
  font-size: 15.5px;
  font-weight: 650;
}

.two-factor-recovery-dialog__content {
  display: grid;
  gap: 14px;
  padding: 16px 18px;
}

.two-factor-recovery-dialog__content p {
  margin: 0;
}

.two-factor-recovery-dialog__warning {
  text-align: left;
}

.two-factor-recovery-dialog__codes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.two-factor-recovery-dialog__code {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 48px;
  padding: 0 12px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
}

.two-factor-recovery-dialog__code code {
  overflow-wrap: anywhere;
  color: rgb(var(--v-theme-on-surface));
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 0.95rem;
  letter-spacing: 0;
}

.two-factor-recovery-dialog__empty {
  padding: 24px;
  border: 1px dashed rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  color: rgba(var(--v-theme-on-surface), 0.62);
  text-align: center;
}

.two-factor-recovery-dialog__actions {
  min-height: 48px;
  padding: 10px 18px;
}

@media (max-width: 640px) {
  .two-factor-recovery-dialog__header {
    padding: 10px 14px;
  }

  .two-factor-recovery-dialog__content {
    padding: 14px;
  }

  .two-factor-recovery-dialog__codes {
    grid-template-columns: 1fr;
  }

  .two-factor-recovery-dialog__actions {
    display: grid;
    grid-template-columns: 1fr;
    padding: 10px 14px;
  }

  .two-factor-recovery-dialog__actions :deep(.v-spacer) {
    display: none;
  }
}
</style>

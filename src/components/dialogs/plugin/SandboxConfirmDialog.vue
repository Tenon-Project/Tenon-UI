<script lang="ts">
import { defineComponent } from 'vue'
export default defineComponent({
  name: "SandboxConfirmDialog",
  props: {
    modelValue: { type: Boolean, default: false }
  },
  emits: ['update:modelValue', 'confirm', 'cancel'],
  data() {
    return {
      confirmCheckbox: false
    }
  },
  watch: {
    modelValue(val) {
      if (val) {
        this.confirmCheckbox = false
      }
    }
  }
})
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
    max-width="500"
    persistent
  >
    <v-card>
      <v-card-title class="d-flex align-center">
        <v-icon color="warning" size="20">mdi-alert</v-icon>
        <span>{{ $t('plugin.sandbox.title') }}</span>
      </v-card-title>
      <v-card-text>
        <v-alert type="warning" variant="tonal" density="compact" class="mb-4">
          {{ $t('plugin.sandbox.warning') }}
        </v-alert>
        <p class="text-body-2 mb-3">
          {{ $t('plugin.sandbox.intro') }}
        </p>
        <v-list density="compact" class="sandbox-risk-list" rounded="lg">
          <v-list-item prepend-icon="mdi-folder-open" density="compact">
            <v-list-item-title>{{ $t('plugin.sandbox.fileSystem') }}</v-list-item-title>
          </v-list-item>
          <v-list-item prepend-icon="mdi-network" density="compact">
            <v-list-item-title>{{ $t('plugin.sandbox.network') }}</v-list-item-title>
          </v-list-item>
          <v-list-item prepend-icon="mdi-console" density="compact">
            <v-list-item-title>{{ $t('plugin.sandbox.command') }}</v-list-item-title>
          </v-list-item>
          <v-list-item prepend-icon="mdi-shield-off" density="compact">
            <v-list-item-title>{{ $t('plugin.sandbox.bypass') }}</v-list-item-title>
          </v-list-item>
        </v-list>
        <p class="text-body-2 text-warning mt-3">
          {{ $t('plugin.sandbox.trust') }}
        </p>
        <v-checkbox
          v-model="confirmCheckbox"
          color="warning"
          density="compact"
          hide-details
          class="mt-2"
        >
          <template v-slot:label>
            <span class="text-body-2">{{ $t('plugin.sandbox.confirmLabel') }}</span>
          </template>
        </v-checkbox>
      </v-card-text>
      <v-card-actions>
        <v-spacer/>
        <v-btn variant="text" @click="$emit('cancel'); $emit('update:modelValue', false)">
          {{ $t('common.actions.cancel') }}
        </v-btn>
        <v-btn
          color="warning"
          variant="tonal"
          rounded="lg"
          :disabled="!confirmCheckbox"
          @click="$emit('confirm'); $emit('update:modelValue', false)"
        >
          {{ $t('plugin.actions.confirmEnable') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.sandbox-risk-list {
  border: 1px solid rgba(var(--v-theme-warning), 0.28);
  background: rgba(var(--v-theme-warning), 0.06);
}
</style>

<style scoped>
</style>

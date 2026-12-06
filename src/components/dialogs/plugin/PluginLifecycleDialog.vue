<script setup lang="ts">
import { computed } from 'vue'
import PluginIcon from '@/components/common/PluginIcon.vue'
import {
  getAutoEnableDependencies,
  getHardBlockingDependencies,
} from '@/shared/api/pluginLifecycle'

const props = withDefaults(defineProps<{
  modelValue: boolean
  plugin?: any
  action?: 'enable' | 'disable' | null
  loading?: boolean
}>(), {
  plugin: null,
  action: null,
  loading: false,
})

const emit = defineEmits(['update:modelValue', 'confirm'])

const isEnable = computed(() => props.action === 'enable')
const dependencies = computed<any[]>(() => props.plugin?.lifecycle?.dependencies || [])
const enabledDependents = computed<any[]>(() => props.plugin?.lifecycle?.enabled_dependents || [])
const autoEnableDependencies = computed(() => getAutoEnableDependencies(dependencies.value))
const hardBlockingDependencies = computed(() => getHardBlockingDependencies(dependencies.value))
const blocked = computed(() => isEnable.value ? hardBlockingDependencies.value.length > 0 : enabledDependents.value.length > 0)

function dependencyStatusKey(dependency: any) {
  if (!dependency.installed) return 'plugin.lifecycle.dependencyMissing'
  if (!dependency.version_satisfied) return 'plugin.lifecycle.dependencyVersionMismatch'
  if (!dependency.enabled) return 'plugin.lifecycle.dependencyDisabled'
  return 'plugin.lifecycle.dependencyReady'
}

function dependencyStatusColor(dependency: any) {
  if (getHardBlockingDependencies([dependency]).length) return 'error'
  return dependency.enabled ? 'success' : 'warning'
}

function isHardBlocking(dependency: any) {
  return getHardBlockingDependencies([dependency]).length > 0
}

function close() {
  emit('update:modelValue', false)
}
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    max-width="620"
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <v-card v-if="plugin">
      <v-card-title class="lifecycle-dialog__title">
        <div class="lifecycle-dialog__icon">
          <PluginIcon
            :icon="plugin.icon || { type: 'mdi', value: 'mdi-puzzle-outline' }"
            :size="18"
          />
        </div>
        <div class="lifecycle-dialog__heading">
          <div class="lifecycle-dialog__title-text">
            {{ isEnable ? $t('plugin.lifecycle.enableTitle') : $t('plugin.lifecycle.disableTitle') }}
          </div>
          <div class="lifecycle-dialog__subtitle">{{ plugin.name || plugin.id }}</div>
        </div>
        <v-btn icon variant="text" size="small" rounded="lg" :aria-label="$t('common.actions.close')" @click="close">
          <v-icon size="18">mdi-close</v-icon>
        </v-btn>
      </v-card-title>
      <v-card-text>
        <v-alert
          :type="blocked ? 'error' : isEnable ? 'info' : 'warning'"
          variant="tonal"
          density="comfortable"
          class="mb-4"
        >
          {{
            blocked
              ? isEnable
                ? $t('plugin.lifecycle.enableBlocked')
                : $t('plugin.lifecycle.disableBlocked')
              : isEnable && autoEnableDependencies.length
                ? $t('plugin.lifecycle.enableDependenciesConfirm')
              : isEnable
                ? $t('plugin.lifecycle.enableDescription')
                : $t('plugin.lifecycle.disableDescription')
          }}
        </v-alert>

        <div v-if="isEnable && dependencies.length">
          <div class="text-subtitle-2 mb-2">{{ $t('plugin.lifecycle.dependencies') }}</div>
          <v-list density="compact" variant="outlined" class="pa-0">
            <v-list-item v-for="dependency in dependencies" :key="dependency.id">
              <template v-slot:prepend>
                <v-icon :color="dependencyStatusColor(dependency)" size="20">
                  {{ isHardBlocking(dependency) ? 'mdi-alert-circle-outline' : dependency.enabled ? 'mdi-check-circle-outline' : 'mdi-link-plus' }}
                </v-icon>
              </template>
              <v-list-item-title>{{ dependency.id }}</v-list-item-title>
              <v-list-item-subtitle>
                {{ $t(dependencyStatusKey(dependency), {
                  required: dependency.version || '-',
                  installed: dependency.installed_version || '-'
                }) }}
              </v-list-item-subtitle>
              <template v-slot:append>
                <v-chip v-if="dependency.optional" size="x-small" variant="tonal">
                  {{ $t('plugin.permission.optional') }}
                </v-chip>
              </template>
            </v-list-item>
          </v-list>
        </div>

        <div v-if="!isEnable && enabledDependents.length">
          <div class="text-subtitle-2 mb-2">{{ $t('plugin.lifecycle.enabledDependents') }}</div>
          <v-list density="compact" variant="outlined" class="pa-0">
            <v-list-item v-for="dependent in enabledDependents" :key="dependent.id">
              <template v-slot:prepend>
                <v-icon color="error" size="20">mdi-link-variant</v-icon>
              </template>
              <v-list-item-title>{{ dependent.name || dependent.id }}</v-list-item-title>
              <v-list-item-subtitle>{{ dependent.id }} · v{{ dependent.version || '-' }}</v-list-item-subtitle>
            </v-list-item>
          </v-list>
        </div>

        <div v-if="blocked" class="text-caption text-medium-emphasis mt-3">
          {{ isEnable ? $t('plugin.lifecycle.resolveEnableBlockers') : $t('plugin.lifecycle.resolveDisableBlockers') }}
        </div>
      </v-card-text>
      <v-card-actions>
        <v-spacer/>
        <v-btn variant="text" @click="close">{{ $t('common.actions.cancel') }}</v-btn>
        <v-btn
          v-if="!blocked"
          :color="isEnable ? 'primary' : 'warning'"
          variant="tonal"
          rounded="lg"
          :loading="loading"
          @click="emit('confirm')"
        >
          {{ isEnable && autoEnableDependencies.length ? $t('plugin.actions.enableWithDependencies') : isEnable ? $t('plugin.actions.enable') : $t('plugin.actions.disable') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.lifecycle-dialog__title {
  display: flex;
  align-items: center;
  gap: 10px;
}

.lifecycle-dialog__heading {
  flex: 1;
  min-width: 0;
}

.lifecycle-dialog__title-text {
  font-size: 15px;
  font-weight: 650;
  line-height: 1.3;
}

.lifecycle-dialog__subtitle {
  margin-top: 1px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lifecycle-dialog__icon {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
}
</style>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getNodeSafeConfigSchemaApi } from '@/shared/api/node_install'
import {
  applySafeConfigPreset,
  detectSafeConfigPreset,
  DOCKER_SAFE_CONFIG_OPTIONS,
  FILE_MANAGER_ROOT_OPTION,
  normalizeSafeConfig,
  SAFE_CONFIG_GROUPS,
  type BooleanNodeSafeConfigKey,
  type NodeSafeConfig,
  type SafeConfigGroup,
  type SafeConfigPresetKey,
} from '@/scripts/node/nodeConfig'

let cachedBackendPresets: Record<string, Partial<NodeSafeConfig>> | null = null
let schemaFetchPromise: Promise<void> | null = null

const backendPresetsRef = ref<Record<string, Partial<NodeSafeConfig>> | null>(cachedBackendPresets)

async function ensureBackendPresetsLoaded() {
  if (cachedBackendPresets) {
    backendPresetsRef.value = cachedBackendPresets
    return
  }
  if (!schemaFetchPromise) {
    schemaFetchPromise = Promise.resolve()
      .then(() => getNodeSafeConfigSchemaApi())
      .then((res) => {
        const presets = res?.data?.presets
        if (presets && typeof presets === 'object') {
          cachedBackendPresets = presets as Record<string, Partial<NodeSafeConfig>>
        }
      })
      .catch(() => {
        // 离线或单测环境静默回退静态预设基线
      })
      .finally(() => {
        schemaFetchPromise = null
      })
  }
  await schemaFetchPromise
  if (cachedBackendPresets) {
    backendPresetsRef.value = cachedBackendPresets
  }
}

type NamedPresetKey = Exclude<SafeConfigPresetKey, 'custom'>
const NAMED_PRESET_KEYS: readonly NamedPresetKey[] = ['minimal', 'standard_ops', 'docker_host']

function resolveNamedPreset(key: NamedPresetKey): NodeSafeConfig {
  const base = applySafeConfigPreset(key)
  const serverPreset = backendPresetsRef.value?.[key]
  return serverPreset ? normalizeSafeConfig({ ...base, ...serverPreset }) : base
}

function isSameSafeConfig(a: NodeSafeConfig, b: NodeSafeConfig): boolean {
  const keys = Object.keys(a) as Array<keyof NodeSafeConfig>
  return keys.every((k) => a[k] === b[k])
}

const props = withDefaults(defineProps<{
  modelValue: NodeSafeConfig
  compact?: boolean
}>(), {
  compact: false,
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: NodeSafeConfig): void
  (e: 'preset-change', preset: SafeConfigPresetKey): void
}>()

const { t } = useI18n()

const customOpen = ref(false)
const detectedPreset = computed<SafeConfigPresetKey>(() => {
  const current = normalizeSafeConfig(props.modelValue)
  for (const key of NAMED_PRESET_KEYS) {
    if (isSameSafeConfig(current, resolveNamedPreset(key))) {
      return key
    }
  }
  return detectSafeConfigPreset(current)
})
const activePreset = computed<SafeConfigPresetKey>(() => (customOpen.value ? 'custom' : detectedPreset.value))

const allGroups: SafeConfigGroup[] = [
  ...SAFE_CONFIG_GROUPS,
  {
    key: 'docker',
    labelKey: 'node.safeConfig.groups.docker',
    options: DOCKER_SAFE_CONFIG_OPTIONS,
  },
]

const presets: Array<{ key: SafeConfigPresetKey; icon: string }> = [
  { key: 'minimal', icon: 'mdi-shield-check-outline' },
  { key: 'standard_ops', icon: 'mdi-console-line' },
  { key: 'docker_host', icon: 'mdi-docker' },
  { key: 'custom', icon: 'mdi-tune-variant' },
]

watch(detectedPreset, (next) => {
  if (next === 'custom') {
    customOpen.value = true
  }
})

onMounted(() => {
  void ensureBackendPresetsLoaded()
})

function selectPreset(key: SafeConfigPresetKey) {
  if (key === 'custom') {
    customOpen.value = !customOpen.value || detectedPreset.value === 'custom'
    emit('preset-change', 'custom')
    return
  }
  customOpen.value = false
  emit('update:modelValue', resolveNamedPreset(key))
  emit('preset-change', key)
}

function toggleFlag(key: BooleanNodeSafeConfigKey, value: boolean | null) {
  const next = normalizeSafeConfig({
    ...props.modelValue,
    [key]: Boolean(value),
  })
  emit('update:modelValue', next)
}

function updateRoot(value: string) {
  emit('update:modelValue', {
    ...props.modelValue,
    file_manager_root: value,
  })
}
</script>

<template>
  <div class="safe-selector" :class="{ 'safe-selector--compact': compact }" data-testid="safe-config-selector">
    <div class="safe-selector__head">
      <span class="safe-selector__label">{{ t('node.control.install.wizard.presets.label') }}</span>
    </div>

    <div class="safe-selector__presets" role="radiogroup" :aria-label="t('node.control.install.wizard.presets.label')">
      <button
        v-for="item in presets"
        :key="item.key"
        type="button"
        role="radio"
        class="safe-selector__preset"
        :class="{ 'safe-selector__preset--active': activePreset === item.key }"
        :aria-checked="activePreset === item.key"
        :data-testid="`safe-preset-${item.key}`"
        @click="selectPreset(item.key)"
      >
        <div class="safe-selector__preset-top">
          <v-icon :icon="item.icon" size="16" />
          <span>{{ t(`node.control.install.wizard.presets.${item.key}`) }}</span>
        </div>
        <span class="safe-selector__preset-desc">
          {{ t(`node.control.install.wizard.presets.${item.key}Desc`) }}
        </span>
      </button>
    </div>

    <v-expand-transition>
      <div v-if="customOpen" class="safe-selector__custom" data-testid="safe-config-custom-panel">
        <v-expansion-panels variant="accordion" multiple density="compact">
          <v-expansion-panel
            v-for="group in allGroups"
            :key="group.key"
            :title="t(group.labelKey)"
          >
            <v-expansion-panel-text>
              <div class="safe-selector__flags">
                <div
                  v-for="opt in group.options"
                  :key="opt.key"
                  class="safe-selector__flag"
                >
                  <v-switch
                    :model-value="Boolean(modelValue[opt.key])"
                    :label="t(opt.labelKey)"
                    :color="opt.color"
                    :disabled="Boolean(opt.requires && !modelValue[opt.requires])"
                    density="compact"
                    hide-details
                    inset
                    @update:model-value="(val) => toggleFlag(opt.key, val)"
                  />
                </div>
                <v-text-field
                  v-if="group.key === 'fileManager'"
                  :model-value="modelValue.file_manager_root"
                  class="safe-selector__root"
                  density="compact"
                  variant="outlined"
                  hide-details="auto"
                  :label="t(FILE_MANAGER_ROOT_OPTION.labelKey)"
                  :disabled="!modelValue.allow_custom_file_manager_root"
                  @update:model-value="updateRoot"
                />
              </div>
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>
      </div>
    </v-expand-transition>
  </div>
</template>

<style scoped>
.safe-selector {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.safe-selector__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.safe-selector__label {
  font-size: 12.5px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.78);
}

.safe-selector__presets {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

@container (min-width: 560px) {
  .safe-selector__presets {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.safe-selector__preset {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 9px 11px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.02);
  color: rgb(var(--v-theme-on-surface));
  text-align: left;
  cursor: pointer;
  transition: opacity var(--tenon-motion-duration-short, 140ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.safe-selector__preset:hover {
  border-color: rgba(var(--v-theme-primary), 0.4);
}

.safe-selector__preset--active {
  border-color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.09);
}

.safe-selector__preset-top {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.25;
  white-space: nowrap;
}

.safe-selector__preset--active .safe-selector__preset-top {
  color: rgb(var(--v-theme-primary));
}

.safe-selector__preset-desc {
  font-size: 11.5px;
  line-height: 1.35;
  color: rgba(var(--v-theme-on-surface), 0.58);
}

.safe-selector__custom {
  margin-top: 2px;
}

.safe-selector__flags {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 14px;
}

.safe-selector__root {
  grid-column: 1 / -1;
  margin-top: 6px;
}

@media (max-width: 720px) {
  .safe-selector__presets {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .safe-selector__flags {
    grid-template-columns: 1fr;
  }
}
</style>

<template>
  <v-menu
    v-if="options.length"
    v-model="menuOpen"
    location="top end"
    origin="bottom end"
    :close-on-content-click="false"
    z-index="3600"
    content-class="model-thinking__overlay"
  >
    <template #activator="{ props: menuProps }">
      <v-btn
        v-bind="menuProps"
        class="model-thinking"
        data-test="model-thinking-trigger"
        variant="text"
        color=""
        density="comfortable"
        size="small"
        :disabled="disabled"
        :aria-label="t('agent.workspace.model.select')"
      >
        <span class="model-thinking__label">{{ activeLabel }}</span>
        <span v-if="supportsReasoning" class="model-thinking__level">{{ activeLevelShort }}</span>
        <template #append>
          <v-icon icon="mdi-chevron-down" size="16" />
        </template>
      </v-btn>
    </template>

    <v-card class="model-thinking__panel agent-workspace" :class="{ 'agent-workspace--dark': theme.current.value.dark }">
      <v-menu
        v-model="providerMenuOpen"
        submenu
        location="end top"
        origin="start top"
        :offset="8"
        :close-on-content-click="true"
        content-class="model-thinking__overlay"
      >
        <template #activator="{ props: providerMenuProps }">
          <v-btn
            v-bind="providerMenuProps"
            class="model-thinking__provider"
            data-test="provider-selector-trigger"
            variant="text"
            color=""
            :rounded="false"
            block
            :disabled="disabled"
            :aria-label="t('agent.config.providers.title')"
          >
            <span class="model-thinking__provider-name">{{ displayedProvider?.label }}</span>
            <template #append>
              <v-icon icon="mdi-chevron-right" size="16" />
            </template>
          </v-btn>
        </template>
        <v-list class="model-thinking__providers agent-workspace" :class="{ 'agent-workspace--dark': theme.current.value.dark }" density="compact" data-test="provider-option-list">
          <v-list-item
            v-for="provider in providers"
            :key="provider.key"
            class="model-thinking__provider-option"
            :data-test="`provider-option-${provider.key}`"
            :active="provider.key === displayedProvider?.key"
            :disabled="disabled"
            @click="selectProvider(provider.key)"
          >
            <span class="model-thinking__provider-name">{{ provider.label }}</span>
            <template #append>
              <v-icon v-if="provider.key === displayedProvider?.key" icon="mdi-check" size="16" />
            </template>
          </v-list-item>
        </v-list>
      </v-menu>

      <div class="model-thinking__section">
        <div class="model-thinking__heading">
          <span>{{ t('agent.config.providers.model') }}</span>
        </div>
        <v-list
          class="model-thinking__list"
          data-test="model-option-list"
          density="comfortable"
        >
          <v-list-item
            v-for="option in visibleModels"
            :key="modelSelectionKey(option)"
            class="model-thinking__item"
            :class="{ 'is-selected': modelSelectionKey(option) === modelValue }"
            :data-test="`model-option-${modelSelectionKey(option)}`"
            :disabled="disabled"
            :rounded="false"
            @click="selectModel(modelSelectionKey(option))"
          >
            <div class="model-thinking__copy">
              <span class="model-thinking__title">{{ option.display_name }}</span>
              <span
                v-if="option.input_types?.includes('image')"
                class="model-thinking__badge"
              >{{ t('agent.config.providers.badgeVisual') }}</span>
            </div>
            <template #append>
              <v-icon
                v-if="modelSelectionKey(option) === modelValue"
                icon="mdi-check"
                size="18"
              />
            </template>
          </v-list-item>
        </v-list>
      </div>

      <div v-if="supportsReasoning" v-show="displayedProvider?.key === activeOption?.provider_key" class="model-thinking__section model-thinking__reasoning">
        <div class="model-thinking__heading">
          <span>{{ t('agent.workspace.thinking.menuTitle') }}</span>
          <span class="model-thinking__current">{{ activeLevelLabel }}</span>
        </div>
        <div class="model-thinking__slider" :class="`is-${levelKey}`">
          <div class="model-thinking__track" :aria-hidden="true">
            <span class="model-thinking__fill" :style="{ width: thumbPosition }" />
            <span class="model-thinking__dots" />
            <span class="model-thinking__thumb" :style="{ left: thumbPosition }" />
          </div>
          <input
            class="model-thinking__range"
            data-test="thinking-level-range"
            type="range"
            :min="0"
            :max="thinkingOptions.length - 1"
            :step="1"
            :value="activeLevelIndex"
            :disabled="disabled"
            :aria-label="t('agent.workspace.thinking.selectLevel')"
            :aria-valuetext="activeLevelLabel"
            @input="onSliderInput"
          >
        </div>
      </div>
    </v-card>
  </v-menu>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTheme } from 'vuetify'
import type { AgentModelOption } from '@/views/agent/types/api'
import { modelSelectionKey } from '@/views/agent/types/api'
import type { AgentThinkingMode } from '@/views/agent/types/session'

const props = withDefaults(defineProps<{
  modelValue?: string
  options?: AgentModelOption[]
  thinkingMode?: AgentThinkingMode
  disabled?: boolean
}>(), {
  modelValue: '',
  options: () => [],
  thinkingMode: 'auto',
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [providerKey: string]
  'update:thinkingMode': [mode: AgentThinkingMode]
}>()

const { t } = useI18n()
const theme = useTheme()
const menuOpen = ref(false)
const providerMenuOpen = ref(false)
const browsedProviderKey = ref('')
const activeOption = computed(() => props.options.find((item) => modelSelectionKey(item) === props.modelValue) || props.options[0])
const providers = computed(() => {
  const groups = new Map<string, { key: string; label: string }>()
  for (const option of props.options) {
    if (!groups.has(option.provider_key)) {
      groups.set(option.provider_key, {
        key: option.provider_key,
        label: option.provider_display_name || option.provider_key,
      })
    }
  }
  return [...groups.values()]
})
const displayedProvider = computed(() => providers.value.find((provider) => provider.key === browsedProviderKey.value)
  || providers.value.find((provider) => provider.key === activeOption.value?.provider_key)
  || providers.value[0])
const visibleModels = computed(() => props.options.filter((option) => option.provider_key === displayedProvider.value?.key))

watch([menuOpen, () => props.modelValue], () => {
  browsedProviderKey.value = activeOption.value?.provider_key || ''
  providerMenuOpen.value = false
})

/** 全档位（旧数据缺 `reasoning_levels` 时的回退）。 */
const ALL_LEVELS = ['off', 'low', 'medium', 'high', 'max', 'xhigh']

/** 有深浅区分的档位，按从低到高排列。 */
const GRADED_LEVELS = ['low', 'medium', 'high', 'max', 'xhigh']

const activeLabel = computed(() => {
  const active = props.options.find((item) => modelSelectionKey(item) === props.modelValue)
  return active?.display_name
    || props.options[0]?.display_name
    || t('agent.workspace.model.default')
})

/**
 * 当前模型声明支持的思考档位。
 *
 * 后端每个模型都带 `reasoning_levels`；空表示该模型不支持推理。
 * 缺字段（旧数据）时按全档位处理，保持向后兼容。
 */
const supportedLevels = computed<string[]>(() => {
  const active = props.options.find((item) => modelSelectionKey(item) === props.modelValue)
  const levels = active?.reasoning_levels
  if (!Array.isArray(levels)) return ALL_LEVELS
  return levels
})

/** 是否支持推理；不支持时整块滑块不展示。 */
const supportsReasoning = computed(() => supportedLevels.value.length > 0)

/**
 * 实际渲染的档位。
 *
 * 顺序：关闭 → 自动 → 低 → 中 → 高 → 极高 → 最高。
 * - 「关闭」与「自动」是前端元档位：关闭表示显式禁用推理，自动表示跟随
 *   系统默认策略；
 * - 其余档位来自模型声明，模型只有开/关能力时这里自然只剩两项。
 */
const thinkingOptions = computed<Array<{ value: AgentThinkingMode; label: string; shortLabel: string }>>(() => {
  const declared = supportedLevels.value
  const options: Array<{ value: AgentThinkingMode; label: string; shortLabel: string }> = [
    {
      value: 'off',
      label: t('agent.workspace.thinking.off.label'),
      shortLabel: t('agent.workspace.thinking.off.short'),
    },
    {
      value: 'auto',
      label: t('agent.workspace.thinking.auto.label'),
      shortLabel: t('agent.workspace.thinking.auto.short'),
    },
  ]
  for (const level of GRADED_LEVELS) {
    if (!declared.includes(level)) continue
    options.push({
      value: level as AgentThinkingMode,
      label: t(`agent.workspace.thinking.${level}.label`),
      shortLabel: t(`agent.workspace.thinking.${level}.short`),
    })
  }
  return options
})

/**
 * 当前档位在选项里的下标。
 *
 * 保存的档位可能不在当前模型的声明范围内（切换模型后常见）。此时回退到
 * `auto`（跟随系统默认）而不是下标 0：下标 0 是「关闭」，把用户原本的
 * 高推理设置静默改成关闭属于实质性行为变化。
 */
const activeLevelIndex = computed(() => {
  const exact = thinkingOptions.value.findIndex((item) => item.value === props.thinkingMode)
  if (exact >= 0) return exact
  const autoIndex = thinkingOptions.value.findIndex((item) => item.value === 'auto')
  return autoIndex >= 0 ? autoIndex : 0
})

const activeLevelLabel = computed(() => thinkingOptions.value[activeLevelIndex.value]?.label || '')
const activeLevelShort = computed(() => thinkingOptions.value[activeLevelIndex.value]?.shortLabel || '')

/**
 * 是否处于最高档。
 *
 * 只有这个档位使用蓝紫渐变与星光动效，作为"推理强度已到上限"的信号；
 * 其余档位统一蓝色，每档都炫会这个信号失去含义。
 */
const isMaxLevel = computed(() => {
  const last = thinkingOptions.value[thinkingOptions.value.length - 1]
  return thinkingOptions.value.length > 1 && last?.value === props.thinkingMode
})

/** 当前档位的语义 key，用于给滑块挂 `is-*` 类以切换视觉。 */
const levelKey = computed(() => (isMaxLevel.value ? 'max' : 'normal'))

/**
 * 拇指位置与填充宽度。
 *
 * 两端各留 13px（拇指半径），否则首末档的拇指会被轨道边缘裁掉一半。
 */
const thumbPosition = computed(() => {
  const total = thinkingOptions.value.length - 1
  if (total <= 0) return '13px'
  const index = activeLevelIndex.value
  if (index === 0) return '13px'
  if (index === total) return 'calc(100% - 13px)'
  return `${(index / total) * 100}%`
})

/** 切换待浏览的供应商，选择模型后再更新会话。 */
function selectProvider(providerKey: string): void {
  if (props.disabled || !providers.value.some((provider) => provider.key === providerKey)) return
  browsedProviderKey.value = providerKey
  providerMenuOpen.value = false
}

function selectModel(selectionKey: string) {
  if (props.disabled || selectionKey === props.modelValue) return
  emit('update:modelValue', selectionKey)
  menuOpen.value = false
}

function onSliderInput(event: Event) {
  if (props.disabled) return
  const target = event.target
  if (!(target instanceof HTMLInputElement)) return
  const option = thinkingOptions.value[Number(target.value)]
  if (!option) return
  emit('update:thinkingMode', option.value)
}
</script>

<style scoped>
.model-thinking {
  height: 28px;
  min-width: 0;
  padding-inline: 6px 2px;
  color: var(--agent-muted) !important;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: normal;
  text-transform: none !important;
}

.model-thinking :deep(.v-btn__append) {
  margin-inline-start: 1px;
}

.model-thinking__label {
  max-width: 118px;
  overflow: hidden;
  color: var(--agent-text-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 档位紧跟模型名，用次级色；两者共用一个触发器，减少一排按钮。 */
.model-thinking__level {
  margin-left: 4px;
  color: var(--agent-muted);
  font-size: 11px;
}

.model-thinking__panel {
  width: min(288px, calc(100vw - 24px));
  padding: 4px;
  overflow: visible;
  border: 1px solid var(--agent-border);
  border-radius: var(--agent-radius, 8px) !important;
  background: var(--agent-bg-raised);
  color: var(--agent-text);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.18);
}

.model-thinking__section + .model-thinking__section {
  margin-top: 6px;
  padding-top: 10px;
  border-top: 1px solid var(--agent-border);
}

.model-thinking__provider {
  justify-content: space-between;
  height: auto;
  min-height: 40px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--agent-border);
  border-radius: calc(var(--agent-radius, 8px) - 4px) !important;
  color: var(--agent-text) !important;
  font-size: 13px;
  letter-spacing: normal;
  text-transform: none;
}

.model-thinking__provider :deep(.v-btn__content) {
  min-width: 0;
}

.model-thinking__provider::after {
  border-radius: inherit;
}

.model-thinking__provider-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.model-thinking__providers {
  min-width: min(240px, calc(100vw - 24px));
  max-width: min(320px, calc(100vw - 24px));
  max-height: min(320px, 60dvh);
  overflow-y: auto;
  border: 1px solid var(--agent-border);
  padding: 4px;
  border-radius: var(--agent-radius, 8px) !important;
  background: var(--agent-bg-raised);
  color: var(--agent-text);
  font-size: 13px;
}

.model-thinking__providers :deep(.v-list-item__content) {
  display: flex;
  min-width: 0;
}

.model-thinking__provider-option {
  border-radius: calc(var(--agent-radius, 8px) - 4px) !important;
}

.model-thinking__heading {
  display: flex;
  gap: 6px;
  align-items: center;
  padding: 10px 8px 6px;
  color: var(--agent-muted);
  font-size: 11px;
  font-weight: 600;
}

.model-thinking__current {
  color: var(--agent-text-muted);
  font-size: 12px;
  font-weight: 600;
}

.model-thinking__list {
  max-height: min(272px, 42dvh);
  padding: 0;
  overflow-y: auto;
  background: transparent;
}

.model-thinking__item {
  min-height: 36px;
  padding-block: 6px !important;
  padding-inline: 10px !important;
  color: inherit;
  border-radius: calc(var(--agent-radius, 8px) - 4px) !important;
}

.model-thinking__item.is-selected {
  background: transparent;
}

.model-thinking__copy {
  display: flex;
  gap: 6px;
  align-items: center;
  min-width: 0;
}

.model-thinking__title {
  min-width: 0;
  overflow: hidden;
  color: var(--agent-text);
  font-size: 13px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.model-thinking__badge {
  flex-shrink: 0;
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--agent-surface-variant);
  color: var(--agent-muted);
  font-size: 10px;
  line-height: 1.4;
}

.model-thinking__reasoning {
  padding-bottom: 8px;
}

.model-thinking__reasoning .model-thinking__heading {
  padding-top: 2px;
  padding-bottom: 10px;
  font-size: 12px;
  line-height: 20px;
  align-items: baseline;
}

.model-thinking__reasoning .model-thinking__current {
  line-height: inherit;
}

/* 滑块外壳：轨道定位基准 + 原生 range 覆盖范围。
   必须 position: relative，否则绝对定位的 range 会以更外层祖先为基准，
   命中区域错位到整个面板（表现为"拖不动"）。 */
.model-thinking__slider {
  position: relative;
  padding: 2px 10px 4px;
}

/* 轨道：中性灰槽 + 蓝色填充段。 */
.model-thinking__track {
  position: relative;
  height: 22px;
  border-radius: 999px;
  background: var(--agent-surface-variant);
}

/* 填充段：宽度跟随拇指，默认蓝色。 */
.model-thinking__fill {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  border-radius: 999px;
  background: linear-gradient(90deg, #3b82f6, #2563eb);
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.model-thinking__slider.is-max .model-thinking__fill {
  width: 100% !important;
  background:
    radial-gradient(ellipse at 44% 10%, rgba(216, 180, 254, 0.7), transparent 56%),
    linear-gradient(100deg, #3039e8 0%, #6b43fa 34%, #a65cff 66%, #cfadff 100%);
  box-shadow: 0 0 12px rgba(139, 92, 246, 0.18);
}

.model-thinking__slider.is-max .model-thinking__track::before,
.model-thinking__slider.is-max .model-thinking__track::after {
  position: absolute;
  z-index: 1;
  pointer-events: none;
  content: '';
}

.model-thinking__slider.is-max .model-thinking__track::before {
  inset: 0;
  border-radius: inherit;
  background:
    radial-gradient(circle at 7% 66%, #fff 0 0.7px, transparent 1.5px),
    radial-gradient(circle at 14% 31%, #ede9fe 0 0.9px, transparent 1.8px),
    radial-gradient(circle at 22% 76%, #fff 0 0.5px, transparent 1.3px),
    radial-gradient(circle at 29% 42%, #fff 0 1px, transparent 2px),
    radial-gradient(circle at 37% 18%, #ddd6fe 0 0.6px, transparent 1.4px),
    radial-gradient(circle at 43% 70%, #fff 0 0.9px, transparent 1.8px),
    radial-gradient(circle at 51% 36%, #fff 0 0.6px, transparent 1.6px),
    radial-gradient(circle at 58% 82%, #ede9fe 0 0.7px, transparent 1.5px),
    radial-gradient(circle at 66% 24%, #fff 0 0.9px, transparent 1.9px),
    radial-gradient(circle at 74% 61%, #fff 0 0.5px, transparent 1.3px),
    radial-gradient(circle at 82% 37%, #ede9fe 0 0.8px, transparent 1.7px);
  background-size: 280px 100%;
  opacity: 0.75;
  animation: thinking-stars 7s linear infinite;
}

.model-thinking__slider.is-max .model-thinking__track::after {
  inset: 0;
  border-radius: inherit;
  background:
    radial-gradient(circle at 18% 62%, rgba(255, 255, 255, 0.85), transparent 3px),
    radial-gradient(circle at 46% 28%, rgba(255, 255, 255, 0.95), transparent 3px),
    radial-gradient(circle at 70% 72%, rgba(255, 255, 255, 0.8), transparent 2.5px),
    radial-gradient(circle at 89% 42%, rgba(255, 255, 255, 0.7), transparent 2px);
  background-size: 280px 100%;
  opacity: 0.65;
  animation: thinking-stars 4.5s linear -2s infinite;
}

@keyframes thinking-stars {
  from { background-position-x: 0; }
  to { background-position-x: -280px; }
}

.model-thinking__slider.is-max .model-thinking__dots {
  background:
    radial-gradient(circle at 10% 32%, #fff 0 0.5px, transparent 1px),
    radial-gradient(circle at 26% 60%, #fff 0 0.6px, transparent 1.2px),
    radial-gradient(circle at 41% 84%, #fff 0 0.5px, transparent 1px),
    radial-gradient(circle at 61% 46%, #fff 0 0.5px, transparent 1px),
    radial-gradient(circle at 79% 16%, #fff 0 0.6px, transparent 1.2px),
    radial-gradient(circle at 93% 68%, #fff 0 0.5px, transparent 1px);
  background-size: 280px 100%;
  opacity: 0.45;
  animation: thinking-stars 11s linear -5s infinite;
}

/* 静态小点：轨道上的刻度感，未填充区也可见。 */
.model-thinking__dots {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background-image:
    radial-gradient(circle at 12% 50%, rgba(255, 255, 255, 0.75) 0 1.6px, transparent 2.2px),
    radial-gradient(circle at 30% 50%, rgba(255, 255, 255, 0.75) 0 1.6px, transparent 2.2px),
    radial-gradient(circle at 48% 50%, rgba(255, 255, 255, 0.75) 0 1.6px, transparent 2.2px),
    radial-gradient(circle at 66% 50%, rgba(255, 255, 255, 0.75) 0 1.6px, transparent 2.2px),
    radial-gradient(circle at 84% 50%, rgba(255, 255, 255, 0.75) 0 1.6px, transparent 2.2px);
  mix-blend-mode: screen;
}

/* 拇指：白色实心圆，压在填充段之上。 */
.model-thinking__thumb {
  position: absolute;
  top: 50%;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow:
    0 2px 6px rgba(0, 0, 0, 0.22),
    0 0 0 1px rgba(0, 0, 0, 0.04);
  transform: translate(-50%, -50%);
  transition: transform var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)), opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
  pointer-events: none;
}

.model-thinking__slider:hover .model-thinking__thumb {
  transform: translate(-50%, -50%) scale(1.06);
}

.model-thinking__slider.is-max .model-thinking__thumb {
  z-index: 3;
  border: 1px solid #e7e3ef;
  box-shadow:
    0 1px 3px rgba(62, 42, 107, 0.12),
    0 0 8px rgba(196, 181, 253, 0.2);
}

.model-thinking__slider:has(.model-thinking__range:focus-visible) .model-thinking__track {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 5px;
}

/* 原生 range：透明覆盖整条轨道，命中区域与视觉一致。
   左右各留 13px 等于拇指半径，保证首末档端点与圆钮中心对齐。 */
.model-thinking__range {
  position: absolute;
  top: 2px;
  right: 13px;
  left: 13px;
  height: 22px;
  margin: 0;
  opacity: 0;
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
  background: transparent;
}

.model-thinking__range:disabled {
  cursor: default;
}

.model-thinking__slider:has(.model-thinking__range:disabled) .model-thinking__track {
  opacity: 0.55;
}

.model-thinking__slider:has(.model-thinking__range:disabled) .model-thinking__fill,
.model-thinking__slider:has(.model-thinking__range:disabled) .model-thinking__dots,
.model-thinking__slider:has(.model-thinking__range:disabled) .model-thinking__track::before,
.model-thinking__slider:has(.model-thinking__range:disabled) .model-thinking__track::after {
  animation: none;
}

@media (prefers-reduced-motion: reduce) {
  .model-thinking__slider.is-max .model-thinking__fill,
  .model-thinking__slider.is-max .model-thinking__dots,
  .model-thinking__slider.is-max .model-thinking__track::before,
  .model-thinking__slider.is-max .model-thinking__track::after {
    animation: none;
  }

  .model-thinking__fill,
  .model-thinking__thumb {
    transition: none;
  }
}

:global(.model-thinking__overlay) {
  overflow: visible !important;
}
</style>

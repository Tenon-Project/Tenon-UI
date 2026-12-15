<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTheme } from 'vuetify'
import { DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent, DropdownMenuItem, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent } from 'reka-ui'
import { modelSelectionKey, type AgentModelOption } from '@/views/agent/types/api'
import type { AgentThinkingMode } from '@/views/agent/types/session'

const props = defineProps<{ modelValue: string; options: AgentModelOption[]; thinkingMode: AgentThinkingMode; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: string]; 'update:thinkingMode': [value: AgentThinkingMode] }>()
const { t } = useI18n()
const theme = useTheme()
const open = ref(false)
const browsedProvider = ref('')
const active = computed(() => props.options.find((item) => modelSelectionKey(item) === props.modelValue) || props.options[0])
const providers = computed(() => [...new Map(props.options.map((item) => [item.provider_key, { key: item.provider_key, label: item.provider_display_name || item.provider_key }])).values()])
const provider = computed(() => providers.value.find((item) => item.key === browsedProvider.value) || providers.value.find((item) => item.key === active.value?.provider_key) || providers.value[0])
const visibleModels = computed(() => props.options.filter((item) => item.provider_key === provider.value?.key))
const levels = computed<AgentThinkingMode[]>(() => {
  const supported = active.value?.reasoning_levels ?? ['low','medium','high','max','xhigh']
  if (!supported.length) return []
  return ['off','auto', ...(['low','medium','high','max','xhigh'] as const).filter((level) => supported.includes(level))]
})
const index = computed(() => Math.max(0, levels.value.includes(props.thinkingMode) ? levels.value.indexOf(props.thinkingMode) : levels.value.indexOf('auto')))
const label = computed(() => t('agent.workspace.thinking.' + (levels.value[index.value] || 'auto') + '.label'))
const shortLabel = computed(() => t('agent.workspace.thinking.' + (levels.value[index.value] || 'auto') + '.short'))
const isMax = computed(() => levels.value.length > 2 && index.value === levels.value.length - 1)
const thumbPosition = computed(() => index.value === 0 ? '13px' : isMax.value ? 'calc(100% - 13px)' : (index.value / Math.max(1,levels.value.length - 1) * 100) + '%')
watch([open, () => props.modelValue], () => { browsedProvider.value = active.value?.provider_key || '' })

/** 供应商仅作为浏览分组，选中模型后才更新会话。 */
function browse(key: string): void { if (!props.disabled) browsedProvider.value = key }
/** 使用完整复合键选择模型。 */
function select(value: string): void {
  if (props.disabled || !props.options.some((item) => modelSelectionKey(item) === value)) return
  if (value !== props.modelValue) emit('update:modelValue',value)
  open.value = false
}
/** 只提交模型实际支持的思考档位。 */
function slide(event: Event): void {
  if (props.disabled || !(event.target instanceof HTMLInputElement)) return
  const value = levels.value[Number(event.target.value)]
  if (value) emit('update:thinkingMode',value)
}
</script>
<template>
  <DropdownMenuRoot v-if="options.length" v-model:open="open">
    <DropdownMenuTrigger class="aui-model__trigger" :disabled="disabled" :aria-label="t('agent.workspace.model.select')" data-test="model-thinking-trigger">
      <span class="aui-model__label">{{ active?.display_name }}</span><span v-if="levels.length" class="aui-model__short">{{ shortLabel }}</span><i class="mdi mdi-chevron-down" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent side="top" align="end" :side-offset="10" :collision-padding="12" class="aui-portal aui-model__panel" :class="{ 'aui-dark':theme.current.value.dark }" data-test="model-thinking-menu">
        <DropdownMenuSub>
          <DropdownMenuSubTrigger class="aui-model__provider" :disabled="disabled" data-test="provider-selector-trigger">
            <span>{{ provider?.label }}</span><i class="mdi mdi-chevron-right" aria-hidden="true" />
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent :side-offset="6" :align-offset="-4" :collision-padding="12" class="aui-portal aui-model__providers" :class="{ 'aui-dark':theme.current.value.dark }" data-test="provider-option-list">
              <DropdownMenuItem v-for="item in providers" :key="item.key" class="aui-model__option" :disabled="disabled" :data-test="'provider-option-' + item.key" @select.prevent="browse(item.key)">
                <span>{{ item.label }}</span><i v-if="item.key === provider?.key" class="mdi mdi-check" aria-hidden="true" />
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
        <div class="aui-model__heading">{{ t('agent.config.providers.model') }}</div>
        <div class="aui-model__list" data-test="model-option-list">
          <DropdownMenuItem v-for="item in visibleModels" :key="modelSelectionKey(item)" class="aui-model__option" :disabled="disabled" :data-test="'model-option-' + modelSelectionKey(item)" @select="select(modelSelectionKey(item))">
            <span>{{ item.display_name }}</span><span v-if="item.input_types?.includes('image')" class="aui-model__badge">{{ t('agent.config.providers.badgeVisual') }}</span><i v-if="modelSelectionKey(item) === modelValue" class="mdi mdi-check" aria-hidden="true" />
          </DropdownMenuItem>
        </div>
        <div v-if="levels.length && provider?.key === active?.provider_key" class="aui-model__reasoning">
          <div class="aui-model__heading"><span>{{ t('agent.workspace.thinking.menuTitle') }}</span><strong>{{ label }}</strong></div>
          <div class="aui-model__slider" :class="isMax ? 'is-max' : 'is-normal'">
            <div class="aui-model__track" aria-hidden="true"><span class="aui-model__fill" :style="{width:thumbPosition}" /><span class="aui-model__dots" /><span class="aui-model__thumb" :style="{left:thumbPosition}" /></div>
            <input class="aui-model__range" type="range" min="0" :max="levels.length-1" step="1" :value="index" :disabled="disabled" :aria-label="t('agent.workspace.thinking.selectLevel')" :aria-valuetext="label" data-test="thinking-level-range" @input="slide" @keydown.stop>
          </div>
        </div>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
<style scoped>
.aui-model__trigger { display:flex; align-items:center; flex-shrink:1; min-width:0; gap:3px; max-width:min(220px,32cqw); padding:4px 3px; border-radius:6px; background:transparent; color:var(--aui-muted-foreground); font-size:12px; }
.aui-model__trigger:hover { background:var(--aui-muted); }
.aui-model__label { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.aui-model__short { flex-shrink:0; font-size:11px; }
/* reka-ui 的 DropdownMenuContent / SubContent 经 Portal 渲染，根节点不携带
   SFC 作用域属性（实测无 data-v-*），写在 scoped 里会被静默丢弃：弹层只剩
   `.aui-portal` 的 --aui-background（浅色与页面同白），表现为"面板没有底色"、
   子菜单浮成裸文字。故弹层外壳一律使用全局选择器。 */
:global(.aui-model__panel.aui-portal), :global(.aui-model__providers.aui-portal) {
  z-index: 3700;
  padding: 4px;
  border: 1px solid var(--aui-border);
  border-radius: 8px;
  /* 双重类名只为压过 .aui-portal 的 --aui-background：两者特异性相同时
     取决于打包顺序，深色下会随机退回页面底色，弹层与背景糊成一片。 */
  background: var(--aui-popover);
  box-shadow: 0 8px 24px #0002, 0 2px 6px #0001;
}
:global(.aui-model__panel.aui-portal) { width: min(288px, calc(100vw - 24px)); }
:global(.aui-model__providers.aui-portal) { min-width: 220px; max-width: calc(100vw - 24px); max-height: 60dvh; overflow: auto; }
.aui-model__provider,.aui-model__option { display:flex; align-items:center; gap:6px; min-height:36px; padding:7px 10px; border-radius:4px; outline:none; font-size:13px; cursor:pointer; }
.aui-model__provider { font-weight:500; border-bottom:1px solid var(--aui-border); }
.aui-model__provider > span:first-child,.aui-model__option > span:first-child { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.aui-model__option > .mdi,.aui-model__provider > .mdi { margin-left:auto; flex-shrink:0; color:var(--aui-muted-foreground); }
.aui-model__provider[data-highlighted],.aui-model__option[data-highlighted],.aui-model__provider[data-state=open] { background:var(--aui-muted); }
.aui-model__heading { display:flex; align-items:baseline; gap:6px; padding:8px 10px; color:var(--aui-muted-foreground); font-size:12px; line-height:20px; }
.aui-model__heading strong { color:var(--aui-foreground); font-size:inherit; font-weight:600; }
.aui-model__list { max-height:min(272px,42dvh); overflow:auto; }
.aui-model__badge { flex-shrink:0; padding:0 4px; border-radius:4px; background:var(--aui-muted); color:var(--aui-muted-foreground); font-size:10px; }
.aui-model__reasoning { margin-top:4px; padding-bottom:8px; border-top:1px solid var(--aui-border); }
.aui-model__slider {
  position: relative;
  padding: 2px 10px 4px;
}

/* 轨道：中性灰槽 + 蓝色填充段。 */
.aui-model__track {
  position: relative;
  height: 22px;
  border-radius: 999px;
  background: var(--aui-muted);
}

/* 填充段：宽度跟随拇指，默认蓝色。 */
.aui-model__fill {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  border-radius: 999px;
  background: linear-gradient(90deg, #3b82f6, #2563eb);
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.aui-model__slider.is-max .aui-model__fill {
  width: 100% !important;
  background:
    radial-gradient(ellipse at 44% 10%, rgba(216, 180, 254, 0.7), transparent 56%),
    linear-gradient(100deg, #3039e8 0%, #6b43fa 34%, #a65cff 66%, #cfadff 100%);
  box-shadow: 0 0 12px rgba(139, 92, 246, 0.18);
}

.aui-model__slider.is-max .aui-model__track::before,
.aui-model__slider.is-max .aui-model__track::after {
  position: absolute;
  z-index: 1;
  pointer-events: none;
  content: '';
}

.aui-model__slider.is-max .aui-model__track::before {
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

.aui-model__slider.is-max .aui-model__track::after {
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

.aui-model__slider.is-max .aui-model__dots {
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
.aui-model__dots {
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
.aui-model__thumb {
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

.aui-model__slider:hover .aui-model__thumb {
  transform: translate(-50%, -50%) scale(1.06);
}

.aui-model__slider.is-max .aui-model__thumb {
  z-index: 3;
  border: 1px solid #e7e3ef;
  box-shadow:
    0 1px 3px rgba(62, 42, 107, 0.12),
    0 0 8px rgba(196, 181, 253, 0.2);
}

.aui-model__slider:has(.aui-model__range:focus-visible) .aui-model__track {
  outline: 2px solid var(--aui-ring);
  outline-offset: 5px;
}

/* 原生 range：透明覆盖整条轨道，命中区域与视觉一致。
   左右各留 13px 等于拇指半径，保证首末档端点与圆钮中心对齐。 */
.aui-model__range {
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

.aui-model__range:disabled {
  cursor: default;
}

.aui-model__slider:has(.aui-model__range:disabled) .aui-model__track {
  opacity: 0.55;
}

.aui-model__slider:has(.aui-model__range:disabled) .aui-model__fill,
.aui-model__slider:has(.aui-model__range:disabled) .aui-model__dots,
.aui-model__slider:has(.aui-model__range:disabled) .aui-model__track::before,
.aui-model__slider:has(.aui-model__range:disabled) .aui-model__track::after {
  animation: none;
}

@media (prefers-reduced-motion: reduce) {
  .aui-model__slider.is-max .aui-model__fill,
  .aui-model__slider.is-max .aui-model__dots,
  .aui-model__slider.is-max .aui-model__track::before,
  .aui-model__slider.is-max .aui-model__track::after {
    animation: none;
  }

  .aui-model__fill,
  .aui-model__thumb {
    transition: none;
  }
}


</style>


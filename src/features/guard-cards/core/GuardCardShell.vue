<template>
  <section
    class="gc-shell"
    :class="[
      `gc-shell--${density}`,
      `gc-shell--risk-${normalizedRisk}`,
      { 'gc-shell--borderless': borderless },
    ]"
    data-test="guard-card-shell"
  >
    <header class="gc-shell__header">
      <div class="gc-shell__icon-wrap">
        <v-icon :icon="resolvedIcon" :size="density === 'compact' ? 20 : 26" />
      </div>

      <div class="gc-shell__heading">
        <div class="gc-shell__title-row">
          <h3 class="gc-shell__title" data-test="guard-title">{{ resolvedTitle }}</h3>
          <RiskMeter :risk="normalizedRisk" :compact="density === 'compact'" />
        </div>
        <div v-if="scaleText || summaryText" class="gc-shell__meta">
          <span v-if="scaleText" class="gc-shell__scale" data-test="guard-scale-summary">{{ scaleText }}</span>
          <span v-if="summaryText" class="gc-shell__summary" data-test="guard-summary">{{ summaryText }}</span>
        </div>
      </div>
    </header>

    <v-alert v-if="error" type="error" variant="tonal" density="comfortable" class="gc-shell__error" data-test="guard-error">
      {{ error }}
    </v-alert>

    <!-- compact 密度：仅呈现最小头部，可选展开 -->
    <template v-if="density === 'compact'">
      <div v-if="hasSlot('actions')" class="gc-shell__footer">
        <slot name="actions" />
      </div>
    </template>

    <!-- detail / inline 密度：同屏渲染所有步骤内容与附加插槽 -->
    <template v-else-if="density === 'detail' || density === 'inline'">
      <div class="gc-shell__body">
        <component :is="card.component" v-if="card?.component" :preview="preview" :blocks="blocks" />
        <template v-else-if="hasPluginCardUi && pluginCardUi">
          <PluginFrameCard
            :plugin-id="pluginCardUi.plugin_id"
            :kind-id="pluginCardUi.kind_id"
            :blocks="blocks"
            :headline="headline"
          />
          <GenericCard v-if="impactBlocks.length" :blocks="impactBlocks" />
        </template>
        <slot v-else-if="!blocks.length && hasSlot('empty')" name="empty" />
        <GenericCard v-else :blocks="blocks" />
        <slot name="confirm" :mode="'all'" />
      </div>
      <footer v-if="showActions" class="gc-shell__footer">
        <slot name="actions">
          <v-btn variant="text" color="error" :disabled="submitting" data-test="guard-cancel-btn" @click="emit('cancel')">
            {{ t('guard.confirmDialog.cancel') }}
          </v-btn>
          <v-spacer />
          <v-btn
            color="primary"
            :disabled="confirmDisabled"
            :loading="submitting"
            data-test="guard-confirm-btn"
            @click="emit('confirm')"
          >
            {{ confirmButtonText }}
          </v-btn>
        </slot>
      </footer>
    </template>

    <!-- full 密度：向导式分步（低风险无口令无 2FA 自动合并为单步） -->
    <template v-else>
      <nav
        v-if="!isSingleStep && wizardSteps.length > 1"
        class="gc-shell__stepper"
        aria-label="Approval steps"
        data-test="wizard-steps"
      >
        <div
          v-for="(step, idx) in wizardSteps"
          :key="step.id"
          class="gc-shell__step-pill"
          :class="{
            'is-active': idx === activeStepIndex,
            'is-done': idx < activeStepIndex,
          }"
          data-test="wizard-step"
        >
          <span class="gc-shell__step-num">{{ idx + 1 }}</span>
          <span>{{ t(step.labelKey) }}</span>
        </div>
      </nav>

      <div
        ref="stepScrollRef"
        class="gc-shell__body gc-shell__body--scrollable"
        data-test="step-scroll-container"
        @scroll.passive="handleStepScroll"
      >
        <template v-if="isSingleStep">
          <component :is="card.component" v-if="card?.component" :preview="preview" :blocks="blocks" />
          <template v-else-if="hasPluginCardUi && pluginCardUi">
            <PluginFrameCard
              :plugin-id="pluginCardUi.plugin_id"
              :kind-id="pluginCardUi.kind_id"
              :blocks="blocks"
              :headline="headline"
            />
            <GenericCard v-if="impactBlocks.length" :blocks="impactBlocks" />
          </template>
          <GenericCard v-else :blocks="blocks" />
          <slot name="confirm" :mode="'all'" />
        </template>

        <template v-else-if="currentStep?.isConfirm">
          <slot name="confirm" :mode="currentStep.confirmMode || 'all'" />
        </template>

        <template v-else>
          <component
            :is="card.component"
            v-if="card?.component"
            :preview="preview"
            :blocks="currentStep?.stepBlocks || []"
            :step-id="currentStep?.id"
          />
          <PluginFrameCard
            v-else-if="hasPluginCardUi && pluginCardUi && currentStep?.id === 'content'"
            :plugin-id="pluginCardUi.plugin_id"
            :kind-id="pluginCardUi.kind_id"
            :blocks="blocks"
            :headline="headline"
          />
          <GenericCard v-else :blocks="currentStep?.stepBlocks || []" />
        </template>
      </div>

      <div
        v-if="needsReadingGate && !readingGateSatisfied"
        class="gc-shell__reading-gate"
        data-test="reading-gate"
      >
        <div class="gc-shell__reading-gate-text">
          <v-icon icon="mdi-book-open-page-variant-outline" size="18" />
          <span>{{ t('guard.confirmDialog.readingGateHint') }}</span>
        </div>
        <v-btn
          size="small"
          variant="tonal"
          color="warning"
          data-test="reading-gate-confirm"
          @click="unlockReadingGate"
        >
          {{ hasCollapsedContent ? t('guard.confirmDialog.expandAll') : t('guard.confirmDialog.readConfirm') }}
        </v-btn>
      </div>

      <footer v-if="showActions" class="gc-shell__footer">
        <slot name="actions">
          <v-btn
            variant="text"
            color="error"
            :disabled="submitting"
            data-test="guard-cancel-btn"
            @click="emit('cancel')"
          >
            {{ t('guard.confirmDialog.cancel') }}
          </v-btn>
          <v-spacer />
          <v-btn
            v-if="!isSingleStep && activeStepIndex > 0"
            variant="tonal"
            :disabled="submitting"
            data-test="wizard-prev-btn"
            @click="prevStep"
          >
            {{ t('guard.confirmDialog.prevStep') }}
          </v-btn>
          <v-btn
            v-if="!isSingleStep && !isFinalStep"
            color="primary"
            :disabled="needsReadingGate && !readingGateSatisfied"
            data-test="wizard-next-btn"
            @click="nextStep"
          >
            {{ t('guard.confirmDialog.nextStep') }}
          </v-btn>
          <v-btn
            v-else
            color="primary"
            :disabled="confirmDisabled"
            :loading="submitting"
            data-test="guard-confirm-btn"
            @click="emit('confirm')"
          >
            {{ confirmButtonText }}
          </v-btn>
        </slot>
      </footer>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, useSlots, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type {
  GuardConfirmStrength,
  GuardPluginCardUiMeta,
  GuardPreviewBlock,
  GuardPreviewBundle,
  GuardRisk,
} from '@/shared/api/guard'
import { getGuardCard } from './registry'
import type { GuardCardDensity, GuardCardStep } from './types'
import { GUARD_EXPAND_ALL_KEY } from './expandSignal'
import RiskMeter from './RiskMeter.vue'
import GenericCard from './GenericCard.vue'
import PluginFrameCard from './PluginFrameCard.vue'

interface ResolvedWizardStep {
  id: string
  labelKey: string
  isConfirm: boolean
  confirmMode?: 'all' | 'phrase' | 'step_up'
  stepBlocks: GuardPreviewBlock[]
}

const DEFAULT_STEPS: GuardCardStep[] = [
  {
    id: 'content',
    labelKey: 'guard.steps.content',
    blocks: [
      'targets', 'code', 'files', 'plan', 'diff', 'key_values', 'tool_args',
      'summary', 'resources', 'dry_run', 'risk', 'link',
    ],
  },
  {
    id: 'impact',
    labelKey: 'guard.steps.impact',
    blocks: ['impact'],
  },
]

const props = withDefaults(defineProps<{
  kindId?: string
  kindLabel?: string
  summary?: string
  risk: GuardRisk
  preview?: GuardPreviewBundle | null
  pluginCardUi?: GuardPluginCardUiMeta | null
  confirmStrength?: GuardConfirmStrength | null
  confirmPhrase?: string | null
  stepUpRequired?: boolean
  cooldownRemaining?: number
  density?: GuardCardDensity
  submitting?: boolean
  confirmBlocked?: boolean
  error?: string
  showActions?: boolean
  borderless?: boolean
}>(), {
  kindId: '',
  kindLabel: '',
  summary: '',
  preview: null,
  pluginCardUi: null,
  confirmStrength: null,
  confirmPhrase: null,
  stepUpRequired: false,
  cooldownRemaining: 0,
  density: 'full',
  submitting: false,
  confirmBlocked: false,
  error: '',
  showActions: true,
  borderless: false,
})

const emit = defineEmits<{
  confirm: []
  cancel: []
  'step-change': [index: number]
}>()

const { t } = useI18n()
const slots = useSlots()

function hasSlot(name: string): boolean {
  return Boolean(slots[name])
}

const normalizedRisk = computed<GuardRisk>(() => {
  const num = Number(props.risk)
  if (!Number.isFinite(num) || num <= 0) return 0
  if (num >= 4) return 4
  return Math.round(num) as GuardRisk
})

const card = computed(() => getGuardCard(props.kindId))
const hasPluginCardUi = computed(() =>
  Boolean(!card.value?.component && props.pluginCardUi?.plugin_id && props.pluginCardUi?.kind_id),
)
const blocks = computed<GuardPreviewBlock[]>(() => props.preview?.blocks ?? [])
const impactBlocks = computed<GuardPreviewBlock[]>(() =>
  blocks.value.filter((item) => item.type === 'impact'),
)
const headline = computed(() => props.preview?.headline ?? null)

const resolvedIcon = computed(() => card.value?.icon || 'mdi-shield-alert-outline')

const resolvedTitle = computed(() => {
  if (card.value) {
    return card.value.title(headline.value, t, props.summary || props.kindLabel)
  }
  return props.kindLabel || props.summary || t('guard.confirmDialog.title')
})

const scaleText = computed(() => {
  const targetsBlock = blocks.value.find(
    (item): item is Extract<GuardPreviewBlock, { type: 'targets' }> => item.type === 'targets',
  )
  if (targetsBlock && props.density !== 'compact') {
    return ''
  }
  if (targetsBlock && targetsBlock.total > 0) {
    const offlineCount = Array.isArray(targetsBlock.items)
      ? targetsBlock.items.filter((item) => item.status === 'offline').length
      : 0
    if (offlineCount > 0) {
      return t('guard.confirmDialog.scaleSummaryWithOffline', {
        total: targetsBlock.total,
        offline: offlineCount,
      })
    }
    return t('guard.confirmDialog.scaleSummary', { count: targetsBlock.total })
  }
  const count = headline.value?.count
  if (
    typeof count === 'number'
    && count > 0
    && ['node', 'group'].includes(headline.value?.object_kind || '')
  ) {
    return t('guard.confirmDialog.scaleSummary', { count })
  }
  return ''
})

const summaryText = computed(() => {
  if (!props.summary || props.summary === resolvedTitle.value) return ''
  return props.summary
})

const confirmButtonText = computed(() => {
  if (card.value) return t(card.value.confirmLabelKey)
  return t('common.actions.confirm')
})

const confirmDisabled = computed(() => props.cooldownRemaining > 0 || props.submitting || props.confirmBlocked)

/** 低风险（risk <= 1）且无确认词、无二次验证时自动合并为单步。 */
const isSingleStep = computed(() =>
  props.density === 'full'
  && normalizedRisk.value <= 1
  && !props.confirmPhrase
  && !props.stepUpRequired,
)

const wizardSteps = computed<ResolvedWizardStep[]>(() => {
  const definitions = card.value?.steps?.length ? card.value.steps : DEFAULT_STEPS
  const claimedTypes = new Set<GuardPreviewBlock['type']>()
  for (const step of definitions) {
    for (const type of step.blocks) claimedTypes.add(type)
  }
  const unclaimedBlocks = blocks.value.filter((b) => !claimedTypes.has(b.type))

  const contentSteps: ResolvedWizardStep[] = []
  let attachedUnclaimed = false
  for (const step of definitions) {
    const typeSet = new Set(step.blocks)
    const matched = blocks.value.filter((b) => typeSet.has(b.type))
    if (matched.length > 0 || (!attachedUnclaimed && unclaimedBlocks.length > 0)) {
      const combined = attachedUnclaimed ? matched : [...matched, ...unclaimedBlocks]
      attachedUnclaimed = true
      if (combined.length > 0) {
        contentSteps.push({
          id: step.id,
          labelKey: step.labelKey,
          isConfirm: false,
          stepBlocks: combined,
        })
      }
    }
  }
  if (!attachedUnclaimed && unclaimedBlocks.length > 0) {
    contentSteps.unshift({
      id: 'content',
      labelKey: 'guard.steps.content',
      isConfirm: false,
      stepBlocks: unclaimedBlocks,
    })
  }
  if (hasPluginCardUi.value && !contentSteps.some((step) => step.id === 'content')) {
    contentSteps.unshift({
      id: 'content',
      labelKey: 'guard.steps.content',
      isConfirm: false,
      stepBlocks: [],
    })
  }

  // 外壳总是在最后自动追加不可删除的确认与验证步；同时需要确认词与二次验证时拆为两步，验证放在最后一步。
  const hasPhraseRequirement = props.confirmStrength === 'type_phrase' || Boolean(props.confirmPhrase)
  const hasStepUpRequirement = Boolean(props.stepUpRequired || props.confirmStrength === 'step_up')

  if (hasPhraseRequirement && hasStepUpRequirement) {
    contentSteps.push(
      {
        id: 'confirm_phrase',
        labelKey: 'guard.steps.confirmPhrase',
        isConfirm: true,
        confirmMode: 'phrase',
        stepBlocks: [],
      },
      {
        id: 'verify_step_up',
        labelKey: 'guard.steps.verifyStepUp',
        isConfirm: true,
        confirmMode: 'step_up',
        stepBlocks: [],
      },
    )
  } else {
    contentSteps.push({
      id: 'confirm',
      labelKey: 'guard.steps.confirm',
      isConfirm: true,
      confirmMode: 'all',
      stepBlocks: [],
    })
  }
  return contentSteps
})

const activeStepIndex = ref(0)
const currentStep = computed(() => wizardSteps.value[activeStepIndex.value] || wizardSteps.value[0])
const isConfirmStep = computed(() => Boolean(currentStep.value?.isConfirm))
const isFinalStep = computed(() => activeStepIndex.value === wizardSteps.value.length - 1)
const isConfirmReady = computed(() => !confirmDisabled.value && (props.density !== 'full' || isSingleStep.value || isFinalStep.value))

defineExpose({
  isConfirmReady,
})

const stepScrollRef = ref<HTMLElement | null>(null)
const hasScrollOverflow = ref(false)
const hasCollapsedContent = ref(false)
const scrolledToBottom = ref<Record<string, boolean>>({})
const readConfirmed = ref<Record<string, boolean>>({})
const expandAllSignal = ref(0)

provide(GUARD_EXPAND_ALL_KEY, expandAllSignal)

function inspectStepContent() {
  const el = stepScrollRef.value
  if (!el) {
    hasScrollOverflow.value = false
    hasCollapsedContent.value = false
    return
  }
  // 单测环境容器高度通常为 0：只有存在真实可度量高度时才触发滚动溢出门禁，避免死锁。
  hasScrollOverflow.value = el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 4
  hasCollapsedContent.value = Boolean(el.querySelector('[data-collapsed="true"]'))
}

function handleStepScroll() {
  const el = stepScrollRef.value
  const id = currentStep.value?.id
  if (!el || !id) return
  if (el.clientHeight > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 4) {
    scrolledToBottom.value = { ...scrolledToBottom.value, [id]: true }
  }
}

const needsReadingGate = computed(() =>
  props.density === 'full'
  && !isSingleStep.value
  && !isConfirmStep.value
  && normalizedRisk.value >= 3
  && (hasScrollOverflow.value || hasCollapsedContent.value),
)

const readingGateSatisfied = computed(() => {
  if (!needsReadingGate.value) return true
  const id = currentStep.value?.id || ''
  if (readConfirmed.value[id]) return true
  if (hasCollapsedContent.value) return false
  return Boolean(scrolledToBottom.value[id])
})

function unlockReadingGate() {
  const id = currentStep.value?.id
  expandAllSignal.value += 1
  if (id) readConfirmed.value = { ...readConfirmed.value, [id]: true }
  void nextTick(inspectStepContent)
}

function nextStep() {
  if (needsReadingGate.value && !readingGateSatisfied.value) return
  if (activeStepIndex.value < wizardSteps.value.length - 1) {
    activeStepIndex.value += 1
    emit('step-change', activeStepIndex.value)
  }
}

function prevStep() {
  if (activeStepIndex.value > 0) {
    activeStepIndex.value -= 1
    emit('step-change', activeStepIndex.value)
  }
}

watch(
  () => [props.kindId, props.preview, props.pluginCardUi],
  () => {
    activeStepIndex.value = 0
    expandAllSignal.value = 0
    scrolledToBottom.value = {}
    readConfirmed.value = {}
    void nextTick(inspectStepContent)
  },
  { deep: true },
)

watch(
  () => [activeStepIndex.value, isSingleStep.value, props.density],
  () => {
    void nextTick(inspectStepContent)
  },
)

let observer: MutationObserver | null = null

onMounted(() => {
  void nextTick(inspectStepContent)
  if (typeof MutationObserver !== 'undefined' && stepScrollRef.value) {
    observer = new MutationObserver(() => {
      inspectStepContent()
    })
    observer.observe(stepScrollRef.value, {
      attributes: true,
      attributeFilter: ['data-collapsed'],
      childList: true,
      subtree: true,
    })
  }
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})
</script>

<style scoped>
.gc-shell {
  --gc-accent: #16a34a;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  overflow: hidden;
  border-radius: var(--sm-radius, 8px);
  background: rgb(var(--v-theme-surface, 255 255 255));
  color: rgb(var(--v-theme-on-surface, 24 24 27));
}

.gc-shell--risk-0 { --gc-accent: #16a34a; }
.gc-shell--risk-1 { --gc-accent: #0284c7; }
.gc-shell--risk-2 { --gc-accent: #d97706; }
.gc-shell--risk-3 { --gc-accent: #ea580c; }
.gc-shell--risk-4 { --gc-accent: #dc2626; }

.gc-shell--borderless {
  background: transparent;
  border-radius: 0;
}

.gc-shell__header {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  padding: 16px 18px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color, 24 24 27), 0.12);
}

.gc-shell__icon-wrap {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--gc-accent);
  background: color-mix(in srgb, var(--gc-accent) 12%, transparent);
}

.gc-shell--compact .gc-shell__icon-wrap {
  width: 32px;
  height: 32px;
  border-radius: 8px;
}

.gc-shell__heading {
  flex: 1;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
}

.gc-shell__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
}

.gc-shell__title {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.35;
}

.gc-shell__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 12px;
  opacity: 0.78;
}

.gc-shell__error {
  margin: 12px 18px 0;
  min-width: 0;
  box-sizing: border-box;
}

.gc-shell__stepper {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  padding: 10px 18px;
  border-bottom: 1px solid rgba(var(--v-border-color, 24 24 27), 0.1);
  background: rgba(var(--v-theme-surface-variant, 244 245 247), 0.35);
}

.gc-shell__step-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
  padding: 4px 10px 4px 4px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  opacity: 0.65;
}

.gc-shell__step-pill.is-active {
  opacity: 1;
  background: rgba(var(--v-theme-primary, 24 103 192), 0.14);
  color: rgb(var(--v-theme-primary, 24 103 192));
}

.gc-shell__step-pill.is-done {
  opacity: 0.9;
  color: #16a34a;
}

.gc-shell__step-num {
  width: 20px;
  height: 20px;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  flex-shrink: 0;
  font-size: 11px;
  background: rgba(var(--v-theme-on-surface, 24 24 27), 0.12);
}

.gc-shell__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  padding: 14px 18px;
}

.gc-shell__body > * {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.gc-shell__body--scrollable {
  max-height: min(60vh, 520px);
  overflow-y: auto;
  overflow-x: hidden;
}

.gc-shell__reading-gate {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
  box-sizing: border-box;
  margin: 0 18px 12px;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-theme-warning, 237 108 2), 0.32);
  background: rgba(var(--v-theme-warning, 237 108 2), 0.08);
  font-size: 12px;
}

.gc-shell__reading-gate-text {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-weight: 600;
}

.gc-shell__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  padding: 10px 18px 14px;
  border-top: 1px solid rgba(var(--v-border-color, 24 24 27), 0.1);
}

@media (max-width: 600px) {
  .gc-shell__header {
    padding: 12px 12px 10px;
  }

  .gc-shell__error {
    margin: 10px 12px 0;
  }

  .gc-shell__stepper {
    padding: 8px 12px;
    gap: 6px;
  }

  .gc-shell__body {
    padding: 12px;
    gap: 10px;
  }

  .gc-shell__reading-gate {
    margin: 0 12px 10px;
  }

  .gc-shell__footer {
    padding: 8px 12px 12px;
  }
}

.gc-shell--borderless .gc-shell__header {
  padding-inline: 0;
  padding-top: 4px;
}

.gc-shell--borderless .gc-shell__error,
.gc-shell--borderless .gc-shell__reading-gate {
  margin-inline: 0;
}

.gc-shell--borderless .gc-shell__stepper {
  padding-inline: 0;
  background: transparent;
}

.gc-shell--borderless .gc-shell__body {
  padding-inline: 0;
}

.gc-shell--borderless .gc-shell__footer {
  padding-inline: 0;
}
</style>

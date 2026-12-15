<script setup lang="ts">
import { computed } from 'vue'
import ThemeToggle from '@/components/header/ThemeToggle.vue'
import LanguageToggle from '@/components/header/LanguageToggle.vue'

const props = withDefaults(defineProps<{
  steps: string[]
  stepDescriptions?: string[]
  modelValue: number
  nextText: string
  previousText: string
  submitting?: boolean
  nextDisabled?: boolean
  nextIcon?: string
  showPrevious?: boolean
  showTools?: boolean
}>(), {
  stepDescriptions: () => [],
  submitting: false,
  nextDisabled: false,
  nextIcon: 'mdi-arrow-right',
  showPrevious: false,
  showTools: true,
})

const emit = defineEmits<{
  (event: 'next'): void
  (event: 'previous'): void
  (event: 'select-step', stepNumber: number): void
}>()

const isFinalStep = computed(() => props.modelValue >= props.steps.length)

function stepClass(index: number) {
  const stepNumber = index + 1
  const canNavigate = stepNumber < props.modelValue && !isFinalStep.value
  return {
    'is-active': stepNumber === props.modelValue,
    'is-complete': stepNumber < props.modelValue,
    'is-clickable': canNavigate,
  }
}

function handleStepClick(index: number) {
  const stepNumber = index + 1
  if (stepNumber < props.modelValue && !isFinalStep.value) {
    emit('select-step', stepNumber)
  }
}
</script>

<template>
  <section class="install-wizard" data-test="install-wizard">
    <div class="install-wizard__container">
      <header class="sm-page__header install-wizard__topbar">
        <div class="sm-page__title">
          <div class="sm-page__copy">
            <h1 class="sm-page__heading">{{ $t('install.title') }}</h1>
          </div>
        </div>

        <div v-if="showTools" class="install-wizard__tools" data-test="install-topbar-tools">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      <slot name="banner" />

      <div class="sm-panel install-wizard__shell">
        <aside class="install-wizard__rail">
          <nav class="install-wizard__steps" :aria-label="$t('install.title')">
            <button
              v-for="(item, index) in steps"
              :key="item"
              type="button"
              class="install-wizard__step"
              :class="stepClass(index)"
              :disabled="!(index + 1 < modelValue && !isFinalStep)"
              :aria-current="index + 1 === modelValue ? 'step' : undefined"
              @click="handleStepClick(index)"
            >
              <span class="install-wizard__step-index">
                <v-icon v-if="index + 1 < modelValue" icon="mdi-check" size="14" />
                <span v-else>{{ index + 1 }}</span>
              </span>
              <strong class="install-wizard__step-title">{{ item }}</strong>
            </button>
          </nav>
        </aside>

        <div class="install-wizard__main">
          <div class="install-wizard__content">
            <slot />
          </div>

          <v-divider v-if="!isFinalStep || showPrevious" class="install-wizard__action-divider" />

          <footer v-if="!isFinalStep || showPrevious" class="install-wizard__actions">
            <div class="install-wizard__actions-buttons">
              <v-btn
                v-if="showPrevious"
                variant="outlined"
                color="primary"
                rounded="lg"
                prepend-icon="mdi-arrow-left"
                data-test="install-wizard-previous"
                @click="emit('previous')"
              >
                {{ previousText }}
              </v-btn>

              <v-btn
                v-if="!isFinalStep"
                color="primary"
                variant="flat"
                rounded="lg"
                :append-icon="nextIcon"
                :loading="submitting"
                :disabled="submitting || nextDisabled"
                data-test="install-wizard-next"
                @click="emit('next')"
              >
                {{ nextText }}
              </v-btn>
            </div>
          </footer>
        </div>
      </div>

      <slot name="footer" />
    </div>
  </section>
</template>

<style scoped>
.install-wizard {
  width: 100%;
  min-height: 100dvh;
  padding: 24px 20px 40px;
  background: rgb(var(--v-theme-background));
  color: rgb(var(--v-theme-on-background));
}

.install-wizard__container {
  width: min(100%, 1040px);
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.install-wizard__logo-wrap {
  padding: 8px;
}

.install-wizard__logo {
  width: 28px;
  height: 28px;
  display: block;
}

.install-wizard__subtitle {
  display: block;
  margin-top: 2px;
  font-size: 13px;
  color: var(--sm-muted);
}

.install-wizard__tools {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: var(--sm-radius);
  background: rgb(var(--v-theme-surface));
}

.install-wizard__tools :deep(.v-btn) {
  width: 34px;
  height: 34px;
  min-width: 34px;
  border-radius: 6px;
}

.install-wizard__shell {
  display: flex;
  min-height: 580px;
}

.install-wizard__rail {
  width: 240px;
  flex: 0 0 240px;
  padding: 16px;
  border-right: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  background: rgba(var(--v-theme-surface-variant), 0.22);
}

.install-wizard__steps {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.install-wizard__step {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 42px;
  padding: 8px 12px;
  border: 0;
  border-radius: var(--sm-radius);
  background: transparent;
  color: var(--sm-muted);
  text-align: left;
  cursor: default;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.install-wizard__step.is-clickable {
  cursor: pointer;
}

.install-wizard__step.is-clickable:hover {
  background: rgba(var(--v-theme-on-surface), 0.05);
  color: rgb(var(--v-theme-on-surface));
}

.install-wizard__step.is-active {
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}

.install-wizard__step.is-complete {
  color: rgb(var(--v-theme-on-surface));
}

.install-wizard__step-index {
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(var(--v-border-color), 0.32);
  border-radius: 50%;
  font-size: 12px;
  font-weight: 700;
  flex: 0 0 auto;
}

.install-wizard__step.is-active .install-wizard__step-index {
  border-color: rgb(var(--v-theme-primary));
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
}

.install-wizard__step.is-complete .install-wizard__step-index {
  border-color: rgb(var(--v-theme-success));
  background: rgb(var(--v-theme-success));
  color: rgb(var(--v-theme-on-success));
}

.install-wizard__step-title {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
}

.install-wizard__main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.install-wizard__content {
  flex: 1 1 auto;
  padding: 24px 28px;
  min-width: 0;
}

.install-wizard__action-divider {
  margin: 0;
  border-color: rgba(var(--v-border-color), var(--sm-card-border-opacity));
  opacity: 1;
}

.install-wizard__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 16px;
  padding: 16px 28px;
}

.install-wizard__footer-step {
  font-size: 13px;
  color: var(--sm-muted);
}

.install-wizard__actions-buttons {
  display: flex;
  align-items: center;
  gap: 10px;
}

.install-wizard__actions-buttons :deep(.v-btn) {
  min-width: 120px;
  font-weight: 600;
}

@media (max-width: 900px) {
  .install-wizard {
    padding: 16px 12px 28px;
  }

  .install-wizard__shell {
    flex-direction: column;
    min-height: 0;
  }

  .install-wizard__rail {
    width: 100%;
    flex: 0 0 auto;
    padding: 12px 16px;
    border-right: 0;
    border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  }

  .install-wizard__steps {
    flex-direction: row;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .install-wizard__steps::-webkit-scrollbar {
    display: none;
  }

  .install-wizard__step {
    width: auto;
    flex: 0 0 auto;
  }

  .install-wizard__step-title {
    white-space: nowrap;
  }

  .install-wizard__content {
    padding: 20px 18px;
  }

  .install-wizard__actions {
    flex-direction: column;
    align-items: stretch;
    padding: 14px 18px;
  }

  .install-wizard__footer-step {
    display: none;
  }

  .install-wizard__actions-buttons {
    flex-direction: column-reverse;
  }

  .install-wizard__actions-buttons :deep(.v-btn) {
    width: 100%;
  }
}
</style>

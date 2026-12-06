<script setup lang="ts">
import { computed } from 'vue'
import ThemeToggle from '@/components/header/ThemeToggle.vue'
import LanguageToggle from '@/components/header/LanguageToggle.vue'

const props = withDefaults(defineProps<{
  steps: string[]
  modelValue: number
  submitting?: boolean
  nextText: string
  finishText: string
  showTools?: boolean
}>(), {
  submitting: false,
  showTools: true,
})

const emit = defineEmits<{
  (event: 'next'): void
  (event: 'finish'): void
}>()

const isFinalStep = computed(() => props.modelValue >= props.steps.length)

function stepClass(index: number) {
  const stepNumber = index + 1
  return {
    'is-active': stepNumber === props.modelValue,
    'is-complete': stepNumber < props.modelValue,
  }
}
</script>

<template>
  <section class="init-user-flow" data-test="init-user-flow">
    <div class="init-user-flow__inner">
      <header class="sm-page__header init-user-flow__topbar">
        <div class="sm-page__title">
          <div class="sm-page__copy">
            <h1 class="sm-page__heading">{{ $t('userInfo.init.title') }}</h1>
          </div>
        </div>

        <div v-if="showTools" class="init-user-flow__tools" data-test="init-user-topbar-tools">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      <div class="sm-panel init-user-flow__panel">
        <aside class="init-user-flow__rail">
          <nav class="init-user-flow__steps" :aria-label="$t('userInfo.init.title')">
            <div
              v-for="(item, index) in steps"
              :key="item"
              class="init-user-flow__step"
              :class="stepClass(index)"
              :aria-current="index + 1 === modelValue ? 'step' : undefined"
            >
              <span class="init-user-flow__step-index">
                <v-icon v-if="index + 1 < modelValue" icon="mdi-check" size="14" />
                <span v-else>{{ index + 1 }}</span>
              </span>
              <strong class="init-user-flow__step-title">{{ item }}</strong>
            </div>
          </nav>
        </aside>

        <div class="init-user-flow__main">
          <div class="init-user-flow__body">
            <slot />
          </div>

          <v-divider class="init-user-flow__divider" />

          <footer class="init-user-flow__actions">
            <v-btn
              v-if="!isFinalStep"
              color="primary"
              variant="flat"
              rounded="lg"
              append-icon="mdi-arrow-right"
              :loading="submitting"
              :disabled="submitting"
              data-test="init-user-flow-next"
              @click="emit('next')"
            >
              {{ nextText }}
            </v-btn>
            <v-btn
              v-else
              color="primary"
              variant="flat"
              rounded="lg"
              append-icon="mdi-arrow-right"
              data-test="init-user-flow-finish"
              @click="emit('finish')"
            >
              {{ finishText }}
            </v-btn>
          </footer>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.init-user-flow {
  width: 100%;
  min-height: 100dvh;
  padding: 24px 20px 40px;
  background: rgb(var(--v-theme-background));
  color: rgb(var(--v-theme-on-background));
}

.init-user-flow__inner {
  width: min(100%, 1040px);
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.init-user-flow__tools {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: var(--sm-radius);
  background: rgb(var(--v-theme-surface));
}

.init-user-flow__tools :deep(.v-btn) {
  width: 34px;
  height: 34px;
  min-width: 34px;
  border-radius: 6px;
}

.init-user-flow__panel {
  display: flex;
  min-height: 540px;
}

.init-user-flow__rail {
  width: 240px;
  flex: 0 0 240px;
  padding: 16px;
  border-right: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  background: rgba(var(--v-theme-surface-variant), 0.22);
}

.init-user-flow__steps {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.init-user-flow__step {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 42px;
  padding: 8px 12px;
  border-radius: var(--sm-radius);
  color: var(--sm-muted);
}

.init-user-flow__step.is-active {
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}

.init-user-flow__step.is-complete {
  color: rgb(var(--v-theme-on-surface));
}

.init-user-flow__step-index {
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

.init-user-flow__step.is-active .init-user-flow__step-index {
  border-color: rgb(var(--v-theme-primary));
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
}

.init-user-flow__step.is-complete .init-user-flow__step-index {
  border-color: rgb(var(--v-theme-success));
  background: rgb(var(--v-theme-success));
  color: rgb(var(--v-theme-on-success));
}

.init-user-flow__step-title {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
}

.init-user-flow__main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.init-user-flow__body {
  flex: 1 1 auto;
  padding: 24px 28px;
  min-width: 0;
}

.init-user-flow__divider {
  margin: 0;
  border-color: rgba(var(--v-border-color), var(--sm-card-border-opacity));
  opacity: 1;
}

.init-user-flow__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 16px;
  padding: 16px 28px;
}

.init-user-flow__actions :deep(.v-btn) {
  min-width: 136px;
  font-weight: 600;
}

@media (max-width: 900px) {
  .init-user-flow {
    padding: 16px 12px 28px;
  }

  .init-user-flow__panel {
    flex-direction: column;
    min-height: 0;
  }

  .init-user-flow__rail {
    width: 100%;
    flex: 0 0 auto;
    padding: 12px 16px;
    border-right: 0;
    border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  }

  .init-user-flow__steps {
    flex-direction: row;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .init-user-flow__steps::-webkit-scrollbar {
    display: none;
  }

  .init-user-flow__step {
    width: auto;
    flex: 0 0 auto;
  }

  .init-user-flow__step-title {
    white-space: nowrap;
  }

  .init-user-flow__body {
    padding: 20px 18px;
  }

  .init-user-flow__actions {
    padding: 14px 18px;
  }

  .init-user-flow__actions :deep(.v-btn) {
    width: 100%;
  }
}
</style>

<template>
  <section class="execution-strategy">
    <div class="execution-strategy__fields">
      <div class="execution-strategy__item">
        <div class="execution-strategy__label">
          <span>{{ t('cluster.execution.strategy.batchSize') }}</span>
          <v-tooltip :text="t('cluster.execution.strategy.batchSizeHint')" location="top">
            <template v-slot:activator="{ props }">
              <v-icon size="14" v-bind="props">mdi-information-outline</v-icon>
            </template>
          </v-tooltip>
        </div>
        <div class="execution-strategy__control">
          <v-slider
            :model-value="modelValue.batch_size"
            :min="1"
            :max="500"
            :step="1"
            color="primary"
            hide-details
            @update:model-value="patch('batch_size', Number($event))"
          />
          <v-text-field
            :model-value="modelValue.batch_size"
            type="number"
            :min="1"
            :max="500"
            density="comfortable"
            variant="outlined"
            hide-details
            class="execution-strategy__number"
            @update:model-value="patch('batch_size', Number($event))"
          />
        </div>
        <div class="execution-strategy__hint">
          {{ t('cluster.execution.strategy.batchSizeLabel', { value: modelValue.batch_size }) }}
        </div>
      </div>

      <div class="execution-strategy__item">
        <div class="execution-strategy__label">
          <span>{{ t('cluster.execution.strategy.canary') }}</span>
          <v-tooltip :text="t('cluster.execution.strategy.canaryHint')" location="top">
            <template v-slot:activator="{ props }">
              <v-icon size="14" v-bind="props">mdi-information-outline</v-icon>
            </template>
          </v-tooltip>
        </div>
        <div class="execution-strategy__control">
          <v-slider
            :model-value="modelValue.canary_count"
            :min="0"
            :max="50"
            :step="1"
            color="primary"
            hide-details
            @update:model-value="patch('canary_count', Number($event))"
          />
          <v-text-field
            :model-value="modelValue.canary_count"
            type="number"
            :min="0"
            :max="50"
            density="comfortable"
            variant="outlined"
            hide-details
            class="execution-strategy__number"
            @update:model-value="patch('canary_count', Number($event))"
          />
        </div>
        <div class="execution-strategy__hint">
          {{ modelValue.canary_count === 0
            ? t('cluster.execution.strategy.canaryDisabled')
            : t('cluster.execution.strategy.canaryLabel', { count: modelValue.canary_count }) }}
        </div>
      </div>

      <div class="execution-strategy__item">
        <div class="execution-strategy__label">
          <span>{{ t('cluster.execution.strategy.perNodeTimeout') }}</span>
          <v-tooltip :text="t('cluster.execution.strategy.perNodeTimeoutHint')" location="top">
            <template v-slot:activator="{ props }">
              <v-icon size="14" v-bind="props">mdi-information-outline</v-icon>
            </template>
          </v-tooltip>
        </div>
        <div class="execution-strategy__control">
          <v-slider
            :model-value="modelValue.timeout_per_node"
            :min="1"
            :max="300"
            :step="1"
            color="primary"
            hide-details
            @update:model-value="patch('timeout_per_node', Number($event))"
          />
          <v-text-field
            :model-value="modelValue.timeout_per_node"
            type="number"
            :min="1"
            :max="300"
            density="comfortable"
            variant="outlined"
            hide-details
            suffix="秒"
            class="execution-strategy__number"
            @update:model-value="patch('timeout_per_node', Number($event))"
          />
        </div>
      </div>

      <div class="execution-strategy__item">
        <div class="execution-strategy__label">
          <span>{{ t('cluster.execution.strategy.retry') }}</span>
          <v-tooltip :text="t('cluster.execution.strategy.retryHint')" location="top">
            <template v-slot:activator="{ props }">
              <v-icon size="14" v-bind="props">mdi-information-outline</v-icon>
            </template>
          </v-tooltip>
        </div>
        <v-select
          :model-value="modelValue.max_retries"
          :items="retryOptions"
          item-title="label"
          item-value="value"
          density="comfortable"
          variant="outlined"
          hide-details
          @update:model-value="patch('max_retries', Number($event))"
        />
      </div>

      <div class="execution-strategy__item execution-strategy__item--switch">
        <div class="execution-strategy__label">
          <span>{{ t('cluster.execution.strategy.stopOnFailure') }}</span>
          <v-tooltip :text="t('cluster.execution.strategy.stopOnFailureHint')" location="top">
            <template v-slot:activator="{ props }">
              <v-icon size="14" v-bind="props">mdi-information-outline</v-icon>
            </template>
          </v-tooltip>
        </div>
        <v-switch
          :model-value="modelValue.stop_on_failure"
          color="primary"
          density="compact"
          hide-details
          :label="t('cluster.execution.strategy.stopOnFailureLabel')"
          @update:model-value="patch('stop_on_failure', Boolean($event))"
        />
      </div>
    </div>

    <!-- 熔断器：高级设置默认折叠 -->
    <v-expansion-panels variant="accordion" class="execution-strategy__advanced">
      <v-expansion-panel elevation="0">
        <v-expansion-panel-title>
          <div class="execution-strategy__advanced-title">
            <v-icon size="16">mdi-shield-alert-outline</v-icon>
            <span>{{ t('cluster.execution.strategy.circuitBreaker') }}</span>
          </div>
        </v-expansion-panel-title>
        <v-expansion-panel-text>
          <div class="execution-strategy__fields">
            <div class="execution-strategy__item">
              <div class="execution-strategy__label">
                <span>{{ t('cluster.execution.strategy.cbMaxFailures') }}</span>
                <v-tooltip :text="t('cluster.execution.strategy.cbMaxFailuresHint')" location="top">
                  <template v-slot:activator="{ props }">
                    <v-icon size="14" v-bind="props">mdi-information-outline</v-icon>
                  </template>
                </v-tooltip>
              </div>
              <v-text-field
                :model-value="circuitBreaker.max_failures"
                type="number"
                :min="1"
                :max="1000"
                density="comfortable"
                variant="outlined"
                hide-details
                class="execution-strategy__number execution-strategy__number--wide"
                @update:model-value="patchCircuitBreaker('max_failures', Number($event))"
              />
            </div>

            <div class="execution-strategy__item">
              <div class="execution-strategy__label">
                <span>{{ t('cluster.execution.strategy.cbFailureRate') }}</span>
                <v-tooltip :text="t('cluster.execution.strategy.cbFailureRateHint')" location="top">
                  <template v-slot:activator="{ props }">
                    <v-icon size="14" v-bind="props">mdi-information-outline</v-icon>
                  </template>
                </v-tooltip>
              </div>
              <div class="execution-strategy__control">
                <v-slider
                  :model-value="circuitBreaker.failure_rate"
                  :min="0.01"
                  :max="1"
                  :step="0.01"
                  color="primary"
                  hide-details
                  @update:model-value="patchCircuitBreaker('failure_rate', Number($event))"
                />
                <v-text-field
                  :model-value="Math.round(circuitBreaker.failure_rate * 100)"
                  type="number"
                  :min="1"
                  :max="100"
                  density="comfortable"
                  variant="outlined"
                  hide-details
                  suffix="%"
                  class="execution-strategy__number"
                  @update:model-value="patchCircuitBreakerRate($event)"
                />
              </div>
            </div>

            <div class="execution-strategy__item">
              <div class="execution-strategy__label">
                <span>{{ t('cluster.execution.strategy.cbMinSample') }}</span>
                <v-tooltip :text="t('cluster.execution.strategy.cbMinSampleHint')" location="top">
                  <template v-slot:activator="{ props }">
                    <v-icon size="14" v-bind="props">mdi-information-outline</v-icon>
                  </template>
                </v-tooltip>
              </div>
              <v-text-field
                :model-value="circuitBreaker.min_sample"
                type="number"
                :min="1"
                :max="100"
                density="comfortable"
                variant="outlined"
                hide-details
                class="execution-strategy__number execution-strategy__number--wide"
                @update:model-value="patchCircuitBreaker('min_sample', Number($event))"
              />
            </div>
          </div>
        </v-expansion-panel-text>
      </v-expansion-panel>
    </v-expansion-panels>
  </section>
</template>

<script setup lang="ts">
/**
 * 集群执行策略可视化编辑器。
 *
 * 字段与后端 `ExecuteService.validate_strategy` / `DEFAULT_STRATEGY`
 * 严格一一对应，避免用户手写 JSON 或写入后端不认识的键。
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

/** 与后端 _STRATEGY_SCHEMA / _CIRCUIT_BREAKER_SCHEMA 对齐的策略形状 */
export interface ExecutionStrategy {
  batch_size: number
  canary_count: number
  timeout_per_node: number
  max_retries: number
  stop_on_failure: boolean
  circuit_breaker: {
    max_failures: number
    failure_rate: number
    min_sample: number
  }
}

const props = defineProps<{
  modelValue: ExecutionStrategy
}>()

const emit = defineEmits<{
  'update:modelValue': [value: ExecutionStrategy]
}>()

const { t } = useI18n()

const circuitBreaker = computed(() => props.modelValue.circuit_breaker)

const retryOptions = computed(() =>
  [0, 1, 2, 3, 4, 5].map((count) => ({
    label: t('cluster.execution.strategy.retryLabel', { count }),
    value: count,
  })),
)

const patch = <K extends keyof ExecutionStrategy>(key: K, value: ExecutionStrategy[K]) => {
  emit('update:modelValue', { ...props.modelValue, [key]: value })
}

const patchCircuitBreaker = (
  key: keyof ExecutionStrategy['circuit_breaker'],
  value: number,
) => {
  emit('update:modelValue', {
    ...props.modelValue,
    circuit_breaker: { ...props.modelValue.circuit_breaker, [key]: value },
  })
}

/** 把界面上的百分比换算为后端 0-1 的失败率，并夹到合法区间。 */
const patchCircuitBreakerRate = (percent: number | string) => {
  const numeric = Number(percent)
  const normalized = Number.isFinite(numeric) ? numeric / 100 : 0.5
  const clamped = Math.min(1, Math.max(0.01, normalized))
  patchCircuitBreaker('failure_rate', clamped)
}
</script>

<script lang="ts">
/** 后端默认策略，作为面板初始值。 */
export const DEFAULT_EXECUTION_STRATEGY: ExecutionStrategy = {
  batch_size: 50,
  canary_count: 0,
  timeout_per_node: 30,
  max_retries: 0,
  stop_on_failure: false,
  circuit_breaker: {
    max_failures: 10,
    failure_rate: 0.5,
    min_sample: 5,
  },
}
</script>

<style scoped>
.execution-strategy {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.execution-strategy__fields {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.execution-strategy__label {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 4px;
  font-size: 13px;
  font-weight: 600;
}

.execution-strategy__control {
  display: flex;
  align-items: center;
  gap: 12px;
}

.execution-strategy__control .v-slider {
  flex: 1 1 auto;
  min-width: 120px;
}

.execution-strategy__number {
  flex: 0 0 auto;
  max-width: 96px;
}

.execution-strategy__number--wide {
  max-width: 140px;
}

.execution-strategy__hint {
  margin-top: 2px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.execution-strategy__item--switch {
  display: flex;
  flex-direction: column;
}

.execution-strategy__advanced {
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.execution-strategy__advanced-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
}
</style>
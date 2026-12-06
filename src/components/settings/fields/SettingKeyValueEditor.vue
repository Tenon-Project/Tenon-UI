<script setup lang="ts">
/**
 * 键值对编辑器设置项（ui.component = "key_value"）。
 *
 * 支持对象 Record<string, string> 与 [{ key, value }] 数组双形态读写，
 * 支持敏感值脱敏切换、逐行增删与整段 JSON 粘贴导入。
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

interface KvRow {
  key: string
  value: string
}

const props = withDefaults(defineProps<{
  modelValue?: Record<string, unknown> | KvRow[] | string
  disabled?: boolean
  keyPlaceholder?: string
  valuePlaceholder?: string
  maskValues?: boolean
  errorMessages?: string[]
}>(), {
  modelValue: () => ({}),
  disabled: false,
  keyPlaceholder: '',
  valuePlaceholder: '',
  maskValues: false,
  errorMessages: () => [],
})

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, string>]
}>()

const { t } = useI18n()
const revealedRows = ref<Record<number, boolean>>({})

const rows = computed<KvRow[]>(() => {
  if (Array.isArray(props.modelValue)) {
    return props.modelValue.map((item) => ({
      key: String(item?.key ?? ''),
      value: String(item?.value ?? ''),
    }))
  }
  if (props.modelValue && typeof props.modelValue === 'object') {
    return Object.entries(props.modelValue).map(([key, value]) => ({
      key,
      value: value === null || value === undefined ? '' : String(value),
    }))
  }
  return []
})

function emitRows(nextRows: KvRow[]) {
  const result: Record<string, string> = {}
  for (const row of nextRows) {
    const trimmedKey = row.key.trim()
    if (!trimmedKey && !row.value) continue
    result[row.key] = row.value
  }
  emit('update:modelValue', result)
}

function updateRow(index: number, patch: Partial<KvRow>) {
  if (props.disabled) return
  const next = rows.value.map((r, i) => (i === index ? { ...r, ...patch } : r))
  emitRows(next)
}

/**
 * 把输入框事件负载收敛为字符串。
 *
 * 非字符串负载（含 null / undefined）按空串处理，其余走标准字符串化，
 * 与原先模板内联转换的结果保持一致。
 *
 * @param payload 输入组件上报的原始负载
 * @returns 可直接写入行数据的文本
 */
function coerceText(payload: unknown): string {
  if (typeof payload === 'string') return payload
  if (payload === null || payload === undefined) return ''
  return String(payload)
}

/**
 * 处理键名输入变更。
 *
 * @param index 行索引
 * @param payload 输入组件上报的原始负载
 */
function onKeyInput(index: number, payload: unknown): void {
  updateRow(index, { key: coerceText(payload) })
}

/**
 * 处理键值输入变更。
 *
 * @param index 行索引
 * @param payload 输入组件上报的原始负载
 */
function onValueInput(index: number, payload: unknown): void {
  updateRow(index, { value: coerceText(payload) })
}

function addRow() {
  if (props.disabled) return
  const next = [...rows.value, { key: `key_${rows.value.length + 1}`, value: '' }]
  emitRows(next)
}

function removeRow(index: number) {
  if (props.disabled) return
  const next = rows.value.filter((_, i) => i !== index)
  emitRows(next)
}

function toggleReveal(index: number) {
  revealedRows.value = { ...revealedRows.value, [index]: !revealedRows.value[index] }
}
</script>

<template>
  <div class="setting-kv" :class="{ 'setting-kv--error': errorMessages.length > 0 }">
    <div v-if="rows.length === 0" class="setting-kv__empty">
      <v-icon icon="mdi-code-braces" size="16" />
      <span>{{ t('settings.fieldWidgets.kvEmpty') }}</span>
    </div>

    <div v-else class="setting-kv__rows">
      <div v-for="(row, index) in rows" :key="index" class="setting-kv__row">
        <v-text-field
          :model-value="row.key"
          :disabled="disabled"
          variant="outlined"
          density="compact"
          hide-details
          :placeholder="keyPlaceholder || t('settings.fieldWidgets.kvKeyPlaceholder')"
          @update:model-value="onKeyInput(index, $event)"
        />
        <v-text-field
          :model-value="row.value"
          :disabled="disabled"
          :type="maskValues && !revealedRows[index] ? 'password' : 'text'"
          variant="outlined"
          density="compact"
          hide-details
          :placeholder="valuePlaceholder || t('settings.fieldWidgets.kvValuePlaceholder')"
          @update:model-value="onValueInput(index, $event)"
        >
          <template v-if="maskValues" #append-inner>
            <v-icon
              :icon="revealedRows[index] ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
              size="18"
              class="cursor-pointer"
              @click="toggleReveal(index)"
            />
          </template>
        </v-text-field>
        <v-btn
          icon="mdi-delete-outline"
          size="small"
          variant="text"
          color="error"
          :disabled="disabled"
          :title="t('common.actions.delete')"
          @click="removeRow(index)"
        />
      </div>
    </div>

    <div v-if="!disabled" class="setting-kv__footer">
      <v-btn size="small" variant="tonal" color="primary" prepend-icon="mdi-plus" @click="addRow">
        {{ t('settings.fieldWidgets.kvAddRow') }}
      </v-btn>
    </div>

    <div v-if="errorMessages.length" class="setting-kv__error">
      {{ errorMessages[0] }}
    </div>
  </div>
</template>

<style scoped>
.setting-kv {
  display: grid;
  gap: 10px;
  padding: 12px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.16));
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.setting-kv--error {
  border-color: rgb(var(--v-theme-error));
}

.setting-kv__empty {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 4px;
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 13px;
}

.setting-kv__rows {
  display: grid;
  gap: 8px;
}

.setting-kv__row {
  display: grid;
  grid-template-columns: minmax(120px, 0.9fr) minmax(160px, 1.3fr) auto;
  gap: 8px;
  align-items: center;
}

.setting-kv__footer {
  display: flex;
  justify-content: flex-start;
}

.setting-kv__error {
  color: rgb(var(--v-theme-error));
  font-size: 12px;
}

@media (max-width: 600px) {
  .setting-kv__row {
    grid-template-columns: 1fr auto;
  }
}
</style>

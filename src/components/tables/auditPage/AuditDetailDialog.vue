<script setup lang="ts">
import { computed, getCurrentInstance } from 'vue'
import type { AuditPayloadField, AuditPayloadSchema, OperationLogItem } from '@/types/audit'
import { displayBrowserDateTime } from '@/shared/time/datetime'

const props = defineProps<{
  modelValue: boolean
  item: OperationLogItem | null
  schemas: AuditPayloadSchema[]
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
}>()

const instance = getCurrentInstance()
const t = (key: string) => {
  const translate = instance?.proxy?.$t
  return typeof translate === 'function' ? translate(key) : key
}

const opened = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const schema = computed(() => {
  const schemaId = props.item?.payloadSchemaId
  if (!schemaId) return null
  return props.schemas.find((item) => item.schemaId === schemaId) || null
})

const payload = computed<Record<string, unknown>>(() => {
  const value = props.item?.payload
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
})

const fieldRows = computed(() => {
  if (!schema.value) return []
  return schema.value.fields.map((field) => ({
    field,
    value: formatValue(payload.value[field.name], field),
  }))
})

const rawPayload = computed(() => {
  if (!Object.keys(payload.value).length) return ''
  return JSON.stringify(payload.value, null, 2)
})

function formatValue(value: unknown, field?: AuditPayloadField): string {
  if (field?.redact) return t('audit.detail.redacted')
  if (value === null || value === undefined || value === '') return '-'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function rowValue(key: keyof OperationLogItem): string {
  if (key === 'time') return displayBrowserDateTime(props.item?.[key], props.item?.[key] || '-')
  return formatValue(props.item?.[key])
}
</script>

<template>
  <v-dialog
    v-model="opened"
    max-width="760"
    scrollable
  >
    <v-card class="audit-detail-dialog">
      <v-card-title class="audit-detail-title">
        {{ t('audit.detail.title') }}
        <v-spacer />
        <v-btn
          icon="mdi-close"
          size="small"
          variant="text"
          rounded="lg"
          :title="t('common.actions.close')"
          @click="opened = false"
        />
      </v-card-title>
      <v-card-text v-if="item" class="audit-detail-body">
        <section class="audit-detail-section">
          <h3>{{ t('audit.detail.basicInfo') }}</h3>
          <dl class="audit-detail-grid">
            <div>
              <dt>{{ t('audit.fields.user') }}</dt>
              <dd>{{ rowValue('user') }}</dd>
            </div>
            <div>
              <dt>{{ t('audit.fields.time') }}</dt>
              <dd>{{ rowValue('time') }}</dd>
            </div>
            <div>
              <dt>{{ t('audit.fields.action') }}</dt>
              <dd>{{ rowValue('action') }}</dd>
            </div>
            <div>
              <dt>{{ t('audit.fields.module') }}</dt>
              <dd>{{ rowValue('module') }}</dd>
            </div>
            <div>
              <dt>{{ t('audit.detail.targetType') }}</dt>
              <dd>{{ rowValue('targetType') }}</dd>
            </div>
            <div>
              <dt>{{ t('audit.detail.targetId') }}</dt>
              <dd>{{ rowValue('targetId') }}</dd>
            </div>
          </dl>
        </section>

        <section class="audit-detail-section">
          <h3>{{ t('audit.fields.content') }}</h3>
          <p class="audit-detail-content">{{ item.content || '-' }}</p>
        </section>

        <section v-if="schema" class="audit-detail-section">
          <h3>{{ t('audit.detail.payload') }}</h3>
          <dl class="audit-detail-grid">
            <div
              v-for="row in fieldRows"
              :key="row.field.name"
            >
              <dt>{{ row.field.label || (row.field.labelKey ? t(row.field.labelKey) : row.field.name) }}</dt>
              <dd>{{ row.value }}</dd>
            </div>
          </dl>
        </section>

        <section v-else-if="rawPayload" class="audit-detail-section">
          <h3>{{ t('audit.detail.payload') }}</h3>
          <pre class="audit-detail-json">{{ rawPayload }}</pre>
        </section>
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.audit-detail-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15.5px;
  font-weight: 650;
}

.audit-detail-body {
  display: grid;
  gap: 18px;
}

.audit-detail-section h3 {
  margin: 0 0 10px;
  font-size: 14px;
  font-weight: 600;
}

.audit-detail-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 10px 16px;
  margin: 0;
}

.audit-detail-grid div {
  min-width: 0;
}

.audit-detail-grid dt {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
}

.audit-detail-grid dd {
  margin: 3px 0 0;
  overflow-wrap: anywhere;
}

.audit-detail-content {
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.audit-detail-json {
  max-height: 260px;
  margin: 0;
  overflow: auto;
  padding: 10px;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  font-size: 12px;
  white-space: pre-wrap;
}
</style>

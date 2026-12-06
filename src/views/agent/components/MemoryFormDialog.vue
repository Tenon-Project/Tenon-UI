<template>
  <v-dialog
    :model-value="modelValue"
    max-width="760"
    scrollable
    z-index="3600"
    @update:model-value="updateVisible"
  >
    <v-card class="agent-memory-form-dialog" data-test="agent-memory-form-dialog">
      <form class="agent-memory-form-dialog__form" @submit.prevent="$emit('save')">
        <v-card-title class="agent-memory-form-dialog__header">
          <span>{{ editing ? i18nText('agent.config.memory.edit', '编辑记忆') : i18nText('agent.config.memory.create', '新建记忆') }}</span>
          <v-btn
            icon
            variant="text"
            size="small"
            rounded="lg"
            :disabled="saving"
            :title="i18nText('agent.config.actions.close', '关闭')"
            data-test="agent-memory-close-button"
            @click="$emit('cancel')"
          >
            <v-icon icon="mdi-close" size="18" />
          </v-btn>
        </v-card-title>

        <v-card-text class="agent-memory-form-dialog__body">
          <div class="agent-memory-form-field">
            <label class="agent-memory-form-field__label" for="agent-memory-content-input">
              {{ i18nText('agent.config.memory.content', '内容') }}
            </label>
            <v-textarea
              id="agent-memory-content-input"
              :model-value="form.content"
              required
              :disabled="saving"
              density="comfortable"
              variant="outlined"
              rows="10"
              auto-grow
              hide-details="auto"
              data-test="agent-memory-content-input"
              @update:model-value="updateField('content', String($event || ''))"
            />
          </div>

          <div class="agent-memory-form-field">
            <label class="agent-memory-form-field__label" for="agent-memory-tags-input">
              {{ i18nText('agent.config.memory.tags', '标签') }}
            </label>
            <v-text-field
              id="agent-memory-tags-input"
              :model-value="tagsText"
              :disabled="saving"
              density="comfortable"
              variant="outlined"
              hide-details="auto"
              data-test="agent-memory-tags-input"
              @update:model-value="$emit('update:tagsText', String($event || ''))"
            />
          </div>

          <div class="agent-memory-form-field">
            <label class="agent-memory-form-field__label" for="agent-memory-session-input">
              {{ i18nText('agent.config.memory.session', '会话') }}
            </label>
            <v-text-field
              id="agent-memory-session-input"
              :model-value="form.session_id"
              :disabled="saving"
              density="comfortable"
              variant="outlined"
              hide-details="auto"
              data-test="agent-memory-session-input"
              @update:model-value="updateField('session_id', String($event || ''))"
            />
          </div>

          <div class="agent-memory-form-field">
            <label class="agent-memory-form-field__label" for="agent-memory-source-input">
              {{ i18nText('agent.config.memory.source', '来源') }}
            </label>
            <v-select
              id="agent-memory-source-input"
              :model-value="form.source"
              :items="sourceOptions"
              :disabled="saving"
              density="comfortable"
              variant="outlined"
              hide-details="auto"
              data-test="agent-memory-source-input"
              @update:model-value="updateField('source', String($event || 'manual'))"
            />
          </div>

          <div class="agent-memory-form-switch">
            <label class="agent-memory-form-switch__text" for="agent-memory-enabled-switch">
              {{ i18nText('agent.config.common.enabled', '启用') }}
            </label>
            <v-switch
              id="agent-memory-enabled-switch"
              :model-value="form.enabled"
              color="primary"
              density="comfortable"
              hide-details
              inset
              :disabled="saving"
              data-test="agent-memory-enabled-switch"
              @update:model-value="updateField('enabled', Boolean($event))"
            />
          </div>
        </v-card-text>

        <v-card-actions class="agent-memory-form-dialog__actions">
          <v-btn variant="text" :disabled="saving" @click="$emit('cancel')">
            {{ i18nText('agent.config.actions.cancel', '取消') }}
          </v-btn>
          <v-btn color="primary" variant="flat" rounded="lg" type="button" :loading="saving" :disabled="saving" @click="$emit('save')">
            {{ i18nText('agent.config.actions.save', '保存') }}
          </v-btn>
        </v-card-actions>
      </form>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">

export interface MemoryFormModel {
  id?: number
  content: string
  tags: string[]
  enabled: boolean
  source: string
  session_id: string
  metadata?: Record<string, unknown>
  updated_at?: string
  scope?: 'user' | 'global' | string
  owner_user_id?: number
}

const props = defineProps<{
  modelValue: boolean
  editing: boolean
  saving: boolean
  form: MemoryFormModel
  tagsText: string
  sourceOptions: string[]
  i18nText: (key: string, fallback: string, params?: Record<string, unknown>) => string
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'update:form', value: MemoryFormModel): void
  (event: 'update:tagsText', value: string): void
  (event: 'cancel'): void
  (event: 'save'): void
}>()

function updateVisible(value: boolean) {
  if (props.saving) return
  emit('update:modelValue', value)
}

function updateField(key: keyof MemoryFormModel, value: unknown) {
  emit('update:form', {
    ...props.form,
    [key]: value,
  })
}
</script>

<style scoped>
.agent-memory-form-dialog {
  max-width: 100%;
  border-radius: 8px;
  overflow: hidden;
}

.agent-memory-form-dialog__form {
  display: grid;
  min-width: 0;
  min-height: 0;
}

.agent-memory-form-dialog__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 48px;
  padding: 11px 18px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
  color: rgb(var(--v-theme-on-surface));
  font-size: 15.5px;
  font-weight: 650;
  line-height: 1.35;
  letter-spacing: 0;
}

.agent-memory-form-dialog__header :deep(.v-btn) {
  flex: 0 0 auto;
}

.agent-memory-form-dialog__body {
  display: grid;
  gap: 16px;
  max-height: min(72vh, 880px);
  min-width: 0;
  padding: 16px 18px;
  overflow-x: hidden;
  overflow-y: auto;
}

.agent-memory-form-field {
  display: grid;
  gap: 8px;
  min-width: 0;
}

.agent-memory-form-field__label,
.agent-memory-form-switch__text {
  color: rgb(var(--v-theme-on-surface));
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.35;
}

.agent-memory-form-field :deep(.v-field) {
  border-radius: 8px;
}

.agent-memory-form-switch {
  display: grid;
  gap: 8px;
  justify-items: start;
}

.agent-memory-form-switch :deep(.v-switch__track) {
  opacity: 1;
}

.agent-memory-form-dialog__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  min-width: 0;
  min-height: 48px;
  padding: 10px 18px;
  border-top: 1px solid rgba(var(--v-border-color), 0.12);
}

.agent-memory-form-dialog__actions :deep(.v-btn) {
  border-radius: var(--sm-radius, 8px);
  font-weight: 600;
  text-transform: none;
}

@media (max-width: 640px) {
  .agent-memory-form-dialog {
    max-width: calc(100vw - 24px);
  }

  .agent-memory-form-dialog__header {
    padding: 10px 14px;
    font-size: 15px;
  }

  .agent-memory-form-dialog__body {
    gap: 14px;
    max-height: 72vh;
    padding: 14px;
  }

  .agent-memory-form-dialog__actions {
    flex-direction: column-reverse;
    align-items: stretch;
    padding: 10px 14px;
  }

  .agent-memory-form-dialog__actions :deep(.v-btn) {
    width: 100%;
  }
}
</style>

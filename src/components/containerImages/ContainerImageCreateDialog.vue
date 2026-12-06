<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

export interface ContainerImageCreateForm {
  name: string
  repository: string
  tag: string
  architecture: string
  digest: string
  description: string
}

export interface ContainerImageCreateSelectItem {
  title: string
  value: string
}

type FormField = keyof ContainerImageCreateForm
type VuetifyFormRef = {
  validate: () => Promise<{ valid: boolean }>
  resetValidation: () => void
}

const props = withDefaults(defineProps<{
  modelValue: boolean
  form: ContainerImageCreateForm
  architectureItems: ContainerImageCreateSelectItem[]
  submitting?: boolean
  readonly?: boolean
  errorMessage?: string
}>(), {
  submitting: false,
  readonly: false,
  errorMessage: '',
})

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'update:form', value: ContainerImageCreateForm): void
  (event: 'submit'): void
}>()

const { t } = useI18n()
const formRef = ref<VuetifyFormRef | null>(null)

const dialogValue = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const requiredRules = computed(() => [
  (value: unknown) => Boolean(String(value ?? '').trim()) || t('common.validation.required'),
])

const canSubmit = computed(() => {
  return Boolean(
    props.form.name.trim()
    && props.form.repository.trim()
    && props.form.tag.trim()
    && props.form.architecture,
  )
})

function updateField(field: FormField, value: unknown) {
  emit('update:form', {
    ...props.form,
    [field]: String(value ?? ''),
  })
}

async function submit() {
  const result = await formRef.value?.validate()
  if (!canSubmit.value || result?.valid === false) return
  emit('submit')
}

watch(() => props.modelValue, async (visible) => {
  if (!visible) return
  await nextTick()
  formRef.value?.resetValidation()
})
</script>

<template>
  <v-dialog
    v-model="dialogValue"
    max-width="680"
    scrollable
  >
    <v-card
      class="container-image-create-dialog"
      rounded="lg"
      data-test="container-image-create-dialog"
    >
      <header class="container-image-create-dialog__header">
        <span class="container-image-create-dialog__icon" aria-hidden="true">
          <v-icon icon="mdi-plus-box" size="18" />
        </span>
        <h2>{{ t('containerImages.dialogs.create') }}</h2>
        <v-btn
          icon="mdi-close"
          variant="text"
          size="small"
          rounded="lg"
          :disabled="submitting"
          :aria-label="t('common.actions.close')"
          data-test="container-image-create-close"
          @click="dialogValue = false"
        />
      </header>

      <v-card-text class="container-image-create-dialog__content">
        <v-alert
          v-if="errorMessage"
          type="error"
          variant="tonal"
          density="comfortable"
          class="container-image-create-dialog__error"
          data-test="container-image-create-error"
        >
          {{ errorMessage }}
        </v-alert>

        <v-form
          ref="formRef"
          class="container-image-create-dialog__form"
          validate-on="submit lazy"
          @submit.prevent="submit"
        >
          <div class="container-image-create-dialog__grid">
            <label class="container-image-create-dialog__field">
              <span>{{ t('containerImages.fields.imageName') }} <em>*</em></span>
              <v-text-field
                :model-value="form.name"
                :aria-label="t('containerImages.fields.imageName')"
                :rules="requiredRules"
                :readonly="readonly"
                :disabled="submitting"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                required
                data-test="container-image-create-name"
                @update:model-value="updateField('name', $event)"
              />
            </label>

            <label class="container-image-create-dialog__field">
              <span>{{ t('containerImages.filters.architecture') }} <em>*</em></span>
              <v-select
                :model-value="form.architecture"
                :items="architectureItems"
                :aria-label="t('containerImages.filters.architecture')"
                :rules="requiredRules"
                :readonly="readonly"
                :disabled="submitting"
                item-title="title"
                item-value="value"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                required
                data-test="container-image-create-architecture"
                @update:model-value="updateField('architecture', $event)"
              />
            </label>

            <label class="container-image-create-dialog__field">
              <span>{{ t('containerImages.fields.repository') }} <em>*</em></span>
              <v-text-field
                :model-value="form.repository"
                :aria-label="t('containerImages.fields.repository')"
                :rules="requiredRules"
                :readonly="readonly"
                :disabled="submitting"
                placeholder="tenon/nginx"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                required
                data-test="container-image-create-repository"
                @update:model-value="updateField('repository', $event)"
              />
            </label>

            <label class="container-image-create-dialog__field">
              <span>{{ t('containerImages.fields.tag') }} <em>*</em></span>
              <v-text-field
                :model-value="form.tag"
                :aria-label="t('containerImages.fields.tag')"
                :rules="requiredRules"
                :readonly="readonly"
                :disabled="submitting"
                placeholder="latest"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                required
                data-test="container-image-create-tag"
                @update:model-value="updateField('tag', $event)"
              />
            </label>

            <label class="container-image-create-dialog__field container-image-create-dialog__field--full">
              <span>{{ t('containerImages.fields.digest') }}</span>
              <v-text-field
                :model-value="form.digest"
                :aria-label="t('containerImages.fields.digest')"
                :readonly="readonly"
                :disabled="submitting"
                placeholder="sha256:..."
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                data-test="container-image-create-digest"
                @update:model-value="updateField('digest', $event)"
              />
            </label>

            <label class="container-image-create-dialog__field container-image-create-dialog__field--full">
              <span>{{ t('common.fields.description') }}</span>
              <v-textarea
                :model-value="form.description"
                :aria-label="t('common.fields.description')"
                :readonly="readonly"
                :disabled="submitting"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                rows="4"
                auto-grow
                data-test="container-image-create-description"
                @update:model-value="updateField('description', $event)"
              />
            </label>
          </div>
        </v-form>
      </v-card-text>

      <v-card-actions class="container-image-create-dialog__actions">
        <v-btn
          color="error"
          variant="text"
          :disabled="submitting"
          data-test="container-image-create-cancel"
          @click="dialogValue = false"
        >
          {{ t('common.actions.cancel') }}
        </v-btn>
        <v-btn
          color="primary"
          variant="flat"
          :loading="submitting"
          :disabled="readonly || submitting"
          data-test="container-image-create-submit"
          @click="submit"
        >
          {{ t('containerImages.actions.create') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.container-image-create-dialog {
  max-height: min(760px, calc(100vh - 32px));
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.container-image-create-dialog__header {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  min-height: 48px;
  padding: 10px 18px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
}

.container-image-create-dialog__header :deep(.v-btn--icon) {
  width: 32px;
  height: 32px;
}

.container-image-create-dialog__icon {
  display: inline-flex;
  width: 30px;
  height: 30px;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}

.container-image-create-dialog__header h2 {
  margin: 0;
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 15.5px;
  font-weight: 650;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.container-image-create-dialog__content {
  display: grid;
  gap: 16px;
  padding: 16px 18px;
  overflow-y: auto;
}

.container-image-create-dialog__form {
  min-width: 0;
}

.container-image-create-dialog__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.container-image-create-dialog__field {
  display: grid;
  gap: 8px;
  min-width: 0;
}

.container-image-create-dialog__field--full {
  grid-column: 1 / -1;
}

.container-image-create-dialog__field > span {
  color: rgb(var(--v-theme-on-surface));
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
}

.container-image-create-dialog__field em {
  color: rgb(var(--v-theme-error));
  font-style: normal;
}

.container-image-create-dialog__actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  min-height: 48px;
  padding: 10px 18px;
}

.container-image-create-dialog__actions :deep(.v-btn) {
  min-width: 88px;
}

@media (max-width: 640px) {
  .container-image-create-dialog {
    max-height: calc(100vh - 24px);
  }

  .container-image-create-dialog__header {
    gap: 10px;
    padding: 10px 14px;
  }

  .container-image-create-dialog__header h2 {
    font-size: 15px;
  }

  .container-image-create-dialog__content {
    padding: 14px;
  }

  .container-image-create-dialog__grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }

  .container-image-create-dialog__actions {
    padding: 10px 14px;
  }

  .container-image-create-dialog__actions :deep(.v-btn) {
    flex: 1 1 0;
    min-width: 0;
  }
}
</style>

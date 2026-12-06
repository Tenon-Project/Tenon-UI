<template>
  <v-dialog
    id="inputDialog"
    v-model="flag"
    activator="parent"
    :persistent="persistent"
    width="calc(100vw - 24px)"
    max-width="560"
    @update:model-value="handleDialogToggle"
  >
    <v-card class="server-input-dialog" data-test="server-input-dialog">
      <v-card-title class="server-input-dialog__header">{{ title }}</v-card-title>

      <v-card-text class="server-input-dialog__body">
        <div class="server-input-dialog__field">
          <label v-if="label" class="server-input-dialog__label">{{ label }}</label>
          <v-text-field
            v-model="value"
            variant="outlined"
            density="comfortable"
            hide-details="auto"
            :aria-label="label"
            :hint="hint"
            :type="type"
            :error-messages="errorMessages"
            persistent-hint
            data-test="server-input-dialog-field"
            @update:model-value="errorMessages = []"
            @keyup.enter="handleConfirm()"
          />
        </div>
      </v-card-text>

      <v-card-actions class="server-input-dialog__actions">
        <v-spacer></v-spacer>
        <v-btn class="server-input-dialog__cancel" color="error" variant="text" :disabled="submitting" @click="close()">{{ resolvedCloseText }}</v-btn>
        <v-btn class="server-input-dialog__confirm" color="success" variant="flat" rounded="lg" :loading="submitting" :disabled="submitting" @click="handleConfirm()">
          {{ resolvedConfirmText }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import { i18n } from '@/i18n'
import { getApiMessage } from '@/scripts/utils/apiMessage'

export default defineComponent({
  name: 'InputDialog',
  props: {
    title: {
      type: String,
      required: true,
    },
    label: {
      type: String,
      required: false,
      default: '',
    },
    hint: {
      type: String,
      required: false,
      default: '',
    },
    type: {
      type: String,
      required: false,
      default: 'text',
    },
    persistent: {
      type: Boolean,
      required: false,
      default: false,
    },
    required: {
      type: Boolean,
      required: false,
      default: true,
    },
    default_value: {
      type: [String, Number],
      required: false,
      default: '',
    },
    max: {
      type: Number,
      required: false,
      default: null,
    },
    min: {
      type: Number,
      required: false,
      default: null,
    },
    confirm: {
      type: Function,
      required: true,
    },
    submit: {
      type: Function,
      required: false,
      default: null,
    },
    close: {
      type: Function,
      required: true,
    },
  },
  data() {
    return {
      flag: true,
      value: null,
      errorMessages: [],
      submitting: false,
    }
  },
  computed: {
    resolvedConfirmText() {
      return i18n.global.t('common.actions.confirm')
    },
    resolvedCloseText() {
      return i18n.global.t('common.actions.cancel')
    },
  },
  watch: {
    value(newVal, oldVal) {
      if (newVal === oldVal || newVal === this.default_value) return
      if (this.type === 'text') {
        if (newVal === null) return
        if (this.max !== null && newVal.length > this.max) this.value = oldVal
      }
      if (this.type === 'number') {
        if (this.max !== null && newVal > this.max) this.value = this.max
      }
    },
  },
  methods: {
    handleDialogToggle(value) {
      this.flag = value
      if (!value) this.close()
    },
    validateValue() {
      const raw = this.value === null || this.value === undefined ? '' : String(this.value)
      const text = this.type === 'password' ? raw : raw.trim()
      if (this.required && text.length === 0) {
        return this.$t('common.validation.required')
      }
      if (text.length === 0) {
        return ''
      }
      if (this.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
        return this.$t('common.validation.email')
      }
      if ((this.type === 'text' || this.type === 'password') && this.min !== null && text.length < this.min) {
        return this.hint || this.$t('common.validation.checkInput')
      }
      if ((this.type === 'text' || this.type === 'password') && this.max !== null && text.length > this.max) {
        return this.hint || this.$t('common.validation.checkInput')
      }
      if (this.type === 'number') {
        const numberValue = Number(text)
        if (!Number.isFinite(numberValue)) {
          return this.hint || this.$t('common.validation.checkInput')
        }
        if ((this.min !== null && numberValue < this.min) || (this.max !== null && numberValue > this.max)) {
          return this.hint || this.$t('common.validation.checkInput')
        }
      }
      return ''
    },
    async handleConfirm() {
      const error = this.validateValue()
      if (error) {
        this.errorMessages = [error]
        return
      }
      const submittedValue = this.type === 'number' ? Number(this.value) : this.value
      if (this.submit) {
        this.submitting = true
        try {
          await this.submit(submittedValue)
          this.confirm(submittedValue)
        } catch (submitError) {
          this.errorMessages = [getApiMessage(submitError, 'common.feedback.operationFailed')]
        } finally {
          this.submitting = false
        }
        return
      }
      this.confirm(submittedValue)
    },
  },
  created() {
    if (this.default_value !== null && this.default_value !== undefined && this.default_value !== '') {
      this.value = this.default_value
    }
  },
})
</script>

<style scoped>
.server-input-dialog {
  overflow: hidden;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 18px 40px rgba(15, 23, 42, 0.16);
}

.server-input-dialog__header {
  min-height: 48px;
  padding: 11px 18px;
  color: rgb(var(--v-theme-on-surface));
  font-size: 15.5px;
  font-weight: 650;
  line-height: 1.35;
}

.server-input-dialog__body {
  padding: 16px 18px;
}

.server-input-dialog__field {
  display: grid;
  gap: 8px;
}

.server-input-dialog__label {
  color: rgba(var(--v-theme-on-surface), 0.82);
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.4;
}

.server-input-dialog__actions {
  gap: 8px;
  min-height: 48px;
  padding: 10px 18px;
}

.server-input-dialog__cancel {
  min-width: 72px;
}

.server-input-dialog__confirm {
  min-width: 84px;
  border-radius: var(--sm-radius, 8px);
}

@media (max-width: 640px) {
  .server-input-dialog__header,
  .server-input-dialog__actions {
    padding: 10px 14px;
  }

  .server-input-dialog__body {
    padding: 14px;
  }

  .server-input-dialog__header {
    min-height: 46px;
    font-size: 15px;
  }

  .server-input-dialog__actions {
    align-items: stretch;
    flex-direction: column-reverse;
  }
}
</style>

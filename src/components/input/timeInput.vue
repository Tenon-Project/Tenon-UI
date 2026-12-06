<script lang="ts">
import { defineComponent, type PropType } from 'vue'
export default defineComponent({
  name: "timeInput",
  props: {
    value: {
      type: String,
      required: false,
    },
    label: {
      type: String,
      required: false,
      default: ""
    },
    max: {
      type: String,
      required: false,
    },
    min: {
      type: String,
      required: false,
    },
    prependIcon: {
      type: String,
      required: false,
    },
    required: {
      type: Boolean,
      required: false,
      default: false
    },
    errorMessages: {
      type: [String, Array] as PropType<string | readonly string[]>,
      required: false,
      default: () => []
    },
    hideDetails: {
      type: [Boolean, String] as PropType<boolean | 'auto'>,
      required: false,
      default: 'auto' as const
    }
  },
  computed: {
    resolvedHideDetails(): boolean | 'auto' {
      const hasErrors = Array.isArray(this.errorMessages)
        ? this.errorMessages.length > 0
        : Boolean(this.errorMessages)
      return hasErrors ? 'auto' : (this.hideDetails ?? 'auto')
    }
  },
  emits: ['update:value'],
  data: () => {
    return {
      time: '',
      flag: false
    }
  },
  created() {
    this.time = this.value ? this.value : ""
  },
  watch: {
    value(val) {
      if (val !== this.time) {
        this.time = val
      }
    },
    time(val) {
      this.$emit('update:value', val)
    }
  },
  mounted() {
    if (this.value) this.time = this.value
  }
})
</script>

<template>
  <v-menu
    v-model="flag"
    :close-on-content-click="false"
    content-class="server-time-input-menu"
    location="bottom start"
    :offset="8"
    transition="scale-transition"
  >
    <template #activator="{ props: menuProps }">
      <v-text-field
        v-bind="menuProps"
        v-model="time"
        :active="flag"
        data-test="time-input-field"
        density="comfortable"
        :focus="flag"
        :label="label || $t('common.form.time')"
        :prepend-icon="prependIcon"
        :required="required"
        :error-messages="errorMessages"
        variant="outlined"
        :hide-details="resolvedHideDetails"
        readonly
        @click="flag = true"
        @focus="flag = true"
      >
        <template #append-inner>
          <v-btn
            data-test="time-input-open-button"
            icon="mdi-menu-down"
            size="small"
            variant="text"
            :title="label || $t('common.form.time')"
            @click.stop="flag = true"
          />
        </template>
      </v-text-field>
    </template>

      <v-time-picker
        v-if="flag"
        v-model="time"
        class="server-time-input-picker"
        data-test="time-input-picker"
        :min="min"
        :max="max"
        :title="label || $t('common.form.time')"
        format="24hr"
        color="primary"
        full-width
      ></v-time-picker>
  </v-menu>
</template>

<style scoped>
:global(.server-time-input-menu) {
  overflow: visible;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 18px 40px rgba(15, 23, 42, 0.16);
}

:global(.server-time-input-menu .v-picker) {
  border-radius: 8px;
  box-shadow: none;
}

:global(.server-time-input-menu .v-time-picker) {
  width: min(420px, calc(100vw - 24px));
}
</style>

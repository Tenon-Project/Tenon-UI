<script lang="ts">
import { defineComponent, type PropType } from 'vue'
export default defineComponent({
  name: "inputDialog",
  emits: ['update', 'confirm', 'close'],
  props: {
    flag: {
      type: Boolean,
      required: true
    },
    title: {
      type: String,
      required: true
    },
    label: {
      type: String,
      required: false,
      default: ""
    },
    type: {
      type: String,
      required: false,
      default: "text"
    },
    value: {
      type: String,
      required: false,
      default: ""
    },
    errorMessages: {
      type: Array as PropType<string[]>,
      required: false,
      default: () => []
    }
  }
})
</script>

<template>
  <v-dialog
      id="inputDialog"
      :model-value="flag"
      activator="parent"
      width="min(460px, calc(100vw - 24px))"
      persistent
    >
      <v-card>
        <v-card-title>{{ title }}</v-card-title>
        <v-card-text>
          <v-text-field variant="outlined" density="comfortable" hide-details="auto"
            :modelValue="value"
            :label="label"
            :type="type"
            :error-messages="errorMessages"
            @input="$emit('update', $event.target.value)"
          ></v-text-field>
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn variant="text" @click="$emit('close')">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" rounded="lg" @click="$emit('confirm')">{{ $t('common.actions.confirm') }}</v-btn>
        </v-card-actions>
      </v-card>
  </v-dialog>
</template>

<style scoped>

</style>

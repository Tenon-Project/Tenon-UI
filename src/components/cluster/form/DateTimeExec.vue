<template>
  <div class="form-item">
    <v-text-field
      v-model="inputValue"
      :label="t('cluster.task.schedule.dateTime')"
      :hint="t('cluster.task.schedule.dateTimeHint')"
      variant="outlined"
      persistent-hint
      required
      type="datetime-local"
     density="comfortable"/>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {useI18n} from "vue-i18n";
import { formatBrowserDateTimeInput } from '@/shared/time/datetime'

const {t} = useI18n()
const dateTime = defineModel<string>()
const inputValue = computed({
  get: () => formatBrowserDateTimeInput(dateTime.value) || dateTime.value || '',
  set: (value: string) => { dateTime.value = value },
})
</script>


<style scoped>
/*最高优先级*/
.form-item {
  width: 100% !important;
  min-width: 200px;
  padding: 10px;
}
</style>

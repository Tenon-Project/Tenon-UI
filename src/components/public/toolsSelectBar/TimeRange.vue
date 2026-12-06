<template>
  <div class="box">
    <v-text-field
      :rules="[startDatePass || $t('common.validation.startTimeInvalid')]"
      :error-messages="rangeInvalid ? [$t('common.validation.startTimeInvalid')] : []"
      hide-details="auto"
      variant="outlined"
      class="input"
      density="compact"
      :aria-label="$t('common.form.startTime')"
      :placeholder="$t('common.form.startTime')"
      v-model="model.start"
      type="datetime-local"/>
    <span class="range-separator" aria-hidden="true">-</span>
    <v-text-field
      :rules="[endDatePass || $t('common.validation.endTimeInvalid')]"
      :error-messages="rangeInvalid ? [$t('common.validation.endTimeInvalid')] : []"
      hide-details="auto"
      variant="outlined"
      class="input"
      density="compact"
      :aria-label="$t('common.form.endTime')"
      :placeholder="$t('common.form.endTime')"
      v-model="model.end"
      type="datetime-local"/>
    <v-btn
      v-if="model.start || model.end"
      class="clear-btn"
      icon="mdi-close"
      size="small"
      variant="text"
      :title="$t('common.actions.clear')"
      @click="empty"
    />
  </div>
</template>

<script setup lang="ts">
import {computed, nextTick, ref, watch} from "vue";
import format from "@/scripts/utils/format";
import { formatBrowserDateTimeInput } from "@/shared/time/datetime";
import type { DateRangeValue } from "./ToolsSelectBar.vue";


const emit = defineEmits<{
  input: [value: DateRangeValue | null]
}>()
const props = withDefaults(defineProps<{
  modelValue?: DateRangeValue | null
}>(), {
  modelValue: null,
})

const model = ref({start: '', end: ''})
const syncing = ref(false)
const rangeInvalid = computed(() => {
  if (!(model.value.start && model.value.end)) return false
  let startDate = format.convertToTimestamp(model.value.start) || 0;
  let endDate = format.convertToTimestamp(model.value.end) || 0;
  return startDate > endDate
})

const toLocalInputValue = (value?: string) => formatBrowserDateTimeInput(value) || String(value || '').slice(0, 16)

const startDatePass = () => {
  if (!(model.value.start && model.value.end)) return true
  let startDate = format.convertToTimestamp(model.value.start) || 0;
  let endDate = format.convertToTimestamp(model.value.end) || 0;
  return startDate <= endDate;

}
const endDatePass = () => {
  if (!(model.value.start && model.value.end)) return true
  let startDate = format.convertToTimestamp(model.value.start) || 0;
  let endDate = format.convertToTimestamp(model.value.end) || 0;
  return startDate <= endDate;
}
const empty = () => {
  model.value = {start: '', end: ''}
  emit('input', null)
}
watch(() => props.modelValue, async value => {
  syncing.value = true
  model.value = {
    start: toLocalInputValue(value?.start),
    end: toLocalInputValue(value?.end),
  }
  await nextTick()
  syncing.value = false
}, { immediate: true, deep: true })
watch(model, value => {
  if (!syncing.value && value.start && value.end && !rangeInvalid.value) {
    const start = format.browserDateTimeToApi(value.start)
    const end = format.browserDateTimeToApi(value.end)
    if (start && end) emit('input', { start, end })
  }
}, { deep: true })
</script>


<style scoped>
.box {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
}

.input {
  flex: 1 1 220px;
  min-width: 0;
}

.range-separator {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-weight: 700;
  line-height: 1;
}

.clear-btn {
  flex: 0 0 auto;
}

@media screen and (max-width: 720px) {
  .box {
    flex-wrap: wrap;
    gap: 10px;
  }

  .input {
    flex-basis: 100%;
  }

  .range-separator {
    display: none;
  }
}
</style>

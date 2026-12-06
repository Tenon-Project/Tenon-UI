<template>
  <div class="form-item week-box">
    <v-select
      multiple
      v-model="cycle.week"
      :items="week"
      item-title="label"
      item-value="value"
      :label="t('cluster.task.schedule.week')"
      :hint="t('cluster.task.schedule.weekHint')"
      variant="outlined"
      persistent-hint
      required
     density="comfortable">
      <template #selection="{item}">
        <v-chip
          label
          small
          color="primary"
          outlined
          v-ripple
        >
          {{ item.title }}
        </v-chip>
      </template>
    </v-select>
  </div>
  <div class="form-item">
    <v-text-field
      variant="outlined"
      density="comfortable"
      class="mb-3"
      :rules="[v => !!v || t('common.validation.required')]"
      v-model="cycle.time"
      :label="t('common.form.time')"
      :hint="t('cluster.task.schedule.timeHint')"
      persistent-hint
      required
      type="time"
    />
  </div>
</template>

<script setup lang="ts">
import {computed} from "vue";
import {useI18n} from "vue-i18n";

const {t} = useI18n()
const week = computed(() => [
  {label: t('cluster.task.schedule.weekdays.monday'), value: 1},
  {label: t('cluster.task.schedule.weekdays.tuesday'), value: 2},
  {label: t('cluster.task.schedule.weekdays.wednesday'), value: 3},
  {label: t('cluster.task.schedule.weekdays.thursday'), value: 4},
  {label: t('cluster.task.schedule.weekdays.friday'), value: 5},
  {label: t('cluster.task.schedule.weekdays.saturday'), value: 6},
  {label: t('cluster.task.schedule.weekdays.sunday'), value: 7}
])
const cycle = defineModel<{ week: number[]; time: string }>({
  default: () => ({week: [], time: ''})
})
</script>


<style scoped>
.form-item {
  width: 50%;
  min-width: 200px;
  padding: 10px;
}

.week-box {
  display: flex;
  flex-wrap: wrap;
}

@media screen and (max-width: 720px) {
  .form-item {
    width: 100%;
  }
}
</style>

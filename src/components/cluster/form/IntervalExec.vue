<template>
  <div class="form-item">
    <v-text-field
      type="number"
      max="23"
      v-model="hour"
      :label="t('cluster.task.schedule.hoursLabel')"
      :hint="t('cluster.task.schedule.hoursHint')"
      variant="outlined"
      persistent-hint
      required
      @input="timeToSecond"
     density="comfortable"/>
  </div>
  <div class="form-item">
    <v-text-field
      type="number"
      max="59"
      v-model="minute"
      :label="t('cluster.task.schedule.minutesLabel')"
      :hint="t('cluster.task.schedule.minutesHint')"
      variant="outlined"
      persistent-hint
      required
      @input="timeToSecond"
     density="comfortable"/>
  </div>
  <div class="form-item">
    <v-text-field
      type="number"
      max="59"
      v-model="second"
      :label="t('cluster.task.schedule.secondsLabel')"
      :hint="t('cluster.task.schedule.secondsHint')"
      variant="outlined"
      persistent-hint
      required
      @input="timeToSecond"
     density="comfortable"/>
  </div>
</template>

<script setup lang="ts">
import {onMounted, ref} from "vue";
import {useI18n} from "vue-i18n";

const {t} = useI18n()
const emit = defineEmits(['input'])
const totalSecond = defineModel<number>({default: 0})
const hour = ref('00')
const minute = ref('00')
const second = ref('00')

/**
 * 将输入的时间转换为秒
 * 确保小时、分钟、秒的值在合理范围内
 */
const timeToSecond = () => {
  const h = parseInt(hour.value.replace(/^0+/, ''), 10) || 0;
  const m = parseInt(minute.value.replace(/^0+/, ''), 10) || 0;
  const s = parseInt(second.value.replace(/^0+/, ''), 10) || 0;

  const validHour = Math.max(0, Math.min(h, 100));
  const validMinute = Math.max(0, Math.min(m, 100));
  const validSecond = Math.max(0, Math.min(s, 100));

  hour.value = validHour.toString().padStart(2, '0');
  minute.value = validMinute.toString().padStart(2, '0');
  second.value = validSecond.toString().padStart(2, '0');
  totalSecond.value = validHour * 3600 + validMinute * 60 + validSecond;
};

function secondsToHMS(totalSecond: number) {
  const hours = Math.floor(totalSecond / 3600);
  const minutes = Math.floor((totalSecond % 3600) / 60);
  const seconds = totalSecond % 60;
  return {hours, minutes, seconds};
}
function echoDisplay(){
  const value = Number(totalSecond.value || 0)
  if (value) {
    let hms = secondsToHMS(value)
    hour.value = hms.hours + ''
    minute.value = hms.minutes + ''
    second.value = hms.seconds + ''
    hour.value = hour.value.toString().padStart(2, '0');
    minute.value = minute.value.toString().padStart(2, '0');
    second.value = second.value.toString().padStart(2, '0');
  }
}

onMounted(() => {
  echoDisplay()
})

</script>

<style scoped>
.form-item {
  width: 33%;
  min-width: 130px;
  padding: 10px;
}

@media screen and (max-width: 720px) {
  .form-item {
    width: 100%;
  }
}
</style>

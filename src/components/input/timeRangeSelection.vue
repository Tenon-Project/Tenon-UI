<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import TimeInput from "@/components/input/timeInput.vue";

export default defineComponent({
  name: "time_range_selection",
  components: {TimeInput},
  props: {
    start_time: {
      type: String,
      required: false,
      default: ""
    },
    end_time: {
      type: String,
      required: false,
      default: ""
    },
    required: {
      type: Boolean,
      required: false,
      default: false
    },
    startErrorMessages: {
      type: Array,
      required: false,
      default: () => []
    },
    endErrorMessages: {
      type: Array,
      required: false,
      default: () => []
    }
  },
  emits: ['update:start_time', 'update:end_time'],
  created() {
  },
  data: () => {
    return {
      time1: null,
      time2: null,
    }
  },
  watch: {
    start_time(val) {
      if (val && val !== this.time1) {
        this.time1 = val;
      }
    },
    end_time(val) {
      if (val && val !== this.time2) {
        this.time2 = val;
      }
    },
    time1(val) {
      this.$emit("update:start_time", val);
    },
    time2(val) {
      this.$emit("update:end_time", val);
    }
  },
  mounted() {
    if (this.start_time) this.time1 = this.start_time;
    if (this.end_time) this.time2 = this.end_time;
  }
})
</script>

<template>
  <v-row>
    <v-col
      cols="12"
      sm="6"
    >
      <time-input :value="time1" :label="$t('common.form.startTime')" :max="time2" :required="required" :error-messages="startErrorMessages" @update:value="args => time1 = args"></time-input>
    </v-col>
    <v-col
      cols="12"
      sm="6"
    >
      <time-input :value="time2" :label="$t('common.form.endTime')" :min="time1" :required="required" :error-messages="endErrorMessages" @update:value="args => time2 = args"></time-input>
    </v-col>
  </v-row>
</template>

<style scoped>

</style>

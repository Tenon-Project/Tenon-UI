<template>
  <v-overlay
    v-if="loading || warning"
    class="align-center justify-center cursor-not-allowed substance"
    :model-value="true"
    contained
    persistent
    no-click-animation
  >
    <Loading v-if="loading"/>
    <div class="Tips" v-if="warning">
      <v-icon :size="60" color="warning">mdi-alert</v-icon>
    </div>
    <br>
    <br>
    <span class="font-weight-black loading-text">{{ displayText }}</span>
  </v-overlay>
</template>

<script setup lang="ts">

import Loading from "@/components/public/loading/Loading.vue";
import {computed} from "vue";
import {useI18n} from "vue-i18n";

const props = defineProps({
  loading: {
    type: Boolean,
    default: false
  },
  text: {
    type: String,
    default: ""
  },
  warning: {
    type: Boolean,
    default: false
  }
})

const {t} = useI18n()
const displayText = computed(() => props.text || t('common.feedback.loading'))
</script>


<style scoped>
.loading-text {
  color: white;
  font-size: 20px;
}

.Tips {
  text-align: center;
}
</style>

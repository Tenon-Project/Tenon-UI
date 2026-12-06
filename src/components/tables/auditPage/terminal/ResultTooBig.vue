<template>
  <v-overlay
    :model-value="props.show"
    class="align-center justify-center cursor-not-allowed substance"
    contained
    persistent
    no-click-animation
  >
    <v-empty-state>
      <span class="tips">
        <v-icon>mdi-alert</v-icon>
        {{ t('audit.empty.resultTooBig') }}
      </span>
    </v-empty-state>
  </v-overlay>
</template>

<script setup lang="ts">
import {useI18n} from "vue-i18n";

const {t} = useI18n()
const props = defineProps({
  show: {
    type: Boolean,
    default: false
  }
})
</script>


<style scoped>
.tips {
  color: white;
}
</style>

<template>
  <v-card class="pageMain-card">
    <v-card-text>
      {{ $t('screen.charts.empty.noData') }}
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">

const props = defineProps({
  title: {
    type: String,
  },
})
</script>


<style scoped>
.unknown-name {
  margin: 5px;
}
</style>

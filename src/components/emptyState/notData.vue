<script setup lang="ts">
</script>

<template>
  <v-sheet height="200px">
    <v-empty-state
      icon="mdi-magnify"
      :text="$t('common.feedback.noRelatedData')"
      :title="$t('common.feedback.noData')"
    ></v-empty-state>
  </v-sheet>
</template>

<style scoped>

</style>

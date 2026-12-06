<script setup lang="ts">
defineProps<{
  flag: boolean
}>()
</script>

<template>
  <v-overlay
    :model-value="flag"
    class="align-center justify-center cursor-not-allowed"
    contained
    persistent
    no-click-animation
  >

    <v-empty-state
      :title="$t('node.control.overlay.loading')"
    >
      <template v-slot:media>
        <v-progress-circular
          :size="50"
          color="primary"
          indeterminate
        ></v-progress-circular>
      </template>
    </v-empty-state>
  </v-overlay>
</template>

<style scoped>
.v-progress-circular {
  margin-bottom: 25px;
}

.v-empty-state {
  color: whitesmoke;
}
</style>

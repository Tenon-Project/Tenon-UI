<script setup lang="ts">
import Node_group_edit_layout from "@/layouts/Node/node_group_layout.vue"
</script>

<template>
  <section class="sm-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-folder-network-outline</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('clusterWorkspace.sections.groups.label') }}</h1>
        </div>
      </div>
    </header>

    <section class="sm-panel">
      <div class="sm-panel__body">
        <node_group_edit_layout/>
      </div>
    </section>
  </section>
</template>

<style scoped>

</style>

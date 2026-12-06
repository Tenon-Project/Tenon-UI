<script setup lang="ts">
import Node_group_file_send_layout from "@/layouts/Node/node_group_layouts/node_group_file_send_layout.vue"
</script>

<template>
  <section class="sm-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-file-send</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('cluster.fileSend.title') }}</h1>
        </div>
      </div>
    </header>

    <node_group_file_send_layout/>
  </section>
</template>

<style scoped>
</style>

<script setup lang="ts">
import GroupList from "@/layouts/admin/permission_group_layout.vue"
</script>

<template>
  <section class="sm-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-shield-account-outline</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('routes.permissionManagement') }}</h1>
        </div>
      </div>
    </header>

    <section class="sm-panel">
      <div class="sm-panel__body">
        <group-list/>
      </div>
    </section>
  </section>
</template>

<style scoped>
</style>

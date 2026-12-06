<script setup lang="ts">
import UserList from "@/layouts/admin/user_manager_layout.vue"
</script>

<template>
  <section class="sm-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-account-group-outline</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('routes.userManagement') }}</h1>
        </div>
      </div>
    </header>

    <section class="sm-panel">
      <div class="sm-panel__body">
        <UserList/>
      </div>
    </section>
  </section>
</template>

<style scoped>
:deep(.sm-panel__body) {
  overflow-x: auto;
}

:deep(.user-list-table table) {
  min-width: 980px;
}

@media (max-width: 480px) {
  :deep(.sm-page__header) {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }

  :deep(.sm-page__actions) {
    width: 100%;
    flex-wrap: wrap;
  }
}
</style>

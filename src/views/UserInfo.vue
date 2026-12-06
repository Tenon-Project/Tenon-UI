<script setup lang="ts">
import UserInfoEdit from "@/layouts/UserInfo/user_info_edit.vue"
</script>

<template>
  <section class="sm-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-account-circle-outline</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('routes.userInfo') }}</h1>
        </div>
      </div>
    </header>

    <user-info-edit/>
  </section>
</template>

<style scoped>
</style>

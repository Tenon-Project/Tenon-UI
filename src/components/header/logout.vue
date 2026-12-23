<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import message from "@/scripts/utils/message"
import { logoutCurrentUser } from "@/shared/session/user"

defineProps<{ menuItem?: boolean }>()
const emit = defineEmits<{ selected: [] }>()

const router = useRouter()
const { t } = useI18n()

function logout() {
  emit('selected')
  logoutCurrentUser().then(() => {
    message.showSuccess(null, t("header.logout.success"))
    router.push({ name: "login" })
  })
}
</script>

<template>
  <v-list-item
    v-if="menuItem"
    role="menuitem"
    class="user-info-menu__item"
    rounded="lg"
    prepend-icon="mdi-logout"
    :title="t('header.logout.action')"
    data-test="user-info-logout-item"
    @click="logout()"
  />
  <v-btn v-else class="logout-btn" @click="logout()">
    <template v-slot:prepend>
      <v-icon icon="mdi:mdi-logout"></v-icon>
    </template>
    <span class="logout-text">{{ $t('header.logout.action') }}</span>
  </v-btn>
</template>

<style scoped>
@media screen and (max-width: 600px) {
  .logout-btn :deep(.v-btn__prepend) {
    margin-inline-end: 0;
  }

  .logout-text {
    display: none;
  }
}
</style>

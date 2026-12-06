<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import ForceBindTwoFactor from '@/components/dialogs/TwoFactor/force_bind.vue'
import { logoutCurrentUser } from '@/shared/session/user'
import { restoreInternalRedirect } from '@/shared/utils/safeNavigation'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()

const redirectTarget = computed(() => {
  const raw = route.query.redirect
  return restoreInternalRedirect(Array.isArray(raw) ? raw[0] : raw,route.hash) || '/'
})

async function finishBinding() {
  await router.replace(redirectTarget.value)
}

async function logout() {
  await logoutCurrentUser().catch(() => null)
  await router.replace({ name: 'login' })
}
</script>

<template>
  <section class="two-factor-required">
    <div class="two-factor-required__panel">
      <v-icon size="40" color="primary">mdi-shield-key-outline</v-icon>
      <h1>{{ t('twoFactor.required.title') }}</h1>
      <p>{{ t('twoFactor.required.subtitle') }}</p>
      <v-btn variant="text" prepend-icon="mdi-logout" @click="logout">
        {{ t('header.logout.action') }}
      </v-btn>
    </div>
    <ForceBindTwoFactor :close="finishBinding" :confirm="finishBinding" />
  </section>
</template>

<style scoped>
.two-factor-required {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: calc(100vh - 72px);
  padding: 32px;
}

.two-factor-required__panel {
  max-width: 520px;
  text-align: center;
}

.two-factor-required__panel h1 {
  margin: 16px 0 8px;
  font-size: 24px;
  font-weight: 800;
  letter-spacing: 0;
}

.two-factor-required__panel p {
  margin: 0 0 18px;
  color: rgba(var(--v-theme-on-surface), 0.68);
}
</style>

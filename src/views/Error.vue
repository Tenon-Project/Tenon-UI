<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppMotion from '@/components/common/AppMotion.vue'

const route = useRoute()
const { t } = useI18n()

const errorCode = computed(() => Number(route.meta.routeError ?? route.params.errorCode) || null)
function retry() {
  window.location.reload()
}

const illustration = computed(() => {
  switch (errorCode.value) {
    case 403: return 'no-permission'
    case 404: return 'page-not-found'
    case 502: return 'offline'
    case 504: return 'waiting'
    default: return 'error'
  }
})

const errorMessage = computed(() => {
  switch (errorCode.value) {
    case 403: return t('error.forbidden')
    case 404: return t('error.notFound')
    case 500: return t('error.internalServerError')
    case 502: return t('error.badGateway')
    case 504: return t('error.gatewayTimeout')
    default: return t('error.occurred')
  }
})
</script>

<template>
  <div class="error-container">
    <AppMotion preset="fade" appear>
      <div class="error-content">
      
      <StateIllustration :name="illustration" :width="264" class="mb-4" />
      
      <div class="text-content">
        <h1 class="error-code text-primary">{{ errorCode || 'Error' }}</h1>
        <h2 class="error-message text-medium-emphasis">{{ errorMessage }}</h2>
      </div>
      
      <div class="d-flex flex-wrap justify-center ga-3 mt-4">
        <v-btn v-if="route.meta.routeError" color="primary" rounded="lg" prepend-icon="mdi-refresh" @click="retry">
          {{ t('common.actions.retry') }}
        </v-btn>
        <v-btn variant="tonal" rounded="lg" to="/" prepend-icon="mdi-home">返回首页</v-btn>
      </div>
      
      </div>
    </AppMotion>
  </div>
</template>

<style scoped>
.error-container {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  min-height: calc(100vh - 160px);
  width: 100%;
  background: transparent;
  padding: 1rem;
}

.error-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  max-width: 600px;
  width: 100%;
}

.text-content {
  margin-bottom: 2rem;
}

.error-code {
  font-size: clamp(3.5rem, 8vw, 5rem);
  font-weight: 900;
  line-height: 1;
  margin: 0;
  letter-spacing: -0.02em;
}

.error-message {
  font-size: clamp(1.1rem, 3vw, 1.35rem);
  font-weight: 500;
  margin-top: 0.5rem;
  margin-bottom: 0;
}
</style>

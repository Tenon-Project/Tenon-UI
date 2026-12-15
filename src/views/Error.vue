<script setup lang="ts">
import { ref, computed, onBeforeMount } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppMotion from '@/components/common/AppMotion.vue'

const route = useRoute()
const { t } = useI18n()

const errorMessage = ref<string>('')
const errorCode = ref<number | null>(null)

const errorIcon = computed(() => {
  switch (errorCode.value) {
    case 403: return 'mdi-shield-lock-outline'
    case 404: return 'mdi-file-search-outline'
    case 500: return 'mdi-server-network-off'
    case 502: return 'mdi-lan-disconnect'
    case 504: return 'mdi-timer-off-outline'
    default: return 'mdi-alert-circle-outline'
  }
})

const errorColor = computed(() => {
  switch (errorCode.value) {
    case 403: return 'warning'
    case 404: return 'primary'
    case 500: return 'error'
    case 502:
    case 504: return 'secondary'
    default: return 'primary'
  }
})

onBeforeMount(() => {
  errorCode.value = Number(route.params.errorCode)
  if (isNaN(errorCode.value)) {
    errorCode.value = null
  }

  switch (errorCode.value) {
    case 403:
      errorMessage.value = t('error.forbidden', '无权访问此页面')
      break
    case 404:
      errorMessage.value = t('error.notFound', '抱歉，页面未找到')
      break
    case 500:
      errorMessage.value = t('error.internalServerError', '服务器内部错误')
      break
    case 502:
      errorMessage.value = t('error.badGateway', '网关错误')
      break
    case 504:
      errorMessage.value = t('error.gatewayTimeout', '网关超时')
      break
    default:
      errorMessage.value = t('error.occurred', '抱歉，发生了一些错误')
  }
})
</script>

<template>
  <div class="error-container">
    <AppMotion preset="fade" appear>
      <div class="error-content">
      
      <div class="icon-wrapper">
        <v-icon :icon="errorIcon" class="error-icon" :color="errorColor" />
        <div class="icon-glow" :class="`bg-${errorColor}`"></div>
      </div>
      
      <div class="text-content">
        <h1 class="error-code text-primary">{{ errorCode || 'Error' }}</h1>
        <h2 class="error-message text-medium-emphasis">{{ errorMessage }}</h2>
      </div>
      
      <v-btn
        color="primary"
        variant="elevated"
        size="large"
        rounded="lg"
        to="/"
        prepend-icon="mdi-home"
        class="mt-4"
        elevation="2"
      >
        返回首页
      </v-btn>
      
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

.icon-wrapper {
  position: relative;
  width: 180px;
  height: 180px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 1.5rem;
}

.error-icon {
  font-size: 110px;
  z-index: 2;
  filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.05));
}

.icon-glow {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 130px;
  height: 130px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  opacity: 0.12;
  filter: blur(25px);
  z-index: 1;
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

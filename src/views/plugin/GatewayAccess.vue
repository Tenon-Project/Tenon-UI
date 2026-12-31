<script setup lang="ts">
/**
 * 插件网关浏览器授权回跳页（`/gateway/access?intent_id=<id>`）。
 *
 * 安全不变量：
 * - 严格仅接受单一 `intent_id` 查询参数；出现任何未知参数（如 ticket、redirect、return_url）立即拒绝；
 * - 一次性票据仅在内存中构造瞬时 POST 表单提交至服务端签发的受控 `/_gateway/exchange` 端点；
 * - 绝不将票据写入 URL、router query/state、localStorage、sessionStorage 或日志。
 */
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { isSafeGatewayExchangeUrl, issueTicket } from '@/shared/api/pluginGateway'

const INTENT_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const loading = ref(true)
const errorMessageKey = ref<string>('')
const canRetry = ref(false)
let exchangeInFlight = false

const validatedIntentId = computed<string | null>(() => {
  const keys = Object.keys(route.query)
  if (keys.length !== 1 || keys[0] !== 'intent_id') {
    return null
  }
  const raw = route.query.intent_id
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!INTENT_ID_PATTERN.test(trimmed)) return null
  return trimmed
})

function submitEphemeralExchangeForm(exchangeUrl: string, ticketPlain: string, intentId: string): void {
  const form = document.createElement('form')
  form.method = 'POST'
  form.action = exchangeUrl
  form.enctype = 'application/x-www-form-urlencoded'
  form.style.display = 'none'

  const ticketInput = document.createElement('input')
  ticketInput.type = 'hidden'
  ticketInput.name = 'ticket'
  ticketInput.value = ticketPlain

  const intentInput = document.createElement('input')
  intentInput.type = 'hidden'
  intentInput.name = 'intent_id'
  intentInput.value = intentId

  form.appendChild(ticketInput)
  form.appendChild(intentInput)
  document.body.appendChild(form)
  form.submit()
}

async function performExchange(): Promise<void> {
  if (exchangeInFlight) return
  const intentId = validatedIntentId.value
  if (!intentId) {
    loading.value = false
    canRetry.value = false
    errorMessageKey.value = 'pluginGateway.access.invalidIntent'
    return
  }

  exchangeInFlight = true
  loading.value = true
  errorMessageKey.value = ''
  canRetry.value = false

  try {
    const res = await issueTicket(intentId)
    const ticketData = res?.data
    if (!ticketData || typeof ticketData.ticket !== 'string' || !ticketData.ticket) {
      throw new Error('empty_ticket')
    }
    if (!isSafeGatewayExchangeUrl(ticketData.exchange_url)) {
      loading.value = false
      errorMessageKey.value = 'pluginGateway.access.unsafeExchangeUrl'
      return
    }
    const oneTimeTicket = ticketData.ticket
    ticketData.ticket = ''
    submitEphemeralExchangeForm(ticketData.exchange_url, oneTimeTicket, intentId)
  } catch (error: unknown) {
    loading.value = false
    const status = (error as { response?: { status?: number } })?.response?.status
    if (status === 410) {
      errorMessageKey.value = 'pluginGateway.access.intentExpired'
      canRetry.value = false
    } else if (status === 503) {
      errorMessageKey.value = 'pluginGateway.access.routeSyncing'
      canRetry.value = true
    } else if (status === 403 || status === 404) {
      errorMessageKey.value = 'pluginGateway.access.accessDenied'
      canRetry.value = false
    } else {
      errorMessageKey.value = 'pluginGateway.access.routeSyncing'
      canRetry.value = true
    }
  } finally {
    exchangeInFlight = false
  }
}

onMounted(() => {
  void performExchange()
})
</script>

<template>
  <main class="gateway-access-container" data-testid="gateway-access-page">
    <v-card max-width="480" width="100%" elevation="2" rounded="lg" class="pa-6 text-center">
      <template v-if="loading">
        <v-progress-circular indeterminate color="primary" size="44" class="mb-4" />
        <h1 class="text-h6 mb-2" data-testid="gateway-access-verifying">
          {{ $t('pluginGateway.access.verifyingTitle') }}
        </h1>
        <p class="text-body-2 text-medium-emphasis mb-0">
          {{ $t('pluginGateway.access.verifyingSubtitle') }}
        </p>
      </template>

      <template v-else>
        <v-icon color="error" size="44" class="mb-3">mdi-shield-alert-outline</v-icon>
        <h1 class="text-h6 mb-2" data-testid="gateway-access-error-title">
          {{ $t('pluginGateway.access.failedTitle') }}
        </h1>
        <p class="text-body-2 text-medium-emphasis mb-5" data-testid="gateway-access-error-message">
          {{ errorMessageKey ? $t(errorMessageKey) : $t('pluginGateway.access.accessDenied') }}
        </p>
        <div class="d-flex flex-wrap justify-center ga-3">
          <v-btn
            v-if="canRetry"
            color="primary"
            variant="elevated"
            data-testid="gateway-access-retry-btn"
            @click="performExchange"
          >
            {{ $t('pluginGateway.access.retry') }}
          </v-btn>
          <v-btn
            variant="tonal"
            data-testid="gateway-access-home-btn"
            @click="router.push('/')"
          >
            {{ $t('pluginGateway.access.backHome') }}
          </v-btn>
        </div>
      </template>
    </v-card>
  </main>
</template>

<style scoped>
.gateway-access-container {
  min-height: 100dvh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
</style>

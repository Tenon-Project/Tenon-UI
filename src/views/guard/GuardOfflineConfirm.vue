<template>
  <v-container class="offline-confirm py-8" max-width="640">
    <v-card variant="flat" class="pa-5">
      <div class="d-flex align-center ga-3 mb-4">
        <v-icon size="32" color="primary">mdi-shield-check-outline</v-icon>
        <div>
          <div class="text-h6">{{ t('guard.offline.title') }}</div>
          <div class="text-caption text-medium-emphasis">{{ t('guard.offline.subtitle') }}</div>
        </div>
      </div>

      <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ error }}</v-alert>
      <v-skeleton-loader v-if="loading" type="article" />

      <template v-else-if="info">
        <div class="d-flex flex-wrap ga-2 mb-3">
          <v-chip size="small" :color="riskColor(info.risk)" variant="tonal">{{ t(`guard.risk.${info.risk}`) }}</v-chip>
          <v-chip size="small" variant="tonal">{{ info.kind_id }}</v-chip>
        </div>
        <div class="text-body-1 mb-4">{{ info.summary }}</div>

        <v-expansion-panels v-if="info.preview?.blocks?.length" variant="accordion" class="mb-4">
          <v-expansion-panel :title="t('guard.offline.preview')">
            <v-expansion-panel-text>
              <pre class="preview-block">{{ JSON.stringify(info.preview.blocks, null, 2) }}</pre>
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>

        <v-text-field
          v-if="info.strength === 'type_phrase' || info.strength === 'step_up'"
          v-model="phrase"
          :label="t('guard.offline.phrase')"
          variant="outlined"
          class="mb-3"
        />
        <template v-if="info.step_up_required || info.strength === 'step_up'">
          <v-text-field
            v-model="stepUpCode"
            :label="t('guard.vote.stepUpCode')"
            variant="outlined"
            autocomplete="one-time-code"
            class="mb-3"
          />
          <v-select v-model="stepUpMethod" :items="stepUpMethods" :label="t('guard.vote.stepUpMethod')" variant="outlined" class="mb-3" />
        </template>

        <div class="d-flex justify-end ga-2">
          <v-btn variant="text" @click="cancel">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="submitting" @click="submit">{{ t('common.actions.confirm') }}</v-btn>
        </div>
      </template>

      <v-alert v-if="done" type="success" variant="tonal" class="mt-4">{{ t('guard.offline.done') }}</v-alert>
    </v-card>
  </v-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { guardActConfirm, guardActInfo } from '@/shared/api/guard'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const ticket = computed(() => String(route.params.ticket || ''))

const loading = ref(true)
const submitting = ref(false)
const error = ref('')
const done = ref(false)
const info = ref<Awaited<ReturnType<typeof guardActInfo>> | null>(null)
const phrase = ref('')
const stepUpCode = ref('')
const stepUpMethod = ref('totp')
const stepUpMethods = [
  { title: t('guard.vote.method.totp'), value: 'totp' },
  { title: t('guard.vote.method.email'), value: 'email' },
]

onMounted(async () => {
  try {
    info.value = await guardActInfo(ticket.value)
  } catch (err) {
    error.value = errorMessage(err)
  } finally {
    loading.value = false
  }
})

async function submit() {
  submitting.value = true
  error.value = ''
  try {
    await guardActConfirm(ticket.value, {
      phrase: phrase.value || undefined,
      step_up_code: stepUpCode.value || undefined,
      step_up_method: stepUpCode.value ? stepUpMethod.value : undefined,
    })
    done.value = true
  } catch (err) {
    error.value = errorMessage(err)
  } finally {
    submitting.value = false
  }
}

function riskColor(risk: number) {
  return ['success', 'info', 'warning', 'deep-orange', 'error'][risk] ?? 'grey'
}

function cancel() {
  router.back()
}

function errorMessage(err: unknown) {
  const response = (err as { response?: { data?: { detail?: string } } })?.response
  return response?.data?.detail || (err instanceof Error ? err.message : String(err))
}
</script>

<style scoped>
.preview-block {
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 12px;
}
</style>

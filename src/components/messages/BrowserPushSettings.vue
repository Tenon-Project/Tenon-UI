<template>
  <v-menu v-model="open" :close-on-content-click="false" location="bottom end" @update:model-value="onOpen">
    <template #activator="{ props }">
      <v-btn v-bind="props" size="small" variant="tonal" color="primary"
             :prepend-icon="enabled ? 'mdi-bell-ring-outline' : 'mdi-bell-outline'">
        {{ t('messages.browserPush.title') }}
      </v-btn>
    </template>
    <v-card max-width="360" min-width="280">
      <v-card-title>{{ t('messages.browserPush.title') }}</v-card-title>
      <v-card-text>
        <p class="text-body-2 mb-3">{{ t('messages.browserPush.description') }}</p>
        <v-alert v-if="!supported" density="compact" type="info" variant="tonal">
          {{ t('messages.browserPush.unsupported') }}
        </v-alert>
        <v-alert v-else-if="permission === 'denied'" density="compact" type="warning" variant="tonal">
          {{ t('messages.browserPush.denied') }}
        </v-alert>
        <v-alert v-if="error" density="compact" type="error" variant="tonal" class="mt-2">
          {{ t('messages.browserPush.failed') }}
        </v-alert>
        <div v-if="supported" class="d-flex align-center justify-space-between mt-3">
          <span class="text-body-2">{{ t('messages.browserPush.current') }}</span>
          <v-chip size="small" :color="enabled ? 'success' : undefined" variant="tonal">
            {{ t(enabled ? 'messages.browserPush.enabled' : 'messages.browserPush.disabled') }}
          </v-chip>
        </div>
        <div v-if="supported && permission !== 'denied'" class="mt-2">
          <v-switch :model-value="showPreview" :label="t('messages.browserPush.preview')"
                    :disabled="busy || !config" color="primary" density="compact" hide-details
                    @update:model-value="changePreview" />
          <p class="text-caption text-medium-emphasis">{{ t('messages.browserPush.previewHint') }}</p>
        </div>
        <p v-if="config && config.subscriptionHashes.length" class="text-caption text-medium-emphasis mt-2">
          {{ t('messages.browserPush.devices', { count: config.subscriptionHashes.length }) }}
        </p>
      </v-card-text>
      <v-card-actions class="flex-wrap">
        <v-btn v-if="config?.subscriptionHashes.length" size="small" color="error" variant="text"
               :disabled="busy" @click="change(false, true)">
          {{ t('messages.browserPush.disableAll') }}
        </v-btn>
        <v-spacer />
        <v-btn v-if="supported" size="small" color="primary" variant="flat"
               :loading="busy" :disabled="!enabled && (!registration || !config || permission === 'denied')"
               @click="change(!enabled)">
          {{ t(enabled ? 'messages.browserPush.disable' : 'messages.browserPush.enable') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-menu>
</template>

<script setup lang="ts">
import { ref, shallowRef, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BrowserPushConfig } from '@/shared/api/message'
import {
  supportsBrowserPush, browserEndpointHash, currentBrowserPushRegistration, prepareBrowserPushRegistration,
  getBrowserPushConfig, enableBrowserPush, disableBrowserPush, setBrowserPushPreview,
} from '@/shared/notifications/browserPush'
const { t } = useI18n()
const open = ref(false)
const supported = supportsBrowserPush()
const busy = ref(false)
const error = ref(false)
const permission = ref<NotificationPermission>(supported ? Notification.permission : 'default')
const registration = shallowRef<ServiceWorkerRegistration>()
const current = shallowRef<PushSubscription | null>(null)
const config = shallowRef<BrowserPushConfig>()
const currentHash = ref('')
const showPreview = ref(true)
const enabled = computed(() => Boolean(currentHash.value && config.value?.subscriptionHashes.includes(currentHash.value)))

let refreshEpoch = 0
async function refresh(prepare = false) {
  const epoch = ++refreshEpoch
  error.value = false
  try {
    const nextConfig = await getBrowserPushConfig()
    if (epoch !== refreshEpoch) return
    config.value = nextConfig
    if (!supported) return
    const nextPermission = Notification.permission
    const nextRegistration = prepare && nextPermission !== 'denied' ?
      await prepareBrowserPushRegistration() : await currentBrowserPushRegistration()
    const nextCurrent = await nextRegistration?.pushManager.getSubscription() ?? null
    const nextHash = nextCurrent ? await browserEndpointHash(nextCurrent.endpoint) : ''
    if (epoch !== refreshEpoch) return
    permission.value = nextPermission
    registration.value = nextRegistration
    current.value = nextCurrent
    currentHash.value = nextHash
    if (nextHash && nextConfig.subscriptionHashes.includes(nextHash)) {
      showPreview.value = (nextConfig.previewSubscriptionHashes ?? []).includes(nextHash)
    }
  } catch {
    if (epoch === refreshEpoch) error.value = true
  }
}
async function onOpen(value: boolean) {
  if (!value || busy.value) return
  busy.value = true
  await refresh(true)
  busy.value = false
}
async function change(enable: boolean, all = false) {
  if (busy.value) return
  busy.value = true
  error.value = false
  try {
    if (enable && registration.value && config.value) {
      await enableBrowserPush(registration.value, config.value, current.value, showPreview.value)
    } else if (!enable) {
      await disableBrowserPush(enabled.value ? current.value : null, all)
    }
    await refresh(false)
  } catch {
    error.value = true
    if (supported) permission.value = Notification.permission
  } finally { busy.value = false }
}
async function changePreview(value: boolean | null) {
  if (busy.value || typeof value !== 'boolean') return
  if (!enabled.value || !current.value) {
    showPreview.value = value
    return
  }
  busy.value = true
  error.value = false
  try {
    await setBrowserPushPreview(current.value, value)
    await refresh(false)
  } catch {
    error.value = true
  } finally { busy.value = false }
}
onMounted(() => { void refresh() })
</script>

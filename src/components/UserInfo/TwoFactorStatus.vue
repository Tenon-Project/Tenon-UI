<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BindTwoFactor from "@/components/dialogs/TwoFactor/bind.vue"
import message from "@/scripts/utils/message"
import twoFactorApi from "@/shared/api/two_factor"
import UnbindTwoFactor from "@/components/dialogs/TwoFactor/unbind.vue"
import { useUserStore } from "@/store/userInfo"
import RecoveryCodesDialog from "@/components/dialogs/TwoFactor/RecoveryCodesDialog.vue"

const { t } = useI18n()
const userStore = useUserStore()

const flag = ref<boolean>(false)
const code_len = ref<number>(6)
const mode = ref<'bind' | 'unbind'>('bind')
const state = ref<Record<string, any>>({})
const selectedMethod = ref<string>('')
const recoveryCodes = ref<string[]>([])
const showRecoveryCodes = ref<boolean>(false)
const recoveryCodesLoading = ref<boolean>(false)

const availableMethods = computed<any[]>(() => Array.isArray(state.value.available_methods) ? state.value.available_methods : [])
const boundMethods = computed<any[]>(() => Array.isArray(state.value.methods) ? state.value.methods : [])
const boundMethodIds = computed<Set<string>>(() => new Set(boundMethods.value.map((item) => String(item?.id || ''))))
const bindableMethods = computed<any[]>(() => availableMethods.value.filter((item) => item?.id && !boundMethodIds.value.has(String(item.id))))
const boundMethodText = computed(() => boundMethods.value.map((item) => item.name || item.label || item.id).filter(Boolean).join(', '))

async function refreshState() {
  try {
    const res: any = await twoFactorApi.state()
    state.value = res.data || {}
    userStore.enable2FA = Boolean(boundMethods.value.length)
    const preferred = state.value.preferred_method || state.value.method || ''
    const selectable = [...boundMethods.value, ...bindableMethods.value]
    const preferredMethod = selectable.find((item) => item && item.id === preferred)
    selectedMethod.value = preferredMethod?.id || boundMethods.value[0]?.id || bindableMethods.value[0]?.id || availableMethods.value[0]?.id || ''
  } catch (_) {}
}

function bind() {
  mode.value = 'bind'
  selectedMethod.value = bindableMethods.value[0]?.id || availableMethods.value[0]?.id || ''
  flag.value = true
}

function unbind() {
  mode.value = 'unbind'
  selectedMethod.value = boundMethods.value.find((item) => item.id === selectedMethod.value)?.id || boundMethods.value[0]?.id || ''
  flag.value = true
}

function handleBindSuccess() {
  flag.value = false
  userStore.enable2FA = true
  refreshState()
  generateRecoveryCodes()
}

function handleUnbindSuccess() {
  flag.value = false
  refreshState()
}

async function loadRecoveryCodes() {
  recoveryCodesLoading.value = true
  try {
    const res: any = await twoFactorApi.listRecoveryCodes()
    const codes = res?.data?.codes || res?.data
    recoveryCodes.value = Array.isArray(codes) ? codes : []
  } catch (_) {
    recoveryCodes.value = []
  } finally {
    recoveryCodesLoading.value = false
  }
}

async function generateRecoveryCodes() {
  recoveryCodesLoading.value = true
  try {
    const res: any = await twoFactorApi.generateRecoveryCodes()
    const codes = res?.data?.codes || res?.data
    recoveryCodes.value = Array.isArray(codes) ? codes : []
    showRecoveryCodes.value = true
  } catch (err: any) {
    message.showApiErrorMsg(null, err)
  } finally {
    recoveryCodesLoading.value = false
  }
}

async function copyRecoveryCodes() {
  if (!recoveryCodes.value.length) return
  try {
    await navigator.clipboard.writeText(recoveryCodes.value.join('\n'))
    message.showSuccess(null, t('twoFactor.recoveryCodes.copied'))
  } catch (_) {
    message.showWarning(null, t('common.feedback.operationFailed'))
  }
}

function openRecoveryCodes() {
  loadRecoveryCodes().then(() => {
    showRecoveryCodes.value = true
  })
}

onMounted(refreshState)
</script>

<template>
  <v-card class="two-factor-card" elevation="0">
    <v-card-title class="two-factor-card__title">
      <v-icon icon="mdi-shield-account-outline" size="20" />
      <span>{{ $t('userInfo.twoFactor.title') }}</span>
    </v-card-title>

    <v-divider/>

    <v-card-text class="two-factor-card__body">
      <div v-if="!$user.enable2FA" class="two-factor-banner">
        <div class="two-factor-banner__info">
          <v-icon icon="mdi-alert-circle" color="error" size="22"></v-icon>
          <div>
            <div class="text-subtitle-1 font-weight-medium">{{ $t('userInfo.twoFactor.unbound') }}</div>
            <div class="text-caption text-medium-emphasis">
              {{ $t('userInfo.twoFactor.availableMethods', { methods: availableMethods.map((item) => item.name || item.label || item.id).join(', ') || $t('userInfo.twoFactor.none') }) }}
            </div>
          </div>
        </div>
        <div class="two-factor-banner__actions">
          <v-btn color="primary" variant="flat" @click="bind">
            {{ $t('userInfo.twoFactor.bind') }}
          </v-btn>
        </div>
      </div>

      <div v-if="$user.enable2FA" class="two-factor-banner">
        <div class="two-factor-banner__info">
          <v-icon icon="mdi-check-circle" color="success" size="22"></v-icon>
          <div>
            <div class="text-subtitle-1 font-weight-medium">{{ $t('userInfo.twoFactor.bound') }}</div>
            <div v-if="boundMethodText" class="text-caption text-medium-emphasis">{{ boundMethodText }}</div>
          </div>
        </div>
        <div class="two-factor-banner__actions">
          <v-btn v-if="bindableMethods.length" color="primary" variant="tonal" @click="bind">
            {{ $t('userInfo.twoFactor.bind') }}
          </v-btn>
          <v-btn color="primary" variant="tonal" :loading="recoveryCodesLoading" @click="openRecoveryCodes">
            {{ $t('twoFactor.recoveryCodes.title') }}
          </v-btn>
          <v-btn color="error" variant="tonal" @click="unbind">
            {{ $t('userInfo.twoFactor.unbind') }}
          </v-btn>
        </div>
      </div>
    </v-card-text>
  </v-card>

  <RecoveryCodesDialog
    v-model="showRecoveryCodes"
    :codes="recoveryCodes"
    :loading="recoveryCodesLoading"
    @generate="generateRecoveryCodes"
    @copy="copyRecoveryCodes"
  />
  <div>
    <BindTwoFactor
      v-if="mode === 'bind'"
      :flag="flag"
      :input-len="code_len"
      :method="selectedMethod"
      :methods="bindableMethods.length ? bindableMethods : availableMethods"
      @close="flag=false"
      @success="handleBindSuccess"
    />
    <UnbindTwoFactor
      v-if="mode === 'unbind'"
      :input-len="code_len"
      :flag="flag"
      :method="selectedMethod"
      :methods="boundMethods"
      @close="flag=false"
      @success="handleUnbindSuccess"
    />
  </div>
</template>

<style scoped>
.two-factor-card {
  overflow: hidden;
}

.two-factor-card__title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 0;
  padding: 14px 20px;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.4;
}

.two-factor-card__body {
  padding: 20px;
}

.two-factor-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.14));
  background: rgba(var(--v-theme-on-surface), 0.025);
  border-radius: var(--sm-radius, 8px);
}

.two-factor-banner__info {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  flex: 1 1 200px;
}

.two-factor-banner__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

@media (max-width: 640px) {
  .two-factor-card__title {
    padding: 14px 16px;
  }

  .two-factor-card__body {
    padding: 16px;
  }
}
</style>

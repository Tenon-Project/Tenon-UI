<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import twoFactorApi from "@/shared/api/two_factor";
import message from "@/scripts/utils/message";
import localConfigUtils from "@/scripts/utils/localConfigUtils";
import { getApiErrorMessage } from "@/scripts/utils/apiError";

export default defineComponent({
  name: "force_bind__verify_email",
  props: {
    disabled: {
      type: Boolean,
      default: false,
    },
    sendEmailCode: {
      type: Function,
      default: null,
    },
    verifyEmailCode: {
      type: Function,
      default: null,
    },
    previewEmail: {
      type: String,
      default: '',
    },
  },
  data() {
    return {
      email: null,
      code: null,
      error: false,
      errorMessage: "",
      interval: null,
      countdownTimer: null,
      isUnmounted: false,
      sending: false,
      code_length: 6,
    }
  },
  created() {
    this.email = this.previewEmail || localConfigUtils.load_userinfo().email
  },
  methods: {
    clearCountdown() {
      if (this.countdownTimer !== null) {
        clearTimeout(this.countdownTimer)
        this.countdownTimer = null
      }
    },
    clearError() {
      this.error = false
      this.errorMessage = ""
    },
    get_verify_code() {
      if (this.disabled || this.sending || this.interval) return
      this.sending = true
      const send = this.sendEmailCode || (() => new twoFactorApi.bind().sendEmailCode())
      send().then(res => {
        if (this.isUnmounted) return
        const data = res.data; if (!data) return;
        message.showSuccess(this, this.$t('twoFactor.messages.emailSent'))
        this.interval = data.interval;
        this.code_length = data.code_len;
        this.startTimeout()
      }).catch((err) => { message.showApiError(this, err) }).finally(() => {
        if (!this.isUnmounted) this.sending = false
      })
    },
    startTimeout() {
      this.clearCountdown()
      const tick = () => {
        if (this.isUnmounted || this.interval === null) return
        const remaining = Number(this.interval) - 1
        if (remaining <= 0) {
          this.interval = null
          this.countdownTimer = null
          return
        }
        this.interval = remaining
        this.countdownTimer = setTimeout(tick, 1000)
      }
      this.countdownTimer = setTimeout(tick, 1000)
    },
    submit() {
      this.clearError()
      if (!this.code) {
        this.error = true
        this.errorMessage = this.$t('twoFactor.validation.codeRequired')
        return false
      }
      const verify = this.verifyEmailCode || ((code) => new twoFactorApi.bind().verifyEmailCode(code))
      return verify(this.code).catch((error) => {
        this.error = true
        this.errorMessage = getApiErrorMessage(error, this.$t('common.feedback.operationFailed'))
        throw error
      })
    }
  },
  beforeUnmount() {
    this.isUnmounted = true
    this.clearCountdown()
  }
})
</script>

<template>
  <div class="force-bind-email" data-test="force-bind-email">
    <v-text-field
    variant="outlined"
    density="comfortable"
    hide-details
    v-model="email"
    :label="$t('twoFactor.fields.email')"
    type="email"
    disabled
  />
    <div class="force-bind-email__code-row">
      <v-text-field
        variant="outlined"
        density="comfortable"
        v-model="code"
        :label="$t('twoFactor.fields.code')"
        :error-messages="errorMessage ? [errorMessage] : []"
        hide-details="auto"
        autocomplete="one-time-code"
        :error="error"
        :disabled="disabled"
        data-test="force-bind-email-code"
        @update:model-value="clearError"
      />
      <v-btn
        v-if="!interval"
        variant="outlined"
        color="primary"
        :loading="sending"
        :disabled="disabled || sending"
        data-test="force-bind-send-code"
        @click="get_verify_code"
      >
        {{ $t('twoFactor.actions.sendCode') }}
      </v-btn>
      <v-btn v-else disabled data-test="force-bind-cooldown">
        {{ $t('twoFactor.cooldown', {seconds: interval}) }}
      </v-btn>
    </div>
  </div>
</template>

<style scoped>
.force-bind-email {
  display: grid;
  gap: 20px;
}

.force-bind-email__code-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 16px;
  align-items: start;
}

@media (max-width: 640px) {
  .force-bind-email__code-row {
    grid-template-columns: 1fr;
  }
}
</style>

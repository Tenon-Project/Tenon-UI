<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import initUser from "@/scripts/utils/initUser"
import { getApiErrorMessage } from "@/scripts/utils/apiError"
import TwoFactorVerifier from "@/shared/two-factor/TwoFactorVerifier.vue"
import { mergeTwoFactorMethod } from "@/shared/two-factor/model"

export default defineComponent({
  name: "InitUserBindTwoFactor",
  components: { TwoFactorVerifier },
  props: {
    context: {
      type: Object,
      default: () => ({}),
    },
    confirmCode: {
      type: Function,
      default: null,
    },
  },
  emits: ['request-submit'],
  data() {
    return {
      input_code: "",
      error: false,
      errorMessage: "",
      verifierComplete: false,
    }
  },
  methods: {
    clearError() {
      this.error = false
      this.errorMessage = ""
      this.verifierComplete = false
    },
    handleVerifierUpdate(code) {
      this.input_code = String(code || "")
      this.clearError()
    },
    handleVerifierComplete(code) {
      this.input_code = String(code || "")
      this.verifierComplete = true
    },
    handleVerifierSubmit() {
      this.$emit('request-submit')
    },
    submit() {
      if (!this.input_code || !this.verifierComplete) {
        this.error = true
        this.errorMessage = this.$t('twoFactor.validation.tokenIncomplete')
        return
      }
      this.clearError()
      const confirm = this.confirmCode || ((code) => initUser.checkTwoFactorCode(code))
      return confirm(this.input_code).catch((error) => {
        this.error = true
        this.errorMessage = getApiErrorMessage(error, this.$t('common.feedback.operationFailed'))
        this.input_code = ""
        throw error
      })
    },
    currentMethod() {
      return mergeTwoFactorMethod({ id: this.context?.method || 'totp', name: 'TOTP' }, this.context)
        || { id: 'totp', name: 'TOTP' }
    },
  },
})
</script>

<template>
  <section class="init-user-two-factor" data-test="init-user-two-factor">
    <header class="init-section-heading">
      <h2>{{ $t('twoFactor.bind.title') }}</h2>
    </header>

    <div class="init-user-two-factor__body">
      <TwoFactorVerifier
        :model-value="input_code"
        scope="bind"
        :method="currentMethod()"
        :context="context"
        :error="error"
        :error-message="errorMessage"
        data-test="init-user-two-factor-verifier"
        @update:model-value="handleVerifierUpdate"
        @complete="handleVerifierComplete"
        @submit="handleVerifierSubmit"
      />
    </div>
  </section>
</template>

<style scoped>
.init-user-two-factor {
  display: grid;
  gap: 20px;
}

.init-section-heading {
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
}

.init-section-heading h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 800;
  color: rgb(var(--v-theme-on-surface));
}

.init-section-heading p {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--sm-muted);
}

.init-user-two-factor__body {
  display: grid;
  justify-items: center;
  padding: 8px 0;
  text-align: center;
}
</style>

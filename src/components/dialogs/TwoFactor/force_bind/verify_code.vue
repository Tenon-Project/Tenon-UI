<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import twoFactorApi from "@/shared/api/two_factor";
import { getApiErrorMessage } from "@/scripts/utils/apiError";
import TwoFactorVerifier from "@/shared/two-factor/TwoFactorVerifier.vue";
import { mergeTwoFactorMethod } from "@/shared/two-factor/model";

export default defineComponent({
  name: "ForceBindVerifyCode",
  components: { TwoFactorVerifier },
  props: {
    context: {
      type: Object,
      default: () => ({}),
    },
    disabled: {
      type: Boolean,
      default: false,
    },
    loading: {
      type: Boolean,
      default: false,
    },
    confirmCode: {
      type: Function,
      default: null,
    },
  },
  data() {
    return {
      code: "",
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
      this.code = String(code || "")
      this.clearError()
    },
    handleVerifierComplete(code) {
      this.code = String(code || "")
      this.verifierComplete = true
    },
    submit() {
      if (this.disabled || this.loading) return
      if (!this.code || !this.verifierComplete) {
        this.error = true
        this.errorMessage = this.$t('twoFactor.validation.tokenIncomplete')
        return
      }
      this.clearError()
      const confirm = this.confirmCode || ((code) => new twoFactorApi.bind().confirmCode(code))
      return confirm(this.code).catch((error) => {
        this.error = true
        this.errorMessage = getApiErrorMessage(error, this.$t('common.feedback.operationFailed'))
        this.code = ""
        throw error
      })
    },
    currentMethod() {
      return mergeTwoFactorMethod({ id: this.context?.method || 'totp', name: 'TOTP' }, this.context)
        || { id: 'totp', name: 'TOTP' }
    },
  }
})
</script>

<template>
  <div class="force-bind-code" data-test="force-bind-code">
    <div class="text-body-2">
      {{ $t('twoFactor.bind.qrInstruction') }}
    </div>
    <TwoFactorVerifier
      :model-value="code"
      scope="bind"
      :method="currentMethod()"
      :context="context"
      :error="error"
      :error-message="errorMessage"
      :disabled="disabled"
      :loading="loading"
      data-test="force-bind-code-verifier"
      @update:model-value="handleVerifierUpdate"
      @complete="handleVerifierComplete"
      @submit="submit"
    />
  </div>
</template>

<style scoped>
.force-bind-code {
  display: grid;
  gap: 20px;
  text-align: center;
}

</style>

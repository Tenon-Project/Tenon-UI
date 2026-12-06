<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import twoFactorApi from "@/shared/api/two_factor";
import message from "@/scripts/utils/message";
import { showRequestError } from "@/scripts/utils/apiError";
import TwoFactorVerifier from "@/shared/two-factor/TwoFactorVerifier.vue";

export default defineComponent({
  name: "UnbindTwoFactor",
  components: { TwoFactorVerifier },
  props: {
    flag: {
      type: Boolean,
      required: true,
    },
    inputLen: {
      type: Number,
      required: true,
    },
    method: {
      type: String,
      default: '',
    },
    methods: {
      type: Array,
      default: () => [],
    },
    previewConfirm: {
      type: Function,
      default: null,
    },
  },
  emits: ["close", 'success'],
  data() {
    return {
      code: "",
      errorMessage: "",
      selectedMethod: this.method || '',
      verifierComplete: false,
      verifying: false,
    }
  },
  watch: {
    method(val) {
      this.selectedMethod = val || ''
      this.resetVerifier()
      this.$nextTick(this.ensureSelectedMethod)
    },
    methods() {
      this.$nextTick(this.ensureSelectedMethod)
    },
    selectedMethod() {
      this.resetVerifier()
    },
  },
  mounted() {
    this.ensureSelectedMethod()
  },
  methods: {
    handleRequestError(error, fallback) {
      showRequestError(message, this, error, fallback)
    },
    ensureSelectedMethod() {
      if (this.selectedMethod || !(this.methods || []).length) return
      this.selectedMethod = this.methods[0]?.id || ''
    },
    resetVerifier() {
      this.code = ""
      this.errorMessage = ""
      this.verifierComplete = false
    },
    handleVerifierUpdate(code) {
      this.code = String(code || "")
      this.errorMessage = ""
      this.verifierComplete = false
    },
    handleVerifierComplete(code) {
      this.code = String(code || "")
      this.verifierComplete = true
    },
    async checkEmailCode() {
      if (this.verifying || !this.currentMethod() || !this.code || !this.verifierComplete) return
      this.verifying = true
      this.errorMessage = ""
      try {
        const confirm = this.previewConfirm || ((code, method) => this.confirmForMethod(code, method))
        const res = await confirm(this.code, this.selectedMethod)
        message.showApiSuccess(this, res, 'api.twoFactor.unbindSuccess')
        this.$emit("success")
      } catch (err) {
        this.code = ""
        this.verifierComplete = false
        this.$nextTick(() => {
          this.errorMessage = this.$t('twoFactor.check.verifyFailed')
        })
        this.handleRequestError(err, this.$t('common.feedback.operationFailed'))
      } finally {
        this.verifying = false
      }
    },
    currentMethod() {
      return (this.methods || []).find((item) => item && item.id === this.selectedMethod)
        || (this.methods || [])[0]
        || null
    },
    isEmailMethod(method) {
      const id = String(method?.id || method?.method || method?.type || '').toLowerCase()
      return id === 'email' || id === 'email_code' || id === 'auth-email-code'
    },
    confirmForMethod(code, method) {
      const api = new twoFactorApi.unbind()
      const selected = this.currentMethod()
      if (this.isEmailMethod(selected)) {
        return api.confirmEmailCode(code, method)
      }
      return api.confirmCode(code, method)
    }
  }
})
</script>

<template>
  <v-dialog
    :model-value="flag"
    max-width="520"
    @update:model-value="!$event && $emit('close')"
  >
    <v-card
      class="two-factor-unbind-dialog"
      rounded="lg"
      data-test="two-factor-unbind-dialog"
    >
      <v-card-text class="two-factor-unbind-dialog__content">
        <div class="two-factor-unbind-dialog__heading">
          <h3 class="text-h5 font-weight-bold">{{ $t('twoFactor.unbind.title') }}</h3>
          <p class="text-body-2 text-medium-emphasis">
            {{ $t('twoFactor.unbind.subtitle') }}
          </p>
        </div>

        <v-select
          v-if="methods.length > 1"
          v-model="selectedMethod"
          density="comfortable"
          item-title="name"
          item-value="id"
          :items="methods"
          :label="$t('twoFactor.check.methodLabel')"
          variant="outlined"
          hide-details
          :disabled="verifying"
          data-test="two-factor-unbind-method"
        />

        <TwoFactorVerifier
          v-if="currentMethod()"
          :model-value="code"
          scope="unbind"
          :method="currentMethod()"
          :loading="verifying"
          :disabled="verifying"
          :error="Boolean(errorMessage)"
          :error-message="errorMessage"
          data-test="two-factor-unbind-verifier"
          @update:model-value="handleVerifierUpdate"
          @complete="handleVerifierComplete"
          @submit="checkEmailCode"
        />
        <div v-else class="text-body-2 text-medium-emphasis" data-test="two-factor-unbind-empty">
          {{ $t('twoFactor.check.noMethod') }}
        </div>

        <v-btn
          class="two-factor-unbind-dialog__submit"
          color="primary"
          variant="flat"
          block
          :loading="verifying"
          :disabled="!currentMethod() || !verifierComplete || verifying"
          data-test="two-factor-unbind-submit"
          @click="checkEmailCode"
        >
          {{ $t('twoFactor.actions.verify') }}
        </v-btn>
      </v-card-text>
    </v-card>
  </v-dialog>

</template>

<style scoped>
.two-factor-unbind-dialog__content {
  display: grid;
  gap: 24px;
  padding: 32px;
  text-align: center;
}

.two-factor-unbind-dialog__heading {
  display: grid;
  gap: 8px;
}

.two-factor-unbind-dialog__heading p {
  margin: 0;
}

.two-factor-unbind-dialog__submit {
  min-height: 44px;
}

@media (max-width: 640px) {
  .two-factor-unbind-dialog__content {
    gap: 20px;
    padding: 24px;
  }
}
</style>

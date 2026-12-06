<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import message from "@/scripts/utils/message";
import twoFactorApi from "@/shared/api/two_factor";
import { showRequestError } from "@/scripts/utils/apiError";
import TwoFactorVerifier from "@/shared/two-factor/TwoFactorVerifier.vue";
import { mergeTwoFactorMethod, selectTwoFactorStyle } from "@/shared/two-factor/model";

export default defineComponent({
  name: "BindTwoFactor",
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
    previewStart: {
      type: Function,
      default: null,
    },
    previewConfirm: {
      type: Function,
      default: null,
    },
  },
  emits: ["close", 'success'],
  data() {
    return {
      step: 1,
      two_factor_code: "",
      errorMessage: "",
      selectedMethod: this.method || '',
      challenge: {},
      bindContext: {},
      activeMethod: null,
      verifierComplete: false,
      starting: false,
      verifying: false,
    }
  },
  watch: {
    flag(val) {
      if (val) this.startBind()
    },
    method(val) {
      this.selectedMethod = val || ''
      if (this.flag) this.startBind()
    },
    methods() {
      this.$nextTick(this.ensureSelectedMethod)
    },
  },
  mounted() {
    this.ensureSelectedMethod()
    if (this.flag) this.startBind()
  },
  methods: {
    clearError() {
      this.errorMessage = ""
    },
    handleRequestError(error, fallback) {
      showRequestError(message, this, error, fallback)
    },
    ensureSelectedMethod() {
      if (this.selectedMethod || !(this.methods || []).length) return
      this.selectedMethod = this.methods[0]?.id || ''
    },
    resetVerifier() {
      this.two_factor_code = ''
      this.errorMessage = ''
      this.verifierComplete = false
    },
    handleVerifierUpdate(code) {
      this.two_factor_code = String(code || '')
      this.errorMessage = ''
      this.verifierComplete = false
    },
    handleVerifierComplete(code) {
      this.two_factor_code = String(code || '')
      this.verifierComplete = true
    },
    handleMethodChange(method) {
      this.selectedMethod = method || ''
      this.startBind()
    },
    shouldShowQrStep(method) {
      const style = selectTwoFactorStyle(method, 'bind')
      const component = String(style?.component || '')
      return component === 'builtin:two-factor-bind-qrcode' || Boolean(this.bindContext?.qrcode)
    },
    async startBind() {
      if (this.starting) return
      this.ensureSelectedMethod()
      this.clearError()
      this.step = 1
      this.resetVerifier()
      this.activeMethod = this.currentMethod()
      if (!this.activeMethod) return
      this.starting = true
      try {
        const start = this.previewStart || ((method) => new twoFactorApi.bind().start(method))
        const res = await start(this.selectedMethod)
        const data = res?.data || res || {}
        this.selectedMethod = data.method || this.selectedMethod
        this.challenge = data.challenge || {}
        this.bindContext = data
        this.activeMethod = mergeTwoFactorMethod(this.currentMethod(), data)
          || this.currentMethod()
        this.step = this.shouldShowQrStep(this.activeMethod) ? 2 : 1
      } catch (err) {
        this.handleRequestError(err, this.$t('common.feedback.operationFailed'))
      } finally {
        this.starting = false
      }
    },
    async confirmTwoFactorCode() {
      if (this.verifying || this.starting || !this.activeMethod || !this.two_factor_code || !this.verifierComplete) return
      this.clearError()
      this.verifying = true
      try {
        const confirm = this.previewConfirm || ((code, method) => new twoFactorApi.bind().confirmCode(code, method))
        const res = await confirm(this.two_factor_code, this.selectedMethod)
        message.showApiSuccess(this, res, 'api.twoFactor.bindSuccess')
        this.$emit("success")
      } catch (err) {
        this.resetVerifier()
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
    }
  }
})
</script>

<template>
  <v-dialog
    :model-value="flag"
    max-width="560"
    @update:model-value="!$event && $emit('close')"
  >
    <v-card
      class="two-factor-bind-dialog"
      rounded="lg"
      data-test="two-factor-bind-dialog"
    >
      <v-card-text class="two-factor-bind-dialog__content">
        <v-progress-linear v-if="starting" indeterminate color="primary" rounded />

        <div class="two-factor-bind-dialog__heading">
          <h3 class="text-h5 font-weight-bold">{{ $t('twoFactor.check.title') }}</h3>
          <p class="text-body-2 text-medium-emphasis">
            {{ step === 2 ? $t('twoFactor.bind.qrInstruction') : $t('twoFactor.bind.subtitle') }}
          </p>
        </div>

        <v-select
          v-if="methods.length > 1"
          :model-value="selectedMethod"
          density="comfortable"
          item-title="name"
          item-value="id"
          :items="methods"
          :label="$t('twoFactor.check.methodLabel')"
          variant="outlined"
          hide-details
          :disabled="starting || verifying"
          data-test="two-factor-bind-method"
          @update:model-value="handleMethodChange"
        />

        <TwoFactorVerifier
          v-if="activeMethod && !starting"
          :model-value="two_factor_code"
          scope="bind"
          :method="activeMethod"
          :context="bindContext"
          :loading="verifying"
          :disabled="verifying"
          :error="Boolean(errorMessage)"
          :error-message="errorMessage"
          data-test="two-factor-bind-verifier"
          @update:model-value="handleVerifierUpdate"
          @complete="handleVerifierComplete"
          @submit="confirmTwoFactorCode"
        />
        <div v-else-if="!starting" class="text-body-2 text-medium-emphasis" data-test="two-factor-bind-empty">
          {{ $t('twoFactor.check.noMethod') }}
        </div>

        <v-btn
          class="two-factor-bind-dialog__submit"
          color="primary"
          variant="flat"
          block
          :loading="verifying"
          :disabled="starting || verifying || !activeMethod || !verifierComplete"
          data-test="two-factor-bind-submit"
          @click="confirmTwoFactorCode"
        >
          {{ $t('twoFactor.actions.verify') }}
        </v-btn>
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.two-factor-bind-dialog__content {
  display: grid;
  gap: 24px;
  padding: 32px;
  text-align: center;
}

.two-factor-bind-dialog__heading {
  display: grid;
  gap: 8px;
}

.two-factor-bind-dialog__heading p {
  margin: 0;
}

.two-factor-bind-dialog__submit {
  min-height: 44px;
}

@media (max-width: 640px) {
  .two-factor-bind-dialog__content {
    gap: 20px;
    padding: 24px;
  }
}
</style>

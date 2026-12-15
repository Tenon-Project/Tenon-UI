<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import twoFactorApi from "@/shared/api/two_factor";
import TwoFactorVerifier from "@/shared/two-factor/TwoFactorVerifier.vue";
import { getTwoFactorMethodsFromState, inputLengthForStyle, selectTwoFactorMethod, selectTwoFactorStyle } from "@/shared/two-factor/model";

export default defineComponent({
  name: "CheckTwoFactor",
  components: { TwoFactorVerifier },
  data() {
    return {
      twoFactorCode: "",
      recoveryCode: "",
      useRecoveryCode: false,
      verifierComplete: false,
      errorMessage: "",
      flag: true,
      verifying: false,
      loadingState: false,
      twoFactorState: {},
      selectedMethod: "",
    }
  },
  props: {
    close: { type: Function, default: () => {} },
    confirm: { type: Function, default: () => {} },
    collectOnly: { type: Boolean, default: false },
    previewState: { type: Object, default: null },
    previewVerify: { type: Function, default: null },
  },
  computed: {
    methods() {
      return getTwoFactorMethodsFromState(this.twoFactorState)
    },
    currentMethod() {
      return this.methods.find((item) => item && item.id === this.selectedMethod)
        || this.methods[0]
        || null
    },
    currentInputLength() {
      return inputLengthForStyle(selectTwoFactorStyle(this.currentMethod, 'operation'), 6)
    },
  },
  mounted() {
    this.loadTwoFactorState()
  },
  methods: {
    loadTwoFactorState() {
      if (this.previewState) {
        this.applyTwoFactorState(this.previewState)
        return
      }
      this.loadingState = true
      twoFactorApi.state().then((res) => {
        this.applyTwoFactorState(res.data || {})
      }).catch(() => {
        this.errorMessage = this.$t('common.feedback.operationFailed')
      }).finally(() => {
        this.loadingState = false
      })
    },
    applyTwoFactorState(state) {
      this.twoFactorState = state || {}
      const preferred = state.preferred_method || state.method || ''
      const methods = getTwoFactorMethodsFromState(this.twoFactorState)
      this.selectedMethod = selectTwoFactorMethod(methods, preferred)?.id || ''
    },
    reset() {
      this.twoFactorCode = ""
      this.recoveryCode = ""
      this.useRecoveryCode = false
      this.verifierComplete = false
      this.errorMessage = ""
      this.verifying = false
    },
    handleVerifierComplete(code) {
      this.twoFactorCode = code
      this.verifierComplete = true
    },
    submitCode(completedCode = "") {
      if (this.verifying) return
      if (!this.useRecoveryCode && !this.currentMethod) {
        this.errorMessage = this.$t('twoFactor.check.noMethod')
        return
      }
      const code = this.useRecoveryCode ? this.recoveryCode : String(completedCode || this.twoFactorCode)
      if (!code) return
      if (this.collectOnly) {
        this.confirm(code)
        return
      }
      this.verifying = true
      this.errorMessage = ""
      const method = this.useRecoveryCode ? 'recovery' : this.currentMethod.id
      const verify = this.previewVerify || ((inputCode, inputMethod) => new twoFactorApi.verify().verifyCode(inputCode, inputMethod))
      verify(code, method).then(() => {
        this.confirm(code)
      }).catch(() => {
        const failedMessage = this.$t('twoFactor.check.verifyFailed')
        if (this.useRecoveryCode) {
          this.recoveryCode = ""
        } else {
          this.twoFactorCode = ""
          this.verifierComplete = false
        }
        this.$nextTick(() => {
          this.errorMessage = failedMessage
        })
      }).finally(() => {
        this.verifying = false
      })
    },
    handleVisible(value) {
      if (!value) this.close()
    },
  },
  watch: {
    selectedMethod() {
      this.twoFactorCode = ""
      this.verifierComplete = false
      this.errorMessage = ""
    },
    twoFactorCode(val) {
      if (!val) this.verifierComplete = false
      this.errorMessage = ""
    },
    recoveryCode() {
      this.errorMessage = ""
    },
    useRecoveryCode() {
      this.errorMessage = ""
    }
  }
})
</script>

<template>
  <v-dialog
    v-model="flag"
    max-width="520"
    @update:model-value="handleVisible"
  >
    <v-card class="two-factor-check-dialog" rounded="lg" data-test="two-factor-check-dialog">
      <v-card-text class="pa-6 pa-sm-8 text-center">
        <div class="two-factor-check-dialog__heading">
          <h3 class="text-h5 font-weight-bold">{{ $t('twoFactor.check.title') }}</h3>
          <p class="text-body-2 text-medium-emphasis">
            {{ useRecoveryCode ? $t('twoFactor.recoveryCodes.inputLabel') : $t('twoFactor.check.subtitle') }}
          </p>
        </div>

        <div v-if="!useRecoveryCode" class="two-factor-check-dialog__body">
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
          />
          <TwoFactorVerifier
            v-if="currentMethod"
            v-model="twoFactorCode"
            scope="operation"
            :method="currentMethod"
            :loading="verifying"
            :disabled="verifying"
            :error="Boolean(errorMessage)"
            :error-message="errorMessage"
            @complete="handleVerifierComplete"
            @submit="submitCode()"
          />
          <div v-else class="text-body-2 text-medium-emphasis">
            {{ loadingState ? $t('common.loading') : $t('twoFactor.check.noMethod') }}
          </div>
          <v-btn
            variant="text"
            size="small"
            color="primary"
            data-test="two-factor-use-recovery"
            @click="useRecoveryCode = true"
          >
            {{ $t('twoFactor.recoveryCodes.useRecoveryCode') }}
          </v-btn>
        </div>

        <div v-else class="two-factor-check-dialog__body">
          <v-text-field
            v-model="recoveryCode"
            variant="outlined"
            density="comfortable"
            :label="$t('twoFactor.recoveryCodes.inputLabel')"
            autocomplete="off"
            :error-messages="errorMessage ? [errorMessage] : []"
            :disabled="verifying"
          />
          <v-btn
            variant="text"
            size="small"
            color="primary"
            data-test="two-factor-use-verifier"
            @click="useRecoveryCode = false"
          >
            {{ $t('twoFactor.check.subtitle') }}
          </v-btn>
        </div>

        <v-btn
          class="two-factor-check-dialog__submit"
          color="primary"
          variant="flat"
          block
          :loading="verifying"
          :disabled="useRecoveryCode ? !recoveryCode : !currentMethod || !verifierComplete"
          data-test="two-factor-check-submit"
          @click="submitCode()"
        >
          {{ $t('twoFactor.actions.verify') }}
        </v-btn>
      </v-card-text>
    </v-card>
  </v-dialog>

</template>

<style scoped>
.two-factor-check-dialog__heading {
  display: grid;
  gap: 8px;
  margin-bottom: 24px;
}

.two-factor-check-dialog__heading p {
  margin: 0;
}

.two-factor-check-dialog__body {
  display: grid;
  gap: 16px;
  margin-bottom: 24px;
}

.two-factor-check-dialog__submit {
  min-height: 44px;
}
</style>
